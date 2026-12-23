import { emptyProject } from './core/project/defaults.js';
import { newId, offBeatSegments } from './core/timeline/edit.js';
import { totalDuration } from './core/timeline/time.js';
import { migrateProject } from './core/project/migrate.js';
import { forgetLostChunks, refreshCacheStatus, setRendered, setWatermarkOn } from './core/cache/hash.js';
import { loadOwner, owner } from './app/owner.js';
import { updater } from './app/update.js';
import { validateProject } from './core/project/validate.js';
import { dbGet } from './storage/db.js';
import { drafts, loadDevice } from './storage/device.js';
import { removeUnusedFiles } from './storage/files.js';
import { exportJob } from './export/job.js';
import { listChunks } from './export/chunks.js';
import { Store } from './app/store.js';
import { Player } from './preview/player.js';
import { Timeline } from './ui/timeline/timeline.js';
import { $, el, formatOffset, formatTime, icon, toast } from './ui/dom.js';
import { openAdd } from './ui/add-menu.js';
import { openAuto } from './ui/auto.js';
import { Compare } from './ui/compare.js';
import { removeWithCare } from './ui/confirm.js';
import { Drawer } from './ui/drawer.js';
import { openExport, trackExport } from './ui/export-screen.js';
import { PreviewGrip } from './ui/preview-grip.js';
import { openAbout } from './ui/about.js';
import { updateBar } from './ui/update-bar.js';
import { editTab } from './ui/tabs/edit.js';
import { audioTab } from './ui/tabs/audio.js';
import { layerTab } from './ui/tabs/layer.js';

const TABS = {
  edit: ['Edit', editTab], layer: ['Chữ & Lớp', layerTab], vfx: ['Hiệu ứng'], audio: ['Audio', audioTab], export: ['Export'],
};
const MIN_SPLASH_MS = 700;

const FLOWS = ['auto', 'manual'];

// Dự án đã lưu của một luồng, hoặc null khi chưa có hay không đọc được.
async function savedProject(schema, key) {
  const saved = migrateProject(await dbGet('projects', key).catch(() => null));
  if (!saved || validateProject(schema, saved).length) return null;
  // App bị tắt giữa lúc render thì trạng thái "rendering" không còn ai xử lý.
  for (const item of [...saved.segments, ...saved.transitions]) {
    if (item.cacheStatus === 'rendering') item.cacheStatus = 'dirty';
  }
  return saved;
}

async function openProjects(schema) {
  const [auto, manual, flow] = await Promise.all([...FLOWS.map((key) => savedProject(schema, key)), dbGet('projects', 'flow').catch(() => null)]);
  const projects = {
    // Bản 0.4.0 trở về trước chỉ có một dự án, lưu dưới tên "current".
    auto: auto ?? await savedProject(schema, 'current') ?? await (await fetch('schema/project.sample.json')).json(),
    manual: manual ?? emptyProject(newId('proj'), new Date().toISOString()),
  };
  const alive = [...FLOWS.map((key) => projects[key]), ...drafts().map((d) => d.project)];
  await removeUnusedFiles(new Set(alive.flatMap((p) => [...p.media, ...p.lut.items]).map((m) => m.id)));
  return { projects, flow: FLOWS.includes(flow) ? flow : 'auto' };
}

async function start() {
  const began = performance.now();
  const json = async (path) => (await fetch(path)).json();
  const [schema, templateSchema, templates] = await Promise.all(
    ['schema/project.schema.json', 'schema/template.schema.json', 'assets/presets/templates.json'].map(json).concat(loadDevice()));
  const mark = new Image();
  mark.src = 'assets/icons/mark-192.png';
  const [{ projects, flow }] = await Promise.all([
    openProjects(schema),
    loadOwner(),
    mark.decode(),
    document.fonts.load('600 20px "Be Vietnam Pro"', 'aầ').catch(() => null),
  ]);
  setWatermarkOn(!owner.ownerNoWatermark);
  setRendered(await listChunks());
  for (const key of FLOWS) {
    forgetLostChunks(projects[key]);
    refreshCacheStatus(projects[key]);
  }
  const store = new Store(projects[flow]);
  const player = new Player($('screen'), store);
  const context = { store, player, schema, templateSchema, templates, mark };
  context.otherProjects = () => FLOWS.filter((key) => key !== store.project.mode).map((key) => projects[key]);
  exportJob.addEventListener('settled', () => store.recheckCache());
  let loopStart = null;

  $('undo').append(icon('undo'));
  $('redo').append(icon('redo'));
  $('undo').onclick = () => store.undo();
  $('redo').onclick = () => store.redo();
  const switchFlow = async (key) => {
    const from = store.project.mode;
    if (key === from) return;
    player.pause();
    projects[from] = store.project;
    loopStart = null;
    refreshCacheStatus(projects[key]);
    await store.switchTo(projects[key]);
    player.seek(0);
    toast(key === 'manual' ? 'Manual: tự dựng từ đầu tới cuối, app không tự cắt hay ép nhịp.' : 'Auto: dựng theo gói và nhịp nhạc.');
  };
  // Mở một dự án đã lưu vào đúng luồng của nó. Dự án đang mở ở luồng đó vẫn lấy lại được bằng Hoàn tác.
  context.openProject = async (project) => {
    await switchFlow(project.mode);
    forgetLostChunks(project);
    store.restore(project);
    player.seek(0);
  };
  const openTab = (id) => {
    if (id === 'export') context.showExport();
    else if (id === 'vfx') context.openDrawer('effects');
    else store.set({ tab: id, drawer: null });
  };
  for (const key of FLOWS) $(`flow-${key}`).onclick = () => switchFlow(key);
  $('tabs').append(...Object.entries(TABS).map(([id, [label]]) =>
    el('button', { type: 'button', role: 'tab', id: `tab-${id}`, onclick: () => openTab(id) }, icon(id), label)));

  // Watermark chỉ hiện khi màn hình Export đang mở, nơi người dùng xem trước bản xuất.
  context.setWatermark = (on) => {
    player.watermark = on && !owner.ownerNoWatermark ? mark : null;
    player.draw();
  };
  context.showAbout = () => openAbout(store, () => {
    setWatermarkOn(!owner.ownerNoWatermark);
    store.recheckCache();
    context.setWatermark(Boolean($('export-screen')));
  });
  context.showAuto = (pack) => openAuto(context, pack);
  context.showAdd = (focus) => openAdd(context, focus);
  context.showExport = (options) => openExport(context, options);
  context.remove = (id) => removeWithCare(context, id);
  const drawer = new Drawer(context);
  context.openDrawer = (kind, page) => drawer.open(kind, page);
  trackExport($('tab-export'));
  updateBar(store);
  $('about-open').onclick = context.showAbout;

  $('play').onclick = () => player.toggle();
  const setLoop = (range) => store.setSettings((s) => { s.preview.abLoop = range; });
  $('loop-a').onclick = () => {
    loopStart = player.time;
    toast(`Điểm A: ${formatTime(loopStart)}. Đưa đầu phát tới cuối vùng rồi bấm B.`);
    renderShell();
  };
  $('loop-b').onclick = () => {
    const from = loopStart ?? player.loop?.startSec ?? 0;
    if (player.time - from < 0.1) {
      toast('Điểm B cần nằm sau điểm A ít nhất 0,1 giây.', true);
      return;
    }
    loopStart = null;
    setLoop({ startSec: from, endSec: player.time });
  };
  $('loop-toggle').onclick = () => {
    loopStart = null;
    if (player.loop || store.selected) setLoop(player.loop ? null : { ...store.selected.timeRange });
  };
  $('sync').onclick = () => {
    const [first] = offBeatSegments(store.project);
    if (!first) return;
    player.pause();
    player.seek(store.project.segments.find((s) => s.id === first.id).timeRange.startSec);
    store.set({ selectedId: first.id, tab: 'edit' });
  };

  function renderShell() {
    const p = store.project;
    const ratio = p.settings.width / p.settings.height;
    $('screen').style.setProperty('--ratio', `${p.settings.width} / ${p.settings.height}`);
    $('screen').style.setProperty('--ratio-number', ratio);
    $('undo').disabled = !store.past.length;
    $('redo').disabled = !store.future.length;
    for (const key of FLOWS) $(`flow-${key}`).setAttribute('aria-pressed', p.mode === key);
    for (const id of ['play', 'loop-a', 'loop-b', 'loop-toggle']) $(id).disabled = !p.segments.length;
    for (const id of Object.keys(TABS)) $(`tab-${id}`).setAttribute('aria-selected', store.drawer === 'effects' ? id === 'vfx' : store.tab === id);
    $('loop-a').setAttribute('aria-pressed', loopStart !== null || Boolean(player.loop));
    $('loop-b').setAttribute('aria-pressed', Boolean(player.loop));
    $('loop-toggle').setAttribute('aria-pressed', Boolean(player.loop));
    $('loop-toggle').textContent = player.loop ? 'Tắt lặp' : 'Lặp đoạn';
    const off = offBeatSegments(p);
    const sync = $('sync');
    sync.hidden = p.mode === 'manual';
    sync.className = off.length ? 'off' : p.beatMarkers.length ? '' : 'none';
    sync.textContent = off.length
      ? `Lệch: ${off[0].name} ${formatOffset(off[0].offsetSec)}${off.length > 1 ? ` và ${off.length - 1} đoạn` : ''}`
      : p.beatMarkers.length ? 'Khớp nhịp' : 'Chưa có nhịp';
  }

  let panelTime = 0;
  function renderPanel() {
    drawer.render();
    if (store.drawer) return;
    const [, build] = TABS[store.tab];
    // Dải công cụ được dựng lại sau mỗi thao tác nên phải giữ chỗ đang cuộn.
    const left = $('tool-strip')?.scrollLeft ?? 0;
    $('panel').replaceChildren(...build(context).flat().filter(Boolean));
    if ($('tool-strip')) $('tool-strip').scrollLeft = left;
    panelTime = player.time;
  }

  function renderClock() {
    $('clock').textContent = `${formatTime(player.time)} / ${formatTime(totalDuration(store.project))}`;
  }

  function renderPlay() {
    $('play').replaceChildren(icon(player.playing ? 'pause' : 'play'));
    $('play').setAttribute('aria-label', player.playing ? 'Tạm dừng' : 'Phát');
  }

  const timeline = new Timeline($('timeline'), context);
  const grip = new PreviewGrip($('stage'), store, player);
  const compare = new Compare($('stage'), player);
  store.addEventListener('change', ({ detail }) => {
    if (detail === 'peek') {
      player.draw();
      return;
    }
    if (detail === 'project') player.refresh();
    timeline.render();
    renderShell();
    renderPanel();
    renderClock();
    grip.update();
    compare.update();
  });
  player.addEventListener('time', () => {
    renderClock();
    // Bảng vị trí hiện giá trị tại đầu phát nên phải theo khi đầu phát dừng ở chỗ khác.
    if (store.tool === 'transform' && !store.settled && !player.playing && Math.abs(player.time - panelTime) > 1e-6) {
      panelTime = player.time;
      queueMicrotask(renderPanel);
    }
  });
  player.addEventListener('state', renderPlay);
  player.addEventListener('picture', () => {
    $('picture-note').hidden = player.picture === 'ready';
    $('picture-note').textContent = player.picture === 'stuck' ? 'Chưa lấy được hình. Bấm Phát để thử lại.' : 'Đang tải hình';
  });
  player.addEventListener('missing', ({ detail }) => toast(`Không tìm thấy tệp "${detail.name}" trên máy này.`, true));

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea, dialog')) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) store.redo();
      else store.undo();
    } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
      e.preventDefault();
      store.redo();
    } else if (key === ' ' && !e.target.closest('button')) {
      e.preventDefault();
      player.toggle();
    } else if (key === 'delete' && (store.itemId ?? store.selectedId)) {
      e.preventDefault();
      context.remove(store.itemId ?? store.selectedId);
    } else if (key === 'escape' && store.drawer) {
      drawer.close();
    } else if ((key === 'arrowleft' || key === 'arrowright') && !e.target.closest('.handle, #compare-line')) {
      e.preventDefault();
      player.pause();
      player.seek(player.time + (key === 'arrowleft' ? -1 : 1) / store.project.settings.fps);
    }
  });
  // Android có thể đóng băng app bất cứ lúc nào sau khi bị che đi.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    player.pause();
    store.flush();
  });

  renderShell();
  renderPanel();
  renderPlay();
  player.loadLuts();
  player.loadFonts();
  player.draw();
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_SPLASH_MS - (performance.now() - began))));
  $('splash').classList.add('done');
  setTimeout(() => $('splash').remove(), 400);
}

start().catch((error) => {
  console.error(error);
  $('splash-note').textContent = `Không mở được app: ${error.message}`;
});
updater.start().catch(() => toast('Không bật được chế độ offline.', true));

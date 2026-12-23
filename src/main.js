import { emptyProject } from './core/project/defaults.js';
import { newId, offBeatSegments } from './core/timeline/edit.js';
import { removeItem } from './core/timeline/layer-tools.js';
import { totalDuration } from './core/timeline/time.js';
import { migrateProject } from './core/project/migrate.js';
import { forgetLostChunks, refreshCacheStatus, setRendered, setWatermarkOn } from './core/cache/hash.js';
import { loadOwner, owner } from './app/owner.js';
import { validateProject } from './core/project/validate.js';
import { dbGet } from './storage/db.js';
import { removeUnusedFiles } from './storage/files.js';
import { exportJob } from './export/job.js';
import { listChunks } from './export/chunks.js';
import { Store } from './app/store.js';
import { Player } from './preview/player.js';
import { Timeline } from './ui/timeline/timeline.js';
import { $, el, formatOffset, formatTime, icon, toast } from './ui/dom.js';
import { openAdd } from './ui/add-menu.js';
import { openAuto } from './ui/auto.js';
import { exportButton, openExport } from './ui/export-sheet.js';
import { PreviewGrip } from './ui/preview-grip.js';
import { openAbout } from './ui/about.js';
import { editTab } from './ui/tabs/edit.js';
import { vfxTab } from './ui/tabs/vfx.js';
import { audioTab } from './ui/tabs/audio.js';
import { layerTab } from './ui/tabs/layer.js';

const TABS = {
  edit: ['Edit', editTab], layer: ['Chữ & Lớp', layerTab], vfx: ['VFX/Color', vfxTab], audio: ['Audio', audioTab],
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
  await removeUnusedFiles(new Set(FLOWS.flatMap((key) => [...projects[key].media, ...projects[key].lut.items]).map((m) => m.id)));
  return { projects, flow: FLOWS.includes(flow) ? flow : 'auto' };
}

async function start() {
  const began = performance.now();
  const schema = await (await fetch('schema/project.schema.json')).json();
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
  const templates = await (await fetch('assets/presets/templates.json')).json();
  const context = { store, player, schema, templates, mark };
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
  for (const key of FLOWS) $(`flow-${key}`).onclick = () => switchFlow(key);
  $('tabs').append(...Object.entries(TABS).map(([id, [label]]) =>
    el('button', { type: 'button', role: 'tab', id: `tab-${id}`, onclick: () => store.set({ tab: id }) }, icon(id), label)));

  // Watermark chỉ hiện khi popup Export đang mở, nơi người dùng xem trước bản xuất.
  context.setWatermark = (on) => {
    player.watermark = on && !owner.ownerNoWatermark ? mark : null;
    player.draw();
  };
  context.showAbout = () => openAbout(() => {
    setWatermarkOn(!owner.ownerNoWatermark);
    store.recheckCache();
    context.setWatermark(Boolean($('export-sheet')));
  });
  context.showAuto = (pack) => openAuto(context, pack);
  context.showAdd = (focus) => openAdd(context, focus);
  context.showExport = (options) => openExport(context, options);
  exportButton($('export-open'), () => openExport(context));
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
    for (const id of Object.keys(TABS)) $(`tab-${id}`).setAttribute('aria-selected', store.tab === id);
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

  const timeline = new Timeline($('timeline'), store, player, context.showAdd);
  const grip = new PreviewGrip($('stage'), store, player);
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
    } else if (key === 'delete' && store.itemId) {
      e.preventDefault();
      store.edit((p) => removeItem(p, store.itemId), () => 'Đã xóa lớp.');
    } else if ((key === 'arrowleft' || key === 'arrowright') && !e.target.closest('#tl-scroll .handle')) {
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

function registerOffline() {
  if (!('serviceWorker' in navigator) || window.self !== window.top) return;
  const hadWorker = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('sw.js').catch(() => toast('Không bật được chế độ offline.', true));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadWorker) toast('Đã tải bản mới. Mở lại app để dùng.');
  });
}

start().catch((error) => {
  console.error(error);
  $('splash-note').textContent = `Không mở được app: ${error.message}`;
});
registerOffline();

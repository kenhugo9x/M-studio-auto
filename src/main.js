import { emptyProject } from './core/project/defaults.js';
import { newId, offBeatSegments } from './core/timeline/edit.js';
import { totalDuration } from './core/timeline/time.js';
import { setAspect } from './core/timeline/clip-tools.js';
import { migrateProject } from './core/project/migrate.js';
import { forgetLostChunks, refreshCacheStatus, setRendered, setWatermarkOn } from './core/cache/hash.js';
import { loadOwner, owner } from './app/owner.js';
import { updater } from './app/update.js';
import { validateProject } from './core/project/validate.js';
import { dbGet, dbPut } from './storage/db.js';
import { removeUnusedFiles } from './storage/files.js';
import { exportJob } from './export/job.js';
import { drafts, loadDevice, saveDraft } from './storage/device.js';
import { listChunks } from './export/chunks.js';
import { packInfo, packs } from './storage/packs.js';
import { EFFECTS } from './render/effect-spec.js';
import { Store } from './app/store.js';
import { Player } from './preview/player.js';
import { Timeline } from './ui/timeline/timeline.js';
import { $, el, formatOffset, formatTime, icon, toast } from './ui/dom.js';
import { Home } from './ui/home.js';
import { openAdd } from './ui/add-menu.js';
import { openAuto } from './ui/auto.js';
import { Compare } from './ui/compare.js';
import { blankProject, mayClear, removeWithCare } from './ui/confirm.js';
import { Drawer } from './ui/drawer.js';
import { openExport, trackExport } from './ui/export-screen.js';
import { levelName, openExportSettings, tooHeavy } from './ui/export-settings.js';
import { setReels } from './ui/drawers/templates.js';
import { packNotice } from './ui/packs.js';
import { PreviewGrip } from './ui/preview-grip.js';
import { openFlows } from './ui/quick-sheets.js';
import { openAbout } from './ui/about.js';
import { updateBar } from './ui/update-bar.js';
import { branchOf, toolStrip } from './ui/fields.js';
import { editTab, frameTab } from './ui/tabs/edit.js';
import { audioTab } from './ui/tabs/audio.js';
import { captionTab } from './ui/tabs/caption.js';
import { effectsTab } from './ui/tabs/effects.js';
import { layerTab } from './ui/tabs/layer.js';

const TABS = {
  edit: ['Chỉnh sửa', editTab], audio: ['Âm thanh', audioTab], text: ['Văn bản', layerTab], caption: ['Phụ đề', captionTab], vfx: ['Hiệu ứng', effectsTab],
  layer: ['Lớp phủ', layerTab], frame: ['Khung hình', frameTab],
};
// Tầng gốc của thanh dưới. Mỗi mục mở một tầng công cụ hoặc một ngăn kéo.
const ROOT = [
  ['templates', 'Templates', 'grid'], ['edit', 'Chỉnh sửa', 'edit'], ['audio', 'Âm thanh', 'music'], ['text', 'Văn bản', 'text'], ['caption', 'Phụ đề', 'caption'],
  ['vfx', 'Hiệu ứng', 'star'], ['layer', 'Lớp phủ', 'layer'], ['filter', 'Bộ lọc', 'blend'], ['adjust', 'Điều chỉnh', 'tune'], ['frame', 'Tỉ lệ khung', 'ratio'],
];
// Mục mở thẳng một trang trong ngăn Màu và chất lượng.
const DRAWER_PAGES = { filter: 'lut', adjust: 'color' };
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
  await removeUnusedFiles(new Set(alive.flatMap((p) => [...p.media, ...p.lut.items, ...p.media.map((m) => m.steady).filter(Boolean)]).map((m) => m.id)));
  return { projects, flow: FLOWS.includes(flow) ? flow : 'auto' };
}

async function start() {
  const began = performance.now();
  const json = async (path) => (await fetch(path)).json();
  const [schema, templateSchema, templates] = await Promise.all(
    ['schema/project.schema.json', 'schema/template.schema.json', 'assets/presets/templates.json'].map(json).concat(json('assets/presets/presets_090.json').then(setReels), loadDevice(), packs.open()));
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
  const plug = (id) => player.effects.addPack(packs.ready.get(id)).catch((error) => {
    console.error(error);
    toast('Máy này không chạy được gói hiệu ứng vừa tải.', true);
  }).then(() => player.draw());
  packs.addEventListener('ready', ({ detail }) => plug(detail));
  packs.addEventListener('removed', ({ detail }) => { player.effects.dropPack(packInfo(detail).effects); player.draw(); });
  player.effects.onFault = (type) => toast(`Máy này không chạy được hiệu ứng ${EFFECTS[type].name}.`, true);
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
  };
  context.currentProjects = () => FLOWS.map((key) => (key === store.project.mode ? store.project : projects[key]));
  context.enterFlow = async (key) => {
    await switchFlow(key);
    home.enter();
  };

  // Cất dự án đang dựng của một luồng vào danh sách trước khi dự án khác thế chỗ. Trả về false khi không cất được.
  const park = async (key) => {
    const p = context.currentProjects().find((x) => x.mode === key);
    const untouched = p.id === 'proj_demo' && p.revision === 0;
    const kept = drafts().some((d) => d.project.id === p.id && d.project.revision === p.revision && d.project.updatedAt === p.updatedAt);
    if (!p.segments.length || untouched || kept || await saveDraft(p, { parked: true })) return true;
    toast('Máy không cho lưu dự án đang dựng nên chưa mở dự án khác.', true);
    return false;
  };

  // Mở một dự án vào đúng luồng của nó rồi vào Editor. Dự án đang dựng ở luồng đó chuyển vào danh sách ở Trang chủ.
  context.openProject = async (data) => {
    const project = migrateProject(data);
    const errors = project ? validateProject(schema, project) : ['Tệp trống'];
    if (errors.length) {
      toast(`Không mở được dự án. ${errors[0]}${errors.length > 1 ? ` và ${errors.length - 1} lỗi khác` : ''}.`, true);
      return false;
    }
    if (!(await park(project.mode))) return false;
    await switchFlow(project.mode);
    loopStart = null;
    forgetLostChunks(project);
    player.pause();
    store.open(project);
    await store.flush();
    player.seek(0);
    home.enter();
    return true;
  };
  context.newManual = (aspect = '9:16') => {
    const p = emptyProject(newId('proj'), new Date().toISOString(), `Dự án ${new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}`);
    return context.openProject(aspect === '9:16' ? p : setAspect(p, aspect).project);
  };
  context.renameCurrent = async (key, name) => {
    if (key === store.project.mode) {
      store.project = { ...store.project, name };
      await store.flush();
      return;
    }
    projects[key] = { ...projects[key], name };
    await dbPut('projects', key, projects[key]).catch(() => toast('Máy không cho lưu tên mới.', true));
  };
  // Xóa trọn dự án đang dựng của một luồng, để lại dự án trống.
  context.clearProject = async (key, { sure = false } = {}) => {
    player.pause();
    if (!sure && !(await mayClear(context.currentProjects().find((p) => p.mode === key)))) return false;
    if (key === store.project.mode) {
      Object.assign(store, { tab: null, tool: null, drawer: null, itemId: null });
      store.restore(blankProject(key));
      await store.flush();
    } else {
      projects[key] = blankProject(key);
      await dbPut('projects', key, projects[key]).catch(() => toast('Máy không cho lưu thay đổi này.', true));
    }
    return true;
  };
  let installPrompt = null;
  context.installPrompt = () => installPrompt;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    if (home.visible) home.render();
  });

  const openTab = (id) => {
    // Công cụ của clip và hiệu ứng tác động lên đoạn đang nằm dưới đầu phát.
    const under = store.project.segments.find((s) => player.time >= s.timeRange.startSec && player.time < s.timeRange.endSec) ?? store.project.segments.at(-1);
    if (['edit', 'vfx', ...Object.keys(DRAWER_PAGES)].includes(id) && under) Object.assign(store, { selectedId: under.id, itemId: null });
    if (DRAWER_PAGES[id]) context.openDrawer('look', DRAWER_PAGES[id]);
    else if (id === 'templates') context.openDrawer('templates');
    else store.set({ tab: id, tool: id === 'frame' ? 'aspect' : null, drawer: null });
  };
  $('flow-open').onclick = () => openFlows(store, switchFlow);
  $('quality').onclick = () => openExportSettings(context);
  $('tabs').append(...ROOT.map(([id, label, glyph]) => el('button', { type: 'button', id: `tab-${id}`, onclick: () => openTab(id) }, icon(glyph), el('span', { textContent: label }))));
  $('tab-export').append(icon('export'), el('span', { textContent: 'Xuất' }));
  $('tab-export').onclick = () => context.showExport();
  $('bar-back').append(icon('left'));
  // Ở nhánh con thì lùi về dải công cụ của mục đang chọn, ở dải đó thì lùi về thanh gốc.
  $('bar-back').onclick = () => store.set(shownBranch ? { tool: null } : { tab: null, tool: null, itemId: null });
  // Chuột có con lăn dọc vẫn kéo được thanh ngang.
  for (const id of ['tabs', 'tool-strip']) $(id).addEventListener('wheel', (e) => { if (!e.deltaX && $(id).scrollWidth > $(id).clientWidth) $(id).scrollLeft += e.deltaY; }, { passive: true });
  $('more').append(icon('tune'));
  $('more').onclick = () => store.set({ more: !store.more });
  $('stage-add').append(icon('plus'), 'Thêm video, ảnh');
  $('stage-add').onclick = () => (store.project.mode === 'auto' ? context.showAuto() : context.showAdd('video'));
  $('home-open').append(icon('close'));
  $('home-open').onclick = () => home.leave();
  context.setFull = (on) => {
    $('app').classList.toggle('full', on);
    $('full').replaceChildren(icon(on ? 'unfull' : 'full'));
    $('full').setAttribute('aria-label', on ? 'Thu nhỏ Preview' : 'Xem toàn màn hình');
  };
  context.setFull(false);
  $('full').onclick = () => context.setFull(!$('app').classList.contains('full'));

  // Watermark chỉ hiện khi màn hình Xuất, hoặc bảng cài đặt xuất, đang mở.
  context.setWatermark = (on) => {
    player.watermark = on && !owner.ownerNoWatermark ? mark : null;
    player.draw();
  };
  context.showAbout = (options) => openAbout(store, () => {
    setWatermarkOn(!owner.ownerNoWatermark);
    store.recheckCache();
    context.setWatermark(Boolean($('export-screen') ?? $('quality-sheet')));
  }, options);
  context.showAuto = (pack, options) => openAuto(context, pack, options);
  context.showAdd = (focus) => openAdd(context, focus);
  context.showExport = (options) => openExport(context, options);
  context.remove = (id) => removeWithCare(context, id);
  const drawer = new Drawer(context);
  context.openDrawer = (kind, page) => drawer.open(kind, page);
  // Thẻ hiệu ứng và danh sách gói theo kịp tiến độ tải.
  for (const type of ['progress', 'change']) packs.addEventListener(type, () => { if (store.drawer) drawer.render(); });
  packNotice(store);
  trackExport($('tab-export'));
  updateBar(store);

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
    store.set({ selectedId: first.id, itemId: null, tab: 'edit' });
  };

  function renderShell() {
    const p = store.project;
    const ratio = p.settings.width / p.settings.height;
    $('screen').style.setProperty('--ratio', `${p.settings.width} / ${p.settings.height}`);
    $('screen').style.setProperty('--ratio-number', ratio);
    $('undo').disabled = !store.past.length;
    $('redo').disabled = !store.future.length;
    $('flow-open').lastChild.textContent = p.mode === 'auto' ? 'Auto' : 'Manual';
    $('quality').lastChild.textContent = `${levelName(p.export.resolution)} · ${p.export.fps}`;
    $('quality').setAttribute('aria-label', `Độ phân giải ${levelName(p.export.resolution)}, ${p.export.fps} khung hình mỗi giây. Chạm để đổi`);
    $('quality').classList.toggle('heavy', tooHeavy(p));
    for (const id of ['play', 'loop-a', 'loop-b', 'loop-toggle']) $(id).disabled = !p.segments.length;
    $('tab-templates').hidden = p.mode === 'manual';
    $('stage-add').hidden = p.segments.length > 0;
    $('preview').classList.toggle('empty', !p.segments.length);
    for (const id of ['more', 'compare']) $(id).disabled = !p.segments.length;
    $('more').setAttribute('aria-pressed', store.more);
    $('loop-a').setAttribute('aria-pressed', loopStart !== null || Boolean(player.loop));
    $('loop-b').setAttribute('aria-pressed', Boolean(player.loop));
    $('loop-toggle').setAttribute('aria-pressed', Boolean(player.loop));
    $('loop-toggle').textContent = player.loop ? 'Tắt lặp' : 'Lặp đoạn';
    // Chỉ báo khi có đoạn lệch nhịp; đang khớp thì không cần chiếm chỗ trên màn hình.
    const off = p.mode === 'auto' ? offBeatSegments(p) : [];
    $('sync').hidden = !off.length;
    $('sync').textContent = `Lệch nhịp ${off.length > 1 ? `${off.length} đoạn` : formatOffset(off[0]?.offsetSec ?? 0)}`;
  }

  let panelTime = 0;
  let shownBranch = null;
  let shownStrip = null;
  // Chỗ đang cuộn tới của từng dải, để lùi từ nhánh con ra vẫn thấy nút vừa bấm.
  const scrolled = new Map();
  function renderPanel() {
    // Thanh đang bị bảng che thì trình duyệt báo chỗ cuộn là 0, nên chỉ ghi khi còn thấy nó.
    const strip = $('tool-strip');
    if (shownStrip && strip.offsetParent) scrolled.set(shownStrip, [strip.scrollLeft, strip.scrollTop]);
    drawer.render();
    if (store.drawer) return;
    panelTime = player.time;
    // Mỗi lúc chỉ hiện một tầng: thanh gốc, hoặc công cụ của một tab kèm bảng của công cụ đang mở.
    const view = store.tab && TABS[store.tab][1](context);
    $('tabs').hidden = Boolean(view);
    $('app').classList.toggle('panel-open', Boolean(view?.panel));
    $('tools').hidden = !view;
    shownBranch = view && branchOf(view.tools, store.tool);
    strip.replaceChildren(...(view ? toolStrip(store, shownBranch?.tools ?? view.tools) : []));
    shownStrip = view && `${store.tab}:${store.itemId ?? ''}/${shownBranch?.id ?? ''}`;
    if (!view) scrolled.clear();
    else if (!shownBranch) scrolled.forEach((_, key) => { if (key !== shownStrip) scrolled.delete(key); });
    [strip.scrollLeft, strip.scrollTop] = scrolled.get(shownStrip) ?? [0, 0];
    const panel = $('panel');
    panel.hidden = !view?.panel;
    if (!view?.panel) {
      panel.replaceChildren();
      return;
    }
    const name = [...view.tools, ...(shownBranch?.tools ?? [])].find((t) => t && t.id === store.tool)?.name ?? '';
    const back = shownBranch?.id ?? null;
    const top = panel.dataset.tool === store.tool ? panel.scrollTop : 0;
    panel.dataset.tool = store.tool;
    panel.replaceChildren(
      el('div', { className: 'panel-head' }, el('h2', { textContent: name }), el('button', { type: 'button', id: 'panel-done', className: 'icon gold', ariaLabel: 'Xong', onclick: () => store.set({ tool: back }) }, icon('check'))),
      ...view.panel.flat().filter(Boolean));
    panel.scrollTop = top;
  }

  function renderClock() {
    $('clock').replaceChildren(el('b', { textContent: formatTime(player.time) }), ` / ${formatTime(totalDuration(store.project))}`);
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
  player.addEventListener('faceless', () => toast('Chưa nạp được bộ giữ khuôn mặt. Mở mạng rồi mở lại app.', true));
  player.addEventListener('missing', ({ detail }) => toast(`Không tìm thấy tệp "${detail.name}" trên máy này.`, true));

  document.addEventListener('keydown', (e) => {
    if (home.visible || e.target.closest('input, select, textarea, dialog')) return;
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
    } else if (key === 'delete' && (store.itemId ?? (store.tab === 'edit' && store.selectedId))) {
      e.preventDefault();
      context.remove(store.itemId ?? store.selectedId);
    } else if (key === 'escape' && $('app').classList.contains('full')) {
      context.setFull(false);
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
  const home = new Home(context);
  for (const id of packs.ready.keys()) plug(id);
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

import { offBeatSegments } from './core/timeline/edit.js';
import { activeSegmentIndex, totalDuration } from './core/timeline/time.js';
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
import { openAuto } from './ui/auto.js';
import { openAbout } from './ui/about.js';
import { editTab } from './ui/tabs/edit.js';
import { vfxTab } from './ui/tabs/vfx.js';
import { audioTab } from './ui/tabs/audio.js';
import { exportTab } from './ui/tabs/export.js';

const TABS = {
  edit: ['Edit', editTab], vfx: ['VFX/Color', vfxTab], audio: ['Audio', audioTab], export: ['Export', exportTab],
};
const MIN_SPLASH_MS = 700;

async function openProject(schema) {
  const saved = migrateProject(await dbGet('projects', 'current').catch(() => null));
  if (saved && !validateProject(schema, saved).length) {
    // App bị tắt giữa lúc render thì trạng thái "rendering" không còn ai xử lý.
    for (const item of [...saved.segments, ...saved.transitions]) {
      if (item.cacheStatus === 'rendering') item.cacheStatus = 'dirty';
    }
    await removeUnusedFiles(new Set([...saved.media, ...saved.lut.items].map((m) => m.id)));
    return saved;
  }
  return (await fetch('schema/project.sample.json')).json();
}

async function start() {
  const began = performance.now();
  const schema = await (await fetch('schema/project.schema.json')).json();
  const mark = new Image();
  mark.src = 'assets/icons/mark-192.png';
  const [project] = await Promise.all([
    openProject(schema),
    loadOwner(),
    mark.decode(),
    document.fonts.load('600 20px "Be Vietnam Pro"', 'aầ').catch(() => null),
  ]);
  setWatermarkOn(!owner.ownerNoWatermark);
  setRendered(await listChunks());
  forgetLostChunks(project);
  refreshCacheStatus(project);
  const store = new Store(project);
  const player = new Player($('screen'), store);
  const templates = await (await fetch('assets/presets/templates.json')).json();
  const context = { store, player, schema, templates, mark };
  exportJob.addEventListener('settled', () => store.recheckCache());
  let loopStart = null;

  $('undo').append(icon('undo'));
  $('redo').append(icon('redo'));
  $('undo').onclick = () => store.undo();
  $('redo').onclick = () => store.redo();
  for (const mode of ['simple', 'pro']) {
    $(`mode-${mode}`).onclick = () => store.setSettings((s) => { s.uiMode = mode; });
  }
  $('tabs').append(...Object.entries(TABS).map(([id, [label]]) =>
    el('button', { type: 'button', role: 'tab', id: `tab-${id}`, onclick: () => store.set({ tab: id }) }, icon(id), label)));

  // Preview chỉ hiện watermark ở tab Export, nơi người dùng xem trước bản xuất.
  const syncWatermark = () => {
    player.watermark = store.tab === 'export' && !owner.ownerNoWatermark ? mark : null;
  };
  context.showAbout = () => openAbout(() => {
    setWatermarkOn(!owner.ownerNoWatermark);
    store.recheckCache();
  });
  context.showAuto = () => openAuto(context);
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
    setLoop(player.loop ? null : { ...store.selected.timeRange });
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
    const { uiMode } = p.settings;
    const ratio = p.settings.width / p.settings.height;
    $('screen').style.setProperty('--ratio', `${p.settings.width} / ${p.settings.height}`);
    $('screen').style.setProperty('--ratio-number', ratio);
    $('undo').disabled = !store.past.length;
    $('redo').disabled = !store.future.length;
    $('mode-simple').setAttribute('aria-pressed', uiMode === 'simple');
    $('mode-pro').setAttribute('aria-pressed', uiMode === 'pro');
    for (const id of Object.keys(TABS)) $(`tab-${id}`).setAttribute('aria-selected', store.tab === id);
    $('loop-a').setAttribute('aria-pressed', loopStart !== null || Boolean(player.loop));
    $('loop-b').setAttribute('aria-pressed', Boolean(player.loop));
    $('loop-toggle').setAttribute('aria-pressed', Boolean(player.loop));
    $('loop-toggle').textContent = player.loop ? 'Tắt lặp' : 'Lặp đoạn';
    const off = offBeatSegments(p);
    const sync = $('sync');
    sync.className = off.length ? 'off' : p.beatMarkers.length ? '' : 'none';
    sync.textContent = off.length
      ? `Lệch: ${off[0].name} ${formatOffset(off[0].offsetSec)}${off.length > 1 ? ` và ${off.length - 1} đoạn` : ''}`
      : p.beatMarkers.length ? 'Khớp nhịp' : 'Chưa có nhịp';
  }

  function renderPanel() {
    const [, build] = TABS[store.tab];
    $('panel').replaceChildren(...build(context).filter(Boolean));
  }

  function renderClock() {
    $('clock').textContent = `${formatTime(player.time)} / ${formatTime(totalDuration(store.project))}`;
  }

  function renderPlay() {
    $('play').replaceChildren(icon(player.playing ? 'pause' : 'play'));
    $('play').setAttribute('aria-label', player.playing ? 'Tạm dừng' : 'Phát');
  }

  const timeline = new Timeline($('timeline'), store, player);
  store.addEventListener('change', ({ detail }) => {
    if (detail === 'peek') {
      player.draw();
      return;
    }
    const had = player.watermark;
    syncWatermark();
    if (detail === 'project') player.refresh();
    else if (had !== player.watermark) player.draw();
    timeline.render();
    renderShell();
    renderPanel();
    renderClock();
  });
  player.addEventListener('time', renderClock);
  player.addEventListener('state', renderPlay);
  player.addEventListener('picture', () => {
    $('picture-note').hidden = player.picture === 'ready';
    $('picture-note').textContent = player.picture === 'stuck' ? 'Chưa lấy được hình. Bấm Phát để thử lại.' : 'Đang tải hình';
  });
  player.addEventListener('missing', ({ detail }) => toast(`Không tìm thấy tệp "${detail.name}" trên máy này.`, true));

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea')) return;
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

  store.selectedId = store.project.segments[activeSegmentIndex(store.project, 0)].id;
  renderShell();
  renderPanel();
  renderPlay();
  player.loadLuts();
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

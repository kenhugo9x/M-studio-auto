import { owner } from '../../app/owner.js';
import { setWatermark } from '../../core/timeline/edit.js';
import { migrateProject } from '../../core/project/migrate.js';
import { validateProject } from '../../core/project/validate.js';
import { runSelfTest } from '../../export/encoder-check.js';
import { totalDuration } from '../../core/timeline/time.js';
import { exportPanel } from '../export-panel.js';
import { filePicker } from '../media-pick.js';
import { credits } from '../about.js';
import { el, formatLength, toast } from '../dom.js';
import { describe } from '../report.js';
import { fact } from './edit.js';

const embedded = window.self !== window.top;
let probing;
let probedSize = '';
let installPrompt = null;
let lastTest = null;
let testing = false;

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

// Hỏi trực tiếp trình duyệt của máy đang dùng, vì khả năng mã hóa khác nhau theo từng điện thoại.
async function probe(settings, target) {
  const { width, height, fps, sampleRate } = settings;
  const ask = async (encoder, config) => {
    try {
      return (await globalThis[encoder].isConfigSupported(config)).supported === true;
    } catch {
      return false;
    }
  };
  const video = { codec: target.videoCodec, width, height, framerate: fps, bitrate: target.videoBitrate };
  const [h264, hardware, aac, storage] = await Promise.all([
    ask('VideoEncoder', video),
    ask('VideoEncoder', { ...video, hardwareAcceleration: 'prefer-hardware' }),
    ask('AudioEncoder', { codec: target.audioCodec, sampleRate, numberOfChannels: 2, bitrate: target.audioBitrate }),
    navigator.storage?.estimate?.().catch(() => null) ?? null,
  ]);
  let opfs = false;
  try {
    await navigator.storage.getDirectory();
    opfs = true;
  } catch {
    opfs = false;
  }
  const webgl2 = Boolean(document.createElement('canvas').getContext('webgl2'));
  return { h264, hardware, aac, opfs, webgl2, free: storage ? storage.quota - storage.usage : null };
}

const STYLES = { mark: 'Icon M', text: 'Chữ M-Studio Auto' };
const CORNERS = { topLeft: 'Trên trái', topRight: 'Trên phải', bottomLeft: 'Dưới trái', bottomRight: 'Dưới phải' };

function watermarkFields(store) {
  if (owner.ownerNoWatermark) return el('p', { textContent: 'Đang tắt cho chủ sở hữu trên máy này. Đổi lại trong màn hình giới thiệu.' });
  const now = store.project.export.watermark;
  const change = (values) => store.edit((p) => setWatermark(p, values), describe);
  const choice = (id, key, names) => {
    const node = el('select', { id }, Object.entries(names).map(([value, textContent]) => el('option', { value, textContent })));
    node.value = now[key];
    node.onchange = () => change({ [key]: node.value });
    return node;
  };
  const opacity = el('input', { id: 'wm-opacity', type: 'range', min: 0.25, max: 0.35, step: 0.01, value: now.opacity });
  opacity.onchange = () => change({ opacity: Number(opacity.value) });
  return el('div', {},
    el('div', { className: 'row' },
      el('label', {}, 'Kiểu', choice('wm-style', 'style', STYLES)),
      el('label', {}, 'Góc', choice('wm-corner', 'corner', CORNERS)),
      el('label', {}, `Độ rõ ${Math.round(now.opacity * 100)}%`, opacity)),
    el('p', { textContent: 'Khung hình phía trên hiện watermark đúng vị trí sẽ có trên video xuất.' }));
}

const minutes = (sec) => (sec < 90 ? `${Math.max(1, Math.round(sec))} giây` : `${Math.round(sec / 60)} phút`);

function testRows(p) {
  if (!lastTest) return [];
  const { ok, reason, codec, hardware, fps, audio } = lastTest;
  const rows = [fact('Mã hóa rồi đọc lại 60 khung', ok ? 'Đạt' : reason, ok ? 'yes' : 'no')];
  if (ok) {
    rows.push(
      fact('Tốc độ mã hóa', `${Math.round(fps)} khung/giây`),
      fact('Riêng phần mã hóa video 5 phút', `khoảng ${minutes((300 * p.settings.fps) / fps)}`),
      fact('Kiểu mã hóa', `${codec}, ${hardware ? 'chip của máy' : 'trình duyệt tự chọn'}`));
  }
  rows.push(fact('Mã hóa âm thanh AAC', audio ? 'Đạt' : 'Không được', audio ? 'yes' : 'no'));
  return rows;
}

function encoderTest(p, player) {
  const rows = el('ul', { className: 'facts' }, ...testRows(p));
  const button = el('button', { type: 'button', className: 'primary', textContent: testing ? 'Đang thử' : 'Thử mã hóa trên máy này', disabled: testing });
  button.onclick = async () => {
    player.pause();
    testing = true;
    button.disabled = true;
    button.textContent = 'Đang thử';
    lastTest = await runSelfTest(p.settings, p.export, player.canvas);
    testing = false;
    button.disabled = false;
    button.textContent = 'Thử lại';
    rows.replaceChildren(...testRows(p));
  };
  return [el('div', { className: 'row' }, button), rows];
}

export function exportTab(context) {
  const { store, player, schema, showAbout } = context;
  const p = store.project;
  const parts = [...p.segments, ...p.transitions];
  const dirty = parts.filter((s) => s.cacheStatus !== 'clean').length;
  const list = el('ul', { className: 'facts' }, fact('Đang kiểm tra', ''));
  const size = `${p.settings.width}x${p.settings.height}`;
  if (size !== probedSize) {
    probedSize = size;
    probing = probe(p.settings, p.export);
  }
  probing.then((r) => {
    const yes = (label, ok) => fact(label, ok ? 'Có' : 'Không', ok ? 'yes' : 'no');
    list.replaceChildren(
      yes(`Mã hóa H.264 ${p.settings.width}×${p.settings.height}`, r.h264),
      yes('Tăng tốc phần cứng', r.hardware),
      yes('Mã hóa AAC', r.aac),
      yes('WebGL2', r.webgl2),
      yes('Kho tệp OPFS', r.opfs),
      ...(r.free ? [fact('Trình duyệt cho dùng tối đa', `${(r.free / 1e9).toFixed(1)} GB`)] : []));
  });

  const saveFile = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
    el('a', { href: url, download: 'project.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const openFile = async ([file]) => {
    let project;
    try {
      project = migrateProject(JSON.parse(await file.text()));
    } catch {
      toast('Tệp này không phải JSON hợp lệ.', true);
      return;
    }
    const errors = validateProject(schema, project);
    if (errors.length) {
      toast(`Không mở được dự án. ${errors[0]}${errors.length > 1 ? ` và ${errors.length - 1} lỗi khác` : ''}.`, true);
      return;
    }
    store.load(project);
    player.seek(0);
    toast(`Đã mở ${project.name}.`);
  };

  return [
    ...exportPanel(context),
    el('h2', { textContent: 'Watermark' }),
    watermarkFields(store),
    el('h2', { textContent: 'Dự án' }),
    el('ul', { className: 'facts' },
      fact('Tên', p.name),
      fact('Độ dài', formatLength(totalDuration(p))),
      fact('Cần render', `${dirty}/${parts.length} phần`)),
    el('div', { className: 'row' },
      el('button', { type: 'button', textContent: 'Lưu project.json', disabled: embedded, onclick: saveFile }),
      filePicker('Mở project.json', 'application/json,.json', false, openFile),
      installPrompt && el('button', { type: 'button', className: 'primary', textContent: 'Cài lên máy', onclick: () => installPrompt.prompt() })),
    embedded && el('p', { textContent: 'Trang xem thử chặn tải tệp. Bản cài đặt lưu được project.json.' }),
    el('h2', { textContent: 'Máy này xuất video được không' }),
    list,
    ...encoderTest(p, player),
    el('p', { textContent: 'Phép thử mã hóa hai giây hình thật, chưa tính thời gian đọc clip và dựng hiệu ứng.' }),
    credits(),
    el('div', { className: 'row center' }, el('button', { type: 'button', textContent: 'Giới thiệu', onclick: showAbout })),
  ];
}

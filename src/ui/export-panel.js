// Khối "Xuất video" trong tab Export: nút xuất, tiến độ, và tệp vừa xuất.
import { owner } from '../app/owner.js';
import { exportJob } from '../export/job.js';
import { el, toast } from './dom.js';

const PHASES = { prepare: 'Đang chuẩn bị', video: 'Đang dựng hình', mux: 'Đang ghép tiếng và đóng gói' };
const embedded = window.self !== window.top;
let redraw = () => {};

exportJob.addEventListener('change', () => redraw());
exportJob.addEventListener('settled', () => {
  if (exportJob.state === 'done') toast('Đã xuất xong video.');
  else if (exportJob.state === 'failed') toast('Xuất video không thành công. Bấm mũi tên Export để xem lý do.', true);
});

const megabytes = (bytes) => `${(bytes / 1e6).toLocaleString('vi', { maximumFractionDigits: 1 })} MB`;
const spell = (sec) => (sec < 60 ? `${Math.max(1, Math.round(sec))} giây` : `${Math.floor(sec / 60)} phút ${Math.round(sec % 60)} giây`);

async function share(file) {
  try {
    await navigator.share({ files: [file], title: file.name });
  } catch (error) {
    if (error.name !== 'AbortError') toast('Máy không chia sẻ được tệp này. Bấm Lưu vào máy rồi gửi từ thư viện.', true);
  }
}

function running() {
  const { phase, done, total, leftSec } = exportJob.progress;
  const share = Math.min(1, done / total);
  const text = [PHASES[phase], phase === 'prepare' ? '' : ` ${Math.round(share * 100)}%`, leftSec ? `, còn khoảng ${spell(leftSec)}` : ''].join('');
  return [
    el('p', { className: 'export-status', textContent: exportJob.stopped ? 'Đang dừng' : text }),
    el('progress', { max: 1, value: share, ariaLabel: PHASES[phase] }),
    el('button', { type: 'button', textContent: 'Hủy', disabled: exportJob.stopped, onclick: () => { exportJob.cancel(); redraw(); } }),
    el('p', { textContent: 'Giữ app mở và đừng tắt màn hình. Bị ngắt giữa chừng thì lần xuất sau dùng lại các đoạn đã xong.' }),
  ];
}

function finished() {
  const { file, url, sec, reused, total, audioCodec } = exportJob.result;
  const canShare = navigator.canShare?.({ files: [file] }) === true;
  return [
    el('p', { className: 'export-status', textContent: `Đã xuất ${file.name}` }),
    el('p', { textContent: `${megabytes(file.size)}, mất ${spell(sec)}.${reused ? ` Dùng lại ${reused}/${total} phần đã render.` : ''}` }),
    audioCodec === 'opus' && el('p', { className: 'warn', textContent: 'Trình duyệt này không mã hóa được AAC nên tiếng dùng Opus. Một số ứng dụng có thể không phát được tiếng.' }),
    el('div', { className: 'row' },
      el('a', { className: 'button primary', href: url, download: file.name, textContent: 'Lưu vào máy' }),
      canShare && el('button', { type: 'button', textContent: 'Chia sẻ', onclick: () => share(file) })),
    el('video', { src: url, controls: true, playsInline: true, preload: 'metadata' }),
  ].filter(Boolean);
}

export function startExport({ store, player, mark, otherProjects }) {
  player.pause();
  exportJob.start(store.project, owner.ownerNoWatermark ? null : mark, otherProjects());
}

export function exportPanel(context) {
  const { store } = context;
  const box = el('div', { id: 'export-box' });
  const begin = () => startExport(context);
  const startButton = (label) => el('button', { type: 'button', className: exportJob.state === 'done' ? '' : 'primary', textContent: label, disabled: embedded || !store.project.segments.length, onclick: begin });
  let shown = null;
  redraw = () => {
    const { state } = exportJob;
    // Giữ nguyên trình phát của tệp vừa xuất, không dựng lại khi không có gì đổi.
    if (state === 'done' && shown === exportJob.result) return;
    shown = exportJob.result;
    const content = {
      idle: () => [startButton('Export')],
      running,
      done: () => [...finished(), startButton('Xuất lại')],
      cancelled: () => [el('p', { textContent: 'Đã hủy. Các đoạn đã xong được giữ lại cho lần sau.' }), startButton('Export')],
      failed: () => [el('p', { className: 'warn', role: 'alert', textContent: exportJob.message }), startButton('Xuất lại')],
    }[state]();
    box.replaceChildren(...content);
  };
  redraw();
  const { width, height, fps } = store.project.settings;
  return [
    el('p', { textContent: `MP4 H.264, ${width}×${height}, ${fps} khung/giây, ${owner.ownerNoWatermark ? 'không có watermark' : 'có watermark'}.` }),
    embedded && el('p', { textContent: 'Trang xem thử không xuất được video. Mở app trong tab riêng.' }),
    box,
  ];
}

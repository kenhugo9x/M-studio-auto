// Khung hình gốc của đoạn hoặc lớp đang chọn: kéo khung cắt, hoặc chấm lấy màu nền.
import { patchItem } from '../../core/timeline/layer-tools.js';
import { mediaOf, round } from '../../core/timeline/time.js';
import { el, toast } from '../dom.js';
import { button, choices, row } from '../fields.js';
import { warnings } from '../report.js';
import { openSheet } from '../sheet.js';

const MAX_SIDE = 640;
const MIN_CROP = 0.05;
const RATIOS = [['free', 'Tự do'], ['frame', 'Theo dự án'], ['9:16', '9:16'], ['16:9', '16:9'], ['1:1', '1:1'], ['4:5', '4:5']];

function sourceCanvas(player, item) {
  const p = player.project;
  const media = mediaOf(p, item.source?.mediaId ?? item.mediaId);
  const frame = player.frameOf(media, item);
  if (!frame) {
    toast('Đưa đầu phát tới chỗ đang thấy hình này rồi thử lại.', true);
    return null;
  }
  const width = frame.videoWidth || frame.naturalWidth || frame.width;
  const height = frame.videoHeight || frame.naturalHeight || frame.height;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = el('canvas', { width: Math.round(width * scale), height: Math.round(height * scale) });
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(frame, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function openCrop({ store, player }, item) {
  player.pause();
  const canvas = sourceCanvas(player, item);
  if (!canvas) return;
  const { settings } = store.project;
  let crop = { ...item.picture.crop };
  let ratio = 'free';
  const box = el('div', { className: 'crop-box' }, ['nw', 'ne', 'sw', 'se'].map((c) => el('i', { className: c })));
  const stage = el('div', { className: 'crop-stage' }, canvas, box);
  // Tỉ lệ rộng trên cao của khung cắt, tính theo tọa độ 0..1 của hình gốc.
  const wanted = () => {
    if (ratio === 'free') return null;
    let [a, b] = ratio === 'frame' ? [settings.width, settings.height] : ratio.split(':').map(Number);
    if (item.picture.rotate % 180) [a, b] = [b, a];
    return ((a / b) * canvas.height) / canvas.width;
  };
  const paint = () => Object.assign(box.style, {
    left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%`,
  });
  const tools = el('div');
  const drawTools = () => tools.replaceChildren(choices('Tỉ lệ cắt', RATIOS, ratio, (value) => {
    ratio = value;
    const k = wanted();
    if (k) {
      const width = Math.min(1, k);
      const height = width / k;
      crop = { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
      paint();
    }
    drawTools();
  }));
  stage.onpointerdown = (e) => {
    e.preventDefault();
    const area = canvas.getBoundingClientRect();
    const corner = e.target.tagName === 'I' ? e.target.className : null;
    if (!corner && e.target !== box) return;
    stage.setPointerCapture(e.pointerId);
    const from = { ...crop };
    stage.onpointermove = (m) => {
      const dx = (m.clientX - e.clientX) / area.width;
      const dy = (m.clientY - e.clientY) / area.height;
      if (!corner) {
        crop = { ...from, x: clamp(from.x + dx, 0, 1 - from.width), y: clamp(from.y + dy, 0, 1 - from.height) };
      } else {
        const west = corner.includes('w');
        const north = corner.includes('n');
        const right = from.x + from.width;
        const bottom = from.y + from.height;
        let width = clamp(west ? from.width - dx : from.width + dx, MIN_CROP, west ? right : 1 - from.x);
        let height = clamp(north ? from.height - dy : from.height + dy, MIN_CROP, north ? bottom : 1 - from.y);
        const k = wanted();
        if (k) {
          const maxHeight = north ? bottom : 1 - from.y;
          width = Math.min(width, maxHeight * k);
          height = width / k;
        }
        crop = { x: west ? right - width : from.x, y: north ? bottom - height : from.y, width, height };
      }
      paint();
    };
    stage.onpointerup = stage.onpointercancel = () => { stage.onpointermove = null; };
  };
  const save = (value) => {
    const clean = Object.fromEntries(Object.entries(value).map(([key, v]) => [key, clamp(round(v), 0, 1)]));
    store.edit((p) => patchItem(p, item.id, { picture: { crop: clean } }), warnings);
    dialog.close();
  };
  paint();
  drawTools();
  const dialog = openSheet('Cắt khung hình', [
    stage, tools,
    row(button('Bỏ cắt', () => save({ x: 0, y: 0, width: 1, height: 1 })), button('Áp dụng', () => save(crop), { className: 'primary' })),
  ], { id: 'crop-sheet' });
}

export function openColorPick({ player }, item, onColor) {
  player.pause();
  const canvas = sourceCanvas(player, item);
  if (!canvas) return;
  const dialog = openSheet('Chấm vào màu nền cần tách', el('div', { className: 'crop-stage' }, canvas), { id: 'pick-sheet' });
  canvas.onclick = (e) => {
    const area = canvas.getBoundingClientRect();
    const x = clamp(Math.round(((e.clientX - area.left) / area.width) * canvas.width) - 2, 0, canvas.width - 5);
    const y = clamp(Math.round(((e.clientY - area.top) / area.height) * canvas.height) - 2, 0, canvas.height - 5);
    const { data } = canvas.getContext('2d').getImageData(x, y, 5, 5);
    const mean = [0, 1, 2].map((c) => {
      let sum = 0;
      for (let i = c; i < data.length; i += 4) sum += data[i];
      return Math.round(sum / 25);
    });
    onColor(`#${mean.map((v) => v.toString(16).padStart(2, '0')).join('')}`);
    dialog.close();
  };
}

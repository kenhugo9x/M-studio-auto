// Mẫu văn bản, nhãn dán và vẽ tay.
import { addStyledText, CAPTION_STYLES, restyleText, sampleLayer, TEXT_STYLES } from '../../core/text/styles.js';
import { addArt } from '../../core/timeline/cover.js';
import { totalDuration } from '../../core/timeline/time.js';
import { canvasMedia } from '../../media/pictures.js';
import { Compositor } from '../../render/compositor.js';
import { drawEmoji, drawSticker, EMOJI, STICKERS } from '../../render/stickers.js';
import { el, icon, toast } from '../dom.js';
import { button, choices, percent, row } from '../fields.js';
import { openSheet } from '../sheet.js';

const STICKER_SCALE = 0.4;
const needClips = (store) => {
  if (totalDuration(store.project)) return true;
  toast('Hãy thêm video hoặc ảnh trước.', true);
  return false;
};

// Đưa đầu phát qua phần chữ đang hiện dần, để thấy ngay lớp chữ vừa thêm.
export function showText(store, player) {
  const { timeRange, enter, exit } = store.item.item;
  const shown = timeRange.startSec + enter.durationSec + 0.05;
  if (player.time >= timeRange.startSec && player.time < shown && shown < timeRange.endSec - exit.durationSec) player.seek(shown);
}

// Thẻ mẫu chữ vẽ bằng chính bộ dựng hình, nên trông đúng như khi gắn vào video.
export function styleCards(store, presets, onPick) {
  const painter = new Compositor(() => null);
  return el('div', { className: 'cards two styles' }, presets.map((preset) => {
    const canvas = el('canvas', { width: 480, height: 230 });
    const layer = sampleLayer(store.project, preset);
    const paint = () => {
      const pen = canvas.getContext('2d');
      pen.clearRect(0, 0, canvas.width, canvas.height);
      const room = 0.86 / Math.max(1, (preset.sample.length * layer.style.sizePx * 0.6) / 1000);
      layer.transform.scale = Math.min(1.5, room * 1.3);
      painter.drawText(pen, { settings: { width: 1080 }, easing: store.project.easing }, { ...layer, loop: { preset: 'none' } }, 5, 5, { x: 0.5, y: 0.5, scale: layer.transform.scale, rotation: 0, opacity: 1 });
    };
    document.fonts.load(`600 20px "${layer.style.fontFamily}"`, 'aầ').then(paint, paint);
    return el('div', { className: 'card', id: `style-${preset.id}` }, el('button', { type: 'button', className: 'card-main', onclick: () => onPick(preset) }, el('span', { className: 'frame' }, canvas), el('span', { textContent: preset.name })));
  }));
}

export function openTextStyles({ store, player }) {
  if (!needClips(store)) return;
  player.pause();
  const item = store.item?.kind === 'textAnimations' ? store.item.item : null;
  let change = Boolean(item);
  const body = el('div');
  const pick = (preset) => {
    dialog.close();
    const done = change ? store.edit((p) => restyleText(p, item.id, preset), () => `Đã đổi sang mẫu ${preset.name}, giữ nguyên lời.`)
      : store.edit((p) => addStyledText(p, player.time, preset), () => 'Đã thêm chữ mẫu. Gõ nội dung của bạn vào ô bên dưới.');
    if (!done) return;
    showText(store, player);
    store.set({ tab: 'text', tool: change ? null : 'content' });
  };
  const render = () => body.replaceChildren(
    ...(item ? [choices('Dùng mẫu để', [[true, 'Đổi chữ đang chọn'], [false, 'Thêm chữ mới']], change, (value) => { change = value; render(); })] : []),
    styleCards(store, item?.kind === 'subtitle' ? [...CAPTION_STYLES, ...TEXT_STYLES] : TEXT_STYLES, pick));
  const dialog = openSheet('Mẫu văn bản', body, { id: 'style-sheet' });
  render();
}

export function openStickers({ store, player }) {
  if (!needClips(store)) return;
  player.pause();
  const at = player.time;
  const use = async (canvas, name) => {
    dialog.close();
    try {
      const media = await canvasMedia(canvas, name, { art: 'sticker' });
      if (store.edit((p) => addArt(p, media, at, STICKER_SCALE), () => 'Đã thêm nhãn dán. Kéo trên Preview để đặt chỗ, chụm hai ngón để đổi cỡ.')) store.set({ tab: 'layer', tool: null });
    } catch (error) {
      toast(error.message, true);
    }
  };
  const dialog = openSheet('Nhãn dán', [
    el('div', { className: 'stickers' }, STICKERS.map((sticker) => el('button', { type: 'button', id: `sticker-${sticker.id}`, ariaLabel: sticker.name, onclick: () => use(drawSticker(sticker), sticker.name) },
      drawSticker(sticker, el('canvas', { width: 160, height: 160 }))))),
    el('h3', { textContent: 'Biểu tượng cảm xúc' }),
    el('div', { className: 'stickers emoji' }, EMOJI.map((text) => el('button', { type: 'button', ariaLabel: `Biểu tượng ${text}`, onclick: () => use(drawEmoji(text), `Biểu tượng ${text}`) }, text))),
  ], { id: 'sticker-sheet' });
}

const PENS = [['pen', 'Bút'], ['marker', 'Dạ quang'], ['neon', 'Neon'], ['eraser', 'Tẩy']];
const COLORS = ['#F5C542', '#FFFFFF', '#FF3B4E', '#FF7A1A', '#2FB45A', '#3E7BFA', '#B45BFF', '#0B0B0D'];

function drawStroke(c, { pen, color, width, points }) {
  const short = Math.min(c.canvas.width, c.canvas.height);
  const at = ([x, y]) => [x * c.canvas.width, y * c.canvas.height];
  c.save();
  Object.assign(c, { lineCap: 'round', lineJoin: 'round', strokeStyle: color, lineWidth: width * short, globalCompositeOperation: pen === 'eraser' ? 'destination-out' : 'source-over' });
  if (pen === 'marker') { c.globalAlpha = 0.45; c.lineWidth *= 2.4; c.lineCap = 'butt'; }
  if (pen === 'eraser') c.lineWidth *= 2;
  const line = () => {
    c.beginPath();
    c.moveTo(...at(points[0]));
    if (points.length === 1) c.lineTo(...at([points[0][0] + 1e-4, points[0][1]]));
    // Đi qua trung điểm để nét cong mượt dù ngón tay lướt nhanh.
    for (let i = 1; i < points.length; i += 1) {
      const [a, b] = [at(points[i - 1]), at(points[i])];
      c.quadraticCurveTo(...a, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    }
    if (points.length > 1) c.lineTo(...at(points.at(-1)));
    c.stroke();
  };
  if (pen === 'neon') {
    c.shadowColor = color;
    c.shadowBlur = width * short * 2.6;
    line();
    c.shadowBlur = width * short * 1.2;
    line();
    c.shadowBlur = 0;
    c.strokeStyle = '#FFFFFF';
    c.lineWidth *= 0.45;
  }
  line();
  c.restore();
}

export function openDraw({ store, player }) {
  if (!needClips(store)) return;
  player.pause();
  const at = player.time;
  const { width, height } = store.project.settings;
  const still = el('canvas', { width: player.canvas.width, height: player.canvas.height });
  player.draw();
  still.getContext('2d').drawImage(player.canvas, 0, 0);
  const canvas = el('canvas', { id: 'draw-canvas', width: still.width, height: still.height, ariaLabel: 'Vùng vẽ' });
  const strokes = [];
  let [pen, color, size, live] = ['pen', COLORS[0], 0.014, null];
  const paint = (target = canvas) => {
    const c = target.getContext('2d');
    c.clearRect(0, 0, target.width, target.height);
    for (const s of live ? [...strokes, live] : strokes) drawStroke(c, s);
  };
  const point = (e) => {
    const box = canvas.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height];
  };
  canvas.onpointerdown = (e) => {
    if (live) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    live = { pen, color, width: size, points: [point(e)], id: e.pointerId };
    paint();
  };
  canvas.onpointermove = (e) => {
    if (live?.id !== e.pointerId) return;
    live.points.push(...(e.getCoalescedEvents?.() ?? []).map(point), point(e));
    paint();
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    if (live?.id !== e.pointerId) return;
    strokes.push(live);
    live = null;
    paint();
    render();
  };
  const finish = async () => {
    const k = 1080 / Math.min(width, height);
    const full = el('canvas', { width: Math.round(width * k), height: Math.round(height * k) });
    paint(full);
    dialog.close();
    try {
      const media = await canvasMedia(full, 'Nét vẽ', { art: 'drawing' });
      if (store.edit((p) => addArt(p, media, at, 1), () => 'Đã thêm nét vẽ thành một lớp phủ.')) store.set({ tab: 'layer', tool: null });
    } catch (error) {
      toast(error.message, true);
    }
  };
  const tools = el('div');
  const render = () => {
    const wide = el('input', { id: 'draw-size', type: 'range', min: 0.004, max: 0.05, step: 0.001, value: size });
    const label = el('span', { textContent: `Cỡ nét ${percent(size * 20)}` });
    wide.oninput = () => { size = Number(wide.value); label.textContent = `Cỡ nét ${percent(size * 20)}`; };
    tools.replaceChildren(
      choices('Loại bút', PENS, pen, (value) => { pen = value; render(); }),
      el('div', { className: 'swatches', role: 'group', ariaLabel: 'Màu' }, COLORS.map((value) => {
        const node = el('button', { type: 'button', ariaLabel: `Màu ${value}`, style: { background: value }, onclick: () => { color = value; if (pen === 'eraser') pen = 'pen'; render(); } });
        node.setAttribute('aria-pressed', value === color);
        return node;
      }), el('input', { type: 'color', ariaLabel: 'Màu khác', value: color, oninput: (e) => { color = e.target.value; } })),
      row(el('label', {}, label, wide)),
      row(el('button', { type: 'button', id: 'draw-undo', disabled: !strokes.length, onclick: () => { strokes.pop(); paint(); render(); } }, icon('undo'), 'Bỏ nét cuối'),
        button('Xóa hết', () => { strokes.length = 0; paint(); render(); }, { id: 'draw-clear', className: 'danger', disabled: !strokes.length }),
        button('Xong', finish, { id: 'draw-done', className: 'primary', disabled: !strokes.some((s) => s.pen !== 'eraser') })));
  };
  const dialog = openSheet('Vẽ lên video', [el('div', { className: 'draw-stage' }, still, canvas), tools], { id: 'draw-sheet' });
  // Chạm lệch ra ngoài lúc đang vẽ không được làm mất nét.
  dialog.addEventListener('click', (e) => { if (e.target === dialog && strokes.length) e.stopImmediatePropagation(); }, true);
  render();
}

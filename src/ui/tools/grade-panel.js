// Đồ thị sáng tối và HSL theo dải màu.
import { CURVE_STEPS, CURVE_X, curveTable, FLAT_CURVE, HSL_BANDS } from '../../core/color/grade.js';
import { setGrade } from '../../core/timeline/grade-tools.js';
import { el } from '../dom.js';
import { button, row, signed, slider } from '../fields.js';
import { warnings } from '../report.js';

const W = 320;
const H = 190;
const PAD = 14;
const NAMES = ['Đen', 'Tối', 'Giữa', 'Sáng', 'Trắng'];
let band = 'red';
// Mục nào đang mở, để kéo thanh trượt xong không bị gập lại.
const opened = new Set();

const fold = (key, title, on, content) => el('details', { className: 'fold', open: opened.has(key), ontoggle: (e) => { if (e.target.open) opened.add(key); else opened.delete(key); } },
  el('summary', {}, el('span', { textContent: title }), on && el('b', { textContent: 'Đang dùng' })), content);

function curveEditor(store, item) {
  const canvas = el('canvas', { id: 'curve', width: W * 2, height: H * 2, tabIndex: 0, ariaLabel: 'Đồ thị sáng tối. Kéo các chấm lên xuống.' });
  const points = [...(item.picture.grade?.curve ?? FLAT_CURVE)];
  const at = (i) => [PAD + CURVE_X[i] * (W - PAD * 2), H - PAD - points[i] * (H - PAD * 2)];
  let held = null;
  let last = 2;
  const paint = () => {
    const c = canvas.getContext('2d');
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, W, H);
    c.strokeStyle = '#FFFFFF1F';
    c.lineWidth = 1;
    c.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const [x, y] = [PAD + (i / 4) * (W - PAD * 2), PAD + (i / 4) * (H - PAD * 2)];
      c.moveTo(x, PAD); c.lineTo(x, H - PAD); c.moveTo(PAD, y); c.lineTo(W - PAD, y);
    }
    c.stroke();
    c.strokeStyle = '#F5C542';
    c.lineWidth = 2.5;
    c.beginPath();
    curveTable(points).forEach((v, i) => c.lineTo(PAD + (i / CURVE_STEPS) * (W - PAD * 2), H - PAD - v * (H - PAD * 2)));
    c.stroke();
    points.forEach((_, i) => { c.beginPath(); c.arc(...at(i), i === held ? 9 : 7, 0, Math.PI * 2); c.fillStyle = i === held ? '#FFFFFF' : '#F5C542'; c.fill(); });
  };
  const place = (e) => {
    const box = canvas.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H];
  };
  const move = (i, value) => { points[i] = Math.round(Math.max(0, Math.min(1, value)) * 100) / 100; };
  const commit = () => store.edit((p) => setGrade(p, item.id, { curve: [...points] }), warnings);
  canvas.onpointerdown = (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const [x] = place(e);
    held = CURVE_X.reduce((best, _, i) => (Math.abs(at(i)[0] - x) < Math.abs(at(best)[0] - x) ? i : best), 0);
    last = held;
    paint();
  };
  canvas.onpointermove = (e) => {
    if (held === null) return;
    move(held, (H - PAD - place(e)[1]) / (H - PAD * 2));
    paint();
    store.peek((p) => setGrade(p, item.id, { curve: [...points] }));
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    if (held === null) return;
    held = null;
    commit();
  };
  // Bàn phím: trái phải để đổi chấm, lên xuống để đổi giá trị.
  canvas.onkeydown = (e) => {
    const step = { ArrowUp: 0.02, ArrowDown: -0.02 }[e.key];
    const next = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step && !next) return;
    e.preventDefault();
    e.stopPropagation();
    if (next) last = Math.max(0, Math.min(4, last + next));
    else { move(last, points[last] + step); store.peek((p) => setGrade(p, item.id, { curve: [...points] })); }
    canvas.ariaLabel = `Đồ thị sáng tối, chấm ${NAMES[last]}`;
    held = last;
    paint();
    held = null;
  };
  canvas.onblur = () => { if (points.some((v, i) => v !== (item.picture.grade?.curve ?? FLAT_CURVE)[i])) commit(); };
  paint();
  return el('div', { className: 'curve' }, canvas, el('div', { className: 'curve-names' }, NAMES.map((name) => el('span', { textContent: name }))),
    row(button('Duỗi thẳng', () => store.edit((p) => setGrade(p, item.id, { curve: null }), warnings), { id: 'curve-reset', disabled: !item.picture.grade?.curve })));
}

function hslEditor(store, item, redraw) {
  const values = item.picture.grade?.hsl?.[band] ?? [0, 0, 0];
  const set = (i) => (p, v) => setGrade(p, item.id, { hsl: { [band]: values.map((old, k) => (k === i ? v : old)) } });
  return el('div', {},
    el('div', { className: 'swatches', role: 'group', ariaLabel: 'Dải màu' }, HSL_BANDS.map(([id, name, tone]) => {
      const node = el('button', { type: 'button', id: `band-${id}`, ariaLabel: name, title: name, style: { background: tone }, className: item.picture.grade?.hsl?.[id] ? 'used' : '', onclick: () => { band = id; redraw(); } });
      node.setAttribute('aria-pressed', id === band);
      return node;
    })),
    row(['Xoay màu', 'Bão hòa', 'Độ sáng'].map((label, i) => slider(store, { id: `hsl-${i}`, label, value: values[i], min: -1, show: signed }, set(i)))));
}

export const gradeFields = (store, item) => [
  fold('curve', 'Đồ thị', item.picture.grade?.curve, curveEditor(store, item)),
  fold('hsl', 'HSL theo màu', item.picture.grade?.hsl, hslEditor(store, item, () => store.set({}))),
];

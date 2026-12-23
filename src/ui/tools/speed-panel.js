// Tốc độ đều và speed ramp với đường cong kéo được.
import { setSpeed, setSpeedCurve } from '../../core/timeline/clip-tools.js';
import { pace } from '../../core/timeline/source.js';
import { averageSpeed, curveAt, RAMPS, SPEED_MAX, SPEED_MIN } from '../../core/timeline/speed.js';
import { duration, mediaOf } from '../../core/timeline/time.js';
import { el, formatLength } from '../dom.js';
import { button, choices, row, slider } from '../fields.js';
import { warnings } from '../report.js';

const PRESETS = [0.2, 0.5, 1, 1.5, 2, 4, 10];
const W = 600;
const H = 180;
const PAD = 16;
const times = (v) => `${Number(v.toFixed(2)).toLocaleString('vi-VN')}x`;
const span = Math.log(SPEED_MAX / SPEED_MIN);
const toY = (speed) => PAD + (1 - Math.log(speed / SPEED_MIN) / span) * (H - PAD * 2);
const toSpeed = (y) => Math.min(SPEED_MAX, Math.max(SPEED_MIN, SPEED_MIN * Math.exp((1 - (y - PAD) / (H - PAD * 2)) * span)));
const toX = (x) => PAD + x * (W - PAD * 2);

function curveEditor({ store, player }, seg) {
  let points = seg.source.speedCurve.map((point) => [...point]);
  const canvas = el('canvas', { id: 'ramp', width: W, height: H, ariaLabel: 'Đường tốc độ, kéo các điểm để đổi' });
  const ctx = canvas.getContext('2d');
  const paint = () => {
    ctx.clearRect(0, 0, W, H);
    ctx.font = '18px "Be Vietnam Pro", sans-serif';
    for (const speed of [0.2, 1, 10]) {
      ctx.strokeStyle = speed === 1 ? '#D49B2680' : '#33323A';
      ctx.beginPath();
      ctx.moveTo(PAD, toY(speed));
      ctx.lineTo(W - PAD, toY(speed));
      ctx.stroke();
      ctx.fillStyle = '#A9A9B4';
      ctx.fillText(times(speed), PAD, toY(speed) + (speed === 10 ? 20 : -5));
    }
    ctx.strokeStyle = '#F5C542';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= 200; i += 1) ctx.lineTo(toX(i / 200), toY(Math.max(SPEED_MIN, curveAt(points, i / 200))));
    ctx.stroke();
    ctx.lineWidth = 1;
    for (const [x, y] of points) {
      ctx.fillStyle = '#F5C542';
      ctx.beginPath();
      ctx.arc(toX(x), toY(y), 11, 0, 7);
      ctx.fill();
    }
  };
  canvas.onpointerdown = (e) => {
    e.preventDefault();
    const area = canvas.getBoundingClientRect();
    const place = (m) => [((m.clientX - area.left) / area.width) * W, ((m.clientY - area.top) / area.height) * H];
    const [px, py] = place(e);
    const gap = (point) => Math.hypot(toX(point[0]) - px, toY(point[1]) - py);
    const target = points.reduce((best, point) => (gap(point) < gap(best) ? point : best));
    if (gap(target) > 60) return;
    canvas.setPointerCapture(e.pointerId);
    const index = points.indexOf(target);
    const [low, high] = [points[index - 1]?.[0] ?? 0, points[index + 1]?.[0] ?? 1];
    const fixed = index === 0 || index === points.length - 1;
    canvas.onpointermove = (m) => {
      const [x, y] = place(m);
      if (!fixed) target[0] = Math.min(high - 0.01, Math.max(low + 0.01, (x - PAD) / (W - PAD * 2)));
      target[1] = toSpeed(y);
      paint();
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
      save();
    };
  };
  const save = () => store.edit((p) => setSpeedCurve(p, seg.id, points), warnings);
  const x = Math.min(0.99, Math.max(0.01, (player.time - seg.timeRange.startSec) / pace(seg).length));
  const close = points.slice(1, -1).find((point) => Math.abs(point[0] - x) < 0.04);
  paint();
  return el('div', {}, canvas, row(
    button('Thêm điểm tại đầu phát', () => { points = [...points, [x, curveAt(points, x)]].sort((a, b) => a[0] - b[0]); save(); }, { disabled: Boolean(close) || points.length >= 24 }),
    button('Xóa điểm tại đầu phát', () => { points = points.filter((point) => point !== close); save(); }, { disabled: !close }),
    button('Bỏ ramp', () => store.edit((p) => setSpeed(p, seg.id, 1), warnings), { className: 'danger' })));
}

export function speedPanel(context, seg) {
  const { store } = context;
  const p = store.project;
  if (mediaOf(p, seg.source.mediaId).kind !== 'video' || seg.source.freeze) return [el('p', { textContent: 'Ảnh và đoạn đứng hình không có tốc độ. Hãy đổi độ dài của đoạn.' })];
  const { speed, speedCurve } = seg.source;
  const ramp = Object.entries(RAMPS).find(([, { points }]) => JSON.stringify(points) === JSON.stringify(speedCurve))?.[0];
  return [
    choices('Tốc độ có sẵn', PRESETS.map((v) => [v, times(v)]), speedCurve ? null : speed, (v) => store.edit((project) => setSpeed(project, seg.id, v), warnings)),
    row(slider(store, {
      id: 'speed', label: 'Tốc độ', value: speed, min: Math.log(SPEED_MIN), max: Math.log(SPEED_MAX), show: times,
      read: (v) => Math.round(Math.exp(v) * 100) / 100, write: Math.log,
    }, (project, v) => setSpeed(project, seg.id, v))),
    el('h3', { textContent: 'Speed ramp' }),
    choices('Speed ramp có sẵn', Object.entries(RAMPS).map(([key, { name }]) => [key, name]), ramp, (key) => store.edit((project) => setSpeedCurve(project, seg.id, RAMPS[key].points), warnings)),
    speedCurve && curveEditor(context, seg),
    el('p', { textContent: `Đoạn dài ${formatLength(duration(seg))}, trung bình ${times(speedCurve ? averageSpeed(speedCurve) : speed)}. ${p.mode === 'auto' ? 'Ô nhịp giữ nguyên, app lấy nhiều hoặc ít video gốc hơn.' : 'Các đoạn sau dời theo.'} Dưới 0,5x hoặc trên 4x thì tiếng của clip tự tắt.` }),
  ];
}

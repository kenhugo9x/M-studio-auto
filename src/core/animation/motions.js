// Hoạt ảnh vào, ra và lặp cho clip, lớp phủ và chữ. Kết quả chỉ phụ thuộc vào thời điểm nên Preview và MP4 giống nhau.
export const PHASES = {
  fade: 'Hiện dần', slideUp: 'Trượt lên', slideDown: 'Trượt xuống', slideLeft: 'Từ phải vào', slideRight: 'Từ trái vào',
  zoomIn: 'Phóng tới', zoomOut: 'Thu lại', pop: 'Bật nảy', spin: 'Xoay vào', swing: 'Lắc lư', drop: 'Rơi nảy',
};
export const EXITS = {
  fade: 'Mờ dần', slideUp: 'Trượt lên', slideDown: 'Trượt xuống', slideLeft: 'Sang trái', slideRight: 'Sang phải',
  zoomIn: 'Thu nhỏ', zoomOut: 'Phóng to', pop: 'Thu nảy', spin: 'Xoay ra', swing: 'Lắc lư', drop: 'Rơi xuống',
};
export const LOOPS = {
  pulse: 'Nhịp đập', float: 'Bồng bềnh', shake: 'Rung', swing: 'Đung đưa', spin: 'Xoay tròn', blink: 'Nhấp nháy', drift: 'Trôi ngang', breathe: 'Phóng chậm',
};
export const LOOP_SEC = { pulse: 0.8, float: 2.4, shake: 0.5, swing: 1.6, spin: 4, blink: 0.8, drift: 4, breathe: 6 };
// Mỗi vòng lặp dài mấy nhịp khi bám beat.
const LOOP_BEATS = { pulse: 1, float: 4, shake: 1, swing: 2, spin: 4, blink: 1, drift: 8, breathe: 4 };
// Các kiểu chỉ có ở chữ, compositor tự vẽ.
export const TEXT_PHASES = { fade: 'Hiện dần', slideUp: 'Trượt lên', pop: 'Bật ra', bounce: 'Nảy', typewriter: 'Gõ chữ', scatter: 'Vỡ bay', text_pop_typewriter: 'Bật nảy, gõ phím' };

export const noLoop = () => ({ preset: 'none', periodSec: 1 });
export const noMotion = () => ({ enter: { preset: 'none', durationSec: 0 }, exit: { preset: 'none', durationSec: 0 }, loop: noLoop() });
export const isStill = ({ enter, exit, loop }) => enter.preset === 'none' && exit.preset === 'none' && loop.preset === 'none';

const TAU = Math.PI * 2;
const outCubic = (k) => 1 - (1 - k) ** 3;
const outBack = (k) => 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;
const outBounce = (k) => {
  if (k < 1 / 2.75) return 7.5625 * k * k;
  if (k < 2 / 2.75) return 7.5625 * (k - 1.5 / 2.75) ** 2 + 0.75;
  if (k < 2.5 / 2.75) return 7.5625 * (k - 2.25 / 2.75) ** 2 + 0.9375;
  return 7.5625 * (k - 2.625 / 2.75) ** 2 + 0.984375;
};

const still = () => ({ x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 });

// `k` chạy từ 0 (chưa hiện) tới 1 (đã vào chỗ). x, y tính theo phần của khung hình.
export function phaseAt(preset, k) {
  const m = still();
  const e = outCubic(k);
  const seen = Math.min(1, k * 2.5);
  switch (preset) {
    case 'fade': m.opacity = k; break;
    case 'slideUp': m.y = 1 - e; m.opacity = seen; break;
    case 'slideDown': m.y = e - 1; m.opacity = seen; break;
    case 'slideLeft': m.x = 1 - e; m.opacity = seen; break;
    case 'slideRight': m.x = e - 1; m.opacity = seen; break;
    case 'zoomIn': m.scale = 0.3 + 0.7 * e; m.opacity = seen; break;
    case 'zoomOut': m.scale = 1.9 - 0.9 * e; m.opacity = seen; break;
    case 'pop': m.scale = Math.max(0.01, outBack(k)); m.opacity = seen; break;
    case 'spin': m.rotation = -180 * (1 - e); m.scale = 0.2 + 0.8 * e; m.opacity = seen; break;
    case 'swing': m.rotation = 22 * Math.cos(k * TAU * 1.75) * (1 - k); m.opacity = seen; break;
    case 'drop': m.y = outBounce(k) - 1; m.opacity = seen; break;
    default:
  }
  return m;
}

// Lúc biến mất đi tiếp theo đúng hướng trong tên gọi thay vì quay ngược lại chỗ cũ.
export function exitAt(preset, k) {
  const m = phaseAt(preset, k);
  return { ...m, x: -m.x, y: -m.y };
}

// `clock`: số nhịp đã trôi qua trên timeline, null khi dự án không có mốc beat.
export function loopAt({ preset, periodSec, onBeat }, since, clock = null) {
  const m = still();
  const k = onBeat && clock !== null ? clock / LOOP_BEATS[preset] : since / Math.max(0.1, periodSec);
  const wave = Math.sin(k * TAU);
  switch (preset) {
    case 'pulse': m.scale = 1 + 0.12 * Math.exp(-5 * (((k % 1) + 1) % 1)); break;
    case 'float': m.y = 0.022 * wave; m.rotation = 1.2 * Math.sin(k * TAU * 0.5); break;
    case 'shake': m.x = 0.009 * Math.sin(k * TAU * 3); m.y = 0.007 * Math.sin(k * TAU * 4 + 1); m.rotation = 0.8 * Math.sin(k * TAU * 2); break;
    case 'swing': m.rotation = 7 * wave; break;
    case 'spin': m.rotation = 360 * (((k % 1) + 1) % 1); break;
    case 'blink': m.opacity = 0.62 + 0.38 * Math.cos(k * TAU); break;
    case 'drift': m.x = 0.03 * wave; m.scale = 1.08; break;
    case 'breathe': m.scale = 1.07 - 0.07 * Math.cos(k * TAU); break;
    default:
  }
  return m;
}

const join = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, scale: a.scale * b.scale, rotation: a.rotation + b.rotation, opacity: a.opacity * b.opacity });

// `since`: đã hiện được bao lâu; `left`: còn bao lâu nữa thì hết.
export function motionAt({ enter, exit, loop }, since, left, clock = null) {
  let m = loop.preset === 'none' ? still() : loopAt(loop, since, clock);
  if (enter.preset !== 'none' && since < enter.durationSec) m = join(m, phaseAt(enter.preset, Math.max(0, since / enter.durationSec)));
  if (exit.preset !== 'none' && left < exit.durationSec) m = join(m, exitAt(exit.preset, Math.max(0, left / exit.durationSec)));
  return m;
}

export const moved = (tf, m, reach = 1) => ({
  x: tf.x + m.x * reach, y: tf.y + m.y * reach, scale: tf.scale * m.scale, rotation: tf.rotation + m.rotation, opacity: tf.opacity * m.opacity,
});

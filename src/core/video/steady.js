// Từ số đo của từng khung tính ra độ bù rung và độ bù nháy sáng. Preview và bộ xuất dùng chung.
const SMOOTH_SEC = 0.9;
const FLICKER_SEC = 0.35;
// Mức 100% phóng hình thêm 14% để giấu mép.
const MAX_ZOOM = 0.14;
const MAX_ANGLE = 0.045;
// Khung sau khác hẳn khung trước là chuyển cảnh nằm sẵn trong tệp, không phải rung tay.
export const CUT_ERROR = 26;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function smooth(values, times, spread, weigh = () => 1) {
  const reach = spread * 2.5;
  let from = 0;
  return values.map((value, i) => {
    while (times[from] < times[i] - reach) from += 1;
    let [sum, total] = [0, 0];
    for (let j = from; j < values.length && times[j] <= times[i] + reach; j += 1) {
      const w = Math.exp(-0.5 * ((times[j] - times[i]) / spread) ** 2) * weigh(i, j);
      sum += values[j] * w;
      total += w;
    }
    return sum / total;
  });
}

// `track`: { times, luma, moves: [dx, dy, angle, ...], errors }
export function buildFixes({ times, luma, moves, errors }) {
  const shots = [];
  const paths = [[], [], []];
  const at = [0, 0, 0];
  let shot = 0;
  times.forEach((_, i) => {
    if (errors[i] > CUT_ERROR) shot += 1;
    else for (let k = 0; k < 3; k += 1) at[k] += moves[i * 3 + k];
    shots.push(shot);
    paths.forEach((path, k) => path.push(at[k]));
  });
  const together = (i, j) => (shots[i] === shots[j] ? 1 : 0);
  const shifts = paths.map((path) => smooth(path, times, SMOOTH_SEC, together).map((v, i) => v - path[i]));
  const logs = luma.map((v) => Math.log(Math.max(2, v)));
  // Chỉ gộp các khung sáng gần bằng nhau, nên lúc bật đèn hay đổi cảnh không bị kéo lệch.
  const level = (list) => smooth(list, times, FLICKER_SEC, (i, j) => together(i, j) * Math.exp(-(((list[i] - list[j]) / 0.5) ** 2)));
  const calm = level(level(logs));
  return { times, shifts, gains: calm.map((v, i) => clamp(Math.exp(v - logs[i]), 0.6, 1.6)) };
}

export class Steady {
  constructor() { this.fixes = new Map(); }

  has(id) { return this.fixes.has(id); }
  add(id, track) { this.fixes.set(id, buildFixes(track)); }

  // Độ bù tại giây `sec` của tệp gốc, hoặc null khi không có gì phải bù.
  at(media, quality, sec) {
    const { stabilize = 0, deflicker = 0 } = quality ?? {};
    const fix = (stabilize || deflicker) && media?.steady && this.fixes.get(media.steady.id);
    if (!fix) return null;
    const { times, shifts, gains } = fix;
    let [low, high] = [0, times.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (times[middle] <= sec + 1e-3) low = middle;
      else high = middle - 1;
    }
    const zoom = 1 + stabilize * MAX_ZOOM;
    const angle = stabilize ? clamp(shifts[2][low] * stabilize, -MAX_ANGLE * stabilize, MAX_ANGLE * stabilize) : 0;
    // Xoay làm lộ góc, nên chừa phần dời còn lại sau khi đã trừ chỗ cho góc xoay.
    const tall = (media.height || 1) / (media.width || 1);
    const spare = (zoom - 1) / 2 / zoom;
    const reach = [spare - Math.abs(angle) * tall * 0.5, spare - (Math.abs(angle) * 0.5) / tall].map((v) => Math.max(0, v));
    return {
      zoom, angle, x: clamp(shifts[0][low] * stabilize, -reach[0], reach[0]), y: clamp(shifts[1][low] * stabilize, -reach[1], reach[1]),
      gain: 1 + (gains[low] - 1) * deflicker,
    };
  }
}

// Tốc độ phát và speed ramp. Đường tốc độ có trục ngang 0..1 theo độ dài trên timeline, trục dọc là số lần tốc độ.
// `speed` của đoạn luôn bằng trung bình của đường này, nên mọi phép tính độ dài cũ vẫn đúng.
export const SPEED_MIN = 0.2;
export const SPEED_MAX = 10;
// Ngoài khoảng này trình duyệt không phát tiếng, nên bản xuất cũng tắt tiếng để giống Preview.
const AUDIBLE = [0.5, 4];

export const RAMPS = {
  montage: { name: 'Montage', points: [[0, 1], [0.25, 4], [0.5, 0.5], [0.75, 4], [1, 1]] },
  hero: { name: 'Hero', points: [[0, 3], [0.35, 3], [0.45, 0.4], [0.65, 0.4], [0.75, 3], [1, 3]] },
  bullet: { name: 'Bullet', points: [[0, 5], [0.4, 5], [0.45, 0.3], [0.6, 0.3], [0.65, 5], [1, 5]] },
  jump: { name: 'Jump cut', points: [[0, 1], [0.4, 1], [0.5, 8], [0.6, 1], [1, 1]] },
  flashIn: { name: 'Vào nhanh', points: [[0, 6], [0.35, 4], [0.6, 1], [1, 1]] },
  flashOut: { name: 'Ra nhanh', points: [[0, 1], [0.4, 1], [0.65, 4], [1, 6]] },
};

export function curveAt(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i += 1) {
    const [x1, y1] = curve[i];
    if (x <= x1) {
      const [x0, y0] = curve[i - 1];
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return curve.at(-1)[1];
}

// Diện tích dưới đường tốc độ từ 0 tới x, tức phần video gốc đã đi qua.
export function curveArea(curve, x) {
  let sum = 0;
  for (let i = 1; i < curve.length; i += 1) {
    const [x0, y0] = curve[i - 1];
    const x1 = Math.min(x, curve[i][0]);
    if (x1 <= x0) break;
    sum += ((y0 + curveAt(curve, x1)) / 2) * (x1 - x0);
  }
  return sum;
}

export const averageSpeed = (curve) => curveArea(curve, 1);

// item: { speed, curve, length }. `local` tính từ đầu đoạn; ngoài đoạn thì đi tiếp với tốc độ ở biên.
export function sourceOffset({ speed, curve, length }, local) {
  if (!curve || !(length > 0)) return local * speed;
  if (local <= 0) return local * curve[0][1];
  if (local >= length) return length * averageSpeed(curve) + (local - length) * curve.at(-1)[1];
  return length * curveArea(curve, local / length);
}

export const speedAt = ({ speed, curve, length }, local) => (curve && length > 0 ? curveAt(curve, local / length) : speed);
export const isAudible = (speed) => speed >= AUDIBLE[0] - 1e-6 && speed <= AUDIBLE[1] + 1e-6;

export function splitCurve(curve, x) {
  const y = curveAt(curve, x);
  const left = [...curve.filter(([a]) => a < x - 1e-6), [x, y]].map(([a, b]) => [a / x, b]);
  const right = [[x, y], ...curve.filter(([a]) => a > x + 1e-6)].map(([a, b]) => [(a - x) / (1 - x), b]);
  return [left, right].map((c) => (c.length < 2 ? [[0, y], [1, y]] : c));
}

// Chỉnh màu mở rộng: tông màu, đồ thị sáng tối, HSL theo từng dải màu. Trường nào về 0 thì bỏ hẳn khỏi dự án.
export const HSL_BANDS = [
  ['red', 'Đỏ', '#E5484D'], ['orange', 'Cam', '#F08A24'], ['yellow', 'Vàng', '#F2CF3B'], ['green', 'Lục', '#46A758'],
  ['teal', 'Lam ngọc', '#2FB8A8'], ['blue', 'Lam', '#3E7BFA'], ['purple', 'Tím', '#8E5BE8'], ['pink', 'Hồng', '#E95BB0'],
];
export const CURVE_X = [0, 0.25, 0.5, 0.75, 1];
export const FLAT_CURVE = [...CURVE_X];
export const CURVE_STEPS = 32;
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4);

// Đường cong đi qua năm điểm, không vọt quá hai điểm kề (Fritsch–Carlson) nên dải sáng không bị đảo.
export function curveTable(points) {
  const n = points.length;
  const h = 1 / (n - 1);
  const slope = points.slice(1).map((y, i) => (y - points[i]) / h);
  const m = points.map((_, i) => (i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2));
  slope.forEach((d, i) => {
    if (d === 0) { m[i] = m[i + 1] = 0; return; }
    const [a, b] = [m[i] / d, m[i + 1] / d];
    const size = Math.hypot(a, b);
    if (size > 3) { m[i] = (3 * a * d) / size; m[i + 1] = (3 * b * d) / size; }
  });
  return Float32Array.from({ length: CURVE_STEPS + 1 }, (_, k) => {
    const x = k / CURVE_STEPS;
    const i = Math.min(n - 2, Math.floor(x / h));
    const t = (x - i * h) / h;
    const y = (2 * t ** 3 - 3 * t * t + 1) * points[i] + (t ** 3 - 2 * t * t + t) * h * m[i] + (3 * t * t - 2 * t ** 3) * points[i + 1] + (t ** 3 - t * t) * h * m[i + 1];
    return Math.max(0, Math.min(1, y));
  });
}

// Bỏ các giá trị trung tính. Trả về null khi không còn gì để chỉnh.
export function tidyGrade({ tint = 0, curve = null, hsl = {} }) {
  const bands = Object.fromEntries(Object.entries(hsl).filter(([, v]) => v.some((x) => x !== 0)));
  const out = {
    ...(tint && { tint }), ...(curve && !same(curve, FLAT_CURVE) && { curve }), ...(Object.keys(bands).length && { hsl: bands }),
  };
  return Object.keys(out).length ? out : null;
}

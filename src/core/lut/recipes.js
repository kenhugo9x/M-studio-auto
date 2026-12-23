// Bộ lọc màu dựng bằng công thức ngay trong app, không cần tệp .cube. Mỗi công thức nhận và trả về ba kênh màu từ 0 đến 1.
const SIZE = 17;
const clamp = (v) => Math.max(0, Math.min(1, v));
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const each = (c, f) => c.map(f);
const saturate = (c, amount) => { const y = luma(c); return each(c, (v) => y + (v - y) * amount); };
const contrast = (c, amount, pivot = 0.45) => each(c, (v) => (v - pivot) * amount + pivot);
const curve = (c, amount) => each(c, (v) => { const x = clamp(v); return x + (x * x * (3 - 2 * x) - x) * amount; });
const lift = (c, black, white = 1) => each(c, (v) => black + v * (white - black));
const gamma = (c, g) => each(c, (v) => clamp(v) ** g);
const add = (c, t) => each(c, (v, i) => v + t[i]);
const scale = (c, t) => each(c, (v, i) => v * t[i]);
// Nhuộm vùng tối và vùng sáng bằng hai màu khác nhau.
const split = (c, dark, light) => { const y = clamp(luma(c)); return each(c, (v, i) => v + dark[i] * (1 - y) ** 2 + light[i] * y * y); };
const mono = (c, weights) => { const y = c[0] * weights[0] + c[1] * weights[1] + c[2] * weights[2]; return [y, y, y]; };

const RECIPES = {
  clear: (c) => curve(saturate(gamma(c, 0.86), 1.12), 0.2),
  vivid: (c) => curve(saturate(c, 1.55), 0.45),
  peach: (c) => split(saturate(gamma(c, 0.84), 0.94), [0.03, 0.005, 0.01], [0.05, 0.005, -0.01]),
  milk: (c) => scale(lift(saturate(gamma(c, 0.8), 0.72), 0.1, 0.99), [1.01, 1, 0.98]),
  matcha: (c) => split(lift(saturate(c, 0.78), 0.05, 0.97), [-0.02, 0.045, 0.01], [0.02, 0.035, -0.05]),
  ocean: (c) => split(saturate(c, 1.05), [-0.04, 0.03, 0.09], [-0.05, 0.02, 0.04]),
  sunset: (c) => split(curve(saturate(c, 1.2), 0.25), [0.05, -0.01, 0.07], [0.12, 0.02, -0.12]),
  sakura: (c) => split(lift(saturate(gamma(c, 0.88), 0.85), 0.05), [0.05, 0, 0.05], [0.05, -0.02, 0.025]),
  autumn: ([r, g, b]) => { const green = Math.max(0, g - Math.max(r, b)); return split(saturate([r + green * 0.85, g - green * 0.12, b - green * 0.2], 1.12), [0.03, 0, -0.02], [0.06, 0.015, -0.07]); },
  midnight: (c) => split(contrast(saturate(gamma(c, 1.28), 0.7), 1.1, 0.3), [-0.02, 0.01, 0.075], [-0.07, -0.02, 0.07]),
  'night-ride': (c) => split(contrast(saturate(scale(gamma(c, 1.55), [0.62, 0.74, 0.98]), 0.78), 1.12, 0.22), [0, 0.01, 0.07], [0, 0.03, 0.08]),
// Vùng ấm như da người chỉ ngả xanh một phần để mặt không bị tái.
  'deep-sea': (c) => {
    const keep = clamp((c[0] - c[2]) * 2.2) * 0.65;
    const sea = split(scale(curve(saturate(c, 1.08), 0.2), [0.7, 1, 1.06]), [-0.02, 0.05, 0.12], [0, 0.03, 0.06]);
    return each(sea, (v, k) => v + (c[k] - v) * keep);
  },
  neon: (c) => split(curve(saturate(c, 1.35), 0.5), [0.07, -0.05, 0.16], [0.03, -0.02, 0.09]),
  polaroid: (c) => split(lift(saturate(c, 0.82), 0.09, 0.95), [-0.01, 0.03, 0.05], [0.055, 0.03, -0.075]),
  sepia: (c) => { const [y] = mono(c, [0.3, 0.59, 0.11]); return lift([y * 1.07 + 0.03, y * 0.9 + 0.015, y * 0.68], 0.04, 0.98); },
  silver: (c) => curve(lift(mono(c, [0.45, 0.45, 0.1]), 0.06, 1), 0.15),
  bleach: (c) => { const y = luma(c); return curve(saturate(each(c, (v) => (v < 0.5 ? 2 * v * y : 1 - 2 * (1 - v) * (1 - y)) * 0.55 + v * 0.45), 0.6), 0.2); },
};

export const RECIPE_SIZE = SIZE;
export const recipeOf = (item) => /^recipe:(.+)$/.exec(item.path)?.[1] ?? null;

export function buildRecipe(slug) {
  const run = RECIPES[slug];
  if (!run) throw new Error(`Không có bộ lọc "${slug}".`);
  const data = new Float32Array(SIZE ** 3 * 4);
  let at = 0;
  for (let b = 0; b < SIZE; b++) {
    for (let g = 0; g < SIZE; g++) {
      for (let r = 0; r < SIZE; r++) {
        const c = run([r / (SIZE - 1), g / (SIZE - 1), b / (SIZE - 1)]);
        for (let i = 0; i < 3; i++) data[at++] = clamp(c[i]);
        data[at++] = 1;
      }
    }
  }
  return { size: SIZE, data };
}

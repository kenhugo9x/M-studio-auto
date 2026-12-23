// Bộ lọc có sẵn: năm bộ là tệp .cube, còn lại dựng bằng công thức trong recipes.js.
import { RECIPE_SIZE } from './recipes.js';

const FILES = [['warm-gold', 'Vàng ấm'], ['teal-orange', 'Xanh cam'], ['film-fade', 'Phim cũ'], ['noir', 'Đen trắng'], ['jade', 'Ngọc cổ']];
const RECIPES = [
  ['clear', 'Trong trẻo'], ['vivid', 'Rực rỡ'], ['peach', 'Da đào'], ['milk', 'Trắng sữa'], ['matcha', 'Trà xanh'], ['ocean', 'Biển xanh'], ['deep-sea', 'Đại dương'],
  ['sunset', 'Hoàng hôn'], ['sakura', 'Anh đào'], ['autumn', 'Lá thu'], ['midnight', 'Đêm lạnh'], ['neon', 'Phố đêm'], ['night-ride', 'Xuyên đêm'], ['polaroid', 'Ảnh lấy liền'],
  ['sepia', 'Nâu cổ'], ['silver', 'Bạc mờ'], ['bleach', 'Phai màu'],
];

export const BUILTIN_LUTS = [
  ...FILES.map(([slug, name]) => ({ id: `lut_${slug}`, name, format: 'cube', size: 17, path: `assets/luts/${slug}.cube` })),
  ...RECIPES.map(([slug, name]) => ({ id: `lut_${slug}`, name, format: 'cube', size: RECIPE_SIZE, path: `recipe:${slug}` })),
];

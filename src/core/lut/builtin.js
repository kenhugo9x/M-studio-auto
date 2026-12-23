export const BUILTIN_LUTS = [
  ['warm-gold', 'Vàng ấm'], ['teal-orange', 'Xanh cam'], ['film-fade', 'Phim cũ'], ['noir', 'Đen trắng'], ['jade', 'Ngọc cổ'],
].map(([slug, name]) => ({ id: `lut_${slug}`, name, format: 'cube', size: 17, path: `assets/luts/${slug}.cube` }));

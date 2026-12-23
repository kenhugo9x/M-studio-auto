// Kiểu cài sẵn: một bộ lọc kèm thông số chỉnh màu đã cân sẵn. `mix` nhân đều mọi giá trị.
export const COLOR_PRESETS = [
  ['portrait', 'Chân dung', 'peach', 0.65, { brightness: 0.06, contrast: 0.05, shadows: 0.12, sharpen: 0.12 }],
  ['travel', 'Du lịch', 'clear', 0.8, { contrast: 0.12, saturation: 0.16, highlights: -0.1, sharpen: 0.2 }],
  ['cinema', 'Điện ảnh', 'teal-orange', 0.75, { contrast: 0.12, highlights: -0.15, vignette: 0.28, grain: 0.12 }],
  ['food', 'Món ngon', 'warm-gold', 0.45, { brightness: 0.05, saturation: 0.22, temp: 0.12, sharpen: 0.22 }],
  ['nostalgia', 'Hoài cổ', 'polaroid', 0.85, { contrast: -0.08, temp: 0.1, vignette: 0.24, grain: 0.32 }],
  ['city', 'Phố đêm', 'neon', 0.6, { contrast: 0.14, shadows: 0.1, highlights: -0.12, vignette: 0.2 }],
  ['forest', 'Núi rừng', 'matcha', 0.7, { contrast: 0.1, saturation: 0.1, shadows: 0.08, sharpen: 0.16 }],
  ['beach', 'Biển hè', 'ocean', 0.55, { brightness: 0.08, saturation: 0.18, highlights: -0.08 }],
  ['romance', 'Lãng mạn', 'sakura', 0.8, { brightness: 0.08, contrast: -0.1, shadows: 0.12 }],
  ['drama', 'Kịch tính', 'bleach', 0.8, { contrast: 0.24, sharpen: 0.24, vignette: 0.36 }],
  ['classic', 'Trắng đen', 'noir', 1, { contrast: 0.16, vignette: 0.24, grain: 0.2 }],
  ['dusk', 'Chiều tà', 'sunset', 0.7, { temp: 0.12, shadows: 0.08, vignette: 0.16 }],
].map(([id, name, lut, lutMix, color]) => ({ id, name, lutId: `lut_${lut}`, lutMix, color }));

// Chủ đề của bộ lọc có sẵn, để lọc nhanh lưới thẻ.
export const LUT_TOPICS = [
  ['all', 'Tất cả'], ['skin', 'Chân dung'], ['film', 'Phim'], ['nature', 'Thiên nhiên'], ['night', 'Đêm'], ['old', 'Hoài cổ'], ['mono', 'Đen trắng'],
];
const TOPICS = {
  skin: ['peach', 'milk', 'clear', 'sakura', 'warm-gold'], film: ['teal-orange', 'film-fade', 'bleach', 'vivid', 'deep-sea'],
  nature: ['matcha', 'ocean', 'deep-sea', 'sunset', 'autumn', 'sakura', 'jade'], night: ['midnight', 'neon', 'night-ride'],
  old: ['film-fade', 'polaroid', 'sepia', 'jade', 'bleach'], mono: ['noir', 'silver', 'sepia'],
};
export const inTopic = (id, topic) => topic === 'all' || TOPICS[topic].includes(id.replace('lut_', ''));

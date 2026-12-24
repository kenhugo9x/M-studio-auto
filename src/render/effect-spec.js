import { EFFECT_LIBRARY, NORMAL_INTENSITY } from './effects_library.js';

// Danh mục hiệu ứng: tên, nhóm, thanh trượt và giá trị mặc định. Mọi tham số chạy từ 0 đến 1.
// `beat`: khi thêm mới thì nháy theo beat ngay. `floor`: phần còn lại giữa hai beat.
// `pulse`: không theo beat thì tự nảy đều theo thanh tốc độ. `pack`: gói phải tải về máy trước khi dùng (xem pack-catalog.js).
// `fresh`: mới có ở bản này. Nhóm "hot" là danh sách chọn sẵn, không phải số liệu người dùng.
// `needs`: vẽ được ngay nhưng cần mô hình nhận ra người của gói đó để bám đúng cơ thể.
const PACED = new Set(['drift', 'star_flare', 'perlin_noise', 'fog', 'body_outline', 'clone_trail', 'heat_glow']);

// Các preset gắn được lên một đoạn. Chuyển cảnh nằm trong TRANSITION_NAMES, kiểu chữ nằm trong TEXT_PHASES.
const presetEntries = () => Object.entries(EFFECT_LIBRARY).filter(([, { trigger }]) => trigger !== 'cut' && trigger !== 'text').map(([id, preset]) => {
  const hits = preset.trigger === 'beat' || preset.trigger === 'lead';
  return [id, {
    fresh: true, name: preset.name, cats: ['preset'], ...(hits && { beat: true }), ...(preset.requiresBodyMask && { needs: 'body' }),
    params: {
      intensity: ['Cường độ', NORMAL_INTENSITY],
      ...(hits ? { speed: ['Nhịp khi không có beat', 0.2] } : preset.layers.some(({ type }) => PACED.has(type)) && { speed: ['Tốc độ', 0.5] }),
    },
  }];
});

export const EFFECTS = {
  windRush: { name: 'Xé Gió Beat', cats: ['hot', 'beat'], beat: true, floor: 0.12, params: { intensity: ['Độ xé gió', 0.6], lines: ['Vệt gió', 0.6] } },
  flash: { name: 'Nháy Flash', cats: ['hot', 'beat'], beat: true, pulse: true, floor: 0, params: { intensity: ['Độ chớp', 0.5], speed: ['Nhịp khi không có beat', 0.5] } },
  beatBounce: { name: 'Beat Bounce', cats: ['beat'], beat: true, pulse: true, floor: 0, params: { intensity: ['Độ nảy', 0.5], speed: ['Nhịp khi không có beat', 0.5] } },
  shake: { name: 'Shake', cats: ['beat'], beat: true, floor: 0.15, params: { intensity: ['Độ rung', 0.4], speed: ['Tốc độ', 0.5] } },
  glitch: { name: 'Glitch RGB', cats: ['hot', 'glitch', 'beat'], beat: true, floor: 0, params: { intensity: ['Độ nhiễu', 0.5], speed: ['Tốc độ', 0.5] } },
  rgbSplit: { name: 'RGB Split', cats: ['glitch', 'beat'], beat: true, floor: 0.1, params: { intensity: ['Độ lệch màu', 0.5] } },
  flare: { name: 'Vệt Sáng Flare', cats: ['hot', 'film', 'overlay'], params: { intensity: ['Cường độ', 0.5], position: ['Vị trí', 0.3], speed: ['Tốc độ trôi', 0.3] } },
  cineFrame: { name: 'Cine Frame', cats: ['hot', 'film'], params: { intensity: ['Độ dày viền phim', 0.5], shade: ['Tối quanh khung', 0.4] } },
  glow: { name: 'Bloom', cats: ['film', 'overlay'], params: { intensity: ['Cường độ', 0.5], radius: ['Độ lan', 0.5] } },
  lightLeak: { name: 'Light Leak', cats: ['film', 'overlay'], params: { intensity: ['Cường độ', 0.5], speed: ['Tốc độ', 0.4] } },
  filmGrain: { name: 'Film Grain', cats: ['film', 'overlay'], params: { intensity: ['Cường độ', 0.4], size: ['Cỡ hạt', 0.3] } },
  blur: { name: 'Blur', cats: ['overlay'], params: { intensity: ['Độ mờ', 0.3] } },
  inkWash: { name: 'Loang Mực', cats: ['hot', 'ancient'], params: { intensity: ['Độ đậm mực', 0.6], bleed: ['Loang mép', 0.4] } },
  particles: { name: 'Bụi Vàng', cats: ['ancient', 'overlay'], params: { intensity: ['Mật độ', 0.5], size: ['Cỡ hạt', 0.5], speed: ['Tốc độ', 0.4] } },
  petals: { name: 'Hoa Rơi', cats: ['hot', 'ancient', 'overlay'], params: { intensity: ['Mật độ', 0.5], size: ['Cỡ cánh hoa', 0.5], speed: ['Tốc độ rơi', 0.4] } },
  leaves: { fresh: true, name: 'Lá Rơi', cats: ['hot', 'ancient', 'overlay'], params: { intensity: ['Mật độ', 0.5], size: ['Cỡ lá', 0.5], speed: ['Tốc độ rơi', 0.35] } },
  lightTrails: { fresh: true, name: 'Vệt Đèn Đêm', cats: ['hot', 'film', 'overlay'], params: { intensity: ['Độ sáng', 0.6], density: ['Số vệt', 0.5], speed: ['Tốc độ', 0.5] } },
  impact: { fresh: true, pack: 'motion', name: 'Tác Động Mạnh', cats: ['hot', 'motion', 'beat'], beat: true, pulse: true, floor: 0, params: { intensity: ['Độ mạnh', 0.8], split: ['Lệch màu', 0.5], speed: ['Nhịp khi không có beat', 0.3] } },
  spinBlur: { fresh: true, pack: 'motion', name: 'Xoáy Tròn', cats: ['motion', 'beat'], beat: true, floor: 0.1, params: { intensity: ['Độ xoáy', 0.6], twist: ['Vặn tâm', 0.4] } },
  ghostShake: { fresh: true, pack: 'motion', name: 'Rung Bóng Đôi', cats: ['motion', 'beat'], beat: true, floor: 0.12, params: { intensity: ['Độ rung', 0.6], speed: ['Tốc độ', 0.5] } },
  fisheye: { fresh: true, pack: 'motion', name: 'Mắt Cá', cats: ['motion', 'multi'], params: { intensity: ['Độ phồng', 0.7], shade: ['Tối quanh khung', 0.6] } },
  wave: { fresh: true, pack: 'motion', name: 'Gợn Sóng', cats: ['motion', 'nature'], params: { intensity: ['Độ gợn', 0.5], speed: ['Tốc độ', 0.4], density: ['Độ dày sóng', 0.35] } },
  smear: { fresh: true, pack: 'motion', name: 'Nhòe Lướt', cats: ['motion', 'overlay'], params: { intensity: ['Độ nhòe', 0.45], angle: ['Hướng', 0] } },
  vhs: { fresh: true, pack: 'retro', name: 'Băng VHS', cats: ['hot', 'retro', 'glitch'], params: { intensity: ['Độ nhiễu băng', 0.6], lines: ['Dòng quét', 0.6] } },
  oldFilm: { fresh: true, pack: 'retro', name: 'Phim Cũ Xước', cats: ['retro', 'film'], params: { intensity: ['Độ cũ', 0.8], dust: ['Xước và bụi', 0.6] } },
  crt: { fresh: true, pack: 'retro', name: 'Tivi Bóng Đèn', cats: ['retro', 'glitch'], params: { intensity: ['Độ cong', 0.6], lines: ['Lưới màn hình', 0.6] } },
  halftone: { fresh: true, pack: 'retro', name: 'Truyện Tranh', cats: ['retro'], params: { intensity: ['Cường độ', 1], size: ['Cỡ chấm', 0.45] } },
  pixel: { fresh: true, pack: 'retro', name: 'Khối Pixel', cats: ['retro', 'glitch'], params: { intensity: ['Cỡ khối', 0.4], edge: ['Viền khối', 0.4] } },
  duotone: { fresh: true, pack: 'retro', name: 'Hai Màu Neon', cats: ['retro'], params: { intensity: ['Cường độ', 0.9], hue: ['Tông màu', 0] } },
  thermal: { fresh: true, pack: 'retro', name: 'Ảnh Nhiệt', cats: ['retro'], params: { intensity: ['Cường độ', 1], level: ['Độ nóng', 0.5] } },
  sketch: { fresh: true, pack: 'retro', name: 'Nét Chì', cats: ['retro', 'ancient'], params: { intensity: ['Cường độ', 1], tint: ['Giữ màu gốc', 0.15] } },
  snow: { fresh: true, pack: 'nature', name: 'Tuyết Rơi', cats: ['hot', 'nature', 'overlay'], params: { intensity: ['Mật độ', 0.6], size: ['Cỡ bông tuyết', 0.5], speed: ['Tốc độ rơi', 0.3] } },
  rain: { fresh: true, pack: 'nature', name: 'Mưa Rơi', cats: ['nature', 'overlay'], params: { intensity: ['Độ nặng hạt', 0.6], speed: ['Tốc độ', 0.5] } },
  sparks: { fresh: true, pack: 'nature', name: 'Tia Lửa', cats: ['hot', 'nature', 'overlay'], params: { intensity: ['Mật độ', 0.6], size: ['Cỡ tia', 0.5], speed: ['Tốc độ bay', 0.4] } },
  bokeh: { fresh: true, pack: 'nature', name: 'Đốm Sáng Mờ', cats: ['nature', 'overlay', 'film'], params: { intensity: ['Mật độ', 0.6], size: ['Cỡ đốm', 0.5] } },
  fog: { fresh: true, pack: 'nature', name: 'Sương Mù', cats: ['nature', 'ancient'], params: { intensity: ['Độ dày', 0.6], speed: ['Tốc độ trôi', 0.3] } },
  stars: { fresh: true, pack: 'nature', name: 'Sao Lấp Lánh', cats: ['nature', 'overlay'], params: { intensity: ['Mật độ', 0.6], size: ['Cỡ sao', 0.5], speed: ['Nhịp lóe', 0.4] } },
  butterflies: { fresh: true, pack: 'nature', name: 'Đàn Bướm', cats: ['hot', 'nature', 'ancient'], params: { intensity: ['Số bướm', 0.5], size: ['Cỡ bướm', 0.5], speed: ['Tốc độ bay', 0.35] } },
  rays: { fresh: true, pack: 'nature', name: 'Nắng Xiên', cats: ['nature', 'film'], params: { intensity: ['Cường độ', 0.7], position: ['Vị trí nắng', 0.25] } },
  mirrorTwin: { fresh: true, pack: 'multi', name: 'Soi Gương', cats: ['multi'], params: { intensity: ['Độ phủ', 1], position: ['Vị trí gương', 0.5] } },
  kaleido: { fresh: true, pack: 'multi', name: 'Kính Vạn Hoa', cats: ['multi'], params: { intensity: ['Độ phủ', 1], speed: ['Tốc độ xoay', 0.4] } },
  gridPop: { fresh: true, pack: 'multi', name: 'Lưới Nhiều Màu', cats: ['multi'], params: { intensity: ['Độ đậm màu', 0.7], count: ['Số ô', 0] } },
  trio: { fresh: true, pack: 'multi', name: 'Ba Khung', cats: ['hot', 'multi'], params: { intensity: ['Khung phụ đen trắng', 0.8], gap: ['Viền khung', 0.5] } },
  prism: { fresh: true, pack: 'multi', name: 'Lăng Kính', cats: ['multi', 'glitch'], params: { intensity: ['Cường độ', 0.6], speed: ['Tốc độ xoay', 0.4] } },
  shards: { fresh: true, pack: 'multi', name: 'Kính Vỡ', cats: ['multi', 'beat'], beat: true, floor: 0.1, params: { intensity: ['Độ vỡ', 0.6], count: ['Số mảnh', 0.4] } },
  bodyBlur: { fresh: true, pack: 'body', name: 'Mờ Hậu Cảnh', cats: ['hot', 'body'], params: { intensity: ['Độ mờ', 0.5], shade: ['Tối hậu cảnh', 0.1] } },
  bodyOutline: { fresh: true, pack: 'body', name: 'Viền Neon', cats: ['hot', 'body'], params: { intensity: ['Độ sáng', 0.8], hue: ['Màu viền', 0.5], width: ['Độ dày', 0.35] } },
  bodyMono: { fresh: true, pack: 'body', name: 'Nổi Bật Người', cats: ['body'], params: { intensity: ['Hậu cảnh đen trắng', 1], vivid: ['Màu trên người', 0.3] } },
  bodyAura: { fresh: true, pack: 'body', name: 'Hào Quang', cats: ['body'], params: { intensity: ['Độ sáng', 0.8], hue: ['Màu', 0.6], height: ['Độ cao', 0.5] } },
  bodyClones: { fresh: true, pack: 'body', name: 'Phân Thân', cats: ['hot', 'body', 'multi'], params: { intensity: ['Độ rõ', 0.8], gap: ['Khoảng cách', 0.45], tint: ['Nhuộm màu', 0.4] } },
  bodySpot: { fresh: true, pack: 'body', name: 'Đèn Rọi', cats: ['body'], params: { intensity: ['Tối hậu cảnh', 0.8], beam: ['Chùm sáng', 0.6] } },
  skinSmooth: { fresh: true, pack: 'body', name: 'Mịn Da', cats: ['body'], params: { intensity: ['Độ mịn', 0.6], reach: ['Bán kính', 0.4] } },
  skinBright: { fresh: true, pack: 'body', name: 'Sáng Da', cats: ['body'], params: { intensity: ['Độ sáng', 0.5], blush: ['Hồng', 0.3] } },
  ...Object.fromEntries(presetEntries()),
};

export const EFFECT_GROUPS = [
  ['fav', 'Yêu thích'], ['hot', 'Đang thịnh hành'], ['preset', '30 preset'], ['beat', 'Bắt Beat'], ['glitch', 'Glitch/RGB'], ['film', 'Điện ảnh'], ['motion', 'Rung & Zoom'], ['retro', 'Retro'],
  ['nature', 'Thiên nhiên'], ['multi', 'Nhân bản'], ['body', 'Cơ thể'], ['photo', 'Hình ảnh'], ['overlay', 'Lớp phủ'], ['ancient', 'Cổ trang'],
];

// Hiệu ứng đẹp ngay trên một tấm ảnh đứng yên, không cần chuyển động trong cảnh.
export const PHOTO_EFFECTS = new Set([
  'inkWash', 'sketch', 'halftone', 'duotone', 'thermal', 'pixel', 'cineFrame', 'glow', 'filmGrain', 'oldFilm', 'flare', 'rays', 'bokeh', 'petals', 'leaves', 'particles', 'butterflies', 'snow', 'stars',
  'mirrorTwin', 'gridPop', 'trio', 'prism', 'fisheye',
]);

export const defaultParams = (type) =>
  Object.fromEntries(Object.entries(EFFECTS[type].params).map(([key, [, value]]) => [key, value]));

// Gói có mô hình nhận ra người, cần cho cả hiệu ứng cơ thể lẫn tách người khỏi nền.
export const PERSON_PACK = 'body';
export const packOf = (type) => EFFECTS[type].pack ?? EFFECTS[type].needs;

// Gói tải thêm mà dự án đang dùng, tính cả hiệu ứng và tách nền của mọi đoạn, mọi lớp phủ.
export function packsUsed({ effects, segments, overlays }) {
  const ids = new Set(effects.map((e) => packOf(e.type)).filter(Boolean));
  if ([...segments, ...overlays].some((x) => x.picture.person)) ids.add(PERSON_PACK);
  return ids;
}

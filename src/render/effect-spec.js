// Danh mục hiệu ứng: tên, nhóm, thanh trượt và giá trị mặc định. Mọi tham số chạy từ 0 đến 1.
// `beat`: khi thêm mới thì nháy theo beat ngay. `floor`: phần còn lại giữa hai beat.
// `fresh`: mới có từ bản 0.6.0. Nhóm "hot" là danh sách chọn sẵn, không phải số liệu người dùng.
export const EFFECTS = {
  windRush: { name: 'Xé Gió Beat', cats: ['hot', 'beat'], fresh: true, beat: true, floor: 0.12, params: { intensity: ['Độ xé gió', 0.6], lines: ['Vệt gió', 0.6] } },
  flash: { name: 'Nháy Flash', cats: ['hot', 'beat'], beat: true, floor: 0, params: { intensity: ['Độ chớp', 0.5], speed: ['Nhịp khi không có beat', 0.5] } },
  beatBounce: { name: 'Beat Bounce', cats: ['beat'], beat: true, floor: 0, params: { intensity: ['Độ nảy', 0.5], speed: ['Nhịp khi không có beat', 0.5] } },
  shake: { name: 'Shake', cats: ['beat'], beat: true, floor: 0.15, params: { intensity: ['Độ rung', 0.4], speed: ['Tốc độ', 0.5] } },
  glitch: { name: 'Glitch RGB', cats: ['hot', 'glitch', 'beat'], beat: true, floor: 0, params: { intensity: ['Độ nhiễu', 0.5], speed: ['Tốc độ', 0.5] } },
  rgbSplit: { name: 'RGB Split', cats: ['glitch', 'beat'], beat: true, floor: 0.1, params: { intensity: ['Độ lệch màu', 0.5] } },
  flare: { name: 'Vệt Sáng Flare', cats: ['hot', 'film', 'overlay'], params: { intensity: ['Cường độ', 0.5], position: ['Vị trí', 0.3], speed: ['Tốc độ trôi', 0.3] } },
  cineFrame: { name: 'Cine Frame', cats: ['hot', 'film'], fresh: true, params: { intensity: ['Độ dày viền phim', 0.5], shade: ['Tối quanh khung', 0.4] } },
  glow: { name: 'Bloom', cats: ['film', 'overlay'], params: { intensity: ['Cường độ', 0.5], radius: ['Độ lan', 0.5] } },
  lightLeak: { name: 'Light Leak', cats: ['film', 'overlay'], params: { intensity: ['Cường độ', 0.5], speed: ['Tốc độ', 0.4] } },
  filmGrain: { name: 'Film Grain', cats: ['film', 'overlay'], params: { intensity: ['Cường độ', 0.4], size: ['Cỡ hạt', 0.3] } },
  blur: { name: 'Blur', cats: ['overlay'], params: { intensity: ['Độ mờ', 0.3] } },
  inkWash: { name: 'Loang Mực', cats: ['hot', 'ancient'], params: { intensity: ['Độ đậm mực', 0.6], bleed: ['Loang mép', 0.4] } },
  particles: { name: 'Bụi Vàng', cats: ['ancient', 'overlay'], params: { intensity: ['Mật độ', 0.5], size: ['Cỡ hạt', 0.5], speed: ['Tốc độ', 0.4] } },
  petals: { name: 'Hoa Rơi', cats: ['hot', 'ancient', 'overlay'], fresh: true, params: { intensity: ['Mật độ', 0.5], size: ['Cỡ cánh hoa', 0.5], speed: ['Tốc độ rơi', 0.4] } },
};

export const EFFECT_GROUPS = [
  ['fav', 'Yêu thích'], ['hot', 'Đang thịnh hành'], ['beat', 'Bắt Beat'], ['glitch', 'Glitch/RGB'], ['film', 'Điện ảnh'], ['overlay', 'Lớp phủ'], ['ancient', 'Cổ trang'],
];

export const defaultParams = (type) =>
  Object.fromEntries(Object.entries(EFFECTS[type].params).map(([key, [, value]]) => [key, value]));

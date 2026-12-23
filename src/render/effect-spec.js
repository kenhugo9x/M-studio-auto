// Danh mục hiệu ứng: tên, thanh trượt và giá trị mặc định. Mọi tham số chạy từ 0 đến 1.
// `beat`: khi thêm mới thì nháy theo beat ngay. `floor`: phần còn lại giữa hai beat.
export const EFFECTS = {
  beatBounce: { name: 'Beat Bounce', beat: true, floor: 0, params: { intensity: ['Độ nảy', 0.5], speed: ['Nhịp khi không có beat', 0.5] } },
  shake: { name: 'Shake', beat: true, floor: 0.15, params: { intensity: ['Độ rung', 0.4], speed: ['Tốc độ', 0.5] } },
  flash: { name: 'Flash', beat: true, floor: 0, params: { intensity: ['Độ chớp', 0.5], speed: ['Nhịp khi không có beat', 0.5] } },
  rgbSplit: { name: 'RGB Split', beat: true, floor: 0.1, params: { intensity: ['Độ lệch màu', 0.5] } },
  glitch: { name: 'Glitch', beat: true, floor: 0, params: { intensity: ['Độ nhiễu', 0.5], speed: ['Tốc độ', 0.5] } },
  inkWash: { name: 'Ink Wash', params: { intensity: ['Độ đậm mực', 0.6], bleed: ['Loang mép', 0.4] } },
  flare: { name: 'Flare', params: { intensity: ['Cường độ', 0.5], position: ['Vị trí', 0.3], speed: ['Tốc độ trôi', 0.3] } },
  glow: { name: 'Glow', params: { intensity: ['Cường độ', 0.5], radius: ['Độ lan', 0.5] } },
  blur: { name: 'Blur', params: { intensity: ['Độ mờ', 0.3] } },
  lightLeak: { name: 'Light Leak', params: { intensity: ['Cường độ', 0.5], speed: ['Tốc độ', 0.4] } },
  filmGrain: { name: 'Film Grain', params: { intensity: ['Cường độ', 0.4], size: ['Cỡ hạt', 0.3] } },
  particles: { name: 'Particles', params: { intensity: ['Mật độ', 0.5], size: ['Cỡ hạt', 0.5], speed: ['Tốc độ', 0.4] } },
};

export const defaultParams = (type) =>
  Object.fromEntries(Object.entries(EFFECTS[type].params).map(([key, [, value]]) => [key, value]));

// Danh mục hiệu ứng: tên, thanh trượt và giá trị mặc định. Mọi tham số chạy từ 0 đến 1.
export const EFFECTS = {
  glow: { name: 'Glow', params: { intensity: ['Cường độ', 0.5], radius: ['Độ lan', 0.5] } },
  blur: { name: 'Blur', params: { intensity: ['Độ mờ', 0.3] } },
  lightLeak: { name: 'Light Leak', params: { intensity: ['Cường độ', 0.5], speed: ['Tốc độ', 0.4] } },
  filmGrain: { name: 'Film Grain', params: { intensity: ['Cường độ', 0.4], size: ['Cỡ hạt', 0.3] } },
  particles: { name: 'Particles', params: { intensity: ['Mật độ', 0.5], size: ['Cỡ hạt', 0.5], speed: ['Tốc độ', 0.4] } },
};

export const defaultParams = (type) =>
  Object.fromEntries(Object.entries(EFFECTS[type].params).map(([key, [, value]]) => [key, value]));

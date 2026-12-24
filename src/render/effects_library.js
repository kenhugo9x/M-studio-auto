// Thư viện 30 preset vẽ bằng Canvas2D. Không tải thêm gì, không phụ thuộc DOM nên chạy được cả trong worker xuất video.
// Kết quả chỉ phụ thuộc vào khung hình, thời điểm và `seed`, nên tua tới lui hay xuất MP4 đều ra cùng một hình.
// Mọi số đo px trong EFFECT_LIBRARY tính trên khung có cạnh ngắn 720 px, tự phóng theo khung thật ở cả 9:16 lẫn 16:9.

// ---------- Đường chuyển động ----------

// cubic-bezier giống CSS: tìm tham số theo trục thời gian rồi đọc trục giá trị.
function bezier(x1, y1, x2, y2) {
  const at = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return (k) => {
    if (k <= 0) return 0;
    if (k >= 1) return 1;
    let [low, high] = [0, 1];
    for (let i = 0; i < 24; i += 1) {
      const middle = (low + high) / 2;
      if (at(x1, x2, middle) < k) low = middle;
      else high = middle;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

export const EASINGS = {
  linear: (k) => k,
  easeOut: bezier(0, 0, 0.58, 1),
  easeInOut: bezier(0.42, 0, 0.58, 1),
  // Bung nhanh rồi hãm rất êm.
  fastBurst: bezier(0.16, 1, 0.3, 1),
  whip: bezier(0.25, 1, 0.5, 1),
  popBack: bezier(0.34, 1.56, 0.64, 1),
  easeInOutExpo: (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? 2 ** (20 * k - 10) / 2 : (2 - 2 ** (10 - 20 * k)) / 2),
  easeInOutBack: (k) => {
    const c = 1.70158 * 1.525;
    return k < 0.5 ? ((2 * k) ** 2 * ((c + 1) * 2 * k - c)) / 2 : ((2 * k - 2) ** 2 * ((c + 1) * (k * 2 - 2) + c) + 2) / 2;
  },
  // sin(t) * e^-t: độ lệch của lò xo tắt dần, từ 0 vọt lên rồi về 0.
  dampedSpring: (k) => (k <= 0 || k >= 1 ? 0 : Math.sin(k * Math.PI * 7) * Math.exp(-3.6 * k) * (1 - k ** 4)),
  // Nhanh, chậm, nhanh. Giá trị là tốc độ phát, dùng chung với speed ramp của đoạn.
  fastSlowFast: (k) => 0.3 + (k < 0.5 ? 2.7 * (1 - k * 2) ** 2 : 2.2 * (k * 2 - 1) ** 2),
};

// ---------- 30 preset ----------
// trigger: 'beat' chạy một lượt mỗi beat; 'lead' chạy trước để kết thúc đúng beat; 'loop' và 'continuous' chạy liên tục;
//          'clip' chạy theo độ dài đoạn; 'cut' là chuyển cảnh giữa hai đoạn; 'text' dành cho chữ.
// requiresBodyMask: đẹp nhất khi có mặt nạ người. Thiếu mặt nạ thì từng layer tự dùng cách vẽ dự phòng, không bao giờ báo lỗi.

export const EFFECT_GROUP_NAMES = {
  beat: 'Bắt nhịp & Biến dạng', transition: 'Chuyển cảnh', light: 'Ánh sáng & Không khí', glitch: 'Glitch, Retro & Chữ', vfx: 'VFX năng lượng', body: 'Hiệu ứng cơ thể',
};

export const EFFECT_LIBRARY = {
  // Nhóm 1: bắt nhịp và biến dạng
  zoom_pop: {
    name: 'Zoom Giật Mượt', group: 'beat', trigger: 'beat', duration: 0.45, easing: 'fastBurst', requiresBodyMask: false,
    layers: [{ type: 'scale', from: 1.35, to: 1 }, { type: 'radial_blur', from: 8, to: 0 }, { type: 'exposure', from: 0.3, to: 0, frames: 3 }],
  },
  impact_shake: {
    name: 'Rung Lắc Có Lực', group: 'beat', trigger: 'beat', duration: 0.35, easing: 'dampedSpring', requiresBodyMask: false,
    layers: [{ type: 'translate_xy', amp: 18, decay: true }, { type: 'rotate', amp: 1.5 }, { type: 'scale', base: 1.08 }, { type: 'motion_blur', dir: 'random', max: 10 }],
  },
  velocity_curve: {
    name: 'Đẩy Tốc Độ', group: 'beat', trigger: 'clip', duration: 0.8, easing: 'fastSlowFast', requiresBodyMask: false,
    layers: [{ type: 'time_warp', points: [[0, 3], [0.5, 0.3], [1, 2.5]] }, { type: 'frame_blend', blur: 0.4 }],
  },
  pull_in_hole: {
    name: 'Hút Tâm / Hố Đen', group: 'beat', trigger: 'lead', duration: 0.5, easing: 'easeInOutExpo', requiresBodyMask: false,
    layers: [{ type: 'scale', curve: [1, 0.85, 1.4] }, { type: 'lens_distortion', fisheye: 0.35 }, { type: 'vignette', max: 0.7 }],
  },
  bass_flash: {
    name: 'Chớp Đen Nhịp Bass', group: 'beat', trigger: 'beat', duration: 0.3, easing: 'easeOut', requiresBodyMask: false,
    layers: [{ type: 'scale', pop: 1.06 }, { type: 'contrast', boost: 0.15 }, { type: 'exposure', curve: [-0.8, 0.6, 0] }],
  },

  // Nhóm 2: chuyển cảnh
  whip_pan: {
    name: 'Quay Mờ Ngang', group: 'transition', trigger: 'cut', duration: 0.35, easing: 'whip', requiresBodyMask: false,
    layers: [{ type: 'translate_x', from: -1, to: 1 }, { type: 'scale', curve: [1, 1.15, 1] }, { type: 'directional_blur', angle: 0, max: 25 }],
  },
  zoom_through: {
    name: 'Zoom Xuyên', group: 'transition', trigger: 'cut', duration: 0.4, easing: 'easeInOut', requiresBodyMask: false,
    layers: [{ type: 'clip_zoom', clip: 2, scale: [0.5, 1], opacity: [0, 1] }, { type: 'clip_zoom', clip: 1, scale: [1, 2.2], opacity: [1, 0], blur: [0, 15] }],
  },
  white_flash: {
    name: 'Chớp Trắng', group: 'transition', trigger: 'cut', duration: 0.3, easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'clip_swap' }, { type: 'exposure', curve: [0, 0.8, 0] }, { type: 'overlay_color', color: '#FFFFFF', blend: 'screen', opacity: [0, 1, 0] }],
  },
  film_roll: {
    name: 'Cuộn Phim', group: 'transition', trigger: 'cut', duration: 0.45, easing: 'easeInOut', requiresBodyMask: false,
    layers: [{ type: 'translate_y', frames: 3 }, { type: 'film_strip_divider', height: 20 }, { type: 'directional_blur', angle: 90, max: 12 }],
  },
  mirror_slide: {
    name: 'Lật Gương', group: 'transition', trigger: 'cut', duration: 0.5, easing: 'easeInOutBack', requiresBodyMask: false,
    layers: [{ type: 'scale_x', curve: [1, 0, -1] }, { type: 'tile_repeat', mirrors: 2 }, { type: 'blur', peak: 8 }],
  },
  slash_wipe: {
    name: 'Chém Xéo', group: 'transition', trigger: 'cut', duration: 0.4, easing: 'easeInOutExpo', requiresBodyMask: false,
    layers: [{ type: 'slash_mask', angle: -28, gap: 26 }, { type: 'slash_line', color: '#7FD6FF', width: 7 }, { type: 'exposure', curve: [0, 0.25, 0] }],
  },

  // Nhóm 3: ánh sáng và không khí
  light_leak: {
    name: 'Vệt Sáng Chéo', group: 'light', trigger: 'loop', duration: 1, easing: 'easeInOut', requiresBodyMask: false,
    layers: [{ type: 'drift', speed: 0.15 }, { type: 'gradient_overlay', colors: ['#FF7A00', '#FFD500', 'transparent'], angle: 45, bokeh: 10 }, { type: 'blend_mode', mode: 'screen', opacity: [0.35, 0.65, 0.35], gain: 1.3 }],
  },
  soft_glow: {
    name: 'Phát Sáng Mộng Mơ', group: 'light', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'high_pass_threshold', limit: 0.7 }, { type: 'gaussian_blur', radius: 20 }, { type: 'blend_mode', mode: 'screen', opacity: 0.4, gain: 2 }],
  },
  vintage_film: {
    name: 'Màu Phim Cổ Điển', group: 'light', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'color_grade', shadows: '#1A2520', highlights: '#F5F0E6', fade: 0.22 }, { type: 'vignette', radius: 0.6, darkness: 0.4 }, { type: 'film_grain', noise: 0.15 }],
  },
  chromatic_glow: {
    name: 'Hào Quang Ảo', group: 'light', trigger: 'beat', duration: 0.8, easing: 'easeOut', requiresBodyMask: false,
    layers: [{ type: 'blur', radius: 5, mix: 0.55, blend: 'screen' }, { type: 'rgbSplit', offset: 3 }, { type: 'contrast', offset: -0.1 }],
  },
  sparkle_blink: {
    name: 'Lấp Lánh Sao', group: 'light', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'highlight_detect', count: 8 }, { type: 'rotation', speed: 0.12 }, { type: 'star_flare', blades: 4, scale: [0, 1.2, 0], size: 90 }],
  },
  cinematic_fog: {
    name: 'Sương Điện Ảnh', group: 'light', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'contrast', offset: -0.12 }, { type: 'fog', color: '#B9C8D6', opacity: 0.55, speed: 0.02 }, { type: 'vignette', amount: 0.35 }],
  },

  // Nhóm 4: glitch, retro và chữ
  rgb_split_glitch: {
    name: 'Tách Màu RGB', group: 'glitch', trigger: 'beat', duration: 0.25, easing: 'easeOut', requiresBodyMask: false,
    layers: [{ type: 'rgbSplit', r_offset: -8, b_offset: 8 }, { type: 'horizontal_jitter', freq: 15, amp: 4 }, { type: 'scanlines', opacity: 0.12 }],
  },
  digital_glitch: {
    name: 'Lỗi Sóng TV', group: 'glitch', trigger: 'beat', duration: 0.4, easing: 'easeOut', requiresBodyMask: false,
    layers: [{ type: 'slice_displacement', bands: 8, shift_max: 25 }, { type: 'rgbSplit', offset: 6 }, { type: 'color_invert_flash', frames: 1 }],
  },
  rec_camera: {
    name: 'Khung Máy Quay Cũ', group: 'glitch', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'vignette', amount: 0.3 }, { type: 'overlay_borders', style: 'corner-brackets' }, { type: 'rec_dot', color: '#FF0000', blink_hz: 1 }],
  },
  handheld_shake: {
    name: 'Rung Máy Cầm Tay', group: 'glitch', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'perlin_noise', amp_x: 4, amp_y: 3 }, { type: 'subtle_tilt', max_deg: 0.4 }, { type: 'scale', base: 1.04 }],
  },
  text_pop_typewriter: {
    name: 'Chữ Bật Nảy & Gõ Phím', group: 'glitch', trigger: 'text', duration: 0.5, easing: 'popBack', requiresBodyMask: false,
    layers: [{ type: 'scale', from: 0, to: 1.15, final: 1 }, { type: 'opacity', from: 0, to: 1 }, { type: 'typewriter' }, { type: 'drop_shadow', blur: 12, offset_y: 4 }],
  },

  // Nhóm 5: VFX năng lượng
  ember_sparks: {
    name: 'Tàn Lửa Bay', group: 'vfx', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: false,
    layers: [{ type: 'heat_glow', color: '#FF6A1A', opacity: 0.35 }, { type: 'sparks', mode: 'rise', count: 48, size: 3.2, speed: 0.32 }],
  },
  impact_flash_arc: {
    name: 'Chớp Va Chạm', group: 'vfx', trigger: 'beat', duration: 0.5, easing: 'fastBurst', requiresBodyMask: false,
    layers: [{ type: 'scale', from: 1.12, to: 1 }, { type: 'exposure', from: 0.4, to: 0, frames: 4 }, { type: 'arc_slash', count: 3, colors: ['#FFF3D6', '#FFB057', '#6EC8FF'] }, { type: 'sparks', mode: 'burst', count: 42, size: 3, reach: 0.75 }],
  },
  shockwave_ring: {
    name: 'Sóng Xung Kích', group: 'vfx', trigger: 'beat', duration: 0.7, easing: 'fastBurst', requiresBodyMask: false,
    layers: [{ type: 'shade', opacity: 0.35 }, { type: 'shockwave', color: '#8FD8FF', rim: '#FFB066', bend: 0.09, reach: 0.95 }, { type: 'sparks', mode: 'burst', count: 48, size: 2.8, reach: 0.95 }, { type: 'exposure', from: 0.4, to: 0, frames: 3 }],
  },
  lightning_arc: {
    name: 'Tia Điện', group: 'vfx', trigger: 'beat', duration: 0.6, easing: 'easeOut', requiresBodyMask: false,
    layers: [{ type: 'shade', opacity: 0.5 }, { type: 'lightning', color: '#58B8FF', accent: '#FFA95C', radius: 0.36, branches: 7 }, { type: 'sparks', mode: 'burst', count: 24, size: 2.4, reach: 0.6 }],
  },

  // Nhóm 6: hiệu ứng cơ thể
  subject_color_pop: {
    name: 'Người Màu, Nền Xám', group: 'body', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: true,
    layers: [{ type: 'background_mono', darken: 0.28 }, { type: 'subject_vivid', boost: 0.3 }],
  },
  mirror_body_split: {
    name: 'Tách Đôi Soi Gương', group: 'body', trigger: 'beat', duration: 0.9, easing: 'fastBurst', requiresBodyMask: true,
    layers: [{ type: 'shade', opacity: 0.3 }, { type: 'mirror_split', gap: 0.27, colors: ['#36E4FF', '#FF5BD0'] }],
  },
  neon_body_outline: {
    name: 'Viền Neon Cơ Thể', group: 'body', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: true,
    layers: [{ type: 'shade', opacity: 0.45 }, { type: 'body_outline', colors: ['#38E1FF', '#E45CFF'], width: 5 }],
  },
  motion_clone_trail: {
    name: 'Bóng Dư Chuyển Động', group: 'body', trigger: 'continuous', duration: 'continuous', easing: 'linear', requiresBodyMask: true,
    layers: [{ type: 'shade', opacity: 0.5 }, { type: 'clone_trail', copies: 3, gap: 0.12, colors: ['#38E1FF', '#8B6CFF', '#FF5BD0'] }, { type: 'body_outline', colors: ['#38E1FF', '#E45CFF'], width: 4 }],
  },
};

export const layerOf = (id, type) => EFFECT_LIBRARY[id]?.layers.find((x) => x.type === type) ?? null;

// ---------- Đồ nghề ----------

const REF = 720;
// Cường độ 0,8 trên thanh trượt cho ra đúng thông số trong EFFECT_LIBRARY; kéo hết cỡ thì mạnh hơn một phần tư.
export const NORMAL_INTENSITY = 0.8;
export const MAX_SPARKS = 72;
const FRAME_SEC = 1 / 30;
const TAU = Math.PI * 2;

const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (k) => k * k * (3 - 2 * k);
// Số giả ngẫu nhiên cố định theo thứ tự.
const roll = (n, salt = 0) => { const v = Math.sin(n * 127.1 + salt * 311.7 + 17.3) * 43758.5453; return v - Math.floor(v); };
// Đường gấp khúc qua các giá trị cách đều nhau.
function along(values, k) {
  if (!Array.isArray(values)) return values;
  const at = clamp(k) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(at));
  return lerp(values[i], values[i + 1], at - i);
}
const wobble = (x, salt) => { const i = Math.floor(x); return lerp(roll(i, salt), roll(i + 1, salt), smooth(x - i)) * 2 - 1; };
const tint = (hex, alpha) => `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${clamp(alpha)})`;

const newCanvas = (w, h) => (typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h));
const pads = new Map();
// Canvas nháp dùng lại theo tên. Luôn trả về bút đã xóa sạch và về trạng thái gốc.
function pad(name, w, h) {
  const [wide, tall] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  let pen = pads.get(name);
  if (!pen) pads.set(name, pen = newCanvas(wide, tall).getContext('2d'));
  if (pen.canvas.width !== wide || pen.canvas.height !== tall) Object.assign(pen.canvas, { width: wide, height: tall });
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.globalAlpha = 1;
  pen.globalCompositeOperation = 'source-over';
  pen.clearRect(0, 0, wide, tall);
  return pen;
}

function stamp(pen, image, mode = 'source-over', alpha = 1, x = 0, y = 0, w = pen.canvas.width, h = pen.canvas.height) {
  pen.globalCompositeOperation = mode;
  pen.globalAlpha = clamp(alpha);
  pen.drawImage(image, x, y, w, h);
  pen.globalCompositeOperation = 'source-over';
  pen.globalAlpha = 1;
}

function wash(pen, style, mode = 'source-over', alpha = 1) {
  pen.globalCompositeOperation = mode;
  pen.globalAlpha = clamp(alpha);
  pen.fillStyle = style;
  pen.fillRect(0, 0, pen.canvas.width, pen.canvas.height);
  pen.globalCompositeOperation = 'source-over';
  pen.globalAlpha = 1;
}

const copyOf = (s, name = 'copy') => {
  const pen = pad(name, s.w, s.h);
  pen.drawImage(s.pen.canvas, 0, 0);
  return pen.canvas;
};

// Làm nhòe bằng cách thu nhỏ rồi chồng các bản lệch nhau, không dùng ctx.filter vì Safari trên iPhone không có.
// `solid`: hình phủ kín khung, nên mép được đắp bằng chính hình đó thay vì mờ dần.
function blurred(image, sigma, w, h, solid, name = 'blur') {
  const shrink = 2 ** clamp(Math.floor(Math.log2(Math.max(1, sigma / 1.6))), 0, 4);
  const [sw, sh] = [w / shrink, h / shrink];
  let from = image;
  for (let f = 2; f < shrink; f *= 2) {
    const half = pad(`${name}-half${f}`, w / f, h / f);
    half.drawImage(from, 0, 0, half.canvas.width, half.canvas.height);
    from = half.canvas;
  }
  let [a, b] = [pad(`${name}-a`, sw, sh), pad(`${name}-b`, sw, sh)];
  a.drawImage(from, 0, 0, a.canvas.width, a.canvas.height);
  const reach = Math.sqrt(Math.max(0, sigma ** 2 - 0.3 * shrink ** 2)) / shrink / 0.559;
  if (reach < 0.05) return a.canvas;
  for (const [x, y] of [[1, 0], [0, 1]]) {
    for (const step of [reach / 2, reach / 4]) {
      b.globalCompositeOperation = 'copy';
      b.globalAlpha = 1;
      if (solid) {
        b.drawImage(a.canvas, 0, 0);
        b.globalCompositeOperation = 'source-over';
        b.drawImage(a.canvas, x * step, y * step);
        b.globalAlpha = 0.5;
      } else {
        b.globalAlpha = 0.5;
        b.drawImage(a.canvas, x * step, y * step);
        b.globalCompositeOperation = 'lighter';
      }
      b.drawImage(a.canvas, -x * step, -y * step);
      [a, b] = [b, a];
    }
  }
  a.globalAlpha = 1;
  a.globalCompositeOperation = 'source-over';
  return a.canvas;
}

// Vẽ hình đã phóng, dời, xoay. Mép hở được đắp bằng hình soi gương nên không bao giờ lộ viền đen.
function drawPlaced(pen, image, { x = 0, y = 0, scale = 1, turn = 0 }) {
  const { width: w, height: h } = pen.canvas;
  const lean = Math.abs(Math.sin(turn)) * Math.max(w / h, h / w);
  const open = Math.abs(x) / w > (scale - 1) / 2 - lean / 2 - 0.002 || Math.abs(y) / h > (scale - 1) / 2 - lean / 2 - 0.002;
  pen.save();
  pen.translate(w / 2 + x, h / 2 + y);
  pen.rotate(turn);
  pen.scale(scale, scale);
  if (open && (x || y || turn || scale < 1)) {
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      if (!i && !j) continue;
      pen.save();
      pen.translate(i * w, j * h);
      pen.scale(i ? -1 : 1, j ? -1 : 1);
      // Chồng nửa điểm ảnh để đường nối không hiện thành vạch.
      pen.drawImage(image, -w / 2 - 0.5, -h / 2 - 0.5, w + 1, h + 1);
      pen.restore();
    }
  }
  pen.drawImage(image, -w / 2, -h / 2, w, h);
  pen.restore();
}

// Mẫu nhiễu và mây tạo một lần từ dãy số cố định, nên mọi máy ra cùng một hoa văn.
const tiles = new Map();
function tile(name, side, paint) {
  if (!tiles.has(name)) {
    const pen = newCanvas(side, side).getContext('2d');
    const data = pen.createImageData(side, side);
    paint(data.data, side);
    pen.putImageData(data, 0, 0);
    tiles.set(name, pen.canvas);
  }
  return tiles.get(name);
}
const grainTile = () => tile('grain', 256, (data) => {
  let state = 20260724;
  for (let i = 0; i < data.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const v = 128 + ((state >>> 24) - 128) * 0.9;
    data[i] = data[i + 1] = data[i + 2] = v;
    data[i + 3] = 255;
  }
});
const cloudTile = () => tile('cloud', 256, (data, side) => {
  const octave = (x, y, cells, salt) => {
    const [u, v] = [(x / side) * cells, (y / side) * cells];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const at = (a, b) => roll(((a % cells) + (b % cells) * cells), salt);
    const [fu, fv] = [smooth(u - i), smooth(v - j)];
    return lerp(lerp(at(i, j), at(i + 1, j), fu), lerp(at(i, j + 1), at(i + 1, j + 1), fu), fv);
  };
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
    const v = octave(x, y, 4, 1) * 0.5 + octave(x, y, 8, 2) * 0.28 + octave(x, y, 16, 3) * 0.15 + octave(x, y, 32, 4) * 0.07;
    const i = (y * side + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = 255 * smooth(clamp((v - 0.32) / 0.42));
  }
});

// Lớp sáng vẽ ở nửa kích thước rồi cộng vào hình kèm một bản nhòe quanh nó.
function glowing(s, paint, spread = 14, strength = 1) {
  const pen = pad('light', s.w / 2, s.h / 2);
  pen.save();
  pen.scale(0.5, 0.5);
  pen.globalCompositeOperation = 'lighter';
  pen.lineCap = pen.lineJoin = 'round';
  paint(pen);
  pen.restore();
  const halo = blurred(pen.canvas, (spread * s.unit) / 2, s.w / 2, s.h / 2, false, 'halo');
  stamp(s.pen, halo, 'lighter', strength);
  stamp(s.pen, halo, 'lighter', strength * 0.6);
  stamp(s.pen, pen.canvas, 'lighter', strength);
}

// Người tách khỏi nền, đã cắt theo mặt nạ. Gọi khi chắc chắn có `s.mask`.
function cutout(s) {
  const pen = pad('body', s.w, s.h);
  pen.drawImage(s.pen.canvas, 0, 0);
  stamp(pen, s.mask, 'destination-in');
  return pen.canvas;
}

// Đường viền quanh mặt nạ, tô chuyển màu từ trái sang phải.
function outlineOf(s, colors, width, name = 'outline') {
  const k = Math.min(1, 480 / Math.min(s.w, s.h));
  const [w, h] = [s.w * k, s.h * k];
  const reach = width * s.unit * k;
  const pen = pad(name, w, h);
  for (let i = 0; i < 16; i += 1) pen.drawImage(s.mask, Math.cos((i / 16) * TAU) * reach, Math.sin((i / 16) * TAU) * reach, w, h);
  stamp(pen, s.mask, 'destination-out');
  const paint = pen.createLinearGradient(w * 0.15, 0, w * 0.85, 0);
  colors.forEach((color, i) => paint.addColorStop(colors.length > 1 ? i / (colors.length - 1) : 0, color));
  wash(pen, paint, 'source-in');
  return pen.canvas;
}

const bell = (k) => Math.sin(clamp(k) * Math.PI);

// ---------- Chuyển động của khung: gộp lại rồi vẽ một lần ----------

const GEOMETRY = {
  scale(g, layer, s) {
    let value = 1;
    if (layer.curve) value = along(layer.curve, s.cut ? s.k : s.e);
    else if (layer.base) value = layer.base;
    else if (layer.pop) value = lerp(layer.pop, 1, s.e);
    else value = lerp(layer.from, layer.to, s.e);
    g.scale *= Math.max(0.05, 1 + (value - 1) * s.amount);
  },
  translate_xy(g, { amp, decay }, s) {
    const angle = roll(s.seed, 5) * TAU;
    const swing = decay ? EASINGS.dampedSpring(s.k) * 2.2 : 1;
    g.x += Math.cos(angle) * amp * s.unit * swing * s.amount;
    g.y += Math.sin(angle) * amp * s.unit * swing * s.amount;
  },
  rotate(g, { amp }, s) {
    g.turn += ((amp * Math.PI) / 180) * EASINGS.dampedSpring(s.k) * 2.2 * (roll(s.seed, 6) < 0.5 ? -1 : 1) * s.amount;
  },
  perlin_noise(g, { amp_x: ax, amp_y: ay }, s) {
    const t = s.timeSec * (1.2 + s.speed * 3.6);
    g.x += (wobble(t, s.seed + 1) * 0.7 + wobble(t * 2.7, s.seed + 2) * 0.3) * ax * 1.8 * s.unit * s.amount;
    g.y += (wobble(t * 1.1, s.seed + 3) * 0.7 + wobble(t * 2.9, s.seed + 4) * 0.3) * ay * 1.8 * s.unit * s.amount;
  },
  subtle_tilt(g, { max_deg: max }, s) {
    g.turn += wobble(s.timeSec * (0.8 + s.speed * 2), s.seed + 8) * ((max * Math.PI) / 180) * s.amount;
  },
};

// ---------- Ghép hai đoạn trong chuyển cảnh ----------

const CUTS = {
  translate_x({ pen, w, h, e, a, b }) {
    // Hai cảnh nối đuôi nhau, máy quay lia một mạch từ cảnh trước sang cảnh sau.
    pen.drawImage(a, -w * e, 0, w, h);
    pen.drawImage(b, w * (1 - e), 0, w, h);
  },
  clip_zoom({ pen, w, h, unit, e, a, b }, layer) {
    const first = layer.clip === 1;
    let image = first ? a : b;
    const alpha = along(layer.opacity, e);
    const zoom = along(layer.scale, e);
    if (alpha <= 0.002) return;
    if (layer.blur && along(layer.blur, e) > 0.4) image = blurred(image, along(layer.blur, e) * unit, w, h, true, 'clip');
    // Cảnh sau lúc còn nhỏ thì phía sau là chính nó phóng lớn, không để nền đen.
    if (!first) stamp(pen, blurred(b, 24 * unit, w, h, true, 'back'), 'source-over', alpha, -w * 0.1, -h * 0.1, w * 1.2, h * 1.2);
    stamp(pen, image, 'source-over', alpha, (w - w * zoom) / 2, (h - h * zoom) / 2, w * zoom, h * zoom);
  },
  clip_swap({ pen, w, h, k, a, b }) { pen.drawImage(k < 0.5 ? a : b, 0, 0, w, h); },
  translate_y({ pen, w, h, unit, e, a, b, preset }, { frames }) {
    const bar = Math.round((preset.layers.find((x) => x.type === 'film_strip_divider')?.height ?? 0) * unit);
    const travel = e * frames * (h + bar);
    pen.fillStyle = '#0B0B0D';
    pen.fillRect(0, 0, w, h);
    for (let i = 0; i <= frames; i += 1) {
      const y = travel - i * (h + bar);
      if (y <= -h - bar || y >= h) continue;
      pen.drawImage(i % 2 ? b : a, 0, y, w, h);
      // Lỗ răng cưa trên vạch chia giữa hai khung phim.
      pen.fillStyle = '#0B0B0D';
      pen.fillRect(0, y + h, w, bar);
      pen.fillStyle = '#F3EFE4';
      const step = Math.min(w, h) / 12;
      for (let x = step / 2; x < w; x += step) pen.fillRect(x - step * 0.22, y + h + bar * 0.28, step * 0.44, bar * 0.44);
    }
  },
  scale_x({ pen, w, h, e, a, b, preset }, { curve }) {
    const value = along(curve, e) + (e > 1 ? (e - 1) * -2 : e < 0 ? -e * 2 : 0);
    const image = value >= 0 ? a : b;
    const narrow = Math.max(0.16, Math.abs(value));
    const mirrors = preset.layers.find((x) => x.type === 'tile_repeat')?.mirrors ?? 0;
    const each = Math.max(mirrors, Math.ceil((1 / narrow - 1) / 2) + 1);
    pen.save();
    pen.translate(w / 2, 0);
    pen.scale(narrow, 1);
    for (let i = -each; i <= each; i += 1) {
      pen.save();
      pen.translate(i * w, 0);
      if (i % 2) pen.scale(-1, 1);
      pen.drawImage(image, -w / 2 - 0.5, 0, w + 1, h);
      pen.restore();
    }
    pen.restore();
  },
  slash_mask(s, { angle, gap }) {
    const { pen, w, h, unit, e, a, b } = s;
    pen.drawImage(b, 0, 0, w, h);
    if (e >= 1) return;
    const lean = (angle * Math.PI) / 180;
    const long = Math.hypot(w, h);
    // Cảnh trước đứt làm hai mảnh theo đường chém rồi trượt ra hai bên.
    const apart = e * long * 0.75 + bell(e) * gap * unit;
    for (const side of [-1, 1]) {
      pen.save();
      pen.translate(w / 2, h / 2);
      pen.rotate(lean);
      pen.beginPath();
      pen.rect(-long, side < 0 ? -long - apart : apart, long * 2, long);
      pen.clip();
      pen.translate(side * e * long * 0.12, side * apart);
      pen.rotate(-lean);
      pen.drawImage(a, -w / 2, -h / 2, w, h);
      pen.restore();
    }
  },
};
// Tham số phụ của layer khác, tự nó không vẽ gì.
const HELPERS = new Set(['film_strip_divider', 'tile_repeat', 'drift', 'rotation', 'time_warp', 'typewriter', 'opacity', 'drop_shadow']);

// ---------- Layer xử lý trên hình ----------

const LAYERS = {
  // Nhòe tỏa từ tâm: mỗi lượt chồng bản phóng lớn gấp nửa lượt trước, bốn lượt bằng mười sáu mẫu.
  radial_blur(s, { from, to }) {
    const amount = lerp(from, to, s.e) * s.amount;
    if (amount < 0.2) return;
    let zoom = (amount * 4 * s.unit) / (Math.min(s.w, s.h) / 2);
    for (let i = 0; i < 4; i += 1, zoom /= 2) {
      const image = copyOf(s);
      const [w, h] = [s.w * (1 + zoom), s.h * (1 + zoom)];
      stamp(s.pen, image, 'source-over', 0.5, (s.w - w) / 2, (s.h - h) / 2, w, h);
    }
  },
  directional_blur(s, { angle, max }, peak = bell(s.k)) {
    let length = max * 4 * peak * s.amount * s.unit;
    if (length < 0.6) return;
    const [x, y] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    for (let i = 0; i < 5; i += 1, length /= 2) {
      const image = copyOf(s);
      stamp(s.pen, image, 'source-over', 1, (-x * length) / 4, (-y * length) / 4, s.w, s.h);
      stamp(s.pen, image, 'source-over', 0.5, (x * length) / 4, (y * length) / 4, s.w, s.h);
    }
  },
  motion_blur(s, { max }) {
    LAYERS.directional_blur(s, { angle: (roll(s.seed, 5) * 360) % 180, max }, (1 - s.k) ** 2);
  },
  // Chồng các bản phóng nhẹ, đậm khi đoạn đang chạy nhanh. Không lưu khung trước nên tua tới lui vẫn ra cùng một hình.
  frame_blend(s, { blur }) {
    const strength = clamp((EASINGS.fastSlowFast(s.k) - 1) / 2) * blur * s.amount;
    if (strength < 0.02) return;
    const image = copyOf(s);
    for (let i = 1; i <= 3; i += 1) {
      const zoom = 1 + i * 0.022;
      stamp(s.pen, image, 'source-over', strength / i ** 0.5, (s.w - s.w * zoom) / 2, (s.h - s.h * zoom) / 2, s.w * zoom, s.h * zoom);
    }
  },
  blur(s, { radius, peak, mix = 1, blend = 'source-over' }) {
    const sigma = (peak ? peak * bell(s.k) : radius * (1 - s.e * 0.5)) * s.amount * s.unit;
    if (sigma < 0.4) return;
    const alpha = peak ? 1 : mix * (1 - s.k) * s.amount;
    stamp(s.pen, blurred(s.pen.canvas, sigma, s.w, s.h, true), blend, alpha);
  },
  exposure(s, { from, to, frames, curve }) {
    const value = (curve ? along(curve, s.k) : lerp(from, to, clamp(s.sec / (frames * FRAME_SEC)))) * s.amount;
    if (value < 0) wash(s.pen, '#000', 'source-over', -value);
    else if (value > 0.004) {
      stamp(s.pen, copyOf(s), 'lighter', value);
      wash(s.pen, '#FFF', 'screen', value * 0.35);
    }
  },
  contrast(s, { boost, offset }) {
    const fade = s.preset.trigger === 'beat' ? 1 - s.k : 1;
    if (boost) stamp(s.pen, copyOf(s), 'overlay', boost * 2.4 * fade * s.amount);
    else wash(s.pen, '#8A8C94', 'source-over', -offset * fade * s.amount);
  },
  vignette(s, { max, amount, radius = 0.55, darkness }) {
    const strength = (max ? max * s.e : darkness ?? amount) * s.amount;
    const reach = Math.hypot(s.w, s.h) / 2;
    const shade = s.pen.createRadialGradient(s.w / 2, s.h / 2, reach * radius * 0.7, s.w / 2, s.h / 2, reach);
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(0.55, `rgba(0, 0, 0, ${clamp(strength * 0.42)})`);
    shade.addColorStop(1, `rgba(0, 0, 0, ${clamp(strength * 1.15)})`);
    wash(s.pen, shade);
  },
  // Mắt cá: các vòng tròn đồng tâm, vòng càng gần tâm phóng càng lớn.
  lens_distortion(s, { fisheye }) {
    const force = clamp(fisheye * s.e * s.amount, 0, 0.6);
    if (force < 0.01) return;
    const image = copyOf(s);
    const reach = Math.hypot(s.w, s.h) / 2;
    const rings = 36;
    for (let i = rings - 1; i > 0; i -= 1) {
      const r = i / rings;
      const zoom = 1 / (1 - force * (1 - r * r));
      s.pen.save();
      s.pen.beginPath();
      s.pen.arc(s.w / 2, s.h / 2, r * reach, 0, TAU);
      s.pen.clip();
      s.pen.drawImage(image, (s.w - s.w * zoom) / 2, (s.h - s.h * zoom) / 2, s.w * zoom, s.h * zoom);
      s.pen.restore();
    }
  },
  overlay_color(s, { color, blend, opacity }) { wash(s.pen, color, blend, along(opacity, s.k) * s.amount); },

  // Tách ba kênh màu bằng canvas nháp rồi cộng lại lệch nhau. Chỉ sáu lượt vẽ, không đọc điểm ảnh nên nhẹ trên máy tầm trung.
  rgbSplit(s, { offset = 0, r_offset: left = -offset, b_offset: right = offset }) {
    const force = s.fade * s.amount * s.unit * 1.6;
    if (Math.max(Math.abs(left), Math.abs(right)) * force < 0.3) return;
    const image = copyOf(s);
    s.pen.fillStyle = '#000';
    s.pen.fillRect(0, 0, s.w, s.h);
    for (const [color, shift] of [['#FF0000', left], ['#00FF00', 0], ['#0000FF', right]]) {
      const channel = pad('channel', s.w, s.h);
      // Lớp nền không lệch để hai mép khung không mất một màu.
      channel.drawImage(image, 0, 0);
      channel.drawImage(image, shift * force, shift * force * 0.12);
      wash(channel, color, 'multiply');
      stamp(s.pen, channel.canvas, 'lighter');
    }
  },
  horizontal_jitter(s, { freq, amp }) {
    const step = Math.floor(s.timeSec * freq + 1e-3) + s.seed;
    const image = copyOf(s);
    for (let i = 0; i < 9; i += 1) {
      const y = roll(step * 13 + i, 21) * s.h;
      const tall = (0.006 + 0.05 * roll(step * 13 + i, 22) ** 2) * s.h;
      const shift = (roll(step * 13 + i, 23) - 0.5) * 2 * amp * 9 * s.unit * s.amount * s.fade;
      s.pen.drawImage(image, 0, y, s.w, tall, shift, y, s.w, tall);
    }
  },
  scanlines(s, { opacity }) {
    const step = 4 * s.unit;
    s.pen.fillStyle = `rgba(0, 0, 0, ${clamp(opacity * 1.6 * s.amount)})`;
    s.pen.beginPath();
    for (let y = 0; y < s.h; y += step) s.pen.rect(0, y, s.w, step / 2);
    s.pen.fill();
  },
  slice_displacement(s, { bands, shift_max: max }) {
    const step = Math.floor(s.timeSec * 18 + 1e-3) + s.seed;
    const image = copyOf(s);
    let y = 0;
    for (let i = 0; i < bands; i += 1) {
      const tall = i === bands - 1 ? s.h - y : (s.h / bands) * (0.45 + 1.1 * roll(step * 7 + i, 31));
      const shift = roll(step * 7 + i, 32) < 0.3 ? 0 : (roll(step * 7 + i, 33) - 0.5) * 2 * max * 3 * s.unit * s.amount * s.fade;
      if (tall <= 0 || y >= s.h) break;
      s.pen.drawImage(image, 0, y, s.w, tall, shift, y, s.w, tall);
      if (shift) s.pen.drawImage(image, 0, y, s.w, tall, shift - Math.sign(shift) * s.w, y, s.w, tall);
      y += tall;
    }
  },
  color_invert_flash(s, { frames }) {
    if (s.sec < frames * FRAME_SEC - 1e-4) wash(s.pen, '#FFF', 'difference', s.amount);
  },

  // Dải sáng cam vàng chạy chéo từ góc trên trái, hai đầu cháy sáng, rải vài đốm tròn.
  gradient_overlay(s, { colors, angle, bokeh }) {
    const pen = pad('overlay', s.w / 4, s.h / 4);
    const { width: w, height: h } = pen.canvas;
    const speed = (s.preset.layers.find((x) => x.type === 'drift')?.speed ?? 0) * (0.5 + s.speed);
    const slide = Math.sin(s.timeSec * speed * TAU + s.seed) * 0.16;
    const [hot, warm] = colors;
    pen.globalCompositeOperation = 'lighter';
    pen.save();
    pen.translate(w * (0.5 + slide * 0.5), h * (0.5 + slide));
    pen.rotate(Math.atan2(h * Math.sin((angle * Math.PI) / 180), w * Math.cos((angle * Math.PI) / 180)));
    const long = Math.hypot(w, h);
    const band = Math.min(w, h) * 0.34;
    const beam = pen.createLinearGradient(0, -band, 0, band);
    beam.addColorStop(0, tint(hot, 0));
    beam.addColorStop(0.3, tint(hot, 0.5));
    beam.addColorStop(0.5, tint(warm, 0.8));
    beam.addColorStop(0.72, tint(hot, 0.42));
    beam.addColorStop(1, tint(hot, 0));
    pen.fillStyle = beam;
    pen.fillRect(-long, -band, long * 2, band * 2);
    pen.restore();
    const spot = (x, y, r, color, alpha) => {
      const light = pen.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, tint(color, alpha));
      light.addColorStop(1, tint(color, 0));
      pen.fillStyle = light;
      pen.fillRect(x - r, y - r, r * 2, r * 2);
    };
    const wide = Math.max(w, h);
    spot(w * (0.02 + slide), 0, wide * 0.5, '#FFE2A0', 1);
    spot(w * (0.86 - slide * 0.6), h * 0.84, wide * 0.36, '#FF5A1C', 0.9);
    for (let i = 0; i < bokeh; i += 1) {
      const u = roll(i, 41);
      const off = (roll(i, 42) - 0.5) * 0.42;
      const blink = 0.55 + 0.45 * Math.sin(s.timeSec * (0.6 + roll(i, 43)) * 2 + i * 1.7);
      const r = Math.min(w, h) * (0.012 + 0.04 * roll(i, 44));
      pen.fillStyle = tint('#FFD28A', 0.45 * blink);
      pen.beginPath();
      pen.arc(w * (u + slide * 0.7 + off * 0.5), h * (u + slide - off), r, 0, TAU);
      pen.fill();
    }
    s.overlay = pen.canvas;
  },
  // Giữ riêng vùng sáng hơn `limit`: color-burn với màu xám cho đúng 1 - (1 - c) / (1 - limit).
  high_pass_threshold(s, { limit }) {
    const pen = pad('overlay', s.w / 4, s.h / 4);
    pen.drawImage(s.pen.canvas, 0, 0, pen.canvas.width, pen.canvas.height);
    const gray = Math.round((1 - limit) * 255);
    wash(pen, `rgb(${gray}, ${gray}, ${gray})`, 'color-burn');
    s.overlay = pen.canvas;
  },
  gaussian_blur(s, { radius }) {
    if (s.overlay) s.overlay = blurred(s.overlay, (radius * s.unit) / 4, s.w / 4, s.h / 4, true, 'soft');
    else stamp(s.pen, blurred(s.pen.canvas, radius * s.unit * s.amount, s.w, s.h, true, 'soft'));
  },
  blend_mode(s, { mode, opacity, gain = 1 }) {
    if (!s.overlay) return;
    let alpha = along(opacity, s.k) * s.amount * gain;
    // Mỗi lượt vẽ chỉ đậm tối đa 1 nên phần vượt quá được chồng thêm lượt nữa.
    for (; alpha > 0.004; alpha -= 1) stamp(s.pen, s.overlay, mode, alpha);
    s.overlay = null;
  },
  color_grade(s, { shadows, highlights, fade }) {
    wash(s.pen, '#808080', 'saturation', fade * s.amount);
    wash(s.pen, highlights, 'multiply', s.amount);
    wash(s.pen, shadows, 'screen', s.amount);
    wash(s.pen, '#FFB65C', 'soft-light', 0.16 * s.amount);
  },
  film_grain(s, { noise }) {
    // Cỡ hạt gắn với khung hình chứ không với điểm ảnh, nên Preview nhỏ và MP4 lớn có cùng hoa văn.
    const size = 256 * 1.5 * s.unit;
    const step = Math.floor(s.timeSec * 30 + 1e-3);
    const [dx, dy] = [roll(step, 51) * size, roll(step, 52) * size];
    s.pen.globalCompositeOperation = 'overlay';
    s.pen.globalAlpha = clamp(noise * 1.3 * s.amount);
    for (let x = -dx; x < s.w; x += size) for (let y = -dy; y < s.h; y += size) s.pen.drawImage(grainTile(), x, y, size, size);
    s.pen.globalCompositeOperation = 'source-over';
    s.pen.globalAlpha = 1;
  },

  // Tìm điểm sáng: chia khung thành tám ô, mỗi ô lấy trọng tâm của phần sáng nên ngôi sao bám êm theo hình.
  highlight_detect(s, { count }) {
    const [cols, rows] = s.w >= s.h ? [4, count / 4] : [2, count / 2];
    const side = 12;
    const pen = pad('probe', cols * side, rows * side);
    pen.drawImage(s.pen.canvas, 0, 0, cols * side, rows * side);
    const { data } = pen.getImageData(0, 0, cols * side, rows * side);
    s.spots = [];
    for (let c = 0; c < cols * rows; c += 1) {
      const [cx, cy] = [(c % cols) * side, Math.floor(c / cols) * side];
      let [sum, sx, sy, top] = [0, 0, 0, 0];
      for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
        const i = ((cy + y) * cols * side + cx + x) * 4;
        const light = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255;
        const weight = Math.max(0, light - 0.35) ** 4;
        sum += weight;
        sx += weight * (cx + x + 0.5);
        sy += weight * (cy + y + 0.5);
        top = Math.max(top, light);
      }
      if (sum > 0) s.spots.push({ x: (sx / sum / (cols * side)) * s.w, y: (sy / sum / (rows * side)) * s.h, light: smooth(clamp((top - 0.45) / 0.35)), n: c });
    }
  },
  star_flare(s, { blades, scale, size }) {
    const spin = (s.preset.layers.find((x) => x.type === 'rotation')?.speed ?? 0) * s.timeSec;
    glowing(s, (pen) => {
      for (const { x, y, light, n } of s.spots ?? []) {
        const life = (s.timeSec * (0.35 + s.speed * 0.8) * (0.8 + roll(n, 61) * 0.5) + roll(n, 62)) % 1;
        const r = along(scale, life) * size * (0.55 + 0.75 * roll(n, 63)) * s.unit * light * Math.sqrt(s.amount);
        if (r < 1) continue;
        pen.save();
        pen.translate(x, y);
        pen.rotate(spin + roll(n, 64) * 0.5);
        for (let i = 0; i < blades; i += 1) {
          const angle = (i / blades) * TAU;
          const long = i % 2 ? r * 0.7 : r;
          pen.fillStyle = 'rgba(255, 246, 222, 0.95)';
          pen.beginPath();
          pen.moveTo(Math.cos(angle) * long, Math.sin(angle) * long);
          pen.lineTo(Math.cos(angle + 0.7) * r * 0.07, Math.sin(angle + 0.7) * r * 0.07);
          pen.lineTo(0, 0);
          pen.lineTo(Math.cos(angle - 0.7) * r * 0.07, Math.sin(angle - 0.7) * r * 0.07);
          pen.fill();
        }
        pen.restore();
      }
    }, 7, 0.9);
  },
  fog(s, { color, opacity, speed }) {
    const pen = pad('overlay', s.w / 4, s.h / 4);
    const { width: w, height: h } = pen.canvas;
    const side = Math.max(w, h);
    for (const [size, pace, alpha] of [[1.5, 1, 0.75], [0.9, -1.7, 0.6]]) {
      const cell = side * size;
      const shift = (((s.timeSec * speed * (0.4 + s.speed * 1.2) * pace + roll(s.seed, size)) % 1) + 1) % 1;
      pen.globalAlpha = alpha;
      for (let x = -shift * cell; x < w; x += cell) for (let y = -cell * 0.2; y < h; y += cell) pen.drawImage(cloudTile(), x, y, cell, cell);
    }
    // Dày ở dưới và hai mép, thưa dần lên cao để không che mặt người.
    const veil = pen.createLinearGradient(0, 0, 0, h);
    veil.addColorStop(0, 'rgba(0, 0, 0, 0.35)');
    veil.addColorStop(0.45, 'rgba(0, 0, 0, 0.45)');
    veil.addColorStop(1, 'rgba(0, 0, 0, 1)');
    wash(pen, veil, 'destination-in');
    wash(pen, color, 'source-in');
    stamp(s.pen, pen.canvas, 'screen', opacity * s.amount * 1.3);
  },

  overlay_borders(s) {
    const { pen, w, h, unit } = s;
    const [edge, arm] = [44 * unit, 74 * unit];
    pen.save();
    pen.globalAlpha = clamp(0.35 + 0.6 * s.amount);
    pen.strokeStyle = '#FFF';
    pen.lineWidth = 4 * unit;
    pen.beginPath();
    for (const [x, y, dx, dy] of [[edge, edge, 1, 1], [w - edge, edge, -1, 1], [edge, h - edge, 1, -1], [w - edge, h - edge, -1, -1]]) {
      pen.moveTo(x + dx * arm, y);
      pen.lineTo(x, y);
      pen.lineTo(x, y + dy * arm);
    }
    pen.moveTo(w / 2 - 22 * unit, h / 2);
    pen.lineTo(w / 2 + 22 * unit, h / 2);
    pen.moveTo(w / 2, h / 2 - 22 * unit);
    pen.lineTo(w / 2, h / 2 + 22 * unit);
    pen.stroke();
    pen.restore();
  },
  rec_dot(s, { color, blink_hz: hz }) {
    const { pen, unit } = s;
    const [x, y, u] = [84 * unit, 88 * unit, 26 * unit];
    if ((((s.timeSec * hz) % 1) + 1) % 1 < 0.5) {
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(x, y, u * 0.5, 0, TAU);
      pen.fill();
    }
    // Chữ REC vẽ bằng nét, không phụ thuộc phông chữ của máy.
    pen.save();
    pen.translate(x + u * 1.05, y - u * 0.5);
    pen.scale(u, u);
    pen.strokeStyle = '#FFF';
    pen.lineWidth = 0.15;
    pen.lineJoin = pen.lineCap = 'round';
    pen.beginPath();
    for (const line of [
      [0, 1, 0, 0, 0.42, 0, 0.55, 0.12, 0.55, 0.4, 0.42, 0.52, 0, 0.52], [0.28, 0.52, 0.56, 1],
      [1.42, 0, 0.9, 0, 0.9, 1, 1.42, 1], [0.9, 0.5, 1.32, 0.5], [2.28, 0.16, 2.12, 0, 1.88, 0, 1.74, 0.16, 1.74, 0.84, 1.88, 1, 2.12, 1, 2.28, 0.84],
    ]) for (let i = 0; i < line.length; i += 2) pen[i ? 'lineTo' : 'moveTo'](line[i], line[i + 1]);
    pen.stroke();
    pen.restore();
  },

  heat_glow(s, { color, opacity }) {
    const flicker = 0.85 + 0.15 * wobble(s.timeSec * 5, s.seed + 71);
    const heat = s.pen.createLinearGradient(0, s.h, 0, s.h * 0.35);
    heat.addColorStop(0, tint(color, opacity * flicker * s.amount));
    heat.addColorStop(1, tint(color, 0));
    wash(s.pen, heat, 'screen');
  },
  // Hạt lửa. `rise`: bay lên liên tục theo timeSec. `burst`: văng ra từ tâm theo progress. Số hạt không bao giờ vượt MAX_SPARKS.
  sparks(s, { mode, count, size, speed = 0.3, reach = 0.8 }) {
    const total = Math.min(MAX_SPARKS, Math.round(count * clamp(s.amount, 0, 1.25)));
    const { w, h, unit } = s;
    const long = Math.min(w, h);
    glowing(s, (pen) => {
      for (let i = 0; i < total; i += 1) {
        const n = i + s.seed * 53;
        const near = 0.45 + 0.9 * roll(n, 81);
        let [x, y, vx, vy, life] = [0, 0, 0, 0, 0];
        if (mode === 'burst') {
          const angle = roll(n, 82) * TAU;
          const far = reach * long * (0.35 + 0.75 * roll(n, 83));
          const gone = 1 - (1 - s.k) ** 2.6;
          [vx, vy] = [Math.cos(angle) * far, Math.sin(angle) * far * 0.9];
          x = w / 2 + vx * gone;
          y = h * 0.56 + vy * gone + long * 0.16 * s.k * s.k;
          [vx, vy] = [vx * (1 - s.k) * 0.12, vy * (1 - s.k) * 0.12 + long * 0.012 * s.k];
          life = (1 - s.k) ** 0.8 * Math.min(1, s.k * 7);
        } else {
          const pace = speed * (0.35 + s.speed * 1.3) * (0.6 + 0.8 * roll(n, 82));
          const at = (((s.timeSec * pace + roll(n, 83)) % 1) + 1) % 1;
          const sway = (when) => Math.sin(when * 7 + n) * 0.035 + Math.sin(when * 3.1 + n * 2.3) * 0.06;
          x = w * (roll(n, 84) * 1.1 - 0.05 + at * 0.12) + sway(at) * long;
          y = h * (1.04 - at * 1.12);
          vx = w * 0.12 * 0.018 + (sway(at + 0.018) - sway(at)) * long;
          vy = -h * 1.12 * 0.018;
          life = Math.min(1, at * 7) * (1 - at) ** 0.7 * (0.65 + 0.35 * Math.sin(s.timeSec * 17 + n * 5));
        }
        const thick = size * near * unit;
        pen.strokeStyle = `rgba(255, ${Math.round(110 + 70 * roll(n, 85))}, 40, ${clamp(life)})`;
        pen.lineWidth = thick * 1.7;
        pen.beginPath();
        pen.moveTo(x - vx, y - vy);
        pen.lineTo(x, y);
        pen.stroke();
        pen.strokeStyle = `rgba(255, 232, 178, ${clamp(life)})`;
        pen.lineWidth = thick * 0.8;
        pen.beginPath();
        pen.moveTo(x - vx * 0.5, y - vy * 0.5);
        pen.lineTo(x, y);
        pen.stroke();
      }
    }, 6, 0.95);
  },
  shade(s, { opacity }) {
    const fade = s.preset.trigger === 'beat' ? (1 - s.k) ** 1.4 : 1;
    // Phủ xanh đen giống nền của ảnh mẫu, để ánh sáng neon và tia lửa nổi lên.
    wash(s.pen, '#0B1220', 'source-over', opacity * fade * s.amount);
  },
  arc_slash(s, { count, colors }) {
    const { w, h, e, k } = s;
    const long = Math.min(w, h);
    glowing(s, (pen) => {
      for (let i = 0; i < count; i += 1) {
        const r = long * (0.24 + 0.13 * i) * (0.7 + 0.5 * e);
        const alpha = clamp((1 - k) ** 1.3 * 1.2 - i * 0.08);
        pen.save();
        pen.translate(w / 2, h * 0.52);
        pen.rotate(roll(s.seed + i, 91) * TAU + e * 1.6 * (i % 2 ? -1 : 1));
        pen.scale(1, 0.82);
        // Lưỡi liềm: phần giữa hai cung lệch tâm.
        for (const [grow, color, a] of [[1.7, colors[(i + 1) % colors.length], 0.45], [1, colors[i % colors.length], 0.9]]) {
          const thick = long * 0.028 * grow * (1 - k * 0.6);
          pen.fillStyle = tint(color, alpha * a * 0.8 * s.amount);
          pen.beginPath();
          pen.arc(0, 0, r, -1.05, 1.05);
          pen.quadraticCurveTo(r + thick * 0.2 - thick * 2, 0, Math.cos(1.05) * r, -Math.sin(1.05) * r);
          pen.fill();
        }
        pen.restore();
      }
      const core = pen.createRadialGradient(w / 2, h * 0.52, 0, w / 2, h * 0.52, long * 0.5);
      core.addColorStop(0, tint('#FFF1D0', (1 - k) ** 4 * 0.6 * s.amount));
      core.addColorStop(0.35, tint('#FFA648', (1 - k) ** 4 * 0.3 * s.amount));
      core.addColorStop(1, tint('#FFA648', 0));
      pen.fillStyle = core;
      pen.fillRect(0, 0, w, h);
    }, 12, 0.6);
  },
  // Vệt sáng chạy dọc hai mép vết chém.
  slash_line(s, { color, width }) {
    const power = bell(s.e) ** 0.5;
    if (power < 0.02) return;
    const long = Math.hypot(s.w, s.h);
    const { angle, gap } = s.preset.layers.find((x) => x.type === 'slash_mask');
    const apart = s.e * long * 0.75 + bell(s.e) * gap * s.unit;
    glowing(s, (pen) => {
      pen.translate(s.w / 2, s.h / 2);
      pen.rotate((angle * Math.PI) / 180);
      for (const side of [-1, 1]) for (const [thick, style] of [[width * 2.4, tint(color, 0.55 * power)], [width * 0.8, tint('#FFFFFF', power)]]) {
        pen.strokeStyle = style;
        pen.lineWidth = thick * s.unit;
        pen.beginPath();
        pen.moveTo(-long, side * apart);
        pen.lineTo(long, side * apart);
        pen.stroke();
      }
    }, 14, 0.9);
  },
  // Vành sóng nở ra: hình trong vành bị bẻ cong, viền xanh trắng pha cam, thêm vòng sóng nằm dưới đất.
  shockwave(s, { color, rim, bend, reach }) {
    const { w, h, k, e, unit } = s;
    const long = Math.min(w, h);
    const [cx, cy] = [w / 2, h * 0.52];
    const r = long * (0.08 + reach * 0.62 * e);
    const power = (1 - k) ** 1.2 * s.amount;
    const thick = long * 0.13 * (1 - k * 0.5);
    const image = copyOf(s);
    for (let i = 0; i < 5; i += 1) {
      const zoom = 1 + bend * power * Math.sin(((i + 0.5) / 5) * Math.PI);
      s.pen.save();
      s.pen.beginPath();
      s.pen.arc(cx, cy, r + thick * (0.5 - i / 5), 0, TAU);
      s.pen.arc(cx, cy, Math.max(0, r + thick * (0.5 - (i + 1) / 5)), 0, TAU, true);
      s.pen.clip();
      s.pen.drawImage(image, cx - cx * zoom, cy - cy * zoom, w * zoom, h * zoom);
      s.pen.restore();
    }
    const ragged = (pen, radius, flat, rough, salt) => {
      pen.beginPath();
      for (let i = 0; i <= 72; i += 1) {
        const angle = (i / 72) * TAU;
        const jag = 1 + (roll((i % 72) + s.seed * 7, salt) - 0.5) * rough;
        pen[i ? 'lineTo' : 'moveTo'](cx + Math.cos(angle) * radius * jag, (flat ? h * 0.8 : cy) + Math.sin(angle) * radius * jag * (flat ? 0.24 : 1));
      }
      pen.closePath();
    };
    glowing(s, (pen) => {
      for (const [radius, flat, rough, paint, width, alpha, salt] of [
        [r * 1.03, false, 0.05, rim, 9, 0.6, 101], [r, false, 0.035, color, 13, 0.7, 102], [r * 0.985, false, 0.02, '#FFFFFF', 4, 1, 103],
        [r * 1.35, true, 0.03, color, 7, 0.6, 104], [r * 0.95, true, 0.04, rim, 6, 0.55, 105],
      ]) {
        ragged(pen, radius, flat, rough, salt);
        pen.strokeStyle = tint(paint, alpha * power);
        pen.lineWidth = width * unit * (1.1 - k * 0.6);
        pen.stroke();
      }
      const core = pen.createRadialGradient(cx, cy, 0, cx, cy, r);
      core.addColorStop(0, tint(color, 0.45 * power * (1 - k)));
      core.addColorStop(1, tint(color, 0));
      pen.fillStyle = core;
      pen.beginPath();
      pen.arc(cx, cy, r, 0, TAU);
      pen.fill();
    }, 16, 0.9);
  },
  lightning(s, { color, accent, radius, branches }) {
    const { w, h, k, unit } = s;
    const long = Math.min(w, h);
    const [cx, cy] = [w / 2, h * 0.52];
    // Tia đổi hình 15 lần mỗi giây.
    const step = Math.floor(s.timeSec * 15 + 1e-3) + s.seed * 11;
    const power = (1 - k) ** 0.7 * s.amount * (0.7 + 0.3 * roll(step, 111));
    const r = long * radius * (0.75 + 0.35 * s.e);
    const bolts = [];
    for (let ring = 0; ring < 2; ring += 1) {
      const points = [];
      for (let i = 0; i <= 54; i += 1) {
        const angle = (i / 54) * TAU + ring;
        const jag = 1 + (roll((i % 54) + step * 5, 112 + ring) - 0.5) * 0.2 + (roll(Math.floor((i % 54) / 6) + step, 114 + ring) - 0.5) * 0.16;
        points.push([cx + Math.cos(angle) * r * jag, cy + Math.sin(angle) * r * jag * 1.06]);
      }
      bolts.push([points, ring ? accent : color, ring ? 0.75 : 1]);
    }
    for (let i = 0; i < branches; i += 1) {
      const angle = (i / branches) * TAU + roll(step + i, 116);
      const far = long * (0.18 + 0.4 * roll(step + i, 117));
      const points = [];
      for (let j = 0; j <= 9; j += 1) {
        const at = r * 0.95 + (far * j) / 9;
        const side = (roll(j + i * 17 + step, 118) - 0.5) * long * 0.075 * (j ? 1 : 0);
        points.push([cx + Math.cos(angle) * at - Math.sin(angle) * side, cy + Math.sin(angle) * at + Math.cos(angle) * side]);
      }
      bolts.push([points, i % 3 === 2 ? accent : color, 0.8]);
    }
    glowing(s, (pen) => {
      for (const [points, paint, strength] of bolts) {
        for (const [width, style] of [[11, tint(paint, 0.3 * power * strength)], [5, tint(paint, 0.85 * power * strength)], [2, `rgba(255, 255, 255, ${clamp(power * strength)})`]]) {
          pen.beginPath();
          points.forEach(([x, y], i) => pen[i ? 'lineTo' : 'moveTo'](x, y));
          pen.strokeStyle = style;
          pen.lineWidth = width * unit;
          pen.stroke();
        }
      }
      const core = pen.createRadialGradient(cx, cy, 0, cx, cy, r * 1.1);
      core.addColorStop(0, tint(color, 0.4 * power));
      core.addColorStop(1, tint(color, 0));
      pen.fillStyle = core;
      pen.fillRect(0, 0, w, h);
    }, 15, 0.95);
  },

  // ----- Cơ thể: mỗi layer có nhánh riêng khi thiếu `s.mask` -----
  background_mono(s, { darken }) {
    const image = copyOf(s, 'keep');
    wash(s.pen, '#808080', 'saturation', s.amount);
    wash(s.pen, '#0B1220', 'source-over', darken * s.amount);
    const front = pad('front', s.w, s.h);
    front.drawImage(image, 0, 0);
    if (s.mask) stamp(front, s.mask, 'destination-in');
    else {
      // Không biết người ở đâu thì giữ màu trong vùng bầu dục giữa khung, mép mềm.
      front.globalCompositeOperation = 'destination-in';
      front.translate(s.w / 2, s.h * 0.52);
      front.scale(s.w * 0.36, s.h * 0.44);
      const oval = front.createRadialGradient(0, 0, 0.55, 0, 0, 1);
      oval.addColorStop(0, '#000');
      oval.addColorStop(1, 'rgba(0, 0, 0, 0)');
      front.fillStyle = oval;
      front.fillRect(-4, -4, 8, 8);
      front.setTransform(1, 0, 0, 1, 0, 0);
    }
    s.front = front.canvas;
    stamp(s.pen, s.front);
  },
  subject_vivid(s, { boost }) {
    if (!s.front) return;
    const vivid = pad('vivid', s.w, s.h);
    vivid.drawImage(s.front, 0, 0);
    stamp(vivid, s.front, 'overlay', boost * 1.4 * s.amount);
    stamp(vivid, s.front, 'destination-in');
    stamp(s.pen, vivid.canvas);
  },
  mirror_split(s, { gap, colors }) {
    const open = bell(Math.min(1, s.e * 0.5 + s.k * 0.5)) * s.amount;
    if (!s.mask) {
      // Dự phòng: nửa trái khung soi sang phải, đường ghép mờ dần để không lộ vạch.
      const image = copyOf(s);
      const flip = pad('front', s.w, s.h);
      flip.translate(s.w, 0);
      flip.scale(-1, 1);
      flip.drawImage(image, 0, 0);
      flip.setTransform(1, 0, 0, 1, 0, 0);
      const half = flip.createLinearGradient(s.w * 0.47, 0, s.w * 0.53, 0);
      half.addColorStop(0, 'rgba(0, 0, 0, 0)');
      half.addColorStop(1, '#000');
      wash(flip, half, 'destination-in');
      stamp(s.pen, flip.canvas, 'source-over', open);
      return;
    }
    const body = cutout(s);
    colors.forEach((color, i) => {
      const side = i ? 1 : -1;
      const twin = pad('front', s.w, s.h);
      twin.drawImage(body, 0, 0);
      wash(twin, color, 'source-atop', 0.34);
      s.pen.save();
      s.pen.globalAlpha = clamp(open * 1.1, 0, 0.92);
      // Hai bản soi gương tách khỏi người và trượt ra hai bên.
      s.pen.translate(s.w / 2 + side * open * gap * Math.min(s.w, s.h * 1.2), 0);
      s.pen.scale(-1, 1);
      s.pen.drawImage(twin.canvas, -s.w / 2, 0);
      s.pen.restore();
    });
    s.pen.drawImage(body, 0, 0);
  },
  body_outline(s, { colors, width }) {
    const pulse = 0.88 + 0.12 * Math.sin(s.timeSec * (2 + s.speed * 6));
    if (!s.mask) {
      // Dự phòng: khung neon bo góc quanh hình.
      const edge = Math.min(s.w, s.h) * 0.06;
      glowing(s, (pen) => {
        const paint = pen.createLinearGradient(0, 0, s.w, s.h);
        colors.forEach((color, i) => paint.addColorStop(i / Math.max(1, colors.length - 1), color));
        for (const [style, thick] of [[paint, width * 1.6], ['rgba(255, 255, 255, 0.9)', width * 0.5]]) {
          pen.strokeStyle = style;
          pen.lineWidth = thick * s.unit;
          pen.beginPath();
          pen.roundRect(edge, edge, s.w - edge * 2, s.h - edge * 2, edge);
          pen.stroke();
        }
      }, 16, pulse * s.amount);
      return;
    }
    const line = outlineOf(s, colors, width);
    const halo = blurred(line, (14 * s.unit * line.width) / s.w, line.width, line.height, false, 'halo');
    for (let i = 0; i < 3; i += 1) stamp(s.pen, halo, 'lighter', pulse * s.amount * 0.9);
    stamp(s.pen, line, 'lighter', pulse * s.amount);
    stamp(s.pen, outlineOf(s, ['#FFFFFF'], width * 0.45, 'edge'), 'lighter', 0.75 * s.amount);
  },
  clone_trail(s, { copies, gap, colors }) {
    const sway = 1 + 0.16 * Math.sin(s.timeSec * (1.2 + s.speed * 4));
    const reach = gap * Math.min(s.w, s.h) * sway;
    if (!s.mask) {
      // Dự phòng: cả khung để lại bóng mờ lệch hai bên.
      const image = copyOf(s);
      for (let i = copies; i >= 1; i -= 1) for (const side of [-1, 1]) {
        const ghost = pad('front', s.w, s.h);
        ghost.drawImage(image, 0, 0);
        wash(ghost, colors[(side < 0 ? 0 : colors.length - 1)], 'multiply', 0.6);
        stamp(s.pen, ghost.canvas, 'screen', (0.34 / i) * s.amount, side * i * reach * 0.45, 0, s.w, s.h);
      }
      return;
    }
    const body = cutout(s);
    // Mọi bóng dư gộp vào hai lớp nhỏ rồi mới phóng lên khung một lần, nên thêm bóng không làm chậm máy.
    const line = outlineOf(s, ['#FFFFFF'], 3, 'trail');
    const { width: w, height: h } = line;
    const step = (reach * w) / s.w;
    const halo = blurred(line, (8 * s.unit * w) / s.w, w, h, false, 'halo');
    const [glow, ghosts] = [pad('trail-glow', w, h), pad('trail-ghost', w, h)];
    for (let i = copies; i >= 1; i -= 1) {
      for (const side of [-1, 1]) {
        const color = i === 1 && colors.length > 2 ? colors[1] : side < 0 ? colors[0] : colors.at(-1);
        const alpha = clamp((1.1 - i * 0.24) * s.amount);
        const one = pad('trail-one', w, h);
        one.drawImage(body, 0, 0, w, h);
        wash(one, color, 'source-atop', 0.55);
        stamp(ghosts, one.canvas, 'source-over', alpha * 0.35, side * i * step, 0);
        const edge = pad('trail-one', w, h);
        edge.globalCompositeOperation = 'lighter';
        edge.drawImage(halo, 0, 0, w, h);
        edge.drawImage(halo, 0, 0, w, h);
        edge.drawImage(line, 0, 0);
        wash(edge, color, 'source-in');
        stamp(glow, edge.canvas, 'lighter', alpha, side * i * step, 0);
      }
    }
    stamp(s.pen, ghosts.canvas);
    stamp(s.pen, glow.canvas, 'lighter');
    s.pen.drawImage(body, 0, 0);
  },
};

export const LAYER_TYPES = new Set([...Object.keys(GEOMETRY), ...Object.keys(CUTS), ...Object.keys(LAYERS), ...HELPERS]);

// ---------- Hàm chính ----------

// Trong chuyển cảnh, điểm giữa của đường chuyển động phải rơi đúng vào chỗ cắt, tức là đúng beat.
const middles = new Map();
function centred(name, k) {
  if (!middles.has(name)) {
    let [low, high] = [0, 1];
    for (let i = 0; i < 24; i += 1) {
      const middle = (low + high) / 2;
      if (EASINGS[name](middle) < 0.5) low = middle;
      else high = middle;
    }
    middles.set(name, Math.log((low + high) / 2) / Math.log(0.5));
  }
  return EASINGS[name](k ** middles.get(name));
}

/**
 * Vẽ một khung hình đã áp preset lên `ctx`, phủ kín canvas của nó.
 * `frame`: canvas hoặc ảnh nguồn, không được là canvas của `ctx`.
 * `state`: { progress 0..1, timeSec, intensity 0..1, speed 0..1, seed, personMask, nextFrame }
 *   personMask: canvas có kênh alpha là vùng người, phủ cùng khung với `frame`; thiếu thì dùng cách vẽ dự phòng.
 *   nextFrame: hình của đoạn sau, chỉ dùng cho nhóm chuyển cảnh.
 * Trả về false khi không có preset đó hoặc preset không vẽ trên khung; lúc này `ctx` nhận nguyên hình gốc.
 */
export function renderEffectFrame(ctx, frame, presetId, state = {}) {
  const { width: w, height: h } = ctx.canvas;
  const preset = EFFECT_LIBRARY[presetId];
  const { progress = 0, timeSec = 0, intensity = NORMAL_INTENSITY, speed = 0.5, seed = 1, personMask = null, nextFrame = null } = state;
  const cut = preset?.trigger === 'cut';
  const k = clamp(progress);
  const amount = Math.max(0, intensity) / NORMAL_INTENSITY;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (!preset || preset.trigger === 'text' || (!cut && amount === 0) || (cut && (k <= 0 || k >= 1))) {
    ctx.drawImage(cut && k >= 1 && nextFrame ? nextFrame : frame, 0, 0, w, h);
    ctx.restore();
    return false;
  }
  const timed = typeof preset.duration === 'number';
  const s = {
    pen: ctx, w, h, unit: Math.min(w, h) / REF, preset, cut, k, amount, speed, seed: Math.floor(seed), timeSec: timeSec + 60,
    e: cut ? centred(preset.easing, k) : EASINGS[preset.easing](k),
    sec: timed ? k * preset.duration : timeSec,
    fade: preset.trigger === 'beat' ? 1 - k : cut ? bell(k) : 1,
    a: frame, b: nextFrame ?? frame, mask: personMask, overlay: null, spots: null, front: null,
  };
  const moves = preset.layers.filter((x) => GEOMETRY[x.type]);
  if (cut) {
    ctx.clearRect(0, 0, w, h);
    for (const layer of preset.layers) CUTS[layer.type]?.(s, layer);
  }
  if (!cut || moves.length) {
    const g = { x: 0, y: 0, scale: 1, turn: 0 };
    for (const layer of moves) GEOMETRY[layer.type](g, layer, s);
    drawPlaced(ctx, cut ? copyOf(s) : frame, g);
    if (s.mask && moves.length) {
      const pen = pad('mask', w / 2, h / 2);
      drawPlaced(pen, s.mask, { ...g, x: g.x / 2, y: g.y / 2 });
      s.mask = pen.canvas;
    }
  }
  for (const layer of preset.layers) LAYERS[layer.type]?.(s, layer);
  ctx.restore();
  return true;
}

const POP_OVER = Math.max(...Array.from({ length: 101 }, (_, i) => EASINGS.popBack(i / 100))) - 1;
// Chữ bật nảy kèm gõ phím. `k` chạy 0..1; trả về độ phóng, độ rõ, phần chữ đã gõ và bóng đổ (px trên khung 720).
export function textPopAt(k) {
  const [scale, opacity, , shadow] = EFFECT_LIBRARY.text_pop_typewriter.layers;
  const at = clamp(k);
  const eased = EASINGS[EFFECT_LIBRARY.text_pop_typewriter.easing](at);
  // Kéo phần vọt đó cho đúng đỉnh `to`.
  const size = eased <= 1 ? lerp(scale.from, scale.final, eased) : scale.final + ((eased - 1) / POP_OVER) * (scale.to - scale.final);
  return { scale: Math.max(0.01, size), opacity: lerp(opacity.from, opacity.to, clamp(at * 3)), typed: clamp(at / 0.85), shadow: { blur: shadow.blur, y: shadow.offset_y, alpha: 0.6 * (1 - at ** 3) } };
}

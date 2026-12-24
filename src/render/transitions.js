import { EFFECT_LIBRARY, renderEffectFrame } from './effects_library.js';

// Trộn hình của hai đoạn. `k` chạy từ 0 (đoạn trước) tới 1 (đoạn sau).
export const TRANSITION_NAMES = {
  dissolve: 'Hòa tan', fade: 'Qua màu đen', slide: 'Trượt', zoom: 'Phóng', whip: 'Quét nhanh',
  glitch: 'Nhiễu', lightLeak: 'Lóe sáng', flash: 'Chớp trắng', wipe: 'Gạt ngang', ink: 'Loang mực',
  circle: 'Mở tròn', blinds: 'Rèm lá', push: 'Đẩy lên', spin: 'Xoay', pixel: 'Vỡ khối', clock: 'Kim đồng hồ', doors: 'Mở cửa',
  blurFade: 'Nhòe dần', cover: 'Phủ trang', shake: 'Rung lắc', shrink: 'Thu về', strips: 'Cắt so le', diamond: 'Ô thoi', lineWipe: 'Gạt vạch sáng',
  ...Object.fromEntries(Object.entries(EFFECT_LIBRARY).filter(([, { trigger }]) => trigger === 'cut').map(([id, { name }]) => [id, name])),
};

// Các giọt mực loang dần. Vị trí cố định nên Preview và bản xuất giống hệt nhau.
const DROPS = Array.from({ length: 26 }, (_, i) => {
  const r = (n) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
  return { x: r(1), y: r(2), delay: r(3) * 0.55, size: 0.24 + r(4) * 0.4 };
});

let veil;
function inkVeil(w, h, k, spread) {
  veil ??= new OffscreenCanvas(2, 2);
  if (veil.width !== w || veil.height !== h) Object.assign(veil, { width: w, height: h });
  const ctx = veil.getContext('2d');
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  const reach = Math.max(w, h);
  for (const drop of DROPS) {
    const grow = Math.min(1, Math.max(0, (k - drop.delay) / (1 - drop.delay)));
    const radius = reach * drop.size * grow ** 0.7 * spread;
    if (radius < 1) continue;
    const ink = ctx.createRadialGradient(drop.x * w, drop.y * h, 0, drop.x * w, drop.y * h, radius);
    ink.addColorStop(0, '#000');
    ink.addColorStop(0.72, '#000');
    ink.addColorStop(0.86, 'rgba(0, 0, 0, 0.45)');
    ink.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, w, h);
  }
  return ctx;
}

// Hiện `image` chỉ bên trong đường viền do `outline` vẽ.
function reveal(ctx, image, w, h, outline) {
  ctx.save();
  ctx.beginPath();
  outline(ctx);
  ctx.clip();
  ctx.drawImage(image, 0, 0, w, h);
  ctx.restore();
}

let tiny;
// `share`: cạnh khối theo phần của cạnh ngắn, nên số khối như nhau ở mọi độ phân giải.
function drawBlocks(ctx, image, share, w, h) {
  const size = Math.min(w, h) * share;
  tiny ??= new OffscreenCanvas(2, 2);
  const [tw, th] = [Math.max(1, Math.round(w / size)), Math.max(1, Math.round(h / size))];
  if (tiny.width !== tw || tiny.height !== th) Object.assign(tiny, { width: tw, height: th });
  const small = tiny.getContext('2d');
  small.imageSmoothingQuality = 'high';
  small.drawImage(image, 0, 0, tw, th);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tiny, 0, 0, w, h);
  ctx.restore();
}

export function mix(ctx, a, b, type, k, w, h) {
  if (EFFECT_LIBRARY[type]) {
    renderEffectFrame(ctx, a, type, { progress: k, timeSec: k, nextFrame: b });
    return;
  }
  const draw = (image, { x = 0, y = 0, scale = 1, turn = 0, alpha = 1, filter = 'none' } = {}) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.filter = filter;
    ctx.translate(w / 2 + x, h / 2 + y);
    ctx.rotate(turn);
    ctx.scale(scale, scale);
    ctx.drawImage(image, -w / 2, -h / 2, w, h);
    ctx.restore();
  };
  const half = k < 0.5;
  const peak = 1 - Math.abs(k * 2 - 1);
  switch (type) {
    case 'fade':
      draw(half ? a : b, { alpha: 1 - peak });
      break;
    case 'slide':
      draw(a, { x: -w * k });
      draw(b, { x: w * (1 - k) });
      break;
    case 'zoom':
      draw(a, { scale: 1 + k * 0.8 });
      draw(b, { scale: 1.4 - 0.4 * k, alpha: k });
      break;
    case 'whip':
      draw(a, { x: -w * k, filter: `blur(${peak * w * 0.03}px)` });
      draw(b, { x: w * (1 - k), filter: `blur(${peak * w * 0.03}px)` });
      break;
    case 'glitch': {
      const image = half ? a : b;
      draw(image);
      const rows = 12;
      for (let i = 0; i < rows; i++) {
        const shift = Math.sin(i * 12.9898 + Math.floor(k * 8) * 78.233) * w * 0.12 * peak;
        const y = (i * h) / rows;
        ctx.drawImage(image, 0, (i * image.height) / rows, image.width, image.height / rows, shift, y, w, h / rows);
      }
      break;
    }
    case 'lightLeak': {
      draw(a);
      draw(b, { alpha: k });
      const glow = ctx.createRadialGradient(w * k, h * 0.35, 0, w * k, h * 0.35, h * 0.7);
      glow.addColorStop(0, `rgba(255, 214, 130, ${peak})`);
      glow.addColorStop(1, 'rgba(212, 120, 38, 0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      break;
    }
    case 'flash':
      draw(half ? a : b);
      ctx.save();
      ctx.globalAlpha = peak ** 1.5;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      break;
    case 'wipe':
      draw(a);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * k, h);
      ctx.clip();
      ctx.drawImage(b, 0, 0, w, h);
      ctx.restore();
      break;
    case 'lineWipe': {
      draw(a);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * k, h);
      ctx.clip();
      ctx.drawImage(b, 0, 0, w, h);
      // Cảnh mới sáng dần lên từ bóng tối trong lúc vạch chạy qua.
      ctx.fillStyle = `rgba(0, 0, 0, ${0.75 * Math.max(0, 1 - k * 2.2)})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(w * k - w * 0.004, 0, k > 0 && k < 1 ? w * 0.008 : 0, h);
      break;
    }
    case 'ink': {
      draw(a);
      // Viền mực đen đi trước, hình mới hiện ra phía sau nó.
      inkVeil(w, h, k, 1.12);
      draw(veil, { alpha: Math.min(1, peak * 2.2) });
      const front = inkVeil(w, h, k, 1);
      front.globalCompositeOperation = 'source-in';
      front.drawImage(b, 0, 0, w, h);
      draw(veil);
      if (k > 0.85) draw(b, { alpha: (k - 0.85) / 0.15 });
      break;
    }
    case 'circle':
      draw(a);
      reveal(ctx, b, w, h, () => ctx.arc(w / 2, h / 2, (Math.hypot(w, h) / 2) * k, 0, Math.PI * 2));
      break;
    case 'diamond':
      draw(a);
      reveal(ctx, b, w, h, () => {
        const cell = Math.min(w, h) / 6;
        for (let y = cell / 2; y < h + cell; y += cell) {
          for (let x = cell / 2; x < w + cell; x += cell) {
            const grow = Math.min(1, Math.max(0, k * 2 - (x / w + y / h) / 2)) * cell * 1.02;
            if (grow <= 0) continue;
            ctx.moveTo(x, y - grow);
            ctx.lineTo(x + grow, y);
            ctx.lineTo(x, y + grow);
            ctx.lineTo(x - grow, y);
            ctx.closePath();
          }
        }
      });
      break;
    case 'blinds':
      draw(a);
      reveal(ctx, b, w, h, () => {
        const slat = h / 9;
        for (let y = 0; y < h; y += slat) ctx.rect(0, y, w, slat * k);
      });
      break;
    case 'clock':
      draw(a);
      reveal(ctx, b, w, h, () => {
        ctx.moveTo(w / 2, h / 2);
        ctx.arc(w / 2, h / 2, Math.hypot(w, h) / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(k, 0.9999));
      });
      break;
    case 'push':
      draw(a, { y: -h * k });
      draw(b, { y: h * (1 - k) });
      break;
    case 'cover':
      draw(a, { x: -w * k * 0.25 });
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${0.5 * k})`;
      ctx.fillRect(0, 0, w, h);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = w * 0.05;
      ctx.drawImage(b, w * (1 - k), 0, w, h);
      ctx.restore();
      break;
    case 'spin': {
      // Phóng đủ lớn để góc khung không lộ nền trong lúc xoay.
      const cover = 1 + peak * 1.2;
      const blur = `blur(${peak * w * 0.012}px)`;
      if (half) draw(a, { turn: k * Math.PI, scale: cover, filter: blur });
      else draw(b, { turn: (k - 1) * Math.PI, scale: cover, filter: blur });
      break;
    }
    case 'pixel':
      if (peak < 0.02) draw(half ? a : b);
      else drawBlocks(ctx, half ? a : b, 0.004 + peak ** 1.5 / 9, w, h);
      break;
    case 'doors': {
      draw(b, { scale: 1.15 - 0.15 * k });
      const [sw, sh] = [a.width / 2, a.height];
      ctx.drawImage(a, 0, 0, sw, sh, (-w / 2) * k, 0, w / 2, h);
      ctx.drawImage(a, sw, 0, sw, sh, w / 2 + (w / 2) * k, 0, w / 2, h);
      break;
    }
    case 'strips': {
      draw(b);
      const count = 6;
      for (let i = 0; i < count; i++) {
        const delay = (i / count) * 0.4;
        const go = Math.min(1, Math.max(0, (k - delay) / 0.6)) ** 2;
        ctx.drawImage(a, (i * a.width) / count, 0, a.width / count, a.height, (i * w) / count, (i % 2 ? 1 : -1) * go * h, w / count + 1, h);
      }
      break;
    }
    case 'blurFade': {
      const filter = `blur(${peak * Math.min(w, h) * 0.05}px)`;
      const scale = 1 + peak * 0.12;
      draw(a, { filter, scale });
      draw(b, { filter, scale, alpha: k });
      break;
    }
    case 'shake': {
      const swing = (n) => Math.sin(k * n) * peak;
      const move = { x: swing(47) * w * 0.07, y: swing(61) * h * 0.04, turn: swing(39) * 0.06, scale: 1 + peak * 0.24 };
      draw(a, move);
      draw(b, { ...move, alpha: Math.min(1, Math.max(0, (k - 0.35) / 0.3)) });
      break;
    }
    case 'shrink':
      draw(b);
      if (k < 1) draw(a, { scale: 1 - k, turn: k * 0.5, alpha: 1 - k ** 4 });
      break;
    default:
      draw(a);
      draw(b, { alpha: k });
  }
}

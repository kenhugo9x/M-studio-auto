// Trộn hình của hai đoạn. `k` chạy từ 0 (đoạn trước) tới 1 (đoạn sau).
export const TRANSITION_NAMES = {
  dissolve: 'Hòa tan', fade: 'Qua màu đen', slide: 'Trượt', zoom: 'Phóng', whip: 'Quét nhanh',
  glitch: 'Nhiễu', lightLeak: 'Lóe sáng', flash: 'Chớp trắng', wipe: 'Gạt ngang', ink: 'Loang mực',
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

export function mix(ctx, a, b, type, k, w, h) {
  const draw = (image, { x = 0, y = 0, scale = 1, alpha = 1, filter = 'none' } = {}) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.filter = filter;
    ctx.translate(w / 2 + x, h / 2 + y);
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
    default:
      draw(a);
      draw(b, { alpha: k });
  }
}

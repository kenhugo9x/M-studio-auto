// Trộn hình của hai đoạn. `k` chạy từ 0 (đoạn trước) tới 1 (đoạn sau).
export const TRANSITION_NAMES = {
  dissolve: 'Hòa tan', fade: 'Qua màu đen', slide: 'Trượt', zoom: 'Phóng', whip: 'Quét nhanh',
  glitch: 'Nhiễu', lightLeak: 'Lóe sáng',
};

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
    default:
      draw(a);
      draw(b, { alpha: k });
  }
}

// Watermark nằm trên cùng khung hình. Preview trong tab Export và bộ xuất dùng chung hàm này.
const SAFE_MARGIN = 0.05;
const MARK_WIDTH = 0.13;
const TEXT_SIZE = 0.038;

export function watermarkBox(corner, boxW, boxH, w, h) {
  const margin = Math.min(w, h) * SAFE_MARGIN;
  return {
    x: corner.endsWith('Left') ? margin : w - margin - boxW,
    y: corner.startsWith('top') ? margin : h - margin - boxH,
  };
}

export function drawWatermark(ctx, { style, corner, opacity }, mark) {
  const { width: w, height: h } = ctx.canvas;
  const short = Math.min(w, h);
  ctx.save();
  ctx.globalAlpha = opacity;
  // Bóng tối giúp dấu vàng và chữ trắng vẫn thấy được trên nền cùng màu.
  ctx.shadowColor = '#000';
  ctx.shadowBlur = short * 0.012;
  if (style === 'mark') {
    const boxW = short * MARK_WIDTH;
    const boxH = (boxW * (mark.naturalHeight || mark.height)) / (mark.naturalWidth || mark.width);
    const { x, y } = watermarkBox(corner, boxW, boxH, w, h);
    ctx.drawImage(mark, x, y, boxW, boxH);
  } else {
    const size = short * TEXT_SIZE;
    ctx.font = `600 ${size}px "Be Vietnam Pro", sans-serif`;
    ctx.textBaseline = 'top';
    const { x, y } = watermarkBox(corner, ctx.measureText('M-Studio Auto').width, size, w, h);
    ctx.fillStyle = '#fff';
    ctx.fillText('M-Studio Auto', x, y);
  }
  ctx.restore();
}

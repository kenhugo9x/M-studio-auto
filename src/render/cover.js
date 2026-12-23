// Vẽ ảnh bìa: ảnh nền phủ kín khung của dự án, chữ tự co cho vừa bề ngang.
import { COVER_Y } from '../core/timeline/cover.js';

const FONT = '"Be Vietnam Pro", sans-serif';
const LINES = 3;

function wrap(ctx, text, max) {
  const lines = [];
  for (const word of text.split(/\s+/)) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && ctx.measureText(joined).width <= max) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

export function drawCover(ctx, image, { text, color, place }) {
  const { width: w, height: h } = ctx.canvas;
  const [iw, ih] = [image.naturalWidth || image.width, image.naturalHeight || image.height];
  const scale = Math.max(w / iw, h / ih);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(image, (w - iw * scale) / 2, (h - ih * scale) / 2, iw * scale, ih * scale);
  if (!text.trim()) return;
  const short = Math.min(w, h);
  let size = short * 0.15;
  let lines;
  // Thu chữ tới khi vừa ba dòng và không chữ nào tràn ngang.
  for (;;) {
    ctx.font = `600 ${size}px ${FONT}`;
    lines = wrap(ctx, text.trim(), w * 0.88);
    if (size < short * 0.04 || (lines.length <= LINES && lines.every((l) => ctx.measureText(l).width <= w * 0.88))) break;
    size *= 0.92;
  }
  const step = size * 1.18;
  const middle = Math.min(h - (lines.length * step) / 2 - h * 0.05, Math.max((lines.length * step) / 2 + h * 0.05, h * COVER_Y[place]));
  Object.assign(ctx, { textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', lineWidth: size * 0.16, strokeStyle: '#0B0B0D', fillStyle: color });
  lines.forEach((line, i) => {
    const y = middle + (i - (lines.length - 1) / 2) * step;
    ctx.strokeText(line, w / 2, y);
    ctx.fillText(line, w / 2, y);
  });
}

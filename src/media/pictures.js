// Ảnh do app tự tạo hoặc cần vẽ lại: khung hình chụp, nhãn dán, nét vẽ và ảnh bìa hoàn chỉnh.
import { mediaOf } from '../core/timeline/time.js';
import { drawCover } from '../render/cover.js';
import { mediaUrl } from '../storage/files.js';
import { importFile } from './import.js';

const blobOf = (canvas, type, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Máy không tạo được ảnh này.'))), type, quality);
});

export async function canvasMedia(canvas, name, { type = 'image/png', quality = 0.92, art = null } = {}) {
  const blob = await blobOf(canvas, type, quality);
  const media = await importFile(new File([blob], name, { type }), ['image']);
  return art ? { ...media, art } : media;
}

// Trả về null khi dự án chưa có ảnh bìa hoặc ảnh nền không còn trên máy.
export async function paintCover(project, canvas = document.createElement('canvas'), short = 1080) {
  const { cover, settings } = project;
  const media = cover && mediaOf(project, cover.mediaId);
  const url = media && await mediaUrl(media);
  if (!url) return null;
  const image = new Image();
  image.src = url;
  await image.decode();
  await document.fonts.load('600 20px "Be Vietnam Pro"', cover.text || 'a').catch(() => null);
  const scale = short / Math.min(settings.width, settings.height);
  Object.assign(canvas, { width: Math.round(settings.width * scale), height: Math.round(settings.height * scale) });
  drawCover(canvas.getContext('2d'), image, cover);
  return canvas;
}

export async function coverJpeg(project) {
  const canvas = await paintCover(project).catch(() => null);
  return canvas && blobOf(canvas, 'image/jpeg', 0.9);
}

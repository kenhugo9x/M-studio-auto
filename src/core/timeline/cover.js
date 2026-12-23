// Ảnh bìa của dự án: một ảnh nền kèm chữ ngắn. Không nằm trên timeline nên không đổi độ dài video.
import { apply, usedMediaIds } from './edit.js';
import { addOverlay } from './layer-tools.js';
import { mediaOf } from './time.js';

export const COVER_TEXT_MAX = 60;
export const COVER_Y = { top: 0.16, middle: 0.5, bottom: 0.8 };
export const defaultCover = (mediaId) => ({ mediaId, text: '', color: '#F5C542', place: 'bottom' });

// `values` null là xóa ảnh bìa; `media` là ảnh nền mới nếu có.
export const setCover = (project, values, media = null) => apply(project, (p) => {
  if (media && !mediaOf(p, media.id)) p.media.push(media);
  if (values) p.cover = { ...defaultCover(media?.id ?? p.cover?.mediaId), ...p.cover, ...values, ...(media && { mediaId: media.id }) };
  else delete p.cover;
  const used = usedMediaIds(p);
  p.media = p.media.filter((m) => used.has(m.id));
});

// Nhãn dán và nét vẽ là lớp phủ ảnh trong suốt; `scale` 1 là vừa khít khung hình.
export function addArt(project, media, atSec, scale) {
  const added = addOverlay(project, media, atSec);
  return { ...apply(added.project, (p) => { p.overlays.find((o) => o.id === added.made).transform.scale = scale; }), made: added.made };
}

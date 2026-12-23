// Đổi tệp nguồn của một đoạn hoặc lớp phủ mà giữ nguyên chỗ trên timeline và mọi chỉnh sửa: Thay thế và Đảo chiều.
import { apply, usedMediaIds } from './edit.js';
import { findItem } from './layer-tools.js';
import { fitTail } from './source.js';
import { EditError, duration, mediaOf, round } from './time.js';

const EPS = 1e-3;

const lengthOf = (item) => item.timeRange.endSec - item.timeRange.startSec;

function need(p, id) {
  const found = findItem(p, id);
  if (!found || !['segments', 'overlays'].includes(found.kind)) throw new EditError('Chỉ dùng được với video, ảnh trên track chính hoặc lớp phủ.');
  return found.item;
}

const mediaIdOf = (item) => (item.source ?? item).mediaId;

function useMedia(p, item, media, inSec) {
  if (!mediaOf(p, media.id)) p.media.push(media);
  const at = round(Math.max(0, inSec));
  if (item.source) {
    Object.assign(item.source, { mediaId: media.id, inSec: at });
    fitTail(p, item, duration(item));
  } else Object.assign(item, { mediaId: media.id, sourceInSec: at });
}

function dropUnused(p) {
  const used = usedMediaIds(p);
  p.media = p.media.filter((m) => used.has(m.id));
}

// Tệp mới lấy từ giây 0. Độ dài ô, tốc độ, vị trí, màu, mask, hiệu ứng, keyframe và chuyển cảnh giữ nguyên.
export const replaceMedia = (project, id, media) => apply(project, (p) => {
  const item = need(p, id);
  const { source } = item;
  if (source?.freeze) Object.assign(source, { freeze: false, muted: false });
  if (media.kind === 'image') Object.assign(source ?? item, { speed: 1, ...(source && { speedCurve: null }) });
  useMedia(p, item, media, 0);
  // Lớp phủ không giữ khung cuối trên timeline, nên video mới ngắn hơn thì lớp phủ ngắn lại theo.
  if (!source && media.kind === 'video') {
    item.timeRange.endSec = round(Math.min(item.timeRange.endSec, item.timeRange.startSec + media.durationSec / item.speed));
  }
  dropUnused(p);
});

// Khoảng của tệp đang dùng mà mục này phát, tính bằng giây trong tệp đó.
export function playedRange(p, id) {
  const item = need(p, id);
  const media = mediaOf(p, mediaIdOf(item));
  if (media.kind !== 'video' || item.source?.freeze) throw new EditError('Chỉ đảo chiều được video đang chuyển động.');
  if (item.source) return { media, startSec: item.source.inSec, endSec: item.source.outSec };
  return { media, startSec: item.sourceInSec, endSec: Math.min(media.durationSec, item.sourceInSec + lengthOf(item) * item.speed) };
}

export const isReversed = (p, item) => Boolean(mediaOf(p, mediaIdOf(item))?.reversedFrom);

// Tệp đảo chiều có chứa trọn khoảng cần dùng hay không.
export const coversRange = ({ reversedFrom: from }, { media, startSec, endSec }) =>
  from.mediaId === media.id && from.startSec <= startSec + EPS && from.endSec >= endSec - EPS;

// Đổi sang tệp đảo chiều đã dựng sẵn, hoặc về tệp gốc khi mục đang đảo chiều. Giây r của tệp đảo ứng với giây (cuối khoảng - r) của tệp gốc.
export const reverseItem = (project, id, reversed = null) => apply(project, (p) => {
  const item = need(p, id);
  const { media, endSec } = playedRange(p, id);
  const from = media.reversedFrom;
  if (from) {
    const original = mediaOf(p, from.mediaId);
    if (!original) throw new EditError('Không còn tệp gốc để bỏ đảo chiều.');
    useMedia(p, item, original, from.endSec - endSec);
    dropUnused(p);
    return;
  }
  if (!reversed || !coversRange(reversed, playedRange(p, id))) throw new EditError('Tệp đảo chiều không khớp với đoạn này.');
  useMedia(p, item, reversed, reversed.reversedFrom.endSec - endSec);
});

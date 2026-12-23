// Một mục đã được người dùng chỉnh sửa hay chưa. Chỉ mục đã chỉnh mới cần hỏi lại trước khi xóa.
// Cắt ngắn hoặc dời chỗ không tính, vì tách rồi bỏ phần thừa là thao tác dựng bình thường.
import { isStill } from '../animation/motions.js';
import { centered, defaultPicture, defaultTextStyle } from '../project/defaults.js';
import { isKept } from '../auto/overrides.js';
import { findItem } from './layer-tools.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const samePicture = (picture) => same(picture, defaultPicture());
const sameTransform = (t, scale = 1) => t.position.x === 0.5 && t.position.y === 0.5 && t.scale === scale && t.rotation === 0 && t.opacity === 1;
const PARTS = ['transform', 'picture', 'lut', 'motion', 'effects', 'transition'];

export function isEdited(p, id) {
  const found = findItem(p, id);
  if (!found) return false;
  const { kind, item } = found;
  const keyed = p.keyframes.some((k) => k.targetId === id);
  if (kind === 'segments') {
    const { speed, speedCurve, volume, fadeInSec, fadeOutSec } = item.source;
    // Bản dựng theo gói có sẵn hiệu ứng và chuyển động, nên chỉ tính phần người dùng tự đổi.
    if (p.template) return PARTS.some((part) => isKept(p, id, part)) || [...p.textAnimations, ...p.overlays].some((l) => l.segmentId === id);
    return keyed || !isStill(item.motion) || speed !== 1 || Boolean(speedCurve) || volume !== 1 || fadeInSec > 0 || fadeOutSec > 0
      || item.lutOverride !== null || !sameTransform(item.transform) || !samePicture(item.picture)
      || [...p.effects, ...p.textAnimations, ...p.overlays].some((l) => l.segmentId === id);
  }
  if (kind === 'textAnimations') {
    if (p.template && /^text_line_/.test(id)) return isKept(p, id, 'edited');
    return keyed || item.text !== 'Nhập chữ' || !same(item.style, defaultTextStyle()) || !same(item.transform, centered()) || item.loop.preset !== 'none';
  }
  if (kind === 'overlays') {
    // Nhãn dán và nét vẽ có cỡ ban đầu riêng, chỉ dời hay phóng thì xóa thẳng được.
    const art = Boolean(p.media.find((m) => m.id === item.mediaId)?.art);
    return keyed || !isStill(item.motion) || (!art && !sameTransform(item.transform, 0.6)) || item.blendMode !== 'normal' || item.speed !== 1 || item.volume !== 1
      || !samePicture(item.picture);
  }
  if (kind === 'audioClips') return item.volume !== 1 || item.speed !== 1 || Boolean(item.speedCurve) || item.fadeInSec > 0 || ![0, 0.8].includes(item.fadeOutSec);
  return true;
}

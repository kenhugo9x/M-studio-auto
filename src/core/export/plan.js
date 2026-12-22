// Chia timeline thành các phần render độc lập: thân của từng đoạn và từng chuyển cảnh.
// Mỗi phần có dấu vân tay riêng, nên phần không đổi được dùng lại nguyên vẹn ở lần xuất sau.
import { segmentHash, transitionHash } from '../cache/hash.js';
import { fromFrame, toFrame, totalDuration } from '../timeline/time.js';
import { sceneAt } from '../../render/compositor.js';

export const frameCount = (p) => toFrame(p, totalDuration(p));

export function planUnits(p) {
  const units = [];
  const total = frameCount(p);
  for (let frame = 0; frame < total; frame += 1) {
    const scene = sceneAt(p, fromFrame(p, frame));
    const item = scene.transition ?? scene.from;
    const last = units.at(-1);
    if (last?.id === item.id) last.end = frame + 1;
    else {
      units.push({
        id: item.id,
        start: frame,
        end: frame + 1,
        hash: scene.transition ? transitionHash(p, item) : segmentHash(p, item),
      });
    }
  }
  return units;
}

// Điều chỉnh điểm cắt trong file gốc khi độ dài của segment trên timeline thay đổi.
import { averageSpeed, splitCurve } from './speed.js';
import { duration, mediaOf, round, setRange } from './time.js';

const LAYER_KEYS = ['textAnimations', 'overlays', 'effects'];

export const layersOf = (p, segmentId) =>
  LAYER_KEYS.flatMap((key) => p[key].filter((layer) => layer.segmentId === segmentId));

const mediaLength = (p, seg) => mediaOf(p, seg.source.mediaId)?.durationSec ?? Infinity;

// Giữ điểm vào, thay đổi điểm ra. Hết video gốc thì giữ khung hình cuối.
export function fitTail(p, seg, durationSec) {
  setRange(p, seg, seg.timeRange.startSec, durationSec);
  const length = duration(seg);
  const { source } = seg;
  if (source.freeze) {
    source.outSec = source.inSec;
    source.freezeTailSec = length;
    return;
  }
  source.outSec = round(Math.min(source.inSec + length * source.speed, mediaLength(p, seg)));
  const covered = (source.outSec - source.inSec) / source.speed;
  source.freezeTailSec = length - covered > 1e-4 ? round(length - covered) : 0;
}

// Giữ điểm cuối trên timeline, dời điểm đầu. Chữ và hiệu ứng vẫn đứng đúng chỗ trên timeline.
export function rollHead(p, seg, newStartSec) {
  const { startSec, endSec } = seg.timeRange;
  const shift = round(startSec - newStartSec);
  if (Math.abs(shift) < 1e-6) return;
  const { source } = seg;
  if (Number.isFinite(mediaLength(p, seg)) && !source.freeze) {
    source.inSec = round(Math.max(0, Math.min(source.inSec - shift * source.speed, source.outSec)));
  }
  seg.timeRange.startSec = newStartSec;
  fitTail(p, seg, endSec - newStartSec);
  shiftLayers(p, seg.id, shift);
}

export function shiftLayers(p, segmentId, delta) {
  for (const layer of layersOf(p, segmentId)) {
    layer.timeRange.startSec = round(layer.timeRange.startSec + delta);
    layer.timeRange.endSec = round(layer.timeRange.endSec + delta);
  }
  for (const scene of p.reel?.scenes ?? []) {
    if (scene.segmentId !== segmentId) continue;
    for (const part of [scene, scene.grow].filter(Boolean)) {
      part.startSec = round(part.startSec + delta);
      part.endSec = round(part.endSec + delta);
    }
    for (const cell of scene.cells) cell.atSec = round(cell.atSec + delta);
  }
  for (const key of p.keyframes) {
    if (key.targetId === segmentId) key.timeSec = round(key.timeSec + delta);
  }
}

// Phần video gốc mà đoạn thật sự phát, không tính quãng giữ khung cuối.
export const playedLength = (seg) => (seg.source.outSec - seg.source.inSec) / seg.source.speed;

// Thông số tốc độ theo dạng mà speed.js cần.
export const pace = (seg) => ({ speed: seg.source.speed, curve: seg.source.speedCurve, length: playedLength(seg) });

// Tách một đoạn có speed ramp: mỗi nửa giữ đúng phần đường tốc độ của nó.
export function splitPace(left, right, cutSec) {
  const { speedCurve, inSec, outSec, freezeTailSec } = left.source;
  if (!speedCurve) return false;
  const length = playedLength(left);
  if (cutSec >= length - 1e-6) return false;
  const [a, b] = splitCurve(speedCurve, cutSec / length);
  const middle = round(inSec + cutSec * averageSpeed(a));
  Object.assign(left.source, { speedCurve: a, speed: averageSpeed(a), outSec: middle, freezeTailSec: 0 });
  Object.assign(right.source, { speedCurve: b, speed: averageSpeed(b), inSec: middle, outSec, freezeTailSec });
  return true;
}

// Đặt nội dung vào ô thời gian mới: cắt bớt đuôi, hoặc lấy thêm đuôi rồi tới đầu video gốc.
export function fitSlot(p, seg, slotRange) {
  const slotLength = round(slotRange.endSec - slotRange.startSec);
  seg.timeRange = { ...slotRange };
  fitTail(p, seg, slotLength);
  const { source } = seg;
  if (!source.freeze && source.freezeTailSec > 0 && source.inSec > 0) {
    const borrow = Math.min(source.freezeTailSec, source.inSec / source.speed);
    source.inSec = round(source.inSec - borrow * source.speed);
    fitTail(p, seg, slotLength);
    shiftLayers(p, seg.id, round(borrow));
  }
}

// Chuyển hoặc nhân một clip giữa track chính và lớp phủ.
import { centered } from '../project/defaults.js';
import {
  anchorAt, anchorFirst, apply, copyKeyframes, createSegment, deleteSegment, newId, ripple, segmentAt, syncVideoTrack,
} from './edit.js';
import { removeItem, spanOf } from './layer-tools.js';
import { fitTail } from './source.js';
import { EditError, duration, insideBeatGrid, mediaOf, round, setRange, snapFrame, totalDuration } from './time.js';

const PIP_SCALE = 0.5;

// Lớp phủ giữ nguyên phần video, tốc độ, crop, màu, mask, tách nền, keyframe. Hiệu ứng rời và chuyển cảnh ở lại track chính.
export function segmentToOverlay(project, id, { copy = false, atSec = null } = {}) {
  const source = project.segments[segmentAt(project, id)];
  const media = mediaOf(project, source.source.mediaId);
  if (source.source.freeze && media.kind === 'video') throw new EditError('Đoạn đứng hình chưa chuyển xuống lớp phủ được.');
  if (!copy && project.segments.length === 1) throw new EditError('Track chính cần còn ít nhất một đoạn. Hãy dùng "Nhân xuống lớp phủ".');
  let made = null;
  const added = apply(project, (p) => {
    const seg = p.segments[segmentAt(p, id)];
    made = newId('overlay');
    const start = atSec === null ? seg.timeRange.startSec : snapFrame(p, Math.max(0, atSec));
    p.overlays.push({
      id: made, segmentId: null, timeRange: { startSec: start, endSec: round(start + duration(seg) - (media.kind === 'video' ? seg.source.freezeTailSec : 0)) },
      mediaId: media.id, sourceInSec: seg.source.inSec, transform: { ...structuredClone(seg.transform), scale: round(seg.transform.scale * PIP_SCALE) },
      blendMode: 'normal', picture: structuredClone(seg.picture), motion: structuredClone(seg.motion), speed: seg.source.speed, volume: seg.source.muted ? 0 : Math.min(1, seg.source.volume),
    });
    p.tracks.find((t) => t.type === 'overlay').itemIds.push(made);
    copyKeyframes(p, id, made);
    for (const key of p.keyframes) if (key.targetId === made && key.property === 'scale') key.value = round(key.value * PIP_SCALE);
  });
  const result = copy ? added : deleteSegment(added.project, id);
  const fitted = apply(result.project, (p) => {
    // Track chính ngắn lại thì lớp phủ lùi vào trong để không nằm ngoài cuối video.
    const layer = p.overlays.find((o) => o.id === made);
    const length = layer.timeRange.endSec - layer.timeRange.startSec;
    const total = totalDuration(p);
    const start = snapFrame(p, Math.max(0, Math.min(layer.timeRange.startSec, total - length)));
    layer.timeRange = { startSec: start, endSec: round(Math.min(total, start + length)) };
  });
  return { project: fitted.project, report: result.report, made };
}

export function overlayToSegment(project, id, { copy = false, atSec = null } = {}) {
  const layer = project.overlays.find((o) => o.id === id);
  if (!layer) throw new EditError('Không tìm thấy lớp phủ này.');
  const span = spanOf(project, layer);
  let made = null;
  const added = apply(project, (p, notes) => {
    const at = atSec ?? span.startSec;
    // Chèn vào điểm cắt gần nhất, không chẻ đôi đoạn đang có.
    const edges = [0, ...p.segments.map((s) => s.timeRange.endSec)];
    const index = edges.reduce((best, sec, i) => (Math.abs(sec - at) < Math.abs(edges[best] - at) ? i : best), 0);
    const seg = createSegment(mediaOf(p, layer.mediaId), p.segments.length + 1);
    made = seg.id;
    Object.assign(seg.source, { inSec: layer.sourceInSec, speed: layer.speed, volume: layer.volume || 1, muted: layer.volume === 0 });
    seg.picture = structuredClone(layer.picture);
    seg.motion = structuredClone(layer.motion);
    seg.transform = centered();
    const old = p.segments[index];
    const start = edges[index];
    seg.timeRange = { startSec: start, endSec: start };
    fitTail(p, seg, span.endSec - span.startSec);
    p.segments.splice(index, 0, seg);
    const enter = old && p.transitions.find((t) => t.toSegmentId === old.id);
    if (enter) enter.toSegmentId = seg.id;
    const exit = !old && p.transitions.find((t) => t.fromSegmentId === p.segments[index - 1]?.id && !t.toSegmentId);
    if (exit) exit.fromSegmentId = seg.id;
    const locked = p.mode === 'auto' && insideBeatGrid(p, start);
    if (locked) {
      seg.lockSync = true;
      anchorAt(p, seg, start);
    }
    if (index === 0 && p.segments[1]?.lockSync) {
      setRange(p, seg, 0, duration(seg));
      if (seg.lockSync) anchorFirst(p, seg, notes);
    }
    ripple(p, index, notes);
    syncVideoTrack(p);
  });
  const result = copy ? added : removeItem(added.project, id);
  return { project: result.project, report: added.report, made };
}

// Công cụ cho đoạn video, ảnh trên track chính. Luồng Manual không khóa nhịp nên các đoạn sau chỉ dời theo.
import { adaptFit } from '../auto/auto-edit.js';
import { noMotion } from '../animation/motions.js';
import { ASPECTS } from '../project/defaults.js';
import {
  anchorAt, anchorFirst, apply, copyKeyframes, newId, ripple, segmentAt, splitSegment, syncVideoTrack,
} from './edit.js';
import { averageSpeed, sourceOffset, SPEED_MAX, SPEED_MIN } from './speed.js';
import { fitTail, pace, playedLength, shiftLayers } from './source.js';
import { EditError, duration, insideBeatGrid, mediaOf, round, setRange, snapFrame } from './time.js';

const KEYS = { textAnimations: ['text', 'text'], overlays: ['overlay', 'overlay'], effects: ['effect', 'fx'] };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const minLength = (p) => p.settings.ripple.minSegmentSec;

// Đổi độ dài một đoạn rồi dời các đoạn sau. Đoạn khóa nhịp vẫn đứng ở beat của nó.
function relength(p, i, sec, notes) {
  fitTail(p, p.segments[i], Math.max(minLength(p), sec));
  ripple(p, i, notes);
}

function retime(project, id, change) {
  return apply(project, (p, notes) => {
    const i = segmentAt(p, id);
    const seg = p.segments[i];
    if (mediaOf(p, seg.source.mediaId).kind !== 'video' || seg.source.freeze) throw new EditError('Tốc độ chỉ áp dụng cho video đang chuyển động.');
    const played = seg.source.outSec - seg.source.inSec;
    change(seg.source);
    // Manual giữ nguyên phần video đã chọn nên độ dài đổi theo; Auto giữ ô nhịp nên phần video đổi theo.
    if (p.mode === 'manual') relength(p, i, played / seg.source.speed, notes);
    else fitTail(p, seg, duration(seg));
  });
}

export const setSpeed = (project, id, speed) => retime(project, id, (source) => {
  source.speed = round(clamp(speed, SPEED_MIN, SPEED_MAX));
  source.speedCurve = null;
});

export function setSpeedCurve(project, id, points) {
  const curve = points
    .map(([x, y]) => [round(clamp(x, 0, 1)), round(clamp(y, SPEED_MIN, SPEED_MAX))])
    .sort((a, b) => a[0] - b[0]);
  if (curve.length < 2) throw new EditError('Speed ramp cần ít nhất hai điểm.');
  curve[0][0] = 0;
  curve.at(-1)[0] = 1;
  return retime(project, id, (source) => {
    source.speedCurve = curve;
    source.speed = averageSpeed(curve);
  });
}

// Cắt bớt hoặc nới phần đầu. Đoạn vẫn bắt đầu ở chỗ cũ, các đoạn sau dồn theo.
export function trimHead(project, id, deltaSec) {
  return apply(project, (p, notes) => {
    const i = segmentAt(p, id);
    const seg = p.segments[i];
    const { source } = seg;
    const isVideo = mediaOf(p, source.mediaId).kind === 'video' && !source.freeze;
    const room = isVideo ? source.inSec / source.speed : Infinity;
    const cut = snapFrame(p, clamp(deltaSec, -room, duration(seg) - minLength(p)));
    if (!cut) return;
    if (isVideo) source.inSec = round(Math.max(0, source.inSec + cut * source.speed));
    shiftLayers(p, seg.id, -cut);
    relength(p, i, duration(seg) - cut, notes);
  });
}

// Đổi phần video được chọn mà giữ nguyên ô thời gian (slip).
export function slipSource(project, id, inSec) {
  return apply(project, (p) => {
    const seg = p.segments[segmentAt(p, id)];
    const length = mediaOf(p, seg.source.mediaId).durationSec;
    if (length === null) throw new EditError('Ảnh không có điểm vào.');
    const span = duration(seg) * seg.source.speed;
    seg.source.inSec = round(clamp(inSec, 0, Math.max(0, length - span)));
    fitTail(p, seg, duration(seg));
  });
}

function insertAfter(p, i, seg, notes) {
  const prev = p.segments[i];
  const length = duration(seg);
  p.segments.splice(i + 1, 0, seg);
  setRange(p, seg, prev.timeRange.endSec, length);
  if (prev.lockSync && insideBeatGrid(p, prev.timeRange.endSec)) {
    seg.lockSync = true;
    anchorAt(p, seg, seg.timeRange.startSec);
  } else Object.assign(seg, { lockSync: false, anchorBeatId: null, syncOffsetSec: 0 });
  const exit = p.transitions.find((t) => t.fromSegmentId === prev.id);
  if (exit) exit.fromSegmentId = seg.id;
  ripple(p, i + 1, notes);
  syncVideoTrack(p);
}

export function duplicateSegment(project, id) {
  let made = null;
  const result = apply(project, (p, notes) => {
    const i = segmentAt(p, id);
    const copy = structuredClone(p.segments[i]);
    Object.assign(copy, { id: newId('seg'), name: `${copy.name} (bản sao)`, cache: { renderHash: null, chunkPath: null } });
    made = copy.id;
    for (const [key, [track, prefix]] of Object.entries(KEYS)) {
      for (const layer of p[key].filter((l) => l.segmentId === id)) {
        const twin = { ...structuredClone(layer), id: newId(prefix), segmentId: copy.id };
        p[key].push(twin);
        p.tracks.find((t) => t.type === track).itemIds.push(twin.id);
        copyKeyframes(p, layer.id, twin.id);
      }
    }
    copyKeyframes(p, id, copy.id);
    insertAfter(p, i, copy, notes);
  });
  return { ...result, made };
}

// Dời một đoạn tới vị trí khác. Chuyển cảnh ở lại điểm cắt của nó.
export function moveSegment(project, id, toIndex) {
  return apply(project, (p, notes) => {
    const from = segmentAt(p, id);
    const to = clamp(toIndex, 0, p.segments.length - 1);
    if (from === to) return;
    const order = p.segments.map((s) => s.id);
    const [seg] = p.segments.splice(from, 1);
    p.segments.splice(to, 0, seg);
    const nowAt = (old) => (old ? p.segments[order.indexOf(old)].id : null);
    for (const t of p.transitions) {
      t.fromSegmentId = nowAt(t.fromSegmentId);
      t.toSegmentId = nowAt(t.toSegmentId);
    }
    let cursor = 0;
    for (const s of p.segments) {
      setRange(p, s, cursor, duration(s));
      cursor = s.timeRange.endSec;
      if (s.lockSync) anchorAt(p, s, s.timeRange.startSec);
    }
    const [first] = p.segments;
    if (first.lockSync) anchorFirst(p, first, notes);
    ripple(p, 0, notes);
    syncVideoTrack(p);
  });
}

// Chèn một đoạn đứng yên tại khung hình ở đầu phát.
export function freezeFrame(project, id, atSec, lengthSec = 2) {
  let made = null;
  const target = project.segments[segmentAt(project, id)];
  const { startSec, endSec } = target.timeRange;
  if (mediaOf(project, target.source.mediaId).kind !== 'video') throw new EditError('Ảnh vốn đã đứng yên.');
  const at = clamp(snapFrame(project, atSec), startSec, endSec);
  const still = target.source.freeze ? target.source.inSec : round(target.source.inSec + sourceOffset(pace(target), Math.min(at - startSec, playedLength(target))));
  const min = minLength(project);
  const cuts = at - startSec >= min && endSec - at >= min;
  const base = cuts ? splitSegment(project, at).project : project;
  const result = apply(base, (p, notes) => {
    const i = segmentAt(p, id);
    const seg = structuredClone(p.segments[i]);
    made = newId('seg');
    Object.assign(seg, { id: made, name: `${target.name} (đứng hình)`, cache: { renderHash: null, chunkPath: null } });
    Object.assign(seg.source, { inSec: still, outSec: still, speed: 1, speedCurve: null, freeze: true, freezeTailSec: lengthSec, muted: true });
    seg.motion = noMotion();
    seg.timeRange = { startSec: 0, endSec: snapFrame(p, lengthSec) };
    // Đầu phát sát mép đầu thì đoạn đứng yên nằm trước; còn lại nằm ngay sau phần bên trái.
    if (!cuts && at - startSec < min) {
      p.segments.splice(i, 0, seg);
      const enter = p.transitions.find((t) => t.toSegmentId === id);
      if (enter) enter.toSegmentId = seg.id;
      setRange(p, seg, startSec, lengthSec);
      const old = p.segments[i + 1];
      Object.assign(seg, { lockSync: old.lockSync, anchorBeatId: old.anchorBeatId, syncOffsetSec: old.syncOffsetSec });
      ripple(p, i, notes);
      syncVideoTrack(p);
    } else insertAfter(p, i, seg, notes);
    if (seg.source.freeze) fitTail(p, seg, duration(seg));
  });
  return { ...result, made };
}

// Đưa tiếng của clip thành một thanh âm thanh riêng rồi tắt tiếng clip.
export function extractAudio(project, id) {
  let made = null;
  const result = apply(project, (p) => {
    const seg = p.segments[segmentAt(p, id)];
    const media = mediaOf(p, seg.source.mediaId);
    if (media.kind !== 'video' || !media.hasAudio || seg.source.freeze) throw new EditError('Đoạn này không có tiếng để tách.');
    const { startSec } = seg.timeRange;
    made = newId('audio');
    const { inSec, speed, speedCurve, volume, fadeInSec, fadeOutSec } = seg.source;
    p.audioClips.push({
      id: made, segmentId: null, timeRange: { startSec, endSec: round(startSec + playedLength(seg)) }, mediaId: media.id,
      sourceInSec: inSec, volume, fadeInSec, fadeOutSec, role: 'voice', speed, speedCurve: structuredClone(speedCurve),
    });
    p.tracks.find((t) => t.type === 'audio').itemIds.push(made);
    seg.source.muted = true;
  });
  return { ...result, made };
}

export function setAspect(project, key) {
  if (!ASPECTS[key]) throw new EditError('Tỉ lệ khung này chưa được hỗ trợ.');
  return apply(project, (p, notes) => {
    [p.settings.width, p.settings.height] = ASPECTS[key];
    if (!p.template) return;
    // Gói tự co giãn theo khung mới; đây không phải phần người dùng sửa trên từng đoạn.
    notes.rebuilt = true;
    adaptFit(p);
  });
}

export const setBackground = (project, background) => apply(project, (p) => { Object.assign(p.settings.background, background); });

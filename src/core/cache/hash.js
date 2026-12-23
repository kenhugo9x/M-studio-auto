// Dấu vân tay nội dung. Trùng với lần render gần nhất nghĩa là không cần render lại.
import { isStill } from '../animation/motions.js';
import { mediaOf, round } from '../timeline/time.js';
import { outputOf } from '../export/output.js';
import { layersOf } from '../timeline/source.js';
import { beatClock } from '../timeline/rhythm.js';
import { reelContent } from '../reel/reel.js';

// Tăng số này khi cách dựng hình thay đổi, để các phần đã render bằng bản cũ không bị dùng lại.
const RENDERER = 4;
const BEAT_TAIL_SEC = 2;

function cyrb53(text, seed) {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join()}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${k}:${stable(value[k])}`).join()}}`;
  }
  return JSON.stringify(value);
}

const digest = (value) => {
  const text = stable(value);
  return cyrb53(text, 1) + cyrb53(text, 2);
};

// Tiếng luôn được trộn lại ở mỗi lần xuất và không nằm trong phần đã render,
// nên đổi âm lượng không buộc dựng lại hình.
const pictureOnly = ({ volume, muted, fadeInSec, fadeOutSec, ...rest }) => rest;

// Bản xuất có thể dùng lưới khung khác timeline, nên vị trí tính theo lưới của tệp xuất.
const frameAt = (p, sec) => Math.round(sec * p.export.fps);

// Bù rung và nháy sáng còn phụ thuộc kết quả phân tích của tệp gốc. Mục không dùng thì không thêm gì, để dấu vân tay cũ giữ nguyên.
const steadyOf = (p, items) => items.filter((x) => x.picture?.quality?.stabilize || x.picture?.quality?.deflicker)
  .map((x) => mediaOf(p, x.source?.mediaId ?? x.mediaId)?.steady?.id ?? null);

// Kiểu lặp bám beat phụ thuộc mốc trong đoạn, mốc ngay ngoài hai đầu và số thứ tự nhịp.
function clockContent(p, startSec, endSec) {
  const near = p.beatMarkers.map((b, i) => [round(b.timeSec - startSec), i]).filter(([at]) => at > -BEAT_TAIL_SEC && at < endSec - startSec + BEAT_TAIL_SEC);
  return near.length > 1 ? near : [round((beatClock(p.beatMarkers, startSec) ?? 0)), round((beatClock(p.beatMarkers, endSec) ?? 0))];
}

function segmentContent(p, seg) {
  const { startSec, endSec } = seg.timeRange;
  const own = layersOf(p, seg.id).map(pictureOnly);
  const shared = [...p.textAnimations, ...p.overlays, ...p.effects]
    .filter((l) => l.segmentId === null && l.timeRange.startSec < endSec && l.timeRange.endSec > startSec)
    .map((l) => ({ ...pictureOnly(l), offset: round(l.timeRange.startSec - startSec) }));
  const layers = [...own, ...shared];
  const targets = new Set([seg.id, ...layers.map((l) => l.id)]);
  const beats = layers.some((l) => l.beatReactive)
    ? p.beatMarkers
        .filter((b) => b.timeSec >= startSec - BEAT_TAIL_SEC && b.timeSec < endSec)
        .map((b) => [round(b.timeSec - startSec), b.strength])
    : [];
  const steady = steadyOf(p, [seg, ...layers]);
  return {
    ...(steady.length && { steady }),
    ...([seg, ...layers].some((l) => (l.loop ?? l.motion?.loop)?.onBeat) && { clock: clockContent(p, startSec, endSec) }),
    ...(p.reel && { reel: reelContent(p.reel, seg, p.beatMarkers) }),
    frames: frameAt(p, endSec) - frameAt(p, startSec),
    length: round(endSec - startSec),
    // Khung đầu tiên lệch bao nhiêu so với điểm bắt đầu của đoạn.
    phase: round(frameAt(p, startSec) / p.export.fps - startSec),
    source: pictureOnly(seg.source),
    transform: seg.transform,
    // Hoạt ảnh vào và ra tính cả phần nằm trong chuyển cảnh nên phụ thuộc độ dài chuyển cảnh hai đầu.
    motion: isStill(seg.motion) ? null : [seg.motion, bodyWindow(p, seg)],
    picture: seg.picture,
    background: p.settings.background,
    own,
    shared,
    beats,
    keyframes: p.keyframes.filter((k) => targets.has(k.targetId)),
    easing: p.easing,
    lut: seg.lutOverride ?? [p.lut.globalLutId, p.lut.globalIntensity],
    output: outputOf(p),
    keyEverySec: p.export.keyEverySec,
    watermark: watermarkOn ? p.export.watermark : null,
    frame: [p.settings.width, p.settings.height],
  };
}

// Phần thân segment không gồm nửa transition hai đầu; các phần đó thuộc cache của transition.
function bodyWindow(p, seg) {
  const enter = p.transitions.find((t) => t.toSegmentId === seg.id);
  const exit = p.transitions.find((t) => t.fromSegmentId === seg.id);
  return [
    enter ? enter.durationSec / (enter.fromSegmentId ? 2 : 1) : 0,
    exit ? exit.durationSec / (exit.toSegmentId ? 2 : 1) : 0,
  ];
}

// Quyền tắt watermark là của máy, không có trong dự án, nên phải khai báo riêng để cache không dùng nhầm
// đoạn đã đóng dấu cho bản không dấu và ngược lại.
let watermarkOn = true;
export function setWatermarkOn(value) {
  watermarkOn = value;
}

export const segmentHash = (p, seg) => digest([RENDERER, segmentContent(p, seg), bodyWindow(p, seg)]);

export function transitionHash(p, transition) {
  const side = (id) => (id ? segmentContent(p, p.segments.find((s) => s.id === id)) : null);
  const { type, durationSec, easingId, params } = transition;
  return digest([
    RENDERER, type, durationSec, easingId, params,
    side(transition.fromSegmentId), side(transition.toSegmentId),
  ]);
}

// Dấu vân tay của các phần đang nằm trong kho trên máy. Hoàn tác về bản đã render thì không phải render lại.
const rendered = new Set();
export function setRendered(hashes) {
  rendered.clear();
  for (const hash of hashes) rendered.add(hash);
}
export const addRendered = (hash) => rendered.add(hash);

export function refreshCacheStatus(p) {
  const check = (item, hash) => {
    if (rendered.has(hash)) item.cache = { renderHash: hash, chunkPath: `chunks/${hash}.bin` };
    item.cacheStatus = item.cache.renderHash === hash ? 'clean' : 'dirty';
  };
  for (const seg of p.segments) check(seg, segmentHash(p, seg));
  for (const t of p.transitions) check(t, transitionHash(p, t));
}

// Dự án mở lại có thể nhớ phần đã bị trình duyệt xóa khỏi máy.
export function forgetLostChunks(p) {
  for (const item of [...p.segments, ...p.transitions]) {
    if (item.cache.renderHash && !rendered.has(item.cache.renderHash)) item.cache = { renderHash: null, chunkPath: null };
  }
}

export const snapshotHashes = (p) => ({
  segments: new Map(p.segments.map((s) => [s.id, segmentHash(p, s)])),
  transitions: new Map(p.transitions.map((t) => [t.id, transitionHash(p, t)])),
});

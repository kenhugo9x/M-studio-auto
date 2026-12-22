// Dấu vân tay nội dung. Trùng với lần render gần nhất nghĩa là không cần render lại.
import { duration, toFrame } from '../timeline/time.js';
import { layersOf } from '../timeline/source.js';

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

function segmentContent(p, seg) {
  const { startSec, endSec } = seg.timeRange;
  const own = layersOf(p, seg.id);
  const shared = [...p.textAnimations, ...p.overlays, ...p.effects]
    .filter((l) => l.segmentId === null && l.timeRange.startSec < endSec && l.timeRange.endSec > startSec)
    .map((l) => ({ ...l, offset: toFrame(p, l.timeRange.startSec) - toFrame(p, startSec) }));
  const layers = [...own, ...shared];
  const targets = new Set([seg.id, ...layers.map((l) => l.id)]);
  const beats = layers.some((l) => l.beatReactive)
    ? p.beatMarkers
        .filter((b) => b.timeSec >= startSec - 1e-6 && b.timeSec < endSec)
        .map((b) => [toFrame(p, b.timeSec) - toFrame(p, startSec), b.strength])
    : [];
  return {
    frames: toFrame(p, duration(seg)),
    source: seg.source,
    transform: seg.transform,
    lutOverride: seg.lutOverride,
    own,
    shared,
    beats,
    keyframes: p.keyframes.filter((k) => targets.has(k.targetId)),
    easing: p.easing,
    lut: p.lut,
    export: watermarkOn ? p.export : { ...p.export, watermark: null },
    frame: [p.settings.width, p.settings.height, p.settings.fps],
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

export const segmentHash = (p, seg) => digest([segmentContent(p, seg), bodyWindow(p, seg)]);

export function transitionHash(p, transition) {
  const side = (id) => (id ? segmentContent(p, p.segments.find((s) => s.id === id)) : null);
  const { type, durationSec, easingId, params } = transition;
  return digest([
    type, durationSec, easingId, params,
    side(transition.fromSegmentId), side(transition.toSegmentId),
  ]);
}

export function refreshCacheStatus(p) {
  for (const seg of p.segments) {
    seg.cacheStatus = seg.cache.renderHash === segmentHash(p, seg) ? 'clean' : 'dirty';
  }
  for (const t of p.transitions) {
    t.cacheStatus = t.cache.renderHash === transitionHash(p, t) ? 'clean' : 'dirty';
  }
}

export const snapshotHashes = (p) => ({
  segments: new Map(p.segments.map((s) => [s.id, segmentHash(p, s)])),
  transitions: new Map(p.transitions.map((t) => [t.id, transitionHash(p, t)])),
});

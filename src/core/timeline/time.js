// Mọi mốc thời gian được làm tròn theo khung hình để preview và export trùng nhau.

export class EditError extends Error {}

export const toFrame = (p, sec) => Math.round(sec * p.settings.fps);
export const fromFrame = (p, frame) => round(frame / p.settings.fps);
export const snapFrame = (p, sec) => fromFrame(p, toFrame(p, sec));
export const round = (n) => Math.round(n * 1e6) / 1e6;

export const duration = (seg) => round(seg.timeRange.endSec - seg.timeRange.startSec);
export const totalDuration = (p) => p.segments.at(-1)?.timeRange.endSec ?? 0;
export const mediaOf = (p, id) => p.media.find((m) => m.id === id);
export const beatOf = (p, id) => p.beatMarkers.find((b) => b.id === id);

export function setRange(p, seg, startSec, durationSec) {
  const start = snapFrame(p, startSec);
  seg.timeRange = { startSec: start, endSec: snapFrame(p, start + durationSec) };
}

// Mốc mà segment phải đứng: beat neo cộng độ lệch người dùng đã chọn bằng nút Chính xác.
export function markOf(p, seg) {
  const beat = beatOf(p, seg.anchorBeatId);
  return beat ? snapFrame(p, beat.timeSec + seg.syncOffsetSec) : null;
}

export function nearestBeat(p, sec, accept = () => true) {
  const downbeatOnly = p.settings.ripple.snapTo === 'downbeat';
  let best = null;
  for (const beat of p.beatMarkers) {
    if (downbeatOnly && !beat.isDownbeat) continue;
    if (!accept(beat)) continue;
    if (!best || Math.abs(beat.timeSec - sec) < Math.abs(best.timeSec - sec)) best = beat;
  }
  return best;
}

// Ngoài vùng có beat (trước beat đầu, sau beat cuối) thì không còn mốc để bám.
export function insideBeatGrid(p, sec) {
  if (!p.beatMarkers.length) return false;
  const slack = p.settings.ripple.maxAbsorbSec;
  return sec >= p.beatMarkers[0].timeSec - slack && sec <= p.beatMarkers.at(-1).timeSec + slack;
}

export function activeSegmentIndex(p, sec) {
  const last = p.segments.length - 1;
  for (let i = 0; i < last; i++) if (sec < p.segments[i].timeRange.endSec - 1e-6) return i;
  return last;
}

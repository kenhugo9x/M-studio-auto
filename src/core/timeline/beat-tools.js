// Sửa từng mốc beat bằng tay. Đoạn khóa nhịp đi theo mốc của nó; đoạn không khóa đứng yên.
import { apply, followBeats, newId, nearestLock } from './edit.js';
import { EditError, round, snapFrame } from './time.js';

const MIN_GAP = 0.08;
const sort = (p) => p.beatMarkers.sort((a, b) => a.timeSec - b.timeSec);

function guard(p, timeSec, except = null) {
  if (p.beatMarkers.some((b) => b.id !== except && Math.abs(b.timeSec - timeSec) < MIN_GAP)) throw new EditError('Đã có mốc beat ngay cạnh vị trí này.');
}

export function addBeat(project, atSec, { isDownbeat = false } = {}) {
  let made = null;
  const result = apply(project, (p) => {
    const timeSec = snapFrame(p, Math.max(0, atSec));
    guard(p, timeSec);
    made = newId('beat');
    p.beatMarkers.push({ id: made, timeSec, strength: isDownbeat ? 1 : 0.7, isDownbeat, origin: 'manual', audioClipId: null });
    sort(p);
  });
  return { ...result, made };
}

export function removeBeat(project, id) {
  return apply(project, (p, notes) => {
    p.beatMarkers = p.beatMarkers.filter((b) => b.id !== id);
    nearestLock(p, id, notes);
  });
}

export function moveBeat(project, id, atSec) {
  return apply(project, (p, notes) => {
    const beat = p.beatMarkers.find((b) => b.id === id);
    if (!beat) throw new EditError('Không tìm thấy mốc beat này.');
    const timeSec = round(Math.max(0, atSec));
    guard(p, timeSec, id);
    Object.assign(beat, { timeSec, origin: 'manual' });
    sort(p);
    if (p.segments.some((s) => s.anchorBeatId === id)) followBeats(p, notes);
  });
}

export const clearBeats = (project) => apply(project, (p, notes) => {
  p.beatMarkers = [];
  for (const media of p.media) delete media.beats;
  nearestLock(p, null, notes);
});

// Hít nhẹ: chỉ khi thả gần một mốc trong `tolSec`; xa hơn thì giữ đúng chỗ người dùng đặt.
export function softSnap(p, sec, tolSec, extra = []) {
  let best = sec;
  let gap = tolSec;
  for (const mark of [...extra, ...p.beatMarkers.map((b) => b.timeSec)]) {
    if (Math.abs(mark - sec) < gap) {
      best = mark;
      gap = Math.abs(mark - sec);
    }
  }
  return snapFrame(p, best);
}

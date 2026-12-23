// Track đang khóa thì mọi thao tác làm đổi nội dung của nó bị chặn, dù bấm từ đâu.
import { EditError } from './time.js';

const KINDS = { text: 'textAnimations', overlay: 'overlays', effect: 'effects', audio: 'audioClips' };
const bare = ({ cache, cacheStatus, ...rest }) => rest;
const picture = (p) => JSON.stringify([p.segments.map(bare), p.transitions.map(bare)]);

// `moved`: track chính vừa đổi, nên lớp gắn theo đoạn và điểm cuối của nhạc được phép đi theo.
function content(p, type, moved) {
  const items = p[KINDS[type]].filter((x) => !moved || x.segmentId === null);
  const ids = new Set(items.map((x) => x.id));
  const list = moved && type === 'audio' ? items.map((x) => ({ ...x, timeRange: x.timeRange.startSec })) : items;
  return JSON.stringify([list, p.keyframes.filter((k) => ids.has(k.targetId))]);
}

export function guardLocks(before, after) {
  const locked = before.tracks.filter((t) => t.locked && after.tracks.some((x) => x.id === t.id && x.locked));
  if (!locked.length) return;
  const keys = (p) => JSON.stringify(p.keyframes.filter((k) => p.segments.some((s) => s.id === k.targetId)));
  const moved = picture(before) !== picture(after);
  for (const { type, name } of locked) {
    const changed = type === 'video' ? moved || keys(before) !== keys(after) : content(before, type, moved) !== content(after, type, moved);
    if (changed) throw new EditError(`Track ${name} đang khóa. Bấm ổ khóa ở đầu track để mở.`);
  }
}

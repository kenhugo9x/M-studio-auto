// Các thao tác sửa timeline. Mỗi hàm nhận project, trả về project mới và báo cáo thay đổi.
import {
  EditError, activeSegmentIndex, beatOf, duration, insideBeatGrid, markOf, mediaOf,
  nearestBeat, round, setRange, snapFrame, toFrame, totalDuration,
} from './time.js';
import { noMotion } from '../animation/motions.js';
import { defaultPicture } from '../project/defaults.js';
import { fitSlot, fitTail, layersOf, rollHead, shiftLayers, splitPace } from './source.js';
import { refreshCacheStatus, snapshotHashes } from '../cache/hash.js';
import { recordOverrides } from '../auto/overrides.js';
import { guardLocks } from './locks.js';
import { beatsOfMedia, beatsOnTimeline, followClips, musicOf } from './rhythm.js';
import { retimeReel, snapHits } from '../reel/reel.js';

const EPS = 1e-6;

export function offBeatSegments(p) {
  return p.segments
    .slice(1)
    .filter((s) => s.lockSync && s.syncOffsetSec !== 0)
    .map((s) => ({ id: s.id, name: s.name, offsetSec: s.syncOffsetSec }));
}

// Trong lúc kéo thanh trượt hay kéo trên Preview chỉ cần hình mới, chưa cần tính lại dấu vân tay.
let light = false;
export function lightly(run) {
  light = true;
  try {
    return run();
  } finally {
    light = false;
  }
}

const NO_HASHES = { segments: new Map(), transitions: new Map() };

export function apply(project, mutate) {
  const p = structuredClone(project);
  const before = light ? NO_HASHES : snapshotHashes(project);
  const oldStart = new Map(project.segments.map((s) => [s.id, s.timeRange.startSec]));
  const oldFreeze = new Map(project.segments.map((s) => [s.id, s.source.freezeTailSec]));
  const notes = { unlocked: [], touched: [], rebuilt: false };
  mutate(p, notes);
  if (!light) syncBeats(project, p, notes);
  syncMusicEnd(p);
  guardLocks(project, p);
  if (!light && !notes.rebuilt) recordOverrides(project, p);
  if (p.reel && project.reel && !notes.rebuilt) {
    retimeReel(p, project.segments);
    snapHits(p);
  }
  clampTransitions(p);
  if (totalDuration(p) > p.settings.maxDurationSec + EPS) {
    throw new EditError(`Dự án vượt quá ${p.settings.maxDurationSec / 60} phút.`);
  }
  if (!light) refreshCacheStatus(p);
  p.revision += 1;
  p.updatedAt = new Date().toISOString();
  const after = light ? NO_HASHES : snapshotHashes(p);
  const changed = (kind) =>
    [...after[kind]].filter(([id, hash]) => before[kind].get(id) !== hash).map(([id]) => id);
  return {
    project: p,
    report: {
      changedSegments: [...new Set([...notes.touched, ...changed('segments')])],
      changedTransitions: changed('transitions'),
      movedSegments: p.segments
        .filter((s) => oldStart.has(s.id) && oldStart.get(s.id) !== s.timeRange.startSec)
        .map((s) => s.id),
      frozenSegments: p.segments
        .filter((s) => s.source.freezeTailSec > (oldFreeze.get(s.id) ?? 0) + EPS)
        .map((s) => ({ id: s.id, sec: s.source.freezeTailSec })),
      unlockedSegments: notes.unlocked,
      offBeat: offBeatSegments(p),
    },
  };
}

// Sửa thanh nhạc thì mốc beat đi theo tiếng. Auto kéo cả điểm cắt theo, Manual chỉ dời mốc.
function syncBeats(before, p, notes) {
  if (notes.rebuilt) return;
  if (p.mode === 'manual') {
    if (!followClips(before, p)) return;
    for (const seg of p.segments) {
      if (!seg.lockSync || beatOf(p, seg.anchorBeatId)) continue;
      if (p.beatMarkers.length) anchorAt(p, seg, seg.timeRange.startSec);
      else unlock(seg, notes);
    }
    return;
  }
  const [was, now] = [musicOf(before), musicOf(p)];
  const place = (c) => JSON.stringify([c.mediaId, c.sourceInSec, c.speed, c.speedCurve, c.timeRange.startSec]);
  if (!was || was.id !== now?.id || was.mediaId !== now.mediaId || place(was) === place(now)) return;
  const beats = beatsOfMedia(mediaOf(p, now.mediaId));
  if (!beats || !p.beatMarkers.some((b) => b.origin === 'auto')) return;
  placeBeats(p, beatsOnTimeline(now, beats, { open: true }), 'auto');
  followBeats(p, notes);
}

function unlock(seg, notes) {
  seg.lockSync = false;
  seg.anchorBeatId = null;
  seg.syncOffsetSec = 0;
  notes.unlocked.push(seg.id);
}

export function anchorAt(p, seg, sec) {
  const beat = nearestBeat(p, sec);
  seg.anchorBeatId = beat.id;
  const offset = round(sec - snapFrame(p, beat.timeSec));
  seg.syncOffsetSec = Math.abs(offset) < EPS ? 0 : offset;
}

// Đồng bộ lại các segment sau vị trí `index`.
// holdMarks: giữ nguyên mốc của mọi segment khóa phía sau, dù khoảng cần bù lớn tới đâu.
export function ripple(p, index, notes, { holdMarks = false } = {}) {
  const { maxAbsorbSec, minSegmentSec } = p.settings.ripple;
  for (let k = index + 1; k < p.segments.length; k++) {
    const seg = p.segments[k];
    const prev = p.segments[k - 1];
    const cursor = prev.timeRange.endSec;
    if (!seg.lockSync) {
      setRange(p, seg, cursor, duration(seg));
      continue;
    }
    const fits = (sec) => sec - prev.timeRange.startSec >= minSegmentSec - EPS;
    const mark = markOf(p, seg);
    let target = null;
    if (mark !== null && fits(mark) && (holdMarks || Math.abs(mark - cursor) <= maxAbsorbSec + EPS)) {
      target = mark;
    } else if (insideBeatGrid(p, cursor)) {
      const beat = nearestBeat(p, cursor, (b) => fits(snapFrame(p, b.timeSec)));
      if (beat) {
        target = snapFrame(p, beat.timeSec);
        seg.anchorBeatId = beat.id;
        seg.syncOffsetSec = 0;
      }
    }
    if (target === null) {
      unlock(seg, notes);
      setRange(p, seg, cursor, duration(seg));
      continue;
    }
    if (target !== cursor) fitTail(p, prev, target - prev.timeRange.startSec);
    setRange(p, seg, target, duration(seg));
  }
}

export function segmentAt(p, id) {
  const index = p.segments.findIndex((s) => s.id === id);
  if (index < 0) throw new EditError('Không tìm thấy đoạn này.');
  return index;
}

// Điểm kết thúc mà chế độ bám beat sẽ chọn. Giao diện dùng để vẽ đường bám khi đang kéo.
export function snappedEnd(p, segmentId, endSec) {
  const seg = p.segments.find((s) => s.id === segmentId);
  const min = seg.timeRange.startSec + p.settings.ripple.minSegmentSec;
  const wanted = Math.max(snapFrame(p, endSec), snapFrame(p, min));
  if (!insideBeatGrid(p, wanted)) return wanted;
  const beat = nearestBeat(p, wanted, (b) => snapFrame(p, b.timeSec) >= min - EPS);
  return beat ? snapFrame(p, beat.timeSec) : wanted;
}

export function resizeSegment(project, segmentId, durationSec, { exact = false } = {}) {
  return apply(project, (p, notes) => {
    const i = segmentAt(p, segmentId);
    const seg = p.segments[i];
    const start = seg.timeRange.startSec;
    const wanted = start + Math.max(durationSec, p.settings.ripple.minSegmentSec);
    const end = exact ? snapFrame(p, wanted) : snappedEnd(p, segmentId, wanted);
    fitTail(p, seg, end - start);
    const next = p.segments[i + 1];
    if (!next) return;
    if (!next.lockSync) {
      ripple(p, i, notes, { holdMarks: exact });
      return;
    }
    if (!insideBeatGrid(p, end)) {
      unlock(next, notes);
      setRange(p, next, end, duration(next));
      ripple(p, i + 1, notes, { holdMarks: exact });
      return;
    }
    // Chính xác: đoạn kế bù phần chênh ở đầu của nó nên điểm cuối và mọi đoạn sau đứng yên.
    const canRoll = next.timeRange.endSec - end >= p.settings.ripple.minSegmentSec - EPS;
    if (exact && canRoll) rollHead(p, next, end);
    else setRange(p, next, end, duration(next));
    anchorAt(p, next, end);
    ripple(p, i + 1, notes, { holdMarks: exact });
  });
}

// Đưa điểm đầu của một segment về beat gần nhất mà không chạm các đoạn khác ngoài đoạn liền trước.
export function snapSegmentToBeat(project, segmentId) {
  return apply(project, (p) => {
    const i = segmentAt(p, segmentId);
    if (i === 0) throw new EditError('Đoạn đầu luôn bắt đầu từ 0 giây.');
    const seg = p.segments[i];
    const prev = p.segments[i - 1];
    const min = p.settings.ripple.minSegmentSec;
    const beat = nearestBeat(p, seg.timeRange.startSec, (b) => {
      const t = snapFrame(p, b.timeSec);
      return t - prev.timeRange.startSec >= min - EPS && seg.timeRange.endSec - t >= min - EPS;
    });
    if (!beat) throw new EditError('Không có beat phù hợp gần đoạn này.');
    const target = snapFrame(p, beat.timeSec);
    fitTail(p, prev, target - prev.timeRange.startSec);
    rollHead(p, seg, target);
    seg.lockSync = true;
    seg.anchorBeatId = beat.id;
    seg.syncOffsetSec = 0;
  });
}

export function setLockSync(project, segmentId, locked) {
  return apply(project, (p) => {
    const seg = p.segments[segmentAt(p, segmentId)];
    if (locked && !insideBeatGrid(p, seg.timeRange.startSec)) {
      throw new EditError('Chưa có beat ở vị trí này. Hãy đặt nhịp trong tab Audio.');
    }
    seg.lockSync = locked;
    if (locked) {
      anchorAt(p, seg, seg.timeRange.startSec);
    } else {
      seg.anchorBeatId = null;
      seg.syncOffsetSec = 0;
    }
  });
}

// Hoán đổi theo ô nhịp: vị trí, beat neo và khóa nhịp ở lại ô; nội dung đổi chỗ và tự cắt cho vừa.
export function swapSegments(project, idA, idB) {
  if (idA === idB) throw new EditError('Hãy chọn hai đoạn khác nhau.');
  return apply(project, (p, notes) => {
    const i = segmentAt(p, idA);
    const j = segmentAt(p, idB);
    const order = p.segments.map((s) => s.id);
    const slotOf = (s) => ({
      range: s.timeRange,
      sync: { anchorBeatId: s.anchorBeatId, lockSync: s.lockSync, syncOffsetSec: s.syncOffsetSec },
    });
    const a = p.segments[i];
    const b = p.segments[j];
    const slotA = slotOf(a);
    const slotB = slotOf(b);
    p.segments[i] = b;
    p.segments[j] = a;
    for (const [seg, slot] of [[a, slotB], [b, slotA]]) {
      fitSlot(p, seg, slot.range);
      Object.assign(seg, slot.sync);
      seg.cache = { renderHash: null, chunkPath: null };
      notes.touched.push(seg.id);
    }
    // Transition ở lại điểm cắt, chỉ trỏ sang hai segment mới.
    const nowAt = (id) => (id ? p.segments[order.indexOf(id)].id : null);
    for (const t of p.transitions) {
      t.fromSegmentId = nowAt(t.fromSegmentId);
      t.toSegmentId = nowAt(t.toSegmentId);
    }
    syncVideoTrack(p);
  });
}

export function setSwapGroup(project, segmentId, group) {
  return apply(project, (p) => {
    p.segments[segmentAt(p, segmentId)].swapGroup = group || null;
  });
}

export function setTransition(project, toSegmentId, type, durationSec) {
  return apply(project, (p) => {
    const i = segmentAt(p, toSegmentId);
    if (i === 0) throw new EditError('Đoạn đầu không có đoạn trước để chuyển cảnh.');
    const current = p.transitions.find((t) => t.toSegmentId === toSegmentId);
    if (type === 'none') {
      p.transitions = p.transitions.filter((t) => t !== current);
      return;
    }
    if (current) {
      current.type = type;
      current.durationSec = durationSec;
      return;
    }
    p.transitions.push({
      id: newId('trans'), fromSegmentId: p.segments[i - 1].id, toSegmentId, type, durationSec,
      easingId: p.easing[0].id, params: {}, cacheStatus: 'dirty',
      cache: { renderHash: null, chunkPath: null },
    });
  });
}

export function splitSegment(project, atSec) {
  return apply(project, (p, notes) => {
    const at = snapFrame(p, atSec);
    const i = activeSegmentIndex(p, at);
    const left = p.segments[i];
    const min = p.settings.ripple.minSegmentSec;
    const { startSec, endSec } = left.timeRange;
    if (at - startSec < min - EPS || endSec - at < min - EPS) {
      throw new EditError('Đầu phát quá sát mép đoạn nên chưa tách được.');
    }
    const right = structuredClone(left);
    right.id = newId('seg');
    right.cache = { renderHash: null, chunkPath: null };
    right.name = `${left.name} (2)`;
    const cut = round(at - startSec);
    copyLayers(p, left, right, cut);
    p.segments.splice(i + 1, 0, right);
    if (splitPace(left, right, cut)) {
      setRange(p, left, startSec, cut);
      setRange(p, right, at, endSec - at);
      shiftLayers(p, right.id, -cut);
    } else {
      rollHead(p, right, at);
      fitTail(p, left, cut);
    }
    // Phần tăng giảm âm lượng ở hai đầu clip không lặp lại ở chỗ tách.
    left.source.fadeOutSec = 0;
    right.source.fadeInSec = 0;
    left.motion.exit = noMotion().exit;
    right.motion.enter = noMotion().enter;
    if (left.lockSync && insideBeatGrid(p, at)) anchorAt(p, right, at);
    else if (left.lockSync) unlock(right, notes);
    const exit = p.transitions.find((t) => t.fromSegmentId === left.id);
    if (exit) exit.fromSegmentId = right.id;
    syncVideoTrack(p);
  });
}

// Lớp nằm vắt qua điểm tách được nhân đôi; lớp chỉ thuộc một bên thì đi theo bên đó.
function copyLayers(p, left, right, cut) {
  const trackTypes = { textAnimations: 'text', overlays: 'overlay', effects: 'effect' };
  const prefixes = { textAnimations: 'text', overlays: 'overlay', effects: 'fx' };
  for (const key of Object.keys(trackTypes)) {
    for (const layer of p[key].filter((l) => l.segmentId === left.id)) {
      if (layer.timeRange.endSec <= cut + EPS) continue;
      if (layer.timeRange.startSec >= cut - EPS) {
        layer.segmentId = right.id;
        continue;
      }
      const twin = structuredClone(layer);
      twin.id = newId(prefixes[key]);
      twin.segmentId = right.id;
      if (key === 'textAnimations') {
        layer.exit = { ...layer.exit, preset: 'none', durationSec: 0 };
        twin.enter = { ...twin.enter, preset: 'none', durationSec: 0 };
      }
      p[key].push(twin);
      p.tracks.find((t) => t.type === trackTypes[key]).itemIds.push(twin.id);
      copyKeyframes(p, layer.id, twin.id);
    }
  }
  copyKeyframes(p, left.id, right.id);
  // Bố cục chia khung của template cũng tiếp tục ở nửa sau.
  if (p.reel) p.reel.scenes.push(...p.reel.scenes.filter((s) => s.segmentId === left.id && s.endSec > cut + EPS).map((s) => ({ ...structuredClone(s), segmentId: right.id })));
}

export function copyKeyframes(p, fromId, toId) {
  const copies = p.keyframes
    .filter((k) => k.targetId === fromId)
    .map((k) => ({ ...k, id: newId('kf'), targetId: toId }));
  p.keyframes.push(...copies);
}

export function deleteSegment(project, segmentId) {
  return apply(project, (p, notes) => {
    const i = segmentAt(p, segmentId);
    const gone = new Set([segmentId, ...layersOf(p, segmentId).map((l) => l.id)]);
    p.segments.splice(i, 1);
    for (const key of ['textAnimations', 'overlays', 'effects', 'audioClips']) {
      p[key] = p[key].filter((x) => {
        if (x.segmentId === segmentId) gone.add(x.id);
        return x.segmentId !== segmentId;
      });
    }
    p.keyframes = p.keyframes.filter((k) => !gone.has(k.targetId));
    if (p.reel) p.reel.scenes = p.reel.scenes.filter((s) => s.segmentId !== segmentId);
    for (const track of p.tracks) track.itemIds = track.itemIds.filter((id) => !gone.has(id));
    const enter = p.transitions.find((t) => t.toSegmentId === segmentId);
    const exit = p.transitions.find((t) => t.fromSegmentId === segmentId);
    if (enter && i < p.segments.length) enter.toSegmentId = p.segments[i].id;
    else if (enter) p.transitions = p.transitions.filter((t) => t !== enter);
    if (exit && !exit.toSegmentId && p.segments.length) exit.fromSegmentId = p.segments.at(-1).id;
    else if (exit) p.transitions = p.transitions.filter((t) => t !== exit);
    if (!p.segments.length) {
      if (p.mode === 'auto') clearBuild(p, notes);
      return;
    }
    if (i === 0) {
      const first = p.segments[0];
      setRange(p, first, 0, duration(first));
      if (first.lockSync) anchorFirst(p, first, notes);
    }
    ripple(p, Math.max(0, i - 1), notes);
  });
}

// Bản dựng Auto hết đoạn thì nhạc, chữ, hiệu ứng và danh sách ảnh của gói cũ cũng đi theo,
// nếu không lần đổi gói sau sẽ dựng lại đúng những ảnh vừa xóa.
function clearBuild(p, notes) {
  notes.rebuilt = true;
  for (const key of ['transitions', 'textAnimations', 'overlays', 'effects', 'audioClips', 'keyframes', 'beatMarkers', 'markers', 'media']) p[key] = [];
  for (const track of p.tracks) track.itemIds = [];
  p.template = null;
  p.settings.preview.abLoop = null;
}

export function anchorFirst(p, seg, notes) {
  if (insideBeatGrid(p, 0)) anchorAt(p, seg, 0);
  else unlock(seg, notes);
}

// Thêm media vào cuối. Độ dài mặc định gần `lengthSec`, kết thúc đúng beat khi có lưới nhịp.
export function appendClips(project, mediaItems, { lengthSec = 4, replace = false } = {}) {
  return apply(project, (p, notes) => {
    if (replace) {
      delete p.cover;
      for (const key of ['segments', 'transitions', 'textAnimations', 'overlays', 'effects', 'keyframes']) p[key] = [];
      const keep = new Set(p.audioClips.filter((c) => c.segmentId === null).map((c) => c.mediaId));
      p.media = p.media.filter((m) => keep.has(m.id));
      p.audioClips = p.audioClips.filter((c) => c.segmentId === null);
      for (const track of p.tracks) if (track.type !== 'audio') track.itemIds = [];
    }
    for (const media of mediaItems) {
      p.media.push(media);
      const start = totalDuration(p);
      const seg = createSegment(media, p.segments.length + 1);
      seg.timeRange = { startSec: start, endSec: start };
      p.segments.push(seg);
      const available = media.durationSec ?? Infinity;
      // Luồng Manual đặt nguyên cả clip, không cắt và không ép nhịp.
      if (p.mode === 'manual') {
        const room = p.settings.maxDurationSec - start;
        if (room < p.settings.ripple.minSegmentSec) throw new EditError(`Dự án đã đủ ${p.settings.maxDurationSec / 60} phút.`);
        fitTail(p, seg, Math.max(p.settings.ripple.minSegmentSec, Math.min(media.durationSec ?? lengthSec, room)));
        continue;
      }
      const wanted = Math.max(Math.min(lengthSec, available), p.settings.ripple.minSegmentSec);
      let end = snappedEnd(p, seg.id, start + wanted);
      if (end - start > available) {
        const earlier = nearestBeat(p, end, (b) => {
          const t = snapFrame(p, b.timeSec);
          return t - start <= available && t - start >= p.settings.ripple.minSegmentSec;
        });
        end = earlier ? snapFrame(p, earlier.timeSec) : snapFrame(p, start + wanted);
      }
      fitTail(p, seg, end - start);
      if (insideBeatGrid(p, start)) {
        seg.lockSync = true;
        anchorAt(p, seg, start);
      } else if (p.beatMarkers.length) {
        notes.unlocked.push(seg.id);
      }
    }
    syncVideoTrack(p);
  });
}

export function createSegment(media, number) {
  return {
    id: newId('seg'), name: `Đoạn ${number}`, timeRange: { startSec: 0, endSec: 0 },
    anchorBeatId: null, lockSync: false, syncOffsetSec: 0, swapGroup: null, cacheStatus: 'dirty',
    cache: { renderHash: null, chunkPath: null },
    source: {
      mediaId: media.id, inSec: 0, outSec: 0, speed: 1, freezeTailSec: 0,
      fit: 'cover', volume: 1, muted: false, fadeInSec: 0, fadeOutSec: 0, speedCurve: null, freeze: false,
    },
    transform: { position: { x: 0.5, y: 0.5 }, scale: 1, rotation: 0, opacity: 1 },
    picture: defaultPicture(),
    motion: noMotion(),
    lutOverride: null,
  };
}

export const setMusic = (project, media) => apply(project, (p) => placeMusic(p, media));

export function placeMusic(p, media) {
  const old = p.audioClips.filter((c) => c.role === 'music' && c.segmentId === null);
  const oldIds = new Set(old.map((c) => c.id));
  const id = old[0]?.id ?? newId('audio');
  p.audioClips = p.audioClips.filter((c) => !oldIds.has(c.id));
  p.audioClips.push({
    id, segmentId: null, timeRange: { startSec: 0, endSec: 0 }, mediaId: media.id,
    sourceInSec: 0, volume: old[0]?.volume ?? 1, fadeInSec: 0, fadeOutSec: 0.8, role: 'music', speed: 1, speedCurve: null,
  });
  p.media.push(media);
  const track = p.tracks.find((t) => t.type === 'audio');
  track.itemIds = [...track.itemIds.filter((x) => !oldIds.has(x)), id];
  const stale = new Set(old.map((c) => c.mediaId));
  const used = usedMediaIds(p);
  p.media = p.media.filter((m) => !stale.has(m.id) || used.has(m.id));
}

// Tệp đảo chiều kéo theo tệp gốc của nó, để còn bỏ đảo chiều được.
export function usedMediaIds(p) {
  const ids = new Set([...(p.template?.mediaIds ?? []), ...p.segments.map((s) => s.source.mediaId), ...[...p.overlays, ...p.audioClips].map((x) => x.mediaId)]);
  if (p.cover) ids.add(p.cover.mediaId);
  for (const { id, reversedFrom } of p.media) if (reversedFrom && ids.has(id)) ids.add(reversedFrom.mediaId);
  return ids;
}

// Lưới nhịp đều. Với `setBeatGrid`, segment giữ số thứ tự beat nên bản dựng tự co giãn theo tốc độ mới.
export function gridOf(project, bpm, firstBeatSec) {
  if (!(bpm >= 40 && bpm <= 240)) throw new EditError('BPM cần nằm trong khoảng 40 đến 240.');
  if (!(firstBeatSec >= 0 && firstBeatSec < 60)) throw new EditError('Beat đầu cần nằm trong khoảng 0 đến 60 giây.');
  return evenBeats(bpm, firstBeatSec, project.settings.maxDurationSec);
}

export const setBeatGrid = (project, bpm, firstBeatSec) => setBeats(project, gridOf(project, bpm, firstBeatSec), 'manual');

export function evenBeats(bpm, firstBeatSec, limitSec) {
  const beats = [];
  for (let n = 0; firstBeatSec + (n * 60) / bpm <= limitSec; n++) {
    beats.push({ timeSec: round(firstBeatSec + (n * 60) / bpm), strength: n % 4 === 0 ? 1 : 0.6, isDownbeat: n % 4 === 0 });
  }
  return beats;
}

export function placeBeats(p, beats, origin) {
  const music = p.audioClips.find((c) => c.role === 'music' && c.segmentId === null);
  p.beatMarkers = beats.map((b, n) => ({
    id: `beat_${String(n).padStart(3, '0')}`, ...b, origin, audioClipId: music?.id ?? null,
  }));
}

export function setBeats(project, beats, origin) {
  return apply(project, (p, notes) => {
    placeBeats(p, beats, origin);
    followBeats(p, notes);
  });
}

// Đưa các đoạn khóa nhịp về đúng mốc sau khi lưới nhịp đổi. Đoạn không khóa giữ nguyên độ dài.
export function followBeats(p, notes) {
  p.segments.forEach((seg, i) => {
    if (i === 0) {
      if (seg.lockSync) anchorFirst(p, seg, notes);
      return;
    }
    const prev = p.segments[i - 1];
    const beat = seg.lockSync ? beatOf(p, seg.anchorBeatId) : null;
    let target = beat ? snapFrame(p, beat.timeSec) : prev.timeRange.endSec;
    if (beat && target - prev.timeRange.startSec < p.settings.ripple.minSegmentSec - EPS) {
      target = prev.timeRange.endSec;
      anchorAt(p, seg, target);
    } else if (beat) {
      seg.syncOffsetSec = 0;
      fitTail(p, prev, target - prev.timeRange.startSec);
    } else if (seg.lockSync) {
      unlock(seg, notes);
    }
    setRange(p, seg, target, duration(seg));
  });
  const last = p.segments.at(-1);
  if (last?.lockSync) fitTail(p, last, snappedEnd(p, last.id, last.timeRange.endSec) - last.timeRange.startSec);
}

// Mốc beat bị xóa thì đoạn đang neo vào nó giữ nguyên vị trí và neo sang mốc gần nhất.
export function nearestLock(p, beatId, notes) {
  for (const seg of p.segments) {
    if (!seg.lockSync || (beatId !== null && seg.anchorBeatId !== beatId)) continue;
    if (p.beatMarkers.length) anchorAt(p, seg, seg.timeRange.startSec);
    else unlock(seg, notes);
  }
}

export function setWatermark(project, values) {
  return apply(project, (p) => { Object.assign(p.export.watermark, values); });
}

// Độ phân giải, tốc độ khung hình và khoảng cách khung chính của bản xuất.
export const setOutput = (project, values) => apply(project, (p) => { Object.assign(p.export, values); });

export function setMusicVolume(project, volume) {
  return apply(project, (p) => {
    for (const clip of p.audioClips) if (clip.role === 'music') clip.volume = volume;
  });
}

function syncMusicEnd(p) {
  // Manual: người dùng tự đặt điểm đầu và điểm cuối của nhạc.
  if (p.mode === 'manual') return;
  const total = totalDuration(p);
  for (const clip of p.audioClips) {
    if (clip.segmentId !== null || clip.role !== 'music') continue;
    const length = (mediaOf(p, clip.mediaId)?.durationSec ?? Infinity) - clip.sourceInSec;
    clip.timeRange.endSec = round(Math.min(total, clip.timeRange.startSec + length));
  }
}

// Transition dài nhất bằng nửa đoạn ngắn hơn, luôn chẵn khung hình để chia đều hai bên điểm cắt.
function clampTransitions(p) {
  const byId = new Map(p.segments.map((s) => [s.id, s]));
  for (const t of p.transitions) {
    const sides = [t.fromSegmentId, t.toSegmentId].filter(Boolean).map((id) => duration(byId.get(id)));
    const max = Math.floor(toFrame(p, Math.min(...sides)) / 2);
    const frames = Math.min(toFrame(p, t.durationSec), max);
    t.durationSec = round((frames - (frames % 2)) / p.settings.fps);
  }
}

export function syncVideoTrack(p) {
  p.tracks.find((t) => t.type === 'video').itemIds = p.segments.map((s) => s.id);
}

export function newId(prefix) {
  return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
}


// Hiệu ứng phủ cả đoạn dùng khoảng rất rộng để vẫn phủ kín khi đoạn đổi độ dài.
export const FULL_RANGE = { startSec: -300, endSec: 300 };

export function createEffect(segmentId, type, params, { beatReactive = false, beatFloor, presetId = null, seed = 1 } = {}) {
  return { id: newId('fx'), segmentId, timeRange: { ...FULL_RANGE }, type, presetId, params: { ...params }, beatReactive, ...(beatFloor !== undefined && { beatFloor }), seed };
}

const effectTrack = (p) => p.tracks.find((t) => t.type === 'effect');

export function addEffect(project, segmentId, type, params, { beatReactive = false, beatFloor } = {}) {
  return apply(project, (p) => {
    const effect = createEffect(segmentId, type, params, { beatReactive, beatFloor, seed: p.effects.length + 1 });
    p.effects.push(effect);
    effectTrack(p).itemIds.push(effect.id);
  });
}

export function updateEffect(project, id, { params, ...values }) {
  return apply(project, (p) => {
    const effect = p.effects.find((e) => e.id === id);
    if (!effect) throw new EditError('Không tìm thấy hiệu ứng này.');
    Object.assign(effect, values);
    Object.assign(effect.params, params);
  });
}

function dropEffects(p, test) {
  const gone = new Set(p.effects.filter(test).map((e) => e.id));
  p.effects = p.effects.filter((e) => !gone.has(e.id));
  p.keyframes = p.keyframes.filter((k) => !gone.has(k.targetId));
  effectTrack(p).itemIds = effectTrack(p).itemIds.filter((id) => !gone.has(id));
}

export const removeEffect = (project, id) => apply(project, (p) => dropEffects(p, (e) => e.id === id));

export function copyEffectsToAll(project, segmentId) {
  return apply(project, (p) => {
    const source = p.effects.filter((e) => e.segmentId === segmentId);
    dropEffects(p, (e) => e.segmentId !== null && e.segmentId !== segmentId);
    for (const seg of p.segments) {
      if (seg.id === segmentId) continue;
      for (const effect of source) {
        const copy = { ...structuredClone(effect), id: newId('fx'), segmentId: seg.id };
        p.effects.push(copy);
        effectTrack(p).itemIds.push(copy.id);
      }
    }
  });
}

export function setGlobalLut(project, { item, id, intensity }) {
  return apply(project, (p) => {
    if (item && !p.lut.items.some((x) => x.id === item.id)) p.lut.items.push(item);
    if (id !== undefined) p.lut.globalLutId = id;
    if (intensity !== undefined) p.lut.globalIntensity = intensity;
  });
}

export function setLutOverride(project, segmentId, override, item = null) {
  return apply(project, (p) => {
    if (item && !p.lut.items.some((x) => x.id === item.id)) p.lut.items.push(item);
    p.segments[segmentAt(p, segmentId)].lutOverride = override;
  });
}

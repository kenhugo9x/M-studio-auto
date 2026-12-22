// 1-Tap Auto: từ media, beat và template dựng ra một dự án hoàn chỉnh.
import {
  anchorAt, apply, createEffect, createSegment, evenBeats, newId, placeBeats, placeMusic, syncVideoTrack,
} from '../timeline/edit.js';
import { fitTail } from '../timeline/source.js';
import { EditError, duration, round, snapFrame } from '../timeline/time.js';

const IMAGE_SEC = 4;
const MIN_CUT_SEC = 0.5;
const MAX_CUT_SEC = 30;

// Mức năng lượng quanh mỗi beat so với cả bài: đoạn dồn thì cắt nhanh, đoạn êm thì cắt chậm.
export function energyLevels(beats) {
  const smooth = beats.map((_, i) => {
    const part = beats.slice(i, i + 4);
    return part.reduce((s, b) => s + b.strength, 0) / part.length;
  });
  const sorted = [...smooth].sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length / 3)];
  const high = sorted[Math.floor((sorted.length * 2) / 3)];
  if (!(high - low > 0.08)) return smooth.map(() => 'mid');
  return smooth.map((v) => (v >= high ? 'high' : v <= low ? 'low' : 'mid'));
}

function planCuts(beats, limit, pace, divide) {
  const levels = energyLevels(beats);
  const cuts = [{ at: 0, level: levels[0] ?? 'mid' }];
  let i = beats.findIndex((b) => b.isDownbeat);
  if (i < 0) i = 0;
  // Mở đầu ngắn trước phách đầu tiên được gộp vào cảnh thứ nhất.
  while (i < beats.length) {
    const { at } = cuts.at(-1);
    let step = Math.max(1, Math.round(pace[levels[i]] / divide));
    let next = i + step;
    while (next < beats.length && beats[next].timeSec - at < MIN_CUT_SEC) next += step;
    if (step >= 4) while (next < beats.length && !beats[next].isDownbeat) next++;
    while (next - 1 > i && next < beats.length && beats[next].timeSec - at > MAX_CUT_SEC) next--;
    if (next >= beats.length || beats[next].timeSec > limit - MIN_CUT_SEC) break;
    cuts.push({ at: beats[next].timeSec, level: levels[next] });
    i = next;
  }
  const last = beats.filter((b) => b.timeSec <= limit + 1e-6 && b.timeSec - cuts.at(-1).at >= MIN_CUT_SEC).at(-1);
  return { cuts, end: last && limit - last.timeSec < 2 ? last.timeSec : limit };
}

export function buildAuto(project, { clips, music, beats, template, lut, title = '', lengthSec = null }) {
  if (!clips.length) throw new EditError('Hãy chọn ít nhất một video hoặc ảnh.');
  return apply(project, (p) => {
    for (const key of ['segments', 'transitions', 'textAnimations', 'overlays', 'effects', 'keyframes', 'audioClips']) p[key] = [];
    for (const track of p.tracks) track.itemIds = [];
    p.media = [...clips];
    if (music) placeMusic(p, music);
    const max = p.settings.maxDurationSec;
    placeBeats(p, beats?.length ? beats : evenBeats(120, 0, max), beats?.length ? 'auto' : 'manual');

    const footage = clips.reduce((s, m) => s + (m.durationSec ?? IMAGE_SEC), 0);
    const limit = Math.min(lengthSec ?? footage, music?.durationSec ?? Infinity, max);
    // Mọi tệp người dùng chọn đều phải xuất hiện, nên tăng nhịp cắt khi số cảnh ít hơn số tệp.
    let plan = planCuts(p.beatMarkers, limit, template.beats, 1);
    for (let divide = 2; plan.cuts.length < clips.length && divide <= 16; divide *= 2) {
      plan = planCuts(p.beatMarkers, limit, template.beats, divide);
    }
    placeClips(p, clips, plan, Boolean(music));
    addMotion(p, template);
    addTransitions(p, template);
    addEffects(p, template, plan);
    p.lut = { globalLutId: lut?.id ?? null, globalIntensity: lut ? template.lutIntensity : 1, items: lut ? [lut] : [] };
    if (title.trim()) addTitle(p, title.trim(), template);
    syncVideoTrack(p);
    p.id = newId('proj');
    p.name = title.trim() || 'Dự án mới';
    p.settings.preview.abLoop = null;
  });
}

function placeClips(p, clips, { cuts, end }, hasMusic) {
  const visits = Math.ceil(cuts.length / clips.length);
  const used = new Map();
  let turn = 0;
  cuts.forEach((cut, i) => {
    const start = i ? p.segments[i - 1].timeRange.endSec : 0;
    const length = snapFrame(p, cuts[i + 1]?.at ?? end) - start;
    // Theo đúng thứ tự người dùng chọn; bỏ qua video ngắn hơn cảnh nếu còn lựa chọn khác.
    let pick = turn;
    for (let k = 0; k < clips.length; k++) {
      const candidate = clips[(turn + k) % clips.length];
      if ((candidate.durationSec ?? Infinity) >= length - 1e-3) { pick = turn + k; break; }
    }
    const firstRound = i < clips.length;
    const media = clips[(firstRound ? i : pick) % clips.length];
    turn = (firstRound ? i : pick) + 1;
    const visit = used.get(media.id) ?? 0;
    used.set(media.id, visit + 1);
    const seg = createSegment(media, i + 1);
    seg.timeRange = { startSec: start, endSec: start };
    if (media.durationSec !== null) {
      // Trải các lần dùng lại khắp video để không lặp đúng một cảnh.
      const room = Math.max(0, media.durationSec - length);
      seg.source.inSec = round(room * ((visit % visits) / Math.max(1, visits - 1 || 1)));
    }
    seg.source.muted = hasMusic;
    fitTail(p, seg, length);
    seg.lockSync = true;
    anchorAt(p, seg, seg.timeRange.startSec);
    p.segments.push(seg);
  });
}

function addMotion(p, { kenBurns }) {
  const kinds = new Map(p.media.map((m) => [m.id, m.kind]));
  let zoomIn = true;
  for (const seg of p.segments) {
    if (kinds.get(seg.source.mediaId) !== 'image' || !kenBurns) continue;
    const [from, to] = zoomIn ? [1, 1 + kenBurns] : [1 + kenBurns, 1];
    zoomIn = !zoomIn;
    const key = (timeSec, value) => ({ id: newId('kf'), targetId: seg.id, property: 'scale', timeSec, value, easingId: p.easing[0].id });
    p.keyframes.push(key(0, from), key(duration(seg), to));
  }
}

function addTransitions(p, { transitions, transitionSec }) {
  const make = (from, to, type, durationSec) => ({
    id: newId('trans'), fromSegmentId: from, toSegmentId: to, type, durationSec, easingId: p.easing[0].id,
    params: {}, cacheStatus: 'dirty', cache: { renderHash: null, chunkPath: null },
  });
  for (let i = 1; i < p.segments.length; i++) {
    // Cảnh dưới 1 giây cắt thẳng cho gọn, chuyển cảnh sẽ nuốt mất hình.
    if (Math.min(duration(p.segments[i - 1]), duration(p.segments[i])) < 1) continue;
    p.transitions.push(make(p.segments[i - 1].id, p.segments[i].id, transitions[(i - 1) % transitions.length], transitionSec));
  }
  p.transitions.push(make(p.segments.at(-1).id, null, 'fade', 0.8));
}

function addEffects(p, { effects, id }, { cuts }) {
  p.segments.forEach((seg, i) => {
    for (const e of effects) {
      if (e.when !== 'all' && e.when !== cuts[i].level) continue;
      const effect = createEffect(seg.id, e.type, e.params, { beatReactive: e.beatReactive, presetId: id, seed: i + 1 });
      p.effects.push(effect);
      p.tracks.find((t) => t.type === 'effect').itemIds.push(effect.id);
    }
  });
}

function addTitle(p, text, { title }) {
  const end = Math.min(3.2, p.segments.at(-1).timeRange.endSec);
  const [smooth, linear] = [p.easing[0].id, p.easing.at(-1).id];
  const item = {
    id: newId('text'), segmentId: null, timeRange: { startSec: Math.min(0.3, end / 4), endSec: end }, kind: 'title', text, words: [],
    style: { ...title.style }, transform: { position: { x: 0.5, y: 0.42 }, scale: 1, rotation: 0, opacity: 1 },
    enter: { preset: title.enter, durationSec: 0.45, easingId: smooth }, exit: { preset: title.exit, durationSec: 0.35, easingId: linear },
  };
  p.textAnimations.push(item);
  p.tracks.find((t) => t.type === 'text').itemIds.push(item.id);
}

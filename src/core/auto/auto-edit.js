// 1-Tap Auto: từ media, beat và template dựng ra một dự án hoàn chỉnh.
import { BUILTIN_LUTS } from '../lut/builtin.js';
import { ASPECTS } from '../project/defaults.js';
import {
  anchorAt, apply, createEffect, createSegment, evenBeats, newId, placeBeats, placeMusic, syncVideoTrack,
} from '../timeline/edit.js';
import { isKept, PROJECT } from './overrides.js';
import { fitTail } from '../timeline/source.js';
import { EditError, duration, mediaOf, round, snapFrame } from '../timeline/time.js';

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
  return { cuts, end: limit };
}

// Mười hai gói: bốn phong cách, mỗi phong cách ba độ dài.
export const packsOf = (styles) => styles.flatMap(({ lengths, ...style }) =>
  Object.entries(lengths).map(([sec, tuning]) => ({
    ...style, ...tuning, id: `${style.id}-${sec}`, styleId: style.id, name: `${style.name} (${sec}s)`, lengthSec: Number(sec),
  })));

const LAYERS = ['textAnimations', 'overlays', 'effects'];
const EMPTY_OLD = { segments: [], transitions: [], textAnimations: [], overlays: [], effects: [], keyframes: [], audioClips: [], media: [] };

export function buildAuto(project, { clips, music, beats, pack, lines = [], aspect = null, lengthSec = null }) {
  if (!clips.length) throw new EditError('Hãy chọn ít nhất một video hoặc ảnh.');
  return apply(project, (p, notes) => {
    notes.rebuilt = true;
    for (const key of ['segments', 'transitions', ...LAYERS, 'keyframes', 'audioClips']) p[key] = [];
    for (const track of p.tracks) track.itemIds = [];
    p.media = [...clips];
    if (aspect) [p.settings.width, p.settings.height] = ASPECTS[aspect];
    if (music) placeMusic(p, music);
    const real = beats?.length;
    placeBeats(p, real ? beats : evenBeats(120, 0, p.settings.maxDurationSec), real ? 'auto' : 'manual');
    const text = lines.map((line) => line.trim()).filter(Boolean);
    p.mode = 'auto';
    p.template = { packId: pack.id, mediaIds: clips.map((m) => m.id), lines: text, lengthSec, overrides: {} };
    compose(p, pack, EMPTY_OLD);
    p.id = newId('proj');
    p.name = text[0] ?? pack.name;
    p.settings.preview.abLoop = null;
  });
}

// Đổi sang gói khác, hoặc dựng lại đúng gói cũ khi `reset`. Phần người dùng đã sửa được giữ nguyên.
export function applyPack(project, pack, { reset = false } = {}) {
  if (!project.template) throw new EditError('Dự án này chưa dựng theo gói. Hãy bấm 1-Tap Auto trước.');
  return apply(project, (p, notes) => {
    notes.rebuilt = true;
    const old = structuredClone(p);
    if (reset) p.template.overrides = {};
    if (p.template.packId !== pack.id) p.template.lengthSec = null;
    p.template.packId = pack.id;
    for (const key of ['segments', 'transitions', ...LAYERS]) p[key] = [];
    p.keyframes = [];
    for (const track of p.tracks) if (track.type !== 'audio') track.itemIds = [];
    compose(p, pack, reset ? { ...EMPTY_OLD, segments: old.segments } : old, reset);
  });
}

function compose(p, pack, old, reset = false) {
  const kept = (id, name) => !reset && isKept(p, id, name);
  const music = p.audioClips.find((c) => c.role === 'music' && c.segmentId === null);
  const musicSec = music ? mediaOf(p, music.mediaId).durationSec - music.sourceInSec : Infinity;
  const limit = Math.min(p.template.lengthSec ?? pack.lengthSec, musicSec, p.settings.maxDurationSec);
  const oldEnd = old.segments.at(-1)?.timeRange.endSec ?? 0;
  // Người dùng đã tự đổi điểm cắt thì giữ nguyên các điểm cắt đó, trừ khi gói mới có độ dài khác.
  const keepCuts = kept(PROJECT, 'timing') && Math.abs(oldEnd - limit) < 3;
  const clips = p.template.mediaIds.map((id) => mediaOf(p, id));
  const plan = keepCuts ? cutsOf(p, old) : cutsFor(p, pack, clips.length, limit);
  if (keepCuts) p.segments = old.segments.map((seg) => structuredClone(seg));
  else placeClips(p, clips, plan, Boolean(music), old.segments);

  p.segments.forEach((seg) => {
    const before = old.segments.find((s) => s.id === seg.id);
    const take = (name) => before && kept(seg.id, name);
    if (!keepCuts && take('source')) {
      seg.source = structuredClone(before.source);
      fitTail(p, seg, duration(seg));
    }
    if (take('transform')) seg.transform = structuredClone(before.transform);
    if (take('picture')) seg.picture = structuredClone(before.picture);
    if (take('lut')) seg.lutOverride = structuredClone(before.lutOverride);
  });
  adaptFit(p);
  addMotion(p, pack, old, kept);
  addTransitions(p, pack, old, kept);
  addEffects(p, pack, plan, old, kept);
  keepLayers(p, old, kept);
  addLines(p, pack, old, kept);
  if (!kept(PROJECT, 'lut')) {
    const lut = pack.lut ? BUILTIN_LUTS.find((l) => l.id === `lut_${pack.lut}`) : null;
    p.lut = { globalLutId: lut?.id ?? null, globalIntensity: lut ? pack.lutIntensity : 1, items: lut ? [lut] : [] };
  }
  syncVideoTrack(p);
}

function cutsFor(p, pack, wanted, limit) {
  // Mọi tệp người dùng chọn đều phải xuất hiện, nên tăng nhịp cắt khi số cảnh ít hơn số tệp.
  let plan = planCuts(p.beatMarkers, limit, pack.beats, 1);
  for (let divide = 2; plan.cuts.length < wanted && divide <= 16; divide *= 2) plan = planCuts(p.beatMarkers, limit, pack.beats, divide);
  return plan;
}

function cutsOf(p, old) {
  const levels = energyLevels(p.beatMarkers);
  const cuts = old.segments.map(({ timeRange: { startSec } }) => {
    const i = p.beatMarkers.findIndex((b) => b.timeSec >= startSec - 0.05);
    return { at: startSec, level: levels[i] ?? 'mid' };
  });
  return { cuts, end: old.segments.at(-1).timeRange.endSec };
}

// Hình khác hướng với khung (ngang trong khung dọc hoặc ngược lại) thì hiện trọn vẹn trên nền mờ thay vì cắt mất hai bên.
export function adaptFit(p) {
  const frame = p.settings.width / p.settings.height;
  let boxed = false;
  for (const seg of p.segments) {
    const media = mediaOf(p, seg.source.mediaId);
    if (!isKept(p, seg.id, 'source')) {
      const ratio = media.width / media.height / frame;
      seg.source.fit = Math.max(ratio, 1 / ratio) > 1.8 ? 'contain' : 'cover';
    }
    boxed ||= seg.source.fit === 'contain';
  }
  if (boxed) p.settings.background.type = 'blur';
}

function placeClips(p, clips, { cuts, end }, hasMusic, reuse) {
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
    if (reuse[i]) seg.id = reuse[i].id;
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

function addMotion(p, { kenBurns }, old, kept) {
  let zoomIn = true;
  for (const seg of p.segments) {
    if (kept(seg.id, 'motion')) {
      p.keyframes.push(...structuredClone(old.keyframes.filter((k) => k.targetId === seg.id)));
      continue;
    }
    if (mediaOf(p, seg.source.mediaId).kind !== 'image' || !kenBurns || kept(seg.id, 'transform')) continue;
    const [from, to] = zoomIn ? [1, 1 + kenBurns] : [1 + kenBurns, 1];
    zoomIn = !zoomIn;
    const key = (timeSec, value) => ({ id: newId('kf'), targetId: seg.id, property: 'scale', timeSec, value, easingId: p.easing[0].id });
    p.keyframes.push(key(0, from), key(duration(seg), to));
  }
}

function addTransitions(p, { transitions, transitionSec }, old, kept) {
  const make = (from, to, type, durationSec) => ({
    id: newId('trans'), fromSegmentId: from, toSegmentId: to, type, durationSec, easingId: p.easing[0].id,
    params: {}, cacheStatus: 'dirty', cache: { renderHash: null, chunkPath: null },
  });
  for (let i = 1; i < p.segments.length; i++) {
    const [a, b] = [p.segments[i - 1], p.segments[i]];
    if (kept(b.id, 'transition')) {
      const mine = old.transitions.find((t) => t.toSegmentId === b.id);
      if (mine) p.transitions.push(make(a.id, b.id, mine.type, mine.durationSec));
      continue;
    }
    // Cảnh dưới 1 giây cắt thẳng cho gọn, chuyển cảnh sẽ nuốt mất hình.
    if (Math.min(duration(a), duration(b)) < 1) continue;
    p.transitions.push(make(a.id, b.id, transitions[(i - 1) % transitions.length], transitionSec));
  }
  p.transitions.push(make(p.segments.at(-1).id, null, 'fade', 0.8));
}

function addEffects(p, { effects, id }, { cuts }, old, kept) {
  const { itemIds } = p.tracks.find((t) => t.type === 'effect');
  const put = (effect) => { p.effects.push(effect); itemIds.push(effect.id); };
  p.segments.forEach((seg, i) => {
    if (kept(seg.id, 'effects')) {
      for (const effect of old.effects.filter((e) => e.segmentId === seg.id)) put(structuredClone(effect));
      return;
    }
    const used = new Set();
    for (const e of effects) {
      const fits = e.when === 'all' || e.when === cuts[i].level || (e.when === 'first' && i === 0);
      if (!fits || used.has(e.type)) continue;
      used.add(e.type);
      put(createEffect(seg.id, e.type, e.params, { beatReactive: e.beatReactive, presetId: id, seed: i + 1 }));
    }
  });
}

// Chữ, lớp chồng và hiệu ứng do người dùng tự thêm hoặc đã sửa đi theo sang gói mới.
function keepLayers(p, old, kept) {
  const ids = new Set(p.segments.map((s) => s.id));
  const types = { textAnimations: 'text', overlays: 'overlay', effects: 'effect' };
  const total = p.segments.at(-1).timeRange.endSec;
  for (const key of LAYERS) {
    for (const layer of old[key]) {
      const free = layer.segmentId === null;
      if (free ? !kept(layer.id, 'edited') || layer.timeRange.startSec >= total : key === 'effects' || !ids.has(layer.segmentId)) continue;
      p[key].push(structuredClone(layer));
      p.tracks.find((t) => t.type === types[key]).itemIds.push(layer.id);
      p.keyframes.push(...structuredClone(old.keyframes.filter((k) => k.targetId === layer.id)));
    }
  }
}

// Dòng đầu là tiêu đề, các dòng sau rải đều và hiện đúng lúc đổi cảnh.
function addLines(p, { title, caption }, old, kept) {
  const { lines } = p.template;
  if (!lines.length) return;
  const total = p.segments.at(-1).timeRange.endSec;
  const smooth = p.easing[0].id;
  const linear = p.easing.at(-1).id;
  const starts = p.segments.map((s) => s.timeRange.startSec);
  const head = Math.min(3.2, total / Math.min(lines.length, 3));
  const step = (total - head) / Math.max(1, lines.length - 1);
  const at = lines.map((_, i) => {
    if (!i) return Math.min(0.2, total / 4);
    const ideal = head + (i - 1) * step;
    const cut = starts.reduce((best, s) => (Math.abs(s - ideal) < Math.abs(best - ideal) ? s : best), Infinity);
    return Math.abs(cut - ideal) < step * 0.3 && cut >= head * 0.9 ? cut : ideal;
  });
  lines.forEach((text, i) => {
    const id = `text_line_${i}`;
    if (kept(id, 'removed') || p.textAnimations.some((x) => x.id === id)) return;
    const look = i ? caption : title;
    const limit = at[i + 1] ?? total;
    const range = { startSec: snapFrame(p, at[i]), endSec: snapFrame(p, i ? Math.min(limit, at[i] + 5) : Math.min(limit, head)) };
    if (range.endSec - range.startSec < 0.3) return;
    p.textAnimations.push({
      id, segmentId: null, timeRange: range, kind: i ? 'subtitle' : 'title', text, words: [],
      style: structuredClone(look.style), transform: { position: { x: 0.5, y: look.y }, scale: 1, rotation: 0, opacity: 1 },
      enter: { preset: look.enter, durationSec: 0.35, easingId: smooth }, exit: { preset: look.exit, durationSec: 0.25, easingId: linear },
    });
    p.tracks.find((t) => t.type === 'text').itemIds.push(id);
  });
}

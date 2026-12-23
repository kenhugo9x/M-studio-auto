// 1-Tap Auto: từ media, beat và template dựng ra một dự án hoàn chỉnh.
import { noLoop, noMotion } from '../animation/motions.js';
import { BUILTIN_LUTS } from '../lut/builtin.js';
import { ASPECTS, centered, defaultPicture } from '../project/defaults.js';
import { buildReel, reelSlots, reelTexts, retimeReel, roundWarp, snapHits } from '../reel/reel.js';
import {
  anchorAt, apply, createEffect, createSegment, evenBeats, followBeats, newId, placeBeats, placeMusic, syncVideoTrack,
} from '../timeline/edit.js';
import { beatLink, beatsOnTimeline, hasRhythm, keepBeats, linkBeats, musicOf, placeClipBeats } from '../timeline/rhythm.js';
import { isKept, overrideCount, PROJECT } from './overrides.js';
import { fitTail } from '../timeline/source.js';
import { averageSpeed, RAMPS } from '../timeline/speed.js';
import { EditError, duration, mediaOf, nearestBeat, round, snapFrame } from '../timeline/time.js';

const MIN_CUT_SEC = 0.5;
const MAX_CUT_SEC = 30;
const MIN_SLOT_SEC = 0.2;
const MIN_RAMP_SEC = 0.9;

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

function planCuts(beats, limit, { beats: pace, hook }, divide) {
  const levels = energyLevels(beats);
  const cuts = [{ at: 0, level: levels[0] ?? 'mid' }];
  let i = beats.findIndex((b) => b.isDownbeat);
  if (i < 0) i = 0;
  // Mở đầu ngắn trước phách đầu tiên được gộp vào cảnh thứ nhất.
  while (i < beats.length) {
    const { at } = cuts.at(-1);
    let step = Math.max(1, Math.round((hook && at < hook.sec - 0.05 ? hook.beats : pace[levels[i]]) / divide));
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
    ...style, ...tuning, id: `${style.id}-${sec}`, styleId: style.id, name: `${style.name} · ${style.sub} (${sec}s)`, shortName: `${style.name} (${sec}s)`, lengthSec: Number(sec),
  })));

// Năm template của presets_090.json. `reel` là nguyên bản trong tệp, không bao giờ bị ghi vào.
export const reelPacks = (file) => file.templates.map((t) => ({
  id: t.id, styleId: t.id, name: t.name, shortName: t.name, note: t.note, group: t.group, lengthSec: t.duration_ref, lut: null, reel: t,
}));

const LAYERS = ['textAnimations', 'overlays', 'effects'];
const EMPTY_OLD = { segments: [], transitions: [], textAnimations: [], overlays: [], effects: [], keyframes: [], audioClips: [], media: [] };

export function buildAuto(project, { clips, music, beats, pack, lines = [], aspect = null, lengthSec = null }) {
  if (!clips.length) throw new EditError('Hãy chọn ít nhất một video hoặc ảnh.');
  return apply(project, (p, notes) => {
    notes.rebuilt = true;
    for (const key of ['segments', 'transitions', ...LAYERS, 'keyframes', 'audioClips']) p[key] = [];
    for (const track of p.tracks) track.itemIds = [];
    // Bản dựng mới thay toàn bộ timeline, nên khóa và marker của bản cũ không còn nghĩa.
    for (const track of p.tracks) Object.assign(track, { locked: false, muted: false });
    p.markers = [];
    delete p.cover;
    delete p.reel;
    p.media = [...clips];
    if (aspect) [p.settings.width, p.settings.height] = ASPECTS[aspect];
    if (music) placeMusic(p, music);
    const real = beats?.length;
    if (music && real) keepBeats(p, music.id, beats);
    placeBeats(p, real ? beats : evenBeats(120, 0, p.settings.maxDurationSec), real ? 'auto' : 'manual');
    const text = lines.map((line) => line.trim()).filter(Boolean);
    p.mode = 'auto';
    p.template = { packId: pack.id, mediaIds: clips.map((m) => m.id), lines: text, lengthSec, overrides: {} };
    compose(p, pack, EMPTY_OLD);
    p.id = newId('proj');
    p.name = text[0] ?? pack.shortName ?? pack.name;
    p.settings.preview.abLoop = null;
  });
}

// Đổi sang gói khác, hoặc dựng lại đúng gói cũ khi `reset`. Phần người dùng đã sửa được giữ nguyên.
export function applyPack(project, pack, { reset = false } = {}) {
  if (!project.template) throw new EditError('Dự án này chưa dựng theo gói. Hãy bấm 1-Tap Auto trước.');
  return apply(project, (p, notes) => {
    notes.rebuilt = true;
    if (reset) p.template.overrides = {};
    if (p.template.packId !== pack.id) p.template.lengthSec = null;
    p.template.packId = pack.id;
    recompose(p, pack, reset);
  });
}

function recompose(p, pack, reset = false) {
  const old = structuredClone(p);
  for (const key of ['segments', 'transitions', ...LAYERS]) p[key] = [];
  p.keyframes = [];
  for (const track of p.tracks) if (track.type !== 'audio') track.itemIds = [];
  compose(p, pack, reset ? { ...EMPTY_OLD, segments: old.segments } : old, reset);
}

// Có nhạc mới, đổi nhạc hoặc đổi nhịp. `beats` tính theo giây của tệp nhạc; `grid`: nhịp đặt tay theo giây của timeline.
// Manual: chỉ đặt mốc và cho hiệu ứng nảy theo, không cắt hay dời đoạn nào.
// Auto: điểm cắt và hiệu ứng của gói về đúng beat của bài; phần người dùng đã sửa được giữ.
export function rebeat(project, beats, { music = null, clipId = null, pack = null, grid = false } = {}) {
  return apply(project, (p, notes) => {
    const first = !hasRhythm(p);
    if (music) placeMusic(p, music);
    const clip = p.audioClips.find((c) => c.id === clipId) ?? musicOf(p);
    if (clip && !grid) keepBeats(p, clip.mediaId, beats);
    if (p.mode === 'manual') {
      if (clip && !grid) placeClipBeats(p, clip, beats);
      else {
        placeBeats(p, beats, 'manual');
        followBeats(p, notes);
      }
      if (first) linkBeats(p);
      return;
    }
    notes.rebuilt = true;
    placeBeats(p, clip && !grid ? beatsOnTimeline(clip, beats, { open: true }) : beats, grid ? 'manual' : 'auto');
    if (first) linkBeats(p);
    // Gói có bố cục riêng thì tính lại điểm cắt theo beat gần nhất. Gói cắt theo năng lượng chỉ tính lại khi chưa ai sửa gì.
    const fixed = Boolean(pack?.reel || pack?.slots);
    if (p.template && pack && !isKept(p, PROJECT, 'timing') && (fixed || (!grid && !overrideCount(p)))) {
      recompose(p, pack);
      return;
    }
    const before = structuredClone(p.segments);
    followBeats(p, notes);
    if (p.reel) {
      p.reel.onBeat = true;
      retimeReel(p, before);
      snapHits(p);
    }
  });
}

function compose(p, pack, old, reset = false) {
  const kept = (id, name) => !reset && isKept(p, id, name);
  const music = musicOf(p);
  const musicSec = music ? mediaOf(p, music.mediaId).durationSec - music.sourceInSec : Infinity;
  const limit = Math.min(p.template.lengthSec ?? pack.lengthSec, musicSec, p.settings.maxDurationSec);
  const oldEnd = old.segments.at(-1)?.timeRange.endSec ?? 0;
  // Người dùng đã tự đổi điểm cắt thì giữ nguyên các điểm cắt đó, trừ khi gói mới có độ dài khác.
  const { reel: sheet } = pack;
  const again = Boolean(sheet) && !reset && old.reel?.templateId === sheet.id;
  const keepCuts = kept(PROJECT, 'timing') && Math.abs(oldEnd - limit) < 3 && (!sheet || again);
  const keepReel = again && (keepCuts || kept(PROJECT, 'reel'));
  const clips = p.template.mediaIds.map((id) => mediaOf(p, id));
  if (sheet) pack = { ...pack, slots: reelSlots(sheet, clips) };
  const plan = keepCuts ? cutsOf(p, old) : pack.slots ? slotCuts(p, pack, limit, Boolean(music)) : cutsFor(p, pack, clips.length, limit);
  if (keepCuts) p.segments = old.segments.map((seg) => structuredClone(seg));
  else placeClips(p, clips, plan, Boolean(music), old.segments);
  const spare = sheet && !keepCuts ? shareClips(p, clips, pack.slots, plan) : [];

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
  if (pack.background) p.settings.background = structuredClone(pack.background);
  adaptFit(p);
  if (pack.slots && !(sheet && keepCuts)) fillSlots(p, pack, plan, kept);
  else if (pack.ramp && !keepCuts) addRamps(p, pack, plan, kept);
  addMotion(p, pack, plan, old, kept);
  addTransitions(p, pack, plan, old, kept);
  addEffects(p, pack, plan, old, kept);
  delete p.reel;
  if (keepReel) {
    p.reel = structuredClone(old.reel);
    if (music) p.reel.onBeat = true;
  } else if (sheet) {
    const { reel, panels } = buildReel(p, sheet, pack.slots, plan.cuts, Boolean(music));
    p.reel = reel;
    addPanels(p, panels, spare);
  }
  if (sheet && !keepCuts) pack = { ...pack, texts: reelTexts(sheet, roundWarp(p, sheet, pack.slots, plan.cuts, 0), music ? p.beatMarkers : []) };
  keepLayers(p, old, kept, keepReel);
  if (p.reel) {
    if (keepReel) retimeReel(p, old.segments);
    snapHits(p);
  }
  addLines(p, pack, old, kept);
  if (!kept(PROJECT, 'lut')) {
    const lut = pack.lut ? BUILTIN_LUTS.find((l) => l.id === `lut_${pack.lut}`) : null;
    p.lut = { globalLutId: lut?.id ?? null, globalIntensity: lut ? pack.lutIntensity : 1, items: lut ? [lut] : [] };
  }
  syncVideoTrack(p);
}

function cutsFor(p, pack, wanted, limit) {
  // Mọi tệp người dùng chọn đều phải xuất hiện, nên tăng nhịp cắt khi số cảnh ít hơn số tệp.
  let plan = planCuts(p.beatMarkers, limit, pack, 1);
  for (let divide = 2; plan.cuts.length < wanted && divide <= 16; divide *= 2) plan = planCuts(p.beatMarkers, limit, pack, divide);
  return plan;
}

// Template tự lưu có sẵn điểm cắt. Có nhạc thì mỗi điểm về beat gần nhất; dài hơn template thì lặp lại từ đầu.
function slotCuts(p, { slots, lengthSec }, limit, hasMusic) {
  const cuts = [];
  for (let round_ = 0; round_ * lengthSec < limit - MIN_CUT_SEC; round_ += 1) {
    slots.forEach(({ atSec }, slot) => {
      const wanted = round_ * lengthSec + atSec;
      const at = !cuts.length ? 0 : hasMusic ? nearestBeat(p, wanted)?.timeSec ?? wanted : wanted;
      if (cuts.length && (at - cuts.at(-1).at < MIN_SLOT_SEC || at > limit - MIN_SLOT_SEC)) return;
      cuts.push({ at, level: 'mid', slot, round: round_ });
    });
  }
  return { cuts, end: limit, free: !hasMusic };
}

// Khung hình, màu, tốc độ và LUT của từng ô trong template tự lưu.
function fillSlots(p, { slots }, { cuts }, kept) {
  p.segments.forEach((seg, i) => {
    const slot = slots[cuts[i]?.slot ?? i % slots.length];
    if (!kept(seg.id, 'source')) {
      seg.source.fit = slot.fit ?? seg.source.fit;
      setPace(p, seg, slot.speedCurve ? averageSpeed(slot.speedCurve) : slot.speed, slot.speedCurve);
    }
    if (!kept(seg.id, 'transform') && slot.transform) seg.transform = structuredClone(slot.transform);
    if (!kept(seg.id, 'picture') && slot.picture) seg.picture = structuredClone(slot.picture);
    // Template lưu từ bản cũ chưa có hoạt ảnh.
    if (!kept(seg.id, 'motion')) seg.motion = structuredClone(slot.motion ?? noMotion());
  });
}

// Chia tệp cho các đoạn và các khung phụ theo đúng thứ tự người dùng chọn. Dùng lại một tệp thì đi tiếp từ chỗ vừa dừng.
// Trả về tệp cho từng khung phụ, xếp theo đoạn.
function shareClips(p, clips, slots, { cuts }) {
  const cursor = new Map();
  let turn = 0;
  const take = (length) => {
    let index = turn;
    // Mọi tệp phải được dùng một lượt trước, sau đó mới chọn tệp đủ dài.
    if (turn >= clips.length) for (let k = 0; k < clips.length; k += 1) if ((clips[(turn + k) % clips.length].durationSec ?? Infinity) >= length) { index = turn + k; break; }
    turn = index + 1;
    const media = clips[index % clips.length];
    if (media.durationSec === null) return { media, inSec: 0 };
    const from = cursor.get(media.id) ?? 0;
    const inSec = from + length <= media.durationSec + 0.02 ? from : length <= media.durationSec ? round((from * 0.37) % Math.max(0.001, media.durationSec - length)) : 0;
    cursor.set(media.id, inSec + length);
    return { media, inSec: round(Math.max(0, inSec)) };
  };
  return p.segments.map((seg, i) => {
    const slot = slots[cuts[i].slot];
    const length = duration(seg);
    const { media, inSec } = take(length * (slot.speedCurve ? averageSpeed(slot.speedCurve) : 1));
    Object.assign(seg.source, { mediaId: media.id, inSec, speed: 1 });
    // Video ngắn hơn ô thì phát chậm lại, tối đa một nửa, thay vì đứng hình.
    if (media.durationSec !== null && media.durationSec < length - 0.02) seg.source.speed = round(Math.max(0.5, media.durationSec / length));
    fitTail(p, seg, length);
    return Array.from({ length: slot.panels }, () => take(length));
  });
}

// Khung phụ là lớp phủ gắn với đoạn, nên người dùng thay tệp, đổi màu, cắt xén được như mọi lớp phủ khác.
function addPanels(p, panels, spare) {
  const { itemIds } = p.tracks.find((t) => t.type === 'overlay');
  for (const { segmentId, source, mono, startSec, endSec } of panels) {
    const mine = spare[p.segments.findIndex((s) => s.id === segmentId)];
    const { media, inSec } = mine[(source - 1) % mine.length];
    const picture = defaultPicture();
    if (mono) Object.assign(picture.color, { saturation: -1, contrast: 0.35, brightness: 0.15 });
    const id = `overlay_panel_${segmentId.slice(4)}_${source}`;
    p.overlays.push({
      id, segmentId, timeRange: { startSec, endSec }, mediaId: media.id, sourceInSec: inSec, transform: centered(), blendMode: 'normal',
      picture, motion: noMotion(), speed: 1, volume: 0, panel: source,
    });
    itemIds.push(id);
  }
}

// Đổi tốc độ mà không đổi ô thời gian. Video gốc không đủ dài thì giữ tốc độ thường.
function setPace(p, seg, speed, curve) {
  const media = mediaOf(p, seg.source.mediaId);
  const length = duration(seg);
  if (media.kind !== 'video' || (speed === 1 && !curve) || media.durationSec < length * speed) return;
  const { source } = seg;
  source.inSec = round(Math.min(source.inSec, media.durationSec - length * speed));
  source.speed = speed;
  source.speedCurve = structuredClone(curve);
  fitTail(p, seg, length);
}

// Speed ramp cho các cảnh video đủ dài: lao nhanh, chậm lại ở giữa rồi lao tiếp.
function addRamps(p, { ramp }, { cuts }, kept) {
  const curve = RAMPS[ramp].points;
  p.segments.forEach((seg, i) => {
    if (cuts[i]?.level === 'low' || i % 2 || duration(seg) < MIN_RAMP_SEC || kept(seg.id, 'source')) return;
    setPace(p, seg, averageSpeed(curve), curve);
  });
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

function placeClips(p, clips, { cuts, end, free = false }, hasMusic, reuse) {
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
    if (!free) {
      seg.lockSync = true;
      anchorAt(p, seg, seg.timeRange.startSec);
    }
    p.segments.push(seg);
  });
}

function addMotion(p, { kenBurns, slots }, { cuts }, old, kept) {
  let zoomIn = true;
  for (const [i, seg] of p.segments.entries()) {
    if (kept(seg.id, 'motion')) {
      seg.motion = structuredClone(old.segments.find((s) => s.id === seg.id)?.motion ?? seg.motion);
      p.keyframes.push(...structuredClone(old.keyframes.filter((k) => k.targetId === seg.id)));
      continue;
    }
    if (slots) {
      const slot = slots[cuts[i]?.slot ?? i % slots.length];
      const stretch = duration(seg) / slot.lengthSec;
      for (const k of slot.keyframes) p.keyframes.push({ ...k, id: newId('kf'), targetId: seg.id, timeSec: round(k.timeSec * stretch), easingId: easingIn(p, k.easingId) });
      continue;
    }
    if (mediaOf(p, seg.source.mediaId).kind !== 'image' || !kenBurns || kept(seg.id, 'transform')) continue;
    const [from, to] = zoomIn ? [1, 1 + kenBurns] : [1 + kenBurns, 1];
    zoomIn = !zoomIn;
    const key = (timeSec, value) => ({ id: newId('kf'), targetId: seg.id, property: 'scale', timeSec, value, easingId: p.easing[0].id });
    p.keyframes.push(key(0, from), key(duration(seg), to));
  }
}

const easingIn = (p, id) => (p.easing.some((e) => e.id === id) ? id : p.easing[0].id);

function addTransitions(p, { transitions, transitionSec, slots }, { cuts }, old, kept) {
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
    if (slots) {
      const enter = slots[cuts[i]?.slot ?? i % slots.length].transition;
      if (enter) p.transitions.push(make(a.id, b.id, enter.type, enter.durationSec));
      continue;
    }
    // Cảnh dưới 1 giây cắt thẳng cho gọn, chuyển cảnh sẽ nuốt mất hình.
    if (Math.min(duration(a), duration(b)) < 1) continue;
    p.transitions.push(make(a.id, b.id, transitions[(i - 1) % transitions.length], transitionSec));
  }
  p.transitions.push(make(p.segments.at(-1).id, null, 'fade', 0.8));
}

function addEffects(p, { effects, slots, id }, { cuts }, old, kept) {
  const { itemIds } = p.tracks.find((t) => t.type === 'effect');
  const put = (effect) => { p.effects.push(effect); itemIds.push(effect.id); };
  // Có nhạc thật thì hiệu ứng ánh sáng của gói cũng phồng nhẹ theo beat. Tệp gói gốc không bị đổi.
  const linkOf = (e) => (!e.beatReactive && musicOf(p) && hasRhythm(p) ? beatLink(e.type) : { beatReactive: e.beatReactive, beatFloor: e.beatFloor });
  p.segments.forEach((seg, i) => {
    if (kept(seg.id, 'effects')) {
      for (const effect of old.effects.filter((e) => e.segmentId === seg.id)) put(structuredClone(effect));
      return;
    }
    if (slots) {
      const slot = slots[cuts[i]?.slot ?? i % slots.length];
      for (const e of slot.effects) put(createEffect(seg.id, e.type, e.params, { ...linkOf(e), presetId: id, seed: e.seed }));
      return;
    }
    const used = new Set();
    for (const e of effects) {
      const fits = e.when === 'all' || e.when === cuts[i].level || (e.when === 'first' && i === 0);
      if (!fits || used.has(e.type)) continue;
      used.add(e.type);
      put(createEffect(seg.id, e.type, e.params, { ...linkOf(e), presetId: id, seed: i + 1 }));
    }
  });
}

// Chữ, lớp chồng và hiệu ứng do người dùng tự thêm hoặc đã sửa đi theo sang gói mới.
function keepLayers(p, old, kept, keepReel) {
  const ids = new Set(p.segments.map((s) => s.id));
  const types = { textAnimations: 'text', overlays: 'overlay', effects: 'effect' };
  const total = p.segments.at(-1).timeRange.endSec;
  for (const key of LAYERS) {
    for (const layer of old[key]) {
      // Khung phụ của bố cục chia khung thuộc về template cũ.
      if (layer.panel !== undefined && !keepReel) continue;
      const free = layer.segmentId === null;
      if (free ? !kept(layer.id, 'edited') || layer.timeRange.startSec >= total : key === 'effects' || !ids.has(layer.segmentId)) continue;
      p[key].push(structuredClone(layer));
      p.tracks.find((t) => t.type === types[key]).itemIds.push(layer.id);
      p.keyframes.push(...structuredClone(old.keyframes.filter((k) => k.targetId === layer.id)));
    }
  }
}

// Chữ của template tự lưu. Người dùng nhập dòng nào thì thay chữ tương ứng, không nhập thì giữ chữ trong template.
function addTexts(p, { texts }, old, kept) {
  const { lines } = p.template;
  const total = p.segments.at(-1).timeRange.endSec;
  texts.slice(0, lines.length || texts.length).forEach(({ keyframes, ...layer }, i) => {
    const id = `text_line_${i}`;
    if (kept(id, 'removed') || p.textAnimations.some((x) => x.id === id) || layer.timeRange.startSec > total - 0.3) return;
    const { startSec, endSec } = layer.timeRange;
    const phase = (x) => ({ ...x, easingId: easingIn(p, x.easingId) });
    p.textAnimations.push({
      loop: noLoop(), ...structuredClone(layer), id, segmentId: null, words: [], text: lines[i] ?? layer.text, timeRange: { startSec, endSec: Math.min(endSec, total) },
      enter: phase(layer.enter), exit: phase(layer.exit),
    });
    p.tracks.find((t) => t.type === 'text').itemIds.push(id);
    for (const k of keyframes) p.keyframes.push({ ...k, id: newId('kf'), targetId: id, easingId: easingIn(p, k.easingId) });
  });
}

// Dòng đầu là tiêu đề, các dòng sau rải đều và hiện đúng lúc đổi cảnh.
function addLines(p, pack, old, kept) {
  if (pack.texts) {
    addTexts(p, pack, old, kept);
    return;
  }
  const { title, caption, hook } = pack;
  const { lines } = p.template;
  if (!lines.length) return;
  const total = p.segments.at(-1).timeRange.endSec;
  const smooth = p.easing[0].id;
  const linear = p.easing.at(-1).id;
  const starts = p.segments.map((s) => s.timeRange.startSec);
  const head = Math.min(hook?.sec ?? 3.2, total / Math.min(lines.length, 3));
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
      loop: noLoop(), enter: { preset: look.enter, durationSec: 0.35, easingId: smooth }, exit: { preset: look.exit, durationSec: 0.25, easingId: linear },
    });
    p.tracks.find((t) => t.type === 'text').itemIds.push(id);
  });
}

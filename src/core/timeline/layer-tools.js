// Công cụ cho chữ, lớp chồng, âm thanh và keyframe. Lớp mới gắn theo timeline (segmentId null).
import { transformAt } from '../animation/keyframes.js';
import { noLoop, noMotion } from '../animation/motions.js';
import { centered, defaultPerson, defaultPicture, defaultTextStyle } from '../project/defaults.js';
import { apply, copyKeyframes, newId, usedMediaIds } from './edit.js';
import { averageSpeed, splitCurve, sourceOffset } from './speed.js';
import { EditError, mediaOf, round, snapFrame, totalDuration } from './time.js';

const KINDS = {
  textAnimations: { track: 'text', prefix: 'text' },
  overlays: { track: 'overlay', prefix: 'overlay' },
  effects: { track: 'effect', prefix: 'fx' },
  audioClips: { track: 'audio', prefix: 'audio' },
};
const MIN_LAYER_SEC = 0.1;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function findItem(p, id) {
  if (!id) return null;
  const seg = p.segments.find((s) => s.id === id);
  if (seg) return { kind: 'segments', item: seg };
  for (const kind of Object.keys(KINDS)) {
    const item = p[kind].find((x) => x.id === id);
    if (item) return { kind, item };
  }
  return null;
}

function need(p, id) {
  const found = findItem(p, id);
  if (!found) throw new EditError('Không tìm thấy mục này.');
  return found;
}

const trackOf = (p, kind) => p.tracks.find((t) => t.type === KINDS[kind].track);

// Khoảng thời gian trên timeline của một mục.
export function spanOf(p, item) {
  const owner = item.segmentId ? p.segments.find((s) => s.id === item.segmentId) : null;
  if (!owner) return { ...item.timeRange };
  const { startSec, endSec } = owner.timeRange;
  return {
    startSec: Math.max(startSec, startSec + item.timeRange.startSec),
    endSec: Math.min(endSec, startSec + item.timeRange.endSec),
  };
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function merge(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (isPlain(value) && isPlain(target[key])) merge(target[key], value);
    else target[key] = structuredClone(value);
  }
}

// Sửa bất kỳ thuộc tính nào của đoạn, chữ, lớp chồng hay âm thanh.
export const patchItem = (project, id, patch) => apply(project, (p) => merge(need(p, id).item, patch));

// Tách người khỏi nền. `values` null là tắt; mục chưa dùng tới thì không có trường này trong dự án.
export const setPerson = (project, id, values) => apply(project, (p) => {
  const { picture } = need(p, id).item;
  if (values) picture.person = { ...defaultPerson(), ...picture.person, ...values };
  else delete picture.person;
});

function add(project, kind, build) {
  let made = null;
  const result = apply(project, (p) => {
    const total = totalDuration(p);
    if (!total) throw new EditError('Hãy thêm video hoặc ảnh trước.');
    const item = { id: newId(KINDS[kind].prefix), ...build(p, total) };
    made = item.id;
    p[kind].push(item);
    trackOf(p, kind).itemIds.push(item.id);
  });
  return { ...result, made };
}

// Chỗ đặt mặc định: từ đầu phát, dài `lengthSec`, không vượt quá cuối timeline.
function slot(p, total, atSec, lengthSec) {
  const start = snapFrame(p, clamp(atSec, 0, Math.max(0, total - Math.min(lengthSec, 1))));
  return { startSec: start, endSec: snapFrame(p, Math.min(total, start + lengthSec)) };
}

export const addText = (project, atSec, text = 'Nhập chữ') => add(project, 'textAnimations', (p, total) => ({
  segmentId: null, timeRange: slot(p, total, atSec, 3), kind: 'title', text, words: [], style: defaultTextStyle(), transform: centered(), loop: noLoop(),
  enter: { preset: 'fade', durationSec: 0.3, easingId: p.easing[0].id }, exit: { preset: 'fade', durationSec: 0.3, easingId: p.easing.at(-1).id },
}));

export const addOverlay = (project, media, atSec) => add(project, 'overlays', (p, total) => {
  p.media.push(media);
  return {
    segmentId: null, timeRange: slot(p, total, atSec, media.durationSec ?? 3), mediaId: media.id, sourceInSec: 0,
    transform: centered({ scale: 0.6 }), blendMode: 'normal', picture: defaultPicture(), motion: noMotion(), speed: 1, volume: 1,
  };
});

export const addAudio = (project, media, role, atSec) => add(project, 'audioClips', (p, total) => {
  if (!p.media.some((m) => m.id === media.id)) p.media.push(media);
  return {
    segmentId: null, timeRange: slot(p, total, atSec, media.durationSec), mediaId: media.id, sourceInSec: 0, volume: 1,
    fadeInSec: 0, fadeOutSec: role === 'music' ? 0.8 : 0, role, speed: 1, speedCurve: null,
  };
});

export function removeItem(project, id) {
  return apply(project, (p) => {
    const { kind } = need(p, id);
    p[kind] = p[kind].filter((x) => x.id !== id);
    p.keyframes = p.keyframes.filter((k) => k.targetId !== id);
    for (const track of p.tracks) track.itemIds = track.itemIds.filter((x) => x !== id);
    for (const beat of p.beatMarkers) if (beat.audioClipId === id) beat.audioClipId = null;
    const used = usedMediaIds(p);
    p.media = p.media.filter((m) => used.has(m.id));
  });
}

export function duplicateItem(project, id) {
  let made = null;
  const result = apply(project, (p) => {
    const { kind, item } = need(p, id);
    const twin = { ...structuredClone(item), id: newId(KINDS[kind].prefix) };
    made = twin.id;
    // Bản sao của âm thanh đứng ngay sau bản gốc để không cộng đôi tiếng; hình và chữ lệch nhẹ để nhìn thấy.
    if (kind === 'audioClips') {
      const length = item.timeRange.endSec - item.timeRange.startSec;
      twin.timeRange = { startSec: item.timeRange.endSec, endSec: round(item.timeRange.endSec + length) };
      if (twin.timeRange.startSec >= totalDuration(p) - MIN_LAYER_SEC) throw new EditError('Sau âm thanh này không còn chỗ trên timeline.');
    } else if (twin.transform) twin.transform.position.y = Math.min(0.95, twin.transform.position.y + 0.06);
    p[kind].push(twin);
    trackOf(p, kind).itemIds.push(twin.id);
    copyKeyframes(p, id, twin.id);
  });
  return { ...result, made };
}

const sourceLength = (p, item) => (item.mediaId ? mediaOf(p, item.mediaId)?.durationSec ?? Infinity : Infinity);

export function moveItem(project, id, startSec) {
  return apply(project, (p) => {
    const { item } = need(p, id);
    const owner = item.segmentId ? p.segments.find((s) => s.id === item.segmentId) : null;
    const base = owner?.timeRange.startSec ?? 0;
    const length = item.timeRange.endSec - item.timeRange.startSec;
    const last = totalDuration(p) - MIN_LAYER_SEC;
    const start = snapFrame(p, clamp(startSec, 0, Math.max(0, last))) - base;
    item.timeRange = { startSec: round(start), endSec: round(start + length) };
  });
}

// Kéo mép trái hoặc phải. Mép trái của video và âm thanh cắt luôn vào tệp gốc để phần còn lại đứng yên.
// Âm thanh có speed ramp chỉ cắt ngắn được, để phần còn lại vẫn khớp với hình.
function trimRamp(item, edge, at) {
  const { startSec, endSec } = item.timeRange;
  const cut = clamp(at, startSec + (edge === 'start' ? 0 : MIN_LAYER_SEC), endSec - (edge === 'start' ? MIN_LAYER_SEC : 0)) - startSec;
  const length = endSec - startSec;
  if (cut <= 1e-6 || cut >= length - 1e-6) return;
  const [left, right] = splitCurve(item.speedCurve, cut / length);
  if (edge === 'start') {
    item.sourceInSec = round(item.sourceInSec + sourceOffset({ speed: item.speed, curve: item.speedCurve, length }, cut));
    item.timeRange.startSec = round(startSec + cut);
  } else item.timeRange.endSec = round(startSec + cut);
  item.speedCurve = edge === 'start' ? right : left;
  item.speed = averageSpeed(item.speedCurve);
}

export function trimItem(project, id, edge, atSec) {
  return apply(project, (p) => {
    const { item } = need(p, id);
    const owner = item.segmentId ? p.segments.find((s) => s.id === item.segmentId) : null;
    const at = snapFrame(p, Math.max(0, atSec)) - (owner?.timeRange.startSec ?? 0);
    const { startSec, endSec } = item.timeRange;
    if (item.speedCurve) {
      trimRamp(item, edge, at);
      return;
    }
    if (edge === 'start') {
      let start = Math.min(at, endSec - MIN_LAYER_SEC);
      if (item.sourceInSec !== undefined) {
        start = Math.max(start, startSec - item.sourceInSec / item.speed);
        item.sourceInSec = round(Math.max(0, item.sourceInSec + (start - startSec) * item.speed));
      }
      for (const key of p.keyframes) if (key.targetId === id) key.timeSec = round(key.timeSec - (start - startSec));
      item.timeRange.startSec = round(start);
    } else {
      const room = sourceLength(p, item) === Infinity || p.media.find((m) => m.id === item.mediaId)?.kind === 'image'
        ? Infinity : (sourceLength(p, item) - item.sourceInSec) / item.speed;
      item.timeRange.endSec = round(clamp(at, startSec + MIN_LAYER_SEC, startSec + Math.max(room, MIN_LAYER_SEC)));
    }
  });
}

export function splitItem(project, id, atSec) {
  let made = null;
  const result = apply(project, (p) => {
    const { kind, item } = need(p, id);
    const span = spanOf(p, item);
    const at = snapFrame(p, atSec);
    if (at - span.startSec < MIN_LAYER_SEC || span.endSec - at < MIN_LAYER_SEC) throw new EditError('Đầu phát cần nằm bên trong mục đang chọn.');
    const owner = item.segmentId ? p.segments.find((s) => s.id === item.segmentId) : null;
    const local = at - (owner?.timeRange.startSec ?? 0);
    const twin = { ...structuredClone(item), id: newId(KINDS[kind].prefix) };
    made = twin.id;
    const cut = local - item.timeRange.startSec;
    const length = item.timeRange.endSec - item.timeRange.startSec;
    if (item.sourceInSec !== undefined) {
      twin.sourceInSec = round(item.sourceInSec + sourceOffset({ speed: item.speed, curve: item.speedCurve, length }, cut));
      if (item.speedCurve) {
        [item.speedCurve, twin.speedCurve] = splitCurve(item.speedCurve, cut / length);
        item.speed = averageSpeed(item.speedCurve);
        twin.speed = averageSpeed(twin.speedCurve);
      }
    }
    twin.timeRange.startSec = item.timeRange.endSec = round(local);
    if (item.fadeOutSec !== undefined) { item.fadeOutSec = 0; twin.fadeInSec = 0; }
    if (item.motion) {
      item.motion.exit = noMotion().exit;
      twin.motion.enter = noMotion().enter;
    }
    if (item.enter) {
      item.exit = { ...item.exit, preset: 'none', durationSec: 0 };
      twin.enter = { ...twin.enter, preset: 'none', durationSec: 0 };
    }
    p[kind].push(twin);
    trackOf(p, kind).itemIds.push(twin.id);
    copyKeyframes(p, id, twin.id);
    for (const key of p.keyframes) if (key.targetId === twin.id) key.timeSec = round(key.timeSec - cut);
  });
  return { ...result, made };
}

// Đưa lớp chữ hoặc lớp chồng lên trên, xuống dưới các lớp cùng loại.
export function restackItem(project, id, direction) {
  return apply(project, (p) => {
    const { kind } = need(p, id);
    const list = p[kind];
    const i = list.findIndex((x) => x.id === id);
    const j = clamp(i + direction, 0, list.length - 1);
    [list[i], list[j]] = [list[j], list[i]];
  });
}

// ---- Keyframe ----

const PROPERTIES = ['position.x', 'position.y', 'scale', 'rotation', 'opacity'];
const NEAR = 0.5;

const localTime = (p, item, atSec) => {
  if (!item.source) {
    const owner = item.segmentId ? p.segments.find((s) => s.id === item.segmentId) : null;
    return round(atSec - (owner?.timeRange.startSec ?? 0) - item.timeRange.startSec);
  }
  return round(atSec - item.timeRange.startSec);
};

const near = (p, a, b) => Math.abs(a - b) * p.settings.fps < NEAR;

export const keyTimes = (p, id) => [...new Set(p.keyframes.filter((k) => k.targetId === id).map((k) => k.timeSec))].sort((a, b) => a - b);

export function keyAt(p, id, atSec) {
  const { item } = findItem(p, id);
  const local = localTime(p, item, atSec);
  return keyTimes(p, id).find((t) => near(p, t, local)) ?? null;
}

// Giá trị vị trí, cỡ, góc, độ mờ đang hiện ở đầu phát.
export function transformNow(p, id, atSec) {
  const { item } = findItem(p, id);
  return transformAt(p, item, localTime(p, item, atSec));
}

function writeKey(p, id, timeSec, values, easingId) {
  for (const [property, value] of Object.entries(values)) {
    const old = p.keyframes.find((k) => k.targetId === id && k.property === property && near(p, k.timeSec, timeSec));
    if (old) old.value = value;
    else p.keyframes.push({ id: newId('kf'), targetId: id, property, timeSec, value, easingId });
  }
}

const flat = (tf) => ({ 'position.x': tf.x, 'position.y': tf.y, scale: tf.scale, rotation: tf.rotation, opacity: tf.opacity });

// Bấm nút keyframe: chưa có mốc ở đầu phát thì ghi mốc, có rồi thì xóa.
export function toggleKey(project, id, atSec) {
  return apply(project, (p) => {
    const { item } = need(p, id);
    const time = localTime(p, item, atSec);
    const here = keyAt(p, id, atSec);
    if (here !== null) {
      const last = flat(transformAt(p, item, time));
      p.keyframes = p.keyframes.filter((k) => k.targetId !== id || !near(p, k.timeSec, here));
      if (!p.keyframes.some((k) => k.targetId === id)) setStatic(item, last);
      return;
    }
    writeKey(p, id, time, flat(transformAt(p, item, time)), p.easing[0].id);
  });
}

function setStatic(item, values) {
  const { transform } = item;
  for (const [property, value] of Object.entries(values)) {
    if (property === 'position.x') transform.position.x = value;
    else if (property === 'position.y') transform.position.y = value;
    else transform[property] = value;
  }
}

// Đổi vị trí, cỡ, góc, độ mờ. Mục đã có keyframe thì ghi vào mốc ở đầu phát, chưa có thì đổi giá trị tĩnh.
export function setTransform(project, id, atSec, values) {
  return apply(project, (p) => {
    const { item } = need(p, id);
    const clean = Object.fromEntries(Object.entries(values).filter(([key]) => PROPERTIES.includes(key)).map(([k, v]) => [k, round(v)]));
    const animated = new Set(p.keyframes.filter((k) => k.targetId === id).map((k) => k.property));
    const keyed = Object.fromEntries(Object.entries(clean).filter(([key]) => animated.has(key)));
    writeKey(p, id, localTime(p, item, atSec), keyed, p.easing[0].id);
    setStatic(item, Object.fromEntries(Object.entries(clean).filter(([key]) => !animated.has(key))));
  });
}

export function setKeyEasing(project, id, atSec, easingId) {
  return apply(project, (p) => {
    const here = keyAt(p, id, atSec);
    for (const key of p.keyframes) if (key.targetId === id && here !== null && near(p, key.timeSec, here)) key.easingId = easingId;
  });
}

export const clearKeys = (project, id, atSec) => apply(project, (p) => {
  const { item } = need(p, id);
  setStatic(item, flat(transformAt(p, item, localTime(p, item, atSec))));
  p.keyframes = p.keyframes.filter((k) => k.targetId !== id);
});

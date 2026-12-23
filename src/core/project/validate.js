// Kiểm tra project.json bằng chính schema/project.schema.json rồi kiểm tra các liên kết bên trong.
import { duration, markOf, round, toFrame } from '../timeline/time.js';

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

function matchesType(value, type) {
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return Number.isFinite(value);
  return typeOf(value) === type;
}

function walk(root, schema, value, path, errors) {
  if (schema.$ref) {
    walk(root, root.$defs[schema.$ref.split('/').pop()], value, path, errors);
    return;
  }
  if (schema.anyOf) {
    const ok = schema.anyOf.some((option) => {
      const attempt = [];
      walk(root, option, value, path, attempt);
      return attempt.length === 0;
    });
    if (!ok) errors.push(`${path}: giá trị không hợp lệ`);
    return;
  }
  if (schema.type && ![schema.type].flat().some((t) => matchesType(value, t))) {
    errors.push(`${path}: cần kiểu ${[schema.type].flat().join(' hoặc ')}`);
    return;
  }
  if ('const' in schema && value !== schema.const) errors.push(`${path}: phải là ${schema.const}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: "${value}" không được hỗ trợ`);
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: id sai định dạng`);
  if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: nhỏ hơn ${schema.minimum}`);
  if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: lớn hơn ${schema.maximum}`);
  if (schema.multipleOf && value % schema.multipleOf !== 0) errors.push(`${path}: phải chia hết cho ${schema.multipleOf}`);
  if (Array.isArray(value)) {
    if (value.length < (schema.minItems ?? 0)) errors.push(`${path}: thiếu phần tử`);
    if (value.length > (schema.maxItems ?? Infinity)) errors.push(`${path}: thừa phần tử`);
    if (schema.items) value.forEach((item, i) => walk(root, schema.items, item, `${path}[${i}]`, errors));
  } else if (typeOf(value) === 'object') {
    const known = schema.properties ?? {};
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path}.${key}: thiếu`);
    }
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(known, key)) walk(root, known[key], item, `${path}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: trường lạ`);
      else if (schema.additionalProperties) walk(root, schema.additionalProperties, item, `${path}.${key}`, errors);
    }
  }
}

export function validateSchema(schema, project) {
  const errors = [];
  walk(schema, schema, project, 'project', errors);
  return errors;
}

export function validateLinks(p) {
  const errors = [];
  const ids = new Set();
  for (const list of Object.values(p).filter(Array.isArray)) {
    for (const item of list) {
      if (ids.has(item.id)) errors.push(`Trùng id ${item.id}`);
      ids.add(item.id);
    }
  }
  for (const item of p.lut.items) ids.add(item.id);
  const need = (id, where) => {
    if (id !== null && !ids.has(id)) errors.push(`${where} trỏ tới ${id} không tồn tại`);
  };
  if (p.cover) need(p.cover.mediaId, 'cover');
  for (const scene of p.reel?.scenes ?? []) need(scene.segmentId, 'reel');
  let cursor = 0;
  p.segments.forEach((s, i) => {
    need(s.source.mediaId, s.id);
    need(s.anchorBeatId, s.id);
    need(s.lutOverride?.lutId ?? null, s.id);
    if (toFrame(p, s.timeRange.startSec) !== cursor) errors.push(`${s.id} không nối liền đoạn trước`);
    cursor = toFrame(p, s.timeRange.endSec);
    if (duration(s) < p.settings.ripple.minSegmentSec - 1e-6) errors.push(`${s.id} quá ngắn`);
    const { inSec, outSec, speed, freezeTailSec } = s.source;
    if (outSec < inSec || Math.abs((outSec - inSec) / speed + freezeTailSec - duration(s)) > 2e-3) {
      errors.push(`${s.id} có điểm cắt nguồn không khớp độ dài`);
    }
    if (i > 0 && s.lockSync && toFrame(p, markOf(p, s) ?? -1) !== toFrame(p, s.timeRange.startSec)) {
      errors.push(`${s.id} khóa nhịp nhưng không đứng đúng mốc`);
    }
  });
  if (round(cursor / p.settings.fps) > p.settings.maxDurationSec) errors.push('Dự án dài quá giới hạn');
  const order = p.segments.map((s) => s.id);
  for (const t of p.transitions) {
    need(t.fromSegmentId, t.id);
    need(t.toSegmentId, t.id);
    need(t.easingId, t.id);
    if (t.fromSegmentId === null && t.toSegmentId === null) errors.push(`${t.id} không gắn với đoạn nào`);
    if (t.fromSegmentId && t.toSegmentId && order.indexOf(t.toSegmentId) !== order.indexOf(t.fromSegmentId) + 1) {
      errors.push(`${t.id} không nằm giữa hai đoạn liền nhau`);
    }
  }
  for (const x of [...p.textAnimations, ...p.overlays, ...p.effects, ...p.audioClips]) {
    need(x.segmentId, x.id);
    if (x.mediaId) need(x.mediaId, x.id);
    for (const phase of [x.enter, x.exit]) if (phase) need(phase.easingId, x.id);
  }
  for (const k of p.keyframes) {
    need(k.targetId, k.id);
    need(k.easingId, k.id);
  }
  for (const track of p.tracks) for (const id of track.itemIds) need(id, track.id);
  for (const type of ['video', 'overlay', 'effect', 'text', 'audio']) {
    if (!p.tracks.some((t) => t.type === type)) errors.push(`Thiếu track ${type}`);
  }
  if (!p.easing.length) errors.push('Thiếu easing');
  need(p.lut.globalLutId, 'lut');
  return errors;
}

export function validateProject(schema, project) {
  const errors = validateSchema(schema, project);
  return errors.length ? errors : validateLinks(project);
}

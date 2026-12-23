// Ghi nhớ phần người dùng đã sửa trên một bản dựng theo gói.
// Gói gốc nằm trong templates.json và không bao giờ bị ghi vào; ở đây chỉ lưu tên các nhóm đã sửa.
import { duration, toFrame } from '../timeline/time.js';

export const PROJECT = 'project';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bare = ({ id, ...rest }) => rest;

const enterOf = (p, id) => {
  const t = p.transitions.find((x) => x.toSegmentId === id);
  return t ? { type: t.type, durationSec: t.durationSec } : null;
};

// Mỗi nhóm được giữ hoặc thay trọn vẹn khi đổi gói.
const GROUPS = {
  source: (p, seg) => {
    const { mediaId, speed, speedCurve, freeze, fit, volume, muted, fadeInSec, fadeOutSec, inSec } = seg.source;
    return { mediaId, speed, speedCurve, freeze, fit, volume, muted, fadeInSec, fadeOutSec, inSec };
  },
  transform: (p, seg) => seg.transform,
  picture: (p, seg) => seg.picture,
  lut: (p, seg) => seg.lutOverride,
  motion: (p, seg) => [seg.motion, p.keyframes.filter((k) => k.targetId === seg.id).map(bare)],
  effects: (p, seg) => p.effects.filter((e) => e.segmentId === seg.id).map(bare),
  transition: (p, seg) => enterOf(p, seg.id),
};

const timing = (p) => p.segments.map((s) => [s.id, toFrame(p, duration(s))]);
const layers = (p) => new Map([...p.textAnimations, ...p.overlays, ...p.effects.filter((e) => e.segmentId === null)]
  .map((l) => [l.id, [l, p.keyframes.filter((k) => k.targetId === l.id)]]));

export function recordOverrides(before, p) {
  if (!p.template || !before.template) return;
  const { overrides } = p.template;
  const mark = (id, name) => { overrides[id] = [...new Set([...(overrides[id] ?? []), name])]; };
  const old = new Map(before.segments.map((s) => [s.id, s]));
  for (const seg of p.segments) {
    for (const [name, read] of Object.entries(GROUPS)) {
      if (!old.has(seg.id) || !same(read(before, old.get(seg.id)), read(p, seg))) mark(seg.id, name);
    }
  }
  if (!same(timing(before), timing(p))) mark(PROJECT, 'timing');
  if (!same(before.lut, p.lut)) mark(PROJECT, 'lut');
  if (!same(before.reel, p.reel)) mark(PROJECT, 'reel');
  const [was, now] = [layers(before), layers(p)];
  for (const [id, layer] of now) if (!same(was.get(id), layer)) mark(id, 'edited');
  for (const id of was.keys()) if (!now.has(id)) mark(id, 'removed');
}

export const isKept = (p, id, name) => Boolean(p.template?.overrides[id]?.includes(name));

// Số chỗ người dùng đã sửa so với gói, để giao diện báo lại.
export const overrideCount = (p) => Object.keys(p.template?.overrides ?? {}).length;

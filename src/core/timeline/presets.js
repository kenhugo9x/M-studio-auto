// Đặt preset của EFFECT_LIBRARY vào đúng chỗ trên timeline: đoạn, chỗ cắt hoặc lớp chữ.
import { EFFECT_LIBRARY, layerOf } from '../../render/effects_library.js';
import { setSpeed, setSpeedCurve } from './clip-tools.js';
import { addEffect, removeEffect, setTransition } from './edit.js';
import { patchItem } from './layer-tools.js';
import { mediaOf } from './time.js';

export class PresetTargetError extends Error {}

// Nơi một preset chuyển cảnh hoặc preset chữ sẽ được đặt, tính từ thứ đang chọn và đầu phát.
export function presetHome(p, presetId, { segmentId, itemId, atSec }) {
  if (EFFECT_LIBRARY[presetId].trigger === 'cut') {
    // Đoạn đầu không có đoạn trước nên lấy chỗ cắt ngay sau nó.
    const seg = p.segments[Math.max(1, p.segments.findIndex((s) => s.id === segmentId))];
    if (!seg) throw new PresetTargetError('Chuyển cảnh cần ít nhất hai đoạn. Thêm hoặc tách một đoạn trước.');
    return { id: seg.id, name: seg.name, atSec: seg.timeRange.startSec, on: p.transitions.some((t) => t.toSegmentId === seg.id && t.type === presetId) };
  }
  const startOf = (x) => x.timeRange.startSec + (x.segmentId === null ? 0 : p.segments.find((s) => s.id === x.segmentId)?.timeRange.startSec ?? 0);
  // Ưu tiên lớp chữ đang chọn, rồi tới lớp chữ gần đầu phát nhất.
  const away = (x) => Math.max(0, startOf(x) - atSec, atSec - (startOf(x) + x.timeRange.endSec - x.timeRange.startSec));
  const text = p.textAnimations.find((x) => x.id === itemId) ?? p.textAnimations.toSorted((a, b) => away(a) - away(b))[0];
  if (!text) throw new PresetTargetError('Preset này dành cho chữ. Vào Văn bản thêm chữ trước.');
  return { id: text.id, name: text.text.split('\n')[0].slice(0, 24), atSec: startOf(text), on: text.enter.preset === presetId };
}

const sameCurve = (a, b) => Boolean(a) && a.length === b.length && a.every(([x, y], i) => Math.abs(x - b[i][0]) < 1e-3 && Math.abs(y - b[i][1]) < 1e-3);
const isMoving = (p, seg) => mediaOf(p, seg.source.mediaId).kind === 'video' && !seg.source.freeze;

// Hai thao tác liền nhau tính là một lần sửa: báo cáo gộp cả hai.
function chain(first, next) {
  const second = next(first.project);
  const report = { ...second.report };
  for (const [key, value] of Object.entries(first.report)) if (Array.isArray(value)) report[key] = [...new Set([...value, ...(report[key] ?? [])])];
  return { ...second, report };
}

// `targetId`: đoạn, hoặc lớp chữ. Đẩy Tốc Độ đổi luôn speed ramp của đoạn video; ảnh thì chỉ có phần nhòe.
export function putPreset(project, targetId, presetId, params = {}, link = {}) {
  const { trigger, duration } = EFFECT_LIBRARY[presetId];
  if (trigger === 'cut') return setTransition(project, targetId, presetId, duration);
  if (trigger === 'text') return patchItem(project, targetId, { enter: { preset: presetId, durationSec: duration } });
  const warp = layerOf(presetId, 'time_warp');
  const seg = project.segments.find((s) => s.id === targetId);
  const attach = (base) => addEffect(base, targetId, presetId, params, link);
  return warp && isMoving(project, seg) ? chain(setSpeedCurve(project, targetId, warp.points), attach) : attach(project);
}

// Gỡ hiệu ứng. Đẩy Tốc Độ trả đoạn về tốc độ thường, trừ khi người dùng đã tự sửa đường tốc độ sau đó.
export function removePreset(project, effectId) {
  const effect = project.effects.find((e) => e.id === effectId);
  const warp = effect && layerOf(effect.type, 'time_warp');
  const seg = warp && project.segments.find((s) => s.id === effect.segmentId);
  const drop = (base) => removeEffect(base, effectId);
  return seg && sameCurve(seg.source.speedCurve, warp.points) ? chain(setSpeed(project, seg.id, 1), drop) : drop(project);
}

// Gỡ preset chuyển cảnh hoặc preset chữ khỏi chỗ do presetHome tìm ra.
export const clearPreset = (project, targetId, presetId) => (EFFECT_LIBRARY[presetId].trigger === 'cut'
  ? setTransition(project, targetId, 'none', 0)
  : patchItem(project, targetId, { enter: { preset: 'none', durationSec: 0 } }));

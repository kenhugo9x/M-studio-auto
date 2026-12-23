// "Template của tôi": rút cấu hình dựng từ dự án đang mở, không kèm video, ảnh hay nhạc.
import { BUILTIN_LUTS } from '../lut/builtin.js';
import { aspectOf } from '../project/defaults.js';
import { validateSchema } from '../project/validate.js';
import { newId } from '../timeline/edit.js';
import { spanOf } from '../timeline/layer-tools.js';
import { duration, EditError, round, totalDuration } from '../timeline/time.js';

export const FORMAT = 'm-studio-template';
const MIN_SEC = 1;

export function makeTemplate(p, { name, tag }) {
  const lengthSec = round(totalDuration(p));
  if (lengthSec < MIN_SEC) throw new EditError('Dự án cần dài ít nhất 1 giây mới lưu thành template được.');
  const keysOf = (id) => p.keyframes.filter((k) => k.targetId === id).map(({ property, timeSec, value, easingId }) => ({ property, timeSec, value, easingId }));
  const lut = p.lut.globalLutId;
  return {
    format: FORMAT, version: 1, id: newId('my'), name, tag, lengthSec, aspect: aspectOf(p.settings) ?? '9:16', background: structuredClone(p.settings.background),
    lut: lut && BUILTIN_LUTS.some((l) => l.id === lut) ? { id: lut, intensity: p.lut.globalIntensity } : null,
    slots: p.segments.map((seg) => {
      const enter = p.transitions.find((t) => t.toSegmentId === seg.id && t.fromSegmentId);
      const { fit, speed, speedCurve, freeze } = seg.source;
      return {
        atSec: seg.timeRange.startSec, lengthSec: duration(seg), fit, speed: freeze ? 1 : speed, speedCurve: freeze ? null : structuredClone(speedCurve),
        transform: structuredClone(seg.transform), picture: structuredClone(seg.picture), keyframes: keysOf(seg.id),
        motion: structuredClone(seg.motion), transition: enter ? { type: enter.type, durationSec: enter.durationSec } : null,
        effects: p.effects.filter((e) => e.segmentId === seg.id).map(({ type, params, beatReactive, beatFloor, seed }) => ({ type, params: { ...params }, beatReactive, ...(beatFloor !== undefined && { beatFloor }), seed })),
      };
    }),
    texts: p.textAnimations.map((layer) => {
      const { kind, text, style, transform, enter, exit, loop } = structuredClone(layer);
      return { kind, text, style, transform, enter, exit, loop, timeRange: spanOf(p, layer), keyframes: keysOf(layer.id) };
    }).sort((a, b) => a.timeRange.startSec - b.timeRange.startSec),
  };
}

// Tệp .json từ máy khác phải đúng cấu trúc trước khi được lưu. Trả về danh sách lỗi, rỗng là dùng được.
export function checkTemplate(templateSchema, projectSchema, data) {
  if (data?.format !== FORMAT) return ['Đây không phải tệp template của M-Studio Auto'];
  const errors = validateSchema({ ...templateSchema, $defs: projectSchema.$defs }, data);
  if (errors.length) return errors.map((x) => x.replace(/^project/, 'template'));
  if (data.slots[0].atSec !== 0) errors.push('Đoạn đầu phải bắt đầu từ 0 giây');
  if (data.slots.some((s, i) => i && s.atSec <= data.slots[i - 1].atSec)) errors.push('Các đoạn không theo thứ tự thời gian');
  return errors;
}

// Dạng mà auto-edit dùng, giống một gói có sẵn.
export const packOf = (t) => ({
  id: t.id, styleId: t.id, mine: true, name: t.name, lengthSec: t.lengthSec, aspect: t.aspect, background: t.background,
  slots: t.slots, texts: t.texts, lut: t.lut?.id.replace(/^lut_/, '') ?? null, lutIntensity: t.lut?.intensity ?? 1,
});

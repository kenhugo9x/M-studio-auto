// Đổi màu, kiểu cài sẵn và chất lượng hình. Mục nào tắt thì gỡ khỏi dự án để hình và cache trở về đúng như cũ.
import { tidyGrade } from '../color/grade.js';
import { defaultColor } from '../project/defaults.js';
import { apply } from './edit.js';
import { findItem } from './layer-tools.js';
import { EditError, mediaOf, round } from './time.js';

const pictureOf = (p, id) => {
  const found = findItem(p, id);
  if (!found?.item.picture) throw new EditError('Hãy chọn một đoạn hoặc một lớp phủ.');
  return found.item.picture;
};

export const setGrade = (project, id, values) => apply(project, (p) => {
  const picture = pictureOf(p, id);
  const next = tidyGrade({ ...picture.grade, ...values, hsl: { ...picture.grade?.hsl, ...values.hsl } });
  if (next) picture.grade = next;
  else delete picture.grade;
});

export const resetColor = (project, id) => apply(project, (p) => {
  const picture = pictureOf(p, id);
  picture.color = defaultColor();
  delete picture.grade;
});

// `values`: { denoise, deflicker, stabilize } từ 0 đến 1; null là bỏ hết.
export const setQuality = (project, id, values) => apply(project, (p) => {
  const picture = pictureOf(p, id);
  const next = Object.fromEntries(Object.entries({ ...(values && picture.quality), ...values }).filter(([, v]) => v > 0));
  if (Object.keys(next).length) picture.quality = next;
  else delete picture.quality;
});

// Gắn kết quả phân tích rung và nháy sáng vào tệp gốc, dùng chung cho mọi đoạn lấy từ tệp đó.
export const setSteady = (project, mediaId, steady) => apply(project, (p) => {
  const media = mediaOf(p, mediaId);
  if (!media) throw new EditError('Không tìm thấy tệp gốc.');
  media.steady = steady;
});

const targets = (p, id) => (id === null ? p.segments : p.segments.filter((s) => s.id === id));

// `id` null là mọi đoạn; `preset` null là bỏ kiểu và đưa màu về gốc.
export const setPreset = (project, id, preset, mix = 1, lutItem = null) => apply(project, (p) => {
  if (lutItem && !p.lut.items.some((x) => x.id === lutItem.id)) p.lut.items.push(lutItem);
  for (const seg of targets(p, id)) {
    seg.picture.color = defaultColor();
    delete seg.picture.preset;
    seg.lutOverride = null;
    if (!preset) continue;
    for (const [key, value] of Object.entries(preset.color)) seg.picture.color[key] = round(value * mix);
    seg.picture.preset = { id: preset.id, mix };
    seg.lutOverride = { lutId: preset.lutId, intensity: round(preset.lutMix * mix) };
  }
});

// Bỏ bộ lọc của cả dự án và của riêng từng đoạn.
export const clearLuts = (project) => apply(project, (p) => {
  p.lut.globalLutId = null;
  p.lut.globalIntensity = 1;
  for (const seg of p.segments) seg.lutOverride = null;
});

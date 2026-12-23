// Thanh chỉnh chi tiết của một hiệu ứng, và bảng LUT.
import { FULL_RANGE, newId, setGlobalLut, setLutOverride, updateEffect } from '../../core/timeline/edit.js';
import { duration, round } from '../../core/timeline/time.js';
import { BUILTIN_LUTS } from '../../core/lut/builtin.js';
import { CubeError, parseCube } from '../../core/lut/cube.js';
import { defaultParams, EFFECTS } from '../../render/effect-spec.js';
import { saveFile } from '../../storage/files.js';
import { el, formatLength, toast } from '../dom.js';
import { check, row, select, slider } from '../fields.js';
import { filePicker } from '../media-pick.js';
import { warnings } from '../report.js';

export function effectFields(store, seg, effect) {
  const { params } = EFFECTS[effect.type];
  const values = { ...defaultParams(effect.type), ...effect.params };
  const change = (patch) => store.edit((p) => updateEffect(p, effect.id, patch), warnings);
  const full = effect.timeRange.endSec - effect.timeRange.startSec >= 599;
  return [
    row(Object.entries(params).map(([key, [label]]) =>
      slider(store, { id: `${effect.id}-${key}`, label, value: values[key] }, (p, v) => updateEffect(p, effect.id, { params: { [key]: v } })))),
    row(
      check(`${effect.id}-beat`, 'Nháy theo beat', effect.beatReactive, (beatReactive) => change({ beatReactive })),
      check(`${effect.id}-full`, 'Cả đoạn', full, (whole) => change({ timeRange: whole ? { ...FULL_RANGE } : { startSec: 0, endSec: duration(seg) } }))),
    !full && rangeFields(effect, seg, change),
  ];
}

function rangeFields(effect, seg, change) {
  const field = (id, value) => el('input', { id: `${effect.id}-${id}`, type: 'number', min: 0, max: 300, step: 0.1, inputMode: 'decimal', value: Number(value.toFixed(2)) });
  const from = field('from', effect.timeRange.startSec);
  const to = field('to', effect.timeRange.endSec);
  from.onchange = to.onchange = () => {
    const [startSec, endSec] = [Number(from.value), Number(to.value)];
    if (endSec - startSec < 0.1) toast('Khoảng hiệu ứng cần dài ít nhất 0,1 giây.', true);
    else change({ timeRange: { startSec: round(startSec), endSec: round(endSec) } });
  };
  return el('div', { className: 'row' },
    el('label', {}, `Từ giây (đoạn dài ${formatLength(duration(seg))})`, from), el('label', {}, 'Đến giây', to));
}

export function lutFields(store, seg) {
  const { lut } = store.project;
  const all = [...BUILTIN_LUTS, ...lut.items.filter((x) => !BUILTIN_LUTS.some((b) => b.id === x.id))];
  const itemOf = (id) => all.find((x) => x.id === id);
  const names = all.map((x) => [x.id, x.name]);
  const importLut = async ([file]) => {
    try {
      const { size, title } = parseCube(await file.text());
      const id = newId('lut');
      await saveFile(id, file);
      const item = { id, name: title || file.name.replace(/\.cube$/i, ''), format: 'cube', size, path: `lut/${id}` };
      store.edit((p) => setGlobalLut(p, { item, id }), () => `Đã thêm LUT ${item.name}.`);
    } catch (error) {
      toast(error instanceof CubeError ? error.message : 'Không lưu được tệp LUT này.', true);
    }
  };
  const own = seg.lutOverride;
  const setOwn = (id) => store.edit((p) => setLutOverride(p, seg.id, id === 'project' ? null : { lutId: id === 'none' ? null : id, intensity: own?.intensity || 1 }, itemOf(id)), warnings);
  return [
    row(
      select('lut-select', 'LUT toàn dự án', [['', 'Không'], ...names], lut.globalLutId ?? '', (id) => store.edit((p) => setGlobalLut(p, { item: itemOf(id), id: id || null }), warnings)),
      filePicker('Nhập .cube', '.cube', false, importLut)),
    lut.globalLutId && row(slider(store, { id: 'lut-mix', label: 'Cường độ', value: lut.globalIntensity }, (p, v) => setGlobalLut(p, { intensity: v }))),
    row(select('lut-own', `Riêng ${seg.name}`, [['project', 'Theo dự án'], ['none', 'Tắt LUT'], ...names], own ? own.lutId ?? 'none' : 'project', setOwn)),
    own?.lutId && row(slider(store, { id: 'lut-own-mix', label: 'Cường độ riêng', value: own.intensity }, (p, v) => setLutOverride(p, seg.id, { ...own, intensity: v }))),
  ];
}

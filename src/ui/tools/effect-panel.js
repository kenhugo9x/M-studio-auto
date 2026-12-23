// Thanh chỉnh chi tiết của một hiệu ứng, và bảng LUT.
import { FULL_RANGE, newId, setGlobalLut, setLutOverride, updateEffect } from '../../core/timeline/edit.js';
import { duration, round } from '../../core/timeline/time.js';
import { BUILTIN_LUTS } from '../../core/lut/builtin.js';
import { inTopic, LUT_TOPICS } from '../../core/color/presets.js';
import { CubeError, parseCube } from '../../core/lut/cube.js';
import { defaultParams, EFFECTS } from '../../render/effect-spec.js';
import { saveFile } from '../../storage/files.js';
import { card, noneCard } from '../cards.js';
import { el, formatLength, toast } from '../dom.js';
import { check, choices, row, slider } from '../fields.js';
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

// Bảng bộ lọc màu: chọn cho cả dự án hoặc chỉ đoạn đang chọn.
let onlyThis = false;
let topic = 'all';

// `redraw` vẽ lại lưới khi đổi chủ đề, không đụng vào dự án.
export function lutFields(store, seg, redraw) {
  const { lut } = store.project;
  const all = [...BUILTIN_LUTS, ...lut.items.filter((x) => !BUILTIN_LUTS.some((b) => b.id === x.id))];
  const own = seg.lutOverride;
  const mine = onlyThis || Boolean(own);
  const importLut = async ([file]) => {
    try {
      const { size, title } = parseCube(await file.text());
      const id = newId('lut');
      await saveFile(id, file);
      const item = { id, name: title || file.name.replace(/\.cube$/i, ''), format: 'cube', size, path: `lut/${id}` };
      put(item);
    } catch (error) {
      toast(error instanceof CubeError ? error.message : 'Không lưu được tệp LUT này.', true);
    }
  };
  const put = (item) => store.edit((p) => (mine
    ? setLutOverride(p, seg.id, { lutId: item?.id ?? null, intensity: own?.intensity || 1 }, item)
    : setGlobalLut(p, { item, id: item?.id ?? null })), warnings);
  const scope = (value) => {
    onlyThis = value === 'one';
    if (!onlyThis && own) store.edit((p) => setLutOverride(p, seg.id, null), () => `${seg.name} dùng lại bộ lọc của cả dự án.`);
    else store.set({});
  };
  const current = mine && own ? own.lutId : lut.globalLutId;
  const mix = mine && own ? own.intensity : lut.globalIntensity;
  return [
    choices('Áp dụng cho', [['all', 'Cả dự án'], ['one', `Riêng ${seg.name}`]], mine ? 'one' : 'all', scope),
    current && row(slider(store, { id: 'lut-mix', label: 'Cường độ', value: mix }, (p, v) => (mine
      ? setLutOverride(p, seg.id, { lutId: current, intensity: v }) : setGlobalLut(p, { intensity: v })))),
    el('div', { className: 'chips', role: 'group', ariaLabel: 'Chủ đề' }, LUT_TOPICS.map(([id, name]) => {
      const node = el('button', { type: 'button', id: `topic-${id}`, textContent: name, onclick: () => { topic = id; redraw(); } });
      node.setAttribute('aria-pressed', id === topic);
      return node;
    })),
    el('div', { className: 'cards' },
      noneCard(!current, () => put(null)),
      all.filter((item) => inTopic(item.id, topic)).map((item) => card({ id: item.id, name: item.name, thumb: BUILTIN_LUTS.includes(item) ? `lut-${item.id.slice(4)}` : 'lut-mine', on: item.id === current, onPick: () => put(item) }))),
    filePicker('Nhập tệp .cube', '.cube', false, importLut),
  ];
}

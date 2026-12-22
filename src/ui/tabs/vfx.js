import {
  addEffect, copyEffectsToAll, FULL_RANGE, newId, removeEffect, setGlobalLut, setLutOverride, updateEffect,
} from '../../core/timeline/edit.js';
import { duration, round } from '../../core/timeline/time.js';
import { BUILTIN_LUTS } from '../../core/lut/builtin.js';
import { CubeError, parseCube } from '../../core/lut/cube.js';
import { defaultParams, EFFECTS } from '../../render/effect-spec.js';
import { saveFile } from '../../storage/files.js';
import { el, formatLength, toast } from '../dom.js';
import { describe } from '../report.js';
import { filePicker } from './edit.js';

// Thanh trượt: hình đổi ngay khi kéo, chỉ ghi một bước hoàn tác khi thả tay.
function slider(store, id, label, value, action) {
  const text = (v) => `${label} ${Math.round(v * 100)}%`;
  const caption = el('span', { textContent: text(value) });
  const input = el('input', { id, type: 'range', min: 0, max: 1, step: 0.01, value });
  input.oninput = () => {
    caption.textContent = text(Number(input.value));
    store.peek((p) => action(p, Number(input.value)));
  };
  input.onchange = () => store.edit((p) => action(p, Number(input.value)), describe);
  return el('label', {}, caption, input);
}

export function vfxTab({ store, player }) {
  const p = store.project;
  const seg = store.selected;
  const pro = p.settings.uiMode === 'pro';
  const own = p.effects.filter((e) => e.segmentId === seg.id);
  const chips = Object.entries(EFFECTS).map(([type, { name }]) => {
    const current = own.find((e) => e.type === type);
    const button = el('button', {
      type: 'button', textContent: name,
      onclick: () => store.edit((project) => (current ? removeEffect(project, current.id) : addEffect(project, seg.id, type, defaultParams(type))), describe),
    });
    button.setAttribute('aria-pressed', Boolean(current));
    return button;
  });
  return [
    !player.effects.supported && el('p', { className: 'warn', textContent: 'Máy này không có WebGL2 nên Preview không hiện được hiệu ứng và LUT.' }),
    el('h2', { textContent: `Hiệu ứng của ${seg.name}` }),
    el('div', { className: 'choices' }, chips),
    own.map((e) => effectFields(store, seg, e, pro)),
    own.length > 0 && p.segments.length > 1 && el('div', { className: 'row' },
      el('button', { type: 'button', textContent: 'Chép hiệu ứng cho mọi đoạn', onclick: () => store.edit((project) => copyEffectsToAll(project, seg.id), describe) })),
    lutFields(store, seg, pro),
  ].flat();
}

function effectFields(store, seg, effect, pro) {
  const { name, params } = EFFECTS[effect.type];
  const values = { ...defaultParams(effect.type), ...effect.params };
  const shown = Object.entries(params).filter(([key]) => pro || key === 'intensity');
  const change = (patch) => store.edit((p) => updateEffect(p, effect.id, patch), describe);
  const full = effect.timeRange.endSec - effect.timeRange.startSec >= 599;
  const rows = [el('div', { className: 'row' }, shown.map(([key, [label]]) =>
    slider(store, `${effect.id}-${key}`, shown.length > 1 ? label : name, values[key], (p, v) => updateEffect(p, effect.id, { params: { [key]: v } }))))];
  if (pro) {
    const beat = el('input', { id: `${effect.id}-beat`, type: 'checkbox', checked: effect.beatReactive, onchange: () => change({ beatReactive: beat.checked }) });
    const whole = el('input', {
      id: `${effect.id}-full`, type: 'checkbox', checked: full,
      onchange: () => change({ timeRange: whole.checked ? { ...FULL_RANGE } : { startSec: 0, endSec: duration(seg) } }),
    });
    rows.unshift(el('h3', { textContent: name }));
    rows.push(el('div', { className: 'row' },
      el('label', { className: 'check' }, beat, 'Nháy theo beat'), el('label', { className: 'check' }, whole, 'Cả đoạn')));
    if (!full) rows.push(rangeFields(effect, seg, change));
  }
  return el('div', {}, rows);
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

function lutFields(store, seg, pro) {
  const { lut } = store.project;
  const all = [...BUILTIN_LUTS, ...lut.items.filter((x) => !BUILTIN_LUTS.some((b) => b.id === x.id))];
  const select = el('select', { id: 'lut-select' },
    el('option', { value: '', textContent: 'Không' }), all.map((x) => el('option', { value: x.id, textContent: x.name })));
  select.value = lut.globalLutId ?? '';
  select.onchange = () => store.edit((p) => setGlobalLut(p, { item: all.find((x) => x.id === select.value), id: select.value || null }), describe);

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

  const off = el('input', {
    id: 'lut-off', type: 'checkbox', checked: seg.lutOverride !== null && seg.lutOverride.lutId === null,
    onchange: () => store.edit((p) => setLutOverride(p, seg.id, off.checked ? { lutId: null, intensity: 0 } : null), describe),
  });
  return [
    el('h2', { textContent: 'Màu toàn dự án (LUT)' }),
    el('div', { className: 'row' }, el('label', {}, 'LUT', select), filePicker('Nhập .cube', '.cube', false, importLut)),
    lut.globalLutId && el('div', { className: 'row' }, slider(store, 'lut-mix', 'Cường độ màu', lut.globalIntensity, (p, v) => setGlobalLut(p, { intensity: v }))),
    pro && lut.globalLutId && el('label', { className: 'check' }, off, `Tắt LUT ở ${seg.name}`),
  ].filter(Boolean);
}

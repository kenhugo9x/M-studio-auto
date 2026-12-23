import {
  addEffect, copyEffectsToAll, FULL_RANGE, newId, removeEffect, setGlobalLut, setLutOverride, updateEffect,
} from '../../core/timeline/edit.js';
import { duration, mediaOf, round } from '../../core/timeline/time.js';
import { BUILTIN_LUTS } from '../../core/lut/builtin.js';
import { CubeError, parseCube } from '../../core/lut/cube.js';
import { defaultParams, EFFECTS } from '../../render/effect-spec.js';
import { saveFile } from '../../storage/files.js';
import { el, formatLength, toast } from '../dom.js';
import { button, check, row, select, slider, toolStrip } from '../fields.js';
import { filePicker } from '../media-pick.js';
import { warnings } from '../report.js';
import { chromaPanel, colorPanel, maskPanel } from '../tools/picture.js';

export function vfxTab(context) {
  const { store, player } = context;
  const p = store.project;
  const layer = store.item?.kind === 'overlays' ? store.item.item : null;
  const seg = store.selected;
  const target = layer ?? seg;
  if (!target) return [el('h2', { textContent: 'Hiệu ứng và màu' }), el('p', { textContent: 'Thêm video hoặc ảnh trước, rồi chọn một đoạn để chỉnh.' })];
  const pro = p.settings.uiMode === 'pro';
  const name = layer ? mediaOf(p, layer.mediaId).name : seg.name;
  const tools = [
    !layer && { id: 'effects', icon: 'vfx', name: 'Hiệu ứng' },
    { id: 'color', icon: 'color', name: 'Chỉnh màu' },
    !layer && { id: 'lut', icon: 'lut', name: 'LUT' },
    { id: 'chroma', icon: 'chroma', name: 'Tách nền' },
    { id: 'mask', icon: 'mask', name: 'Mask' },
  ].filter(Boolean);
  const panels = {
    effects: () => effectPanel(store, seg, pro),
    color: () => colorPanel(context, target),
    lut: () => lutFields(store, seg),
    chroma: () => chromaPanel(context, target),
    mask: () => maskPanel(context, target),
  };
  const open = tools.some((t) => t.id === store.tool) ? store.tool : tools[0].id;
  return [
    !player.effects.supported && el('p', { className: 'warn', textContent: 'Máy này không có WebGL2 nên Preview không hiện được hiệu ứng, chỉnh màu và tách nền.' }),
    el('h2', { textContent: `Hiệu ứng và màu của ${name}` }),
    toolStrip(store, tools),
    ...panels[open](),
  ];
}

function effectPanel(store, seg, pro) {
  const p = store.project;
  const own = p.effects.filter((e) => e.segmentId === seg.id);
  const chips = Object.entries(EFFECTS).map(([type, { name, beat }]) => {
    const current = own.find((e) => e.type === type);
    const node = button(name, () => store.edit((project) => {
      if (current) return removeEffect(project, current.id);
      return addEffect(project, seg.id, type, defaultParams(type), { beatReactive: Boolean(beat) && project.beatMarkers.length > 0 });
    }, warnings));
    node.setAttribute('aria-pressed', Boolean(current));
    return node;
  });
  return [
    el('div', { className: 'choices' }, chips),
    ...own.map((e) => effectFields(store, seg, e, pro)),
    own.length > 0 && p.segments.length > 1 && row(button('Chép hiệu ứng cho mọi đoạn', () => store.edit((project) => copyEffectsToAll(project, seg.id), warnings))),
  ];
}

function effectFields(store, seg, effect, pro) {
  const { name, params } = EFFECTS[effect.type];
  const values = { ...defaultParams(effect.type), ...effect.params };
  const shown = Object.entries(params).filter(([key]) => pro || key === 'intensity');
  const change = (patch) => store.edit((p) => updateEffect(p, effect.id, patch), warnings);
  const full = effect.timeRange.endSec - effect.timeRange.startSec >= 599;
  const rows = [el('div', { className: 'row' }, shown.map(([key, [label]]) =>
    slider(store, { id: `${effect.id}-${key}`, label: shown.length > 1 ? label : name, value: values[key] }, (p, v) => updateEffect(p, effect.id, { params: { [key]: v } }))))];
  if (pro) {
    rows.unshift(el('h3', { textContent: name }));
    rows.push(row(
      check(`${effect.id}-beat`, 'Nháy theo beat', effect.beatReactive, (beatReactive) => change({ beatReactive })),
      check(`${effect.id}-full`, 'Cả đoạn', full, (whole) => change({ timeRange: whole ? { ...FULL_RANGE } : { startSec: 0, endSec: duration(seg) } }))));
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

function lutFields(store, seg) {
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

// Bảng chỉnh màu, mask, tách nền và vị trí. Dùng chung cho đoạn video và lớp phủ.
import { COLOR_KEYS, defaultChroma, defaultMask } from '../../core/project/defaults.js';
import { clearKeys, keyAt, keyTimes, patchItem, setKeyEasing, setPerson, setTransform, spanOf, toggleKey, transformNow } from '../../core/timeline/layer-tools.js';
import { setGrade } from '../../core/timeline/grade-tools.js';
import { PERSON_PACK } from '../../render/effect-spec.js';
import { packBytes, packInfo, packs, sizeText } from '../../storage/packs.js';
import { el, icon } from '../dom.js';
import { button, check, choices, colorField, hint, percent, row, select, signed, slider } from '../fields.js';
import { download } from '../packs.js';
import { warnings } from '../report.js';
import { openColorPick } from './frame-picker.js';
import { gradeFields } from './grade-panel.js';

const COLOR_NAMES = {
  brightness: 'Độ sáng', contrast: 'Tương phản', saturation: 'Độ bão hòa', temp: 'Nhiệt độ màu', highlights: 'Vùng sáng', shadows: 'Vùng tối',
  sharpen: 'Làm sắc nét', vignette: 'Viền mờ dần', grain: 'Hạt',
};
const ONE_SIDED = new Set(['sharpen', 'vignette', 'grain']);
const degrees = (v) => `${Math.round(v)}°`;
const patchPicture = (item, patch) => (p, v) => patchItem(p, item.id, { picture: patch(v) });

export function colorPanel({ store }, item) {
  const { color } = item.picture;
  const field = (key) => slider(store, {
    id: `color-${key}`, label: COLOR_NAMES[key], value: color[key], min: ONE_SIDED.has(key) ? 0 : -1, show: ONE_SIDED.has(key) ? percent : signed,
  }, patchPicture(item, (v) => ({ color: { [key]: v } })));
  const tint = slider(store, { id: 'color-tint', label: 'Tông màu', value: item.picture.grade?.tint ?? 0, min: -1, show: signed }, (p, v) => setGrade(p, item.id, { tint: v }));
  // Thanh Tông màu đứng ngay sau Nhiệt độ màu.
  return [row(COLOR_KEYS.flatMap((key) => (key === 'temp' ? [field(key), tint] : [field(key)]))), ...gradeFields(store, item)];
}

const MASKS = [['none', 'Không'], ['linear', 'Đường thẳng'], ['mirror', 'Dải gương'], ['circle', 'Tròn'], ['rect', 'Chữ nhật']];

export function maskPanel({ store }, item) {
  const { mask } = item.picture;
  const set = (patch) => (p, v) => patchItem(p, item.id, { picture: { mask: patch(v) } });
  const field = (key, label, extra = {}) => slider(store, { id: `mask-${key}`, label, value: mask[key], ...extra }, set((v) => ({ [key]: v })));
  const sized = mask.type === 'circle' || mask.type === 'rect';
  return [
    choices('Kiểu mặt nạ', MASKS, mask.type, (type) => store.edit((p) => patchItem(p, item.id, { picture: { mask: { ...(mask.type === 'none' ? defaultMask() : {}), type } } }), warnings)),
    mask.type !== 'none' && row(
      field('x', 'Ngang'), field('y', 'Dọc'),
      sized && field('width', 'Rộng', { min: 0.05, max: 2 }), mask.type !== 'linear' && field('height', 'Cao', { min: 0.05, max: 2 }),
      field('rotation', 'Góc', { min: -180, max: 180, step: 1, show: degrees }), field('feather', 'Làm mềm mép'),
      mask.type === 'rect' && field('roundness', 'Bo góc')),
    mask.type !== 'none' && check('mask-invert', 'Đảo vùng giữ lại', mask.invert, (invert) => store.edit((p) => patchItem(p, item.id, { picture: { mask: { invert } } }), warnings)),
  ];
}

export function chromaPanel(context, item) {
  const { store } = context;
  const { chroma } = item.picture;
  const put = (value) => store.edit((p) => patchItem(p, item.id, { picture: { chroma: value } }), warnings);
  const pick = () => openColorPick(context, item, (color) => put({ ...(chroma ?? defaultChroma()), color }));
  const set = (key) => (p, v) => patchItem(p, item.id, { picture: { chroma: { ...chroma, [key]: v } } });
  if (!chroma) {
    return [
      row(button('Nền xanh lá', () => put(defaultChroma()), { className: 'primary' }), button('Nền xanh dương', () => put({ ...defaultChroma(), color: '#0047FF' })),
        button('Chấm màu trên hình', pick)),
      hint('Đặt clip nền xanh làm lớp phủ thì phần nền bị xóa sẽ lộ video bên dưới.'),
    ];
  }
  return [
    row(colorField(store, 'chroma-color', 'Màu nền', chroma.color, set('color')), button('Chấm màu trên hình', pick), button('Tắt tách nền', () => put(null), { className: 'danger' })),
    row(
      slider(store, { id: 'chroma-similarity', label: 'Độ giống màu', value: chroma.similarity }, set('similarity')),
      slider(store, { id: 'chroma-feather', label: 'Làm mềm viền', value: chroma.feather }, set('feather')),
      slider(store, { id: 'chroma-spill', label: 'Khử ám màu', value: chroma.spill }, set('spill'))),
  ];
}

// Tách người bằng mô hình chạy ngay trên máy, không gửi hình đi đâu.
export function personPanel(context, item) {
  const { store } = context;
  const { person } = item.picture;
  const put = (values) => store.edit((p) => setPerson(p, item.id, values), warnings);
  const on = async () => { if (packs.has(PERSON_PACK) || await download([PERSON_PACK])) put({}); };
  if (!person) {
    const need = !packs.has(PERSON_PACK) && ` (tải ${sizeText(packBytes(packInfo(PERSON_PACK)))}, một lần)`;
    return [
      row(button(`Tách người khỏi nền${need || ''}`, on, { id: 'person-on', className: 'primary', disabled: packs.loading.has(PERSON_PACK) })),
      hint(item.source ? 'Nhận ra người ngay trên máy, không gửi hình đi đâu. Phần nền bị bỏ sẽ thành nền của dự án. Muốn người đứng trước một video khác, hãy chuyển clip xuống lớp phủ.'
        : 'Nhận ra người ngay trên máy, không gửi hình đi đâu. Phần nền bị bỏ sẽ lộ video bên dưới.'),
    ];
  }
  const set = (key) => (p, v) => setPerson(p, item.id, { [key]: v });
  return [
    row(
      slider(store, { id: 'person-edge', label: 'Thu mép vào', value: person.edge }, set('edge')),
      slider(store, { id: 'person-feather', label: 'Làm mềm viền', value: person.feather }, set('feather'))),
    row(button('Tắt tách người', () => put(null), { id: 'person-off', className: 'danger' })),
  ];
}

export function transformPanel({ store, player }, item) {
  const p = store.project;
  const at = player.time;
  const span = item.source ? item.timeRange : spanOf(p, item);
  if (at < span.startSec || at >= span.endSec + 1e-6) {
    const inside = Math.min(span.startSec + 0.5, (span.startSec + span.endSec) / 2);
    return [
      el('p', { textContent: 'Đầu phát đang nằm ngoài mục này nên chưa thấy nó trên Preview.' }),
      row(button('Đưa đầu phát tới mục này', () => { player.pause(); player.seek(inside); store.set({}); }, { className: 'primary' })),
    ];
  }
  const now = transformNow(p, item.id, at);
  const here = keyAt(p, item.id, at);
  const times = keyTimes(p, item.id);
  const origin = item.source ? item.timeRange.startSec : (item.segmentId ? p.segments.find((s) => s.id === item.segmentId).timeRange.startSec : 0) + item.timeRange.startSec;
  const local = at - origin;
  const jump = (time) => { player.pause(); player.seek(origin + time); store.set({}); };
  const before = times.findLast((t) => t < local - 0.02);
  const after = times.find((t) => t > local + 0.02);
  const set = (key) => (project, v) => setTransform(project, item.id, at, { [key]: v });
  const field = (key, label, value, extra) => slider(store, { id: `tf-${key}`, label, value, ...extra }, set(key));
  const easing = here === null ? null : p.keyframes.find((k) => k.targetId === item.id && Math.abs(k.timeSec - here) < 1e-6).easingId;
  const keyButton = el('button', {
    type: 'button', id: 'key-toggle', className: here === null ? '' : 'primary',
    onclick: () => { player.pause(); store.edit((project) => toggleKey(project, item.id, player.time), warnings); },
  }, icon('key'), here === null ? 'Thêm keyframe' : 'Xóa keyframe');
  return [
    row(
      el('button', { type: 'button', className: 'icon', ariaLabel: 'Keyframe trước', disabled: before === undefined, onclick: () => jump(before) }, icon('left')),
      keyButton,
      el('button', { type: 'button', className: 'icon', ariaLabel: 'Keyframe sau', disabled: after === undefined, onclick: () => jump(after) }, icon('right')),
      times.length > 0 && el('span', { className: 'muted', textContent: `${times.length} keyframe` })),
    row(
      field('scale', 'Cỡ', now.scale, { min: -2.3, max: 2.3, read: (v) => Math.round(Math.exp(v) * 1000) / 1000, write: Math.log }),
      field('rotation', 'Góc xoay', now.rotation, { min: -180, max: 180, step: 1, show: degrees }),
      field('opacity', 'Độ rõ', now.opacity),
      field('position.x', 'Ngang', now.x, { min: -0.5, max: 1.5 }), field('position.y', 'Dọc', now.y, { min: -0.5, max: 1.5 })),
    here !== null && after !== undefined && row(select('key-easing', 'Chuyển động tới keyframe sau', p.easing.map((e) => [e.id, e.name]), easing,
      (id) => store.edit((project) => setKeyEasing(project, item.id, player.time, id), warnings))),
    row(
      button('Về giữa khung', () => store.edit((project) => setTransform(project, item.id, player.time, { 'position.x': 0.5, 'position.y': 0.5, rotation: 0 }), warnings)),
      times.length > 0 && button('Xóa hết keyframe', () => store.edit((project) => clearKeys(project, item.id, player.time), warnings), { className: 'danger' })),
    hint(times.length ? 'Đưa đầu phát tới chỗ khác rồi đổi giá trị, app tự ghi keyframe mới ở đó.' : 'Thêm một keyframe, đưa đầu phát tới chỗ khác rồi đổi giá trị để tạo chuyển động.'),
  ];
}

// Xoay từng góc vuông và lật hình.
export const turnButtons = ({ store }, item) => {
  const { rotate, flipH, flipV } = item.picture;
  const set = (picture) => store.edit((p) => patchItem(p, item.id, { picture }), warnings);
  const toggle = (label, key, on) => {
    const node = button(label, () => set({ [key]: !on }));
    node.setAttribute('aria-pressed', on);
    return node;
  };
  return el('div', { className: 'choices' },
    button('Xoay trái 90°', () => set({ rotate: (rotate + 270) % 360 })), button('Xoay phải 90°', () => set({ rotate: (rotate + 90) % 360 })),
    toggle('Lật ngang', 'flipH', flipH), toggle('Lật dọc', 'flipV', flipV));
};

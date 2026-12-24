import {
  duplicateSegment, extractAudio, freezeFrame, moveSegment, setAspect, setBackground, slipSource,
} from '../../core/timeline/clip-tools.js';
import { segmentToOverlay } from '../../core/timeline/convert.js';
import {
  resizeSegment, setLockSync, setSwapGroup, setTransition, snapSegmentToBeat, splitSegment,
} from '../../core/timeline/edit.js';
import { patchItem } from '../../core/timeline/layer-tools.js';
import { isReversed } from '../../core/timeline/swap-media.js';
import { aspectOf, ASPECTS } from '../../core/project/defaults.js';
import { duration, mediaOf } from '../../core/timeline/time.js';
import { EFFECT_LIBRARY } from '../../render/effects_library.js';
import { TRANSITION_NAMES } from '../../render/transitions.js';
import { card, noneCard } from '../cards.js';
import { el, formatLength, formatOffset, toast } from '../dom.js';
import { button, check, choices, colorField, fact, hint, percent, row, slider } from '../fields.js';
import { describe } from '../report.js';
import { openCrop } from '../tools/frame-picker.js';
import { motionPanel } from '../tools/motion-panel.js';
import { chromaPanel, colorPanel, maskPanel, personPanel, transformPanel, turnButtons } from '../tools/picture.js';
import { openReplace, toggleReverse } from '../tools/swap-tools.js';
import { speedPanel } from '../tools/speed-panel.js';

const seconds = (v) => formatLength(v);

function lengthPanel({ store }, seg, index) {
  const p = store.project;
  const manual = p.mode === 'manual';
  const media = mediaOf(p, seg.source.mediaId);
  const off = index > 0 && seg.lockSync && seg.syncOffsetSec !== 0;
  const input = el('input', { id: 'seg-length', type: 'number', min: 0.1, max: 300, step: 0.1, inputMode: 'decimal', value: Number(duration(seg).toFixed(2)) });
  const submit = (e) => {
    e.preventDefault();
    const value = Number(input.value);
    if (value >= 0.1) store.edit((project) => resizeSegment(project, seg.id, value, { exact: store.exact || manual }), describe);
    else toast('Độ dài tối thiểu là 0,1 giây.', true);
  };
  const room = media.durationSec === null ? 0 : Math.max(0, media.durationSec - duration(seg) * seg.source.speed);
  return [
    el('form', { className: 'row', onsubmit: submit },
      el('label', {}, store.exact || manual ? 'Độ dài chính xác (giây)' : 'Độ dài, bám beat (giây)', input),
      el('button', { type: 'submit', textContent: 'Áp dụng' }),
      off && button('Đưa về beat', () => store.edit((project) => snapSegmentToBeat(project, seg.id), describe))),
    room > 0.05 && !seg.source.freeze && row(slider(store, { id: 'slip', label: 'Lấy hình từ giây', value: seg.source.inSec, max: room, step: 1 / 30, show: seconds }, (project, v) => slipSource(project, seg.id, v))),
  ];
}

function transitionPanel({ store, player }, seg, index) {
  const p = store.project;
  if (!index) return [el('p', { textContent: 'Đoạn đầu không có đoạn trước. Chọn đoạn sau để đặt chuyển cảnh vào nó.' })];
  const enter = p.transitions.find((t) => t.toSegmentId === seg.id);
  const length = enter?.durationSec || 0.6;
  const pick = (type) => {
    const span = EFFECT_LIBRARY[type]?.duration ?? length;
    const at = seg.timeRange.startSec;
    if (store.edit((project) => setTransition(project, seg.id, type, span), describe) && type !== 'none') player.preview({ startSec: Math.max(0, at - span / 2 - 0.5), endSec: at + span / 2 + 0.5 });
  };
  return [
    enter && row(slider(store, { id: 'trans-length', label: 'Độ dài', value: enter.durationSec, min: 0.1, max: 3, step: 0.1, show: seconds }, (project, v) => setTransition(project, seg.id, enter.type, v))),
    el('div', { className: 'cards' },
      noneCard(!enter, () => enter && pick('none')),
      Object.entries(TRANSITION_NAMES).map(([type, name]) => card({ id: `tr-${type}`, name, thumb: `tr-${type}`, on: enter?.type === type, onPick: () => pick(type) }))),
  ];
}

function soundPanel({ store }, seg) {
  const media = mediaOf(store.project, seg.source.mediaId);
  if (media.kind !== 'video' || !media.hasAudio || seg.source.freeze) return [el('p', { textContent: 'Đoạn này không có tiếng.' })];
  const { volume, muted, fadeInSec, fadeOutSec } = seg.source;
  const set = (key) => (p, v) => patchItem(p, seg.id, { source: { [key]: v } });
  const longest = Math.min(5, duration(seg));
  return [
    row(
      slider(store, { id: 'seg-volume', label: 'Âm lượng', value: Math.min(1, volume), show: percent }, set('volume')),
      slider(store, { id: 'seg-fade-in', label: 'Fade In', value: fadeInSec, max: longest, step: 0.1, show: seconds }, set('fadeInSec')),
      slider(store, { id: 'seg-fade-out', label: 'Fade Out', value: fadeOutSec, max: longest, step: 0.1, show: seconds }, set('fadeOutSec'))),
    check('seg-muted', 'Tắt tiếng đoạn này', muted, (value) => store.edit((p) => patchItem(p, seg.id, { source: { muted: value } }), () => (value ? 'Đã tắt tiếng đoạn này.' : 'Đã bật tiếng đoạn này.'))),
  ];
}

function framePanel(context, seg) {
  const { store } = context;
  const { fit } = seg.source;
  return [
    row(button('Cắt khung hình', () => openCrop(context, seg), { id: 'crop-open', className: 'primary' })),
    turnButtons(context, seg),
    choices('Cách đặt vào khung', [['cover', 'Phủ kín khung'], ['contain', 'Hiện trọn hình']], fit, (value) => store.edit((p) => patchItem(p, seg.id, { source: { fit: value } }), describe)),
  ];
}

function aspectPanel({ store }) {
  return [choices('Tỉ lệ khung', Object.keys(ASPECTS).map((key) => [key, key]), aspectOf(store.project.settings), (key) => store.edit((p) => setAspect(p, key), () => `Khung ${key}. Mọi đoạn cần render lại.`))];
}

function backgroundPanel({ store }) {
  const { type, color } = store.project.settings.background;
  return [
    choices('Nền sau hình', [['blur', 'Nền mờ'], ['color', 'Nền màu']], type, (value) => store.edit((p) => setBackground(p, { type: value }), describe)),
    type === 'color' && row(colorField(store, 'bg-color', 'Màu nền', color, (p, v) => setBackground(p, { color: v }))),
    hint('Nền chỉ lộ ra khi hình không phủ kín khung.'),
  ];
}

// Khung của cả dự án, không gắn với đoạn nào.
export function frameTab(context) {
  const panel = { aspect: aspectPanel, background: backgroundPanel }[context.store.tool];
  return { tools: [{ id: 'aspect', icon: 'ratio', name: 'Tỉ lệ khung' }, { id: 'background', icon: 'blend', name: 'Nền' }], panel: panel?.(context) ?? null };
}

function syncPanel({ store }, seg, index) {
  const { source, timeRange } = seg;
  const { snapTo } = store.project.settings.ripple;
  const group = el('input', {
    id: 'seg-group', value: seg.swapGroup ?? '', maxLength: 12, placeholder: 'Không có',
    onchange: () => store.edit((p) => setSwapGroup(p, seg.id, group.value.trim())),
  });
  return [
    index > 0 && check('seg-lock', 'Khóa nhịp (lockSync)', seg.lockSync, (locked) => { if (!store.edit((p) => setLockSync(p, seg.id, locked), describe)) store.set({}); }),
    choices('Bám vào', [['beat', 'Mọi beat'], ['downbeat', 'Phách đầu ô nhịp']], snapTo, (value) => store.setSettings((s) => { s.ripple.snapTo = value; })),
    row(el('label', {}, 'Nhóm đổi chỗ (swapGroup)', group)),
    el('ul', { className: 'facts' },
      fact('Trên timeline', `${formatLength(timeRange.startSec)} đến ${formatLength(timeRange.endSec)}`),
      fact(isReversed(store.project, seg) ? 'Trong bản đảo chiều' : 'Trong file gốc', `${formatLength(source.inSec)} đến ${formatLength(source.outSec)}`),
      source.freezeTailSec > 0 && fact('Đứng khung cuối', formatLength(source.freezeTailSec)),
      fact('Beat neo (anchorBeatId)', seg.anchorBeatId ?? 'Không'),
      fact('Trạng thái render', seg.cacheStatus)),
  ];
}

// Mỗi tab trả về dải công cụ, và bảng của công cụ đang mở (hoặc null).
export function editTab(context) {
  const { store, player, showAdd, remove } = context;
  const p = store.project;
  const seg = store.selected;
  if (!seg) {
    return { tools: [{ id: 'first', icon: 'plus', name: 'Thêm video, ảnh', run: () => showAdd('video') }], panel: null };
  }
  const index = p.segments.indexOf(seg);
  const pro = p.settings.uiMode === 'pro';
  const manual = p.mode === 'manual';
  const media = mediaOf(p, seg.source.mediaId);
  const isVideo = media.kind === 'video' && !seg.source.freeze;
  const off = index > 0 && seg.lockSync && seg.syncOffsetSec !== 0;
  const run = (action, text = describe) => () => { player.pause(); store.edit(action, text); };
  const reversed = isReversed(p, seg);
  // Xong thì sang công cụ của lớp phủ vừa tạo.
  const lower = (options, text) => () => { player.pause(); if (store.edit((q) => segmentToOverlay(q, seg.id, options), () => text)) store.set({ tab: 'layer', tool: null }); };
  // Các nút hay dùng đứng đầu theo đúng thứ tự đã chốt với người dùng, phần còn lại theo sau.
  const tools = [
    { id: 'split', icon: 'split', name: 'Tách', run: run((q) => splitSegment(q, player.time)) },
    { id: 'frame', icon: 'crop', name: 'Cắt xén' },
    { id: 'duplicate', icon: 'copy', name: 'Nhân đôi', run: run((q) => duplicateSegment(q, seg.id)) },
    { id: 'replace', icon: 'replace', name: 'Thay thế', run: () => openReplace(context, seg.id) },
    { id: 'speed', icon: 'speed', name: 'Tốc độ', disabled: !isVideo },
    { id: 'reverse', icon: 'reverse', name: 'Đảo chiều', disabled: !isVideo, on: reversed, run: () => toggleReverse(context, seg.id) },
    { id: 'overlay', icon: 'layer', name: 'Lớp phủ', tools: [
      { id: 'toLayer', icon: 'down', name: 'Chuyển xuống lớp phủ', disabled: p.segments.length < 2 || seg.source.freeze, run: lower({}, `Đã chuyển ${seg.name} xuống lớp phủ.`) },
      { id: 'toLayerCopy', icon: 'copy', name: 'Nhân xuống lớp phủ', disabled: seg.source.freeze, run: lower({ copy: true }, `Đã nhân ${seg.name} xuống lớp phủ.`) },
      { id: 'newLayer', icon: 'plus', name: 'Thêm lớp phủ mới', run: () => showAdd('overlay') },
    ] },
    { id: 'mask', icon: 'mask', name: 'Mặt nạ' },
    { id: 'cutout', icon: 'person', name: 'Tách nền', tools: [
      { id: 'person', icon: 'person', name: 'Tách người' },
      { id: 'chroma', icon: 'chroma', name: 'Phông xanh' },
      { id: 'behind', icon: 'blend', name: 'Nền phía sau' },
    ] },
    { id: 'looks', icon: 'vfx', name: 'Bộ lọc, VFX', tools: [
      { id: 'vfx', icon: 'star', name: 'Hiệu ứng', run: () => context.openDrawer('effects', 'hot') },
      { id: 'filter', icon: 'blend', name: 'Bộ lọc', run: () => context.openDrawer('look', 'lut') },
      { id: 'color', icon: 'tune', name: 'Chỉnh màu' },
      { id: 'quality', icon: 'fit', name: 'Chất lượng', run: () => context.openDrawer('look', 'quality') },
    ] },
    { id: 'delete', icon: 'trash', name: 'Xóa', danger: true, run: () => remove(seg.id) },
    { id: 'transition', icon: 'cut', name: 'Chuyển cảnh', gap: true },
    { id: 'motion', icon: 'motion', name: 'Hoạt ảnh' },
    { id: 'sound', icon: 'volume', name: 'Âm lượng' },
    { id: 'transform', icon: 'key', name: 'Vị trí, keyframe' },
    { id: 'length', icon: 'length', name: 'Độ dài' },
    !manual && { id: 'swap', icon: 'swap', name: 'Đổi chỗ', disabled: p.segments.length < 2, run: () => store.set({ swapFrom: seg.id }) },
    manual && { id: 'back', icon: 'left', name: 'Dời trước', disabled: !index, run: run((q) => moveSegment(q, seg.id, index - 1)) },
    manual && { id: 'forward', icon: 'right', name: 'Dời sau', disabled: index === p.segments.length - 1, run: run((q) => moveSegment(q, seg.id, index + 1)) },
    { id: 'freeze', icon: 'freeze', name: 'Đứng hình', disabled: !isVideo, run: run((q) => freezeFrame(q, seg.id, player.time), () => 'Đã chèn 2 giây đứng hình tại đầu phát.') },
    { id: 'extract', icon: 'detach', name: 'Tách tiếng', disabled: !isVideo || !media.hasAudio || seg.source.muted, run: run((q) => extractAudio(q, seg.id), () => 'Tiếng đã thành một thanh âm thanh riêng.') },
    pro && { id: 'sync', icon: 'info', name: 'Nhịp, thông tin' },
  ];
  const panels = {
    length: () => lengthPanel(context, seg, index), speed: () => speedPanel(context, seg), frame: () => framePanel(context, seg),
    transform: () => transformPanel(context, seg), transition: () => transitionPanel(context, seg, index), sound: () => soundPanel(context, seg),
    sync: () => syncPanel(context, seg, index), motion: () => motionPanel(context, seg),
    mask: () => maskPanel(context, seg), person: () => personPanel(context, seg), chroma: () => chromaPanel(context, seg), behind: () => backgroundPanel(context), color: () => colorPanel(context, seg),
  };
  const tool = store.tool === 'speed' && !isVideo ? 'length' : store.tool;
  return { tools, panel: panels[tool]?.() ?? null };
}

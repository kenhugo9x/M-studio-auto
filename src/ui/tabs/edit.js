import {
  duplicateSegment, extractAudio, freezeFrame, moveSegment, setAspect, setBackground, slipSource,
} from '../../core/timeline/clip-tools.js';
import { segmentToOverlay } from '../../core/timeline/convert.js';
import {
  resizeSegment, setLockSync, setSwapGroup, setTransition, snapSegmentToBeat, splitSegment,
} from '../../core/timeline/edit.js';
import { patchItem } from '../../core/timeline/layer-tools.js';
import { aspectOf, ASPECTS } from '../../core/project/defaults.js';
import { duration, mediaOf } from '../../core/timeline/time.js';
import { TRANSITION_NAMES } from '../../render/transitions.js';
import { el, formatLength, formatOffset, toast } from '../dom.js';
import { button, check, choices, colorField, fact, percent, row, slider, toolStrip } from '../fields.js';
import { autoPanel } from '../drawers/templates.js';
import { describe } from '../report.js';
import { openCrop } from '../tools/frame-picker.js';
import { transformPanel, turnButtons } from '../tools/picture.js';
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

function transitionPanel({ store }, seg, index) {
  const p = store.project;
  if (!index) return [el('p', { textContent: 'Đoạn đầu không có đoạn trước. Chọn đoạn sau để đặt chuyển cảnh vào nó.' })];
  const enter = p.transitions.find((t) => t.toSegmentId === seg.id);
  const length = enter?.durationSec || 0.4;
  return [
    choices(`Chuyển cảnh vào ${seg.name}`, [['none', 'Không'], ...Object.entries(TRANSITION_NAMES)], enter?.type ?? 'none',
      (type) => store.edit((project) => setTransition(project, seg.id, type, length), describe)),
    enter && row(slider(store, { id: 'trans-length', label: 'Độ dài', value: enter.durationSec, min: 0.1, max: 3, step: 0.1, show: seconds }, (project, v) => setTransition(project, seg.id, enter.type, v))),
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

export function aspectPanel({ store }) {
  const { settings } = store.project;
  const { type, color } = settings.background;
  return [
    choices('Tỉ lệ khung', Object.keys(ASPECTS).map((key) => [key, key]), aspectOf(settings), (key) => store.edit((p) => setAspect(p, key), () => `Khung ${key}. Mọi đoạn cần render lại.`)),
    choices('Nền sau hình', [['blur', 'Nền mờ'], ['color', 'Nền màu']], type, (value) => store.edit((p) => setBackground(p, { type: value }), describe)),
    type === 'color' && row(colorField(store, 'bg-color', 'Màu nền', color, (p, v) => setBackground(p, { color: v }))),
    el('p', { textContent: 'Nền chỉ lộ ra khi hình không phủ kín khung.' }),
  ];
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
      fact('Trong file gốc', `${formatLength(source.inSec)} đến ${formatLength(source.outSec)}`),
      source.freezeTailSec > 0 && fact('Đứng khung cuối', formatLength(source.freezeTailSec)),
      fact('Beat neo (anchorBeatId)', seg.anchorBeatId ?? 'Không'),
      fact('Trạng thái render', seg.cacheStatus)),
  ];
}

export function editTab(context) {
  const { store, player, showAdd, remove } = context;
  const p = store.project;
  const seg = store.selected;
  const head = p.mode === 'auto' && autoPanel(context);
  if (!seg) {
    return [
      el('h2', { textContent: 'Dự án trống' }),
      el('p', { textContent: 'Thêm video hoặc ảnh rồi tự dựng. App không cắt, không ép nhịp và không áp mẫu.' }),
      row(button('Thêm video, ảnh', () => showAdd('video'), { className: 'primary' })),
      el('h3', { textContent: 'Tỉ lệ khung' }), ...aspectPanel(context),
    ];
  }
  const index = p.segments.indexOf(seg);
  const pro = p.settings.uiMode === 'pro';
  const manual = p.mode === 'manual';
  const media = mediaOf(p, seg.source.mediaId);
  const isVideo = media.kind === 'video' && !seg.source.freeze;
  const off = index > 0 && seg.lockSync && seg.syncOffsetSec !== 0;
  const run = (action, text = describe) => () => { player.pause(); store.edit(action, text); };
  const tools = [
    { id: 'split', icon: 'split', name: 'Tách', run: run((q) => splitSegment(q, player.time)) },
    { id: 'length', icon: 'length', name: 'Độ dài' },
    { id: 'speed', icon: 'speed', name: 'Tốc độ', disabled: !isVideo },
    { id: 'frame', icon: 'crop', name: 'Cắt, xoay' },
    { id: 'transform', icon: 'key', name: 'Vị trí, keyframe' },
    { id: 'transition', icon: 'cut', name: 'Chuyển cảnh' },
    { id: 'sound', icon: 'volume', name: 'Âm lượng' },
    { id: 'duplicate', icon: 'copy', name: 'Nhân đôi', run: run((q) => duplicateSegment(q, seg.id)) },
    { id: 'freeze', icon: 'freeze', name: 'Đứng hình', disabled: !isVideo, run: run((q) => freezeFrame(q, seg.id, player.time), () => 'Đã chèn 2 giây đứng hình tại đầu phát.') },
    { id: 'extract', icon: 'detach', name: 'Tách tiếng', disabled: !isVideo || !media.hasAudio || seg.source.muted, run: run((q) => extractAudio(q, seg.id), () => 'Tiếng đã thành một thanh âm thanh riêng.') },
    { id: 'toLayer', icon: 'down', name: 'Xuống lớp phủ', disabled: p.segments.length < 2 || seg.source.freeze, run: run((q) => segmentToOverlay(q, seg.id), () => `Đã chuyển ${seg.name} xuống lớp phủ.`) },
    { id: 'toLayerCopy', icon: 'layer', name: 'Nhân xuống lớp phủ', disabled: seg.source.freeze, run: run((q) => segmentToOverlay(q, seg.id, { copy: true }), () => `Đã nhân ${seg.name} xuống lớp phủ.`) },
    manual && { id: 'back', icon: 'left', name: 'Dời trước', disabled: !index, run: run((q) => moveSegment(q, seg.id, index - 1)) },
    manual && { id: 'forward', icon: 'right', name: 'Dời sau', disabled: index === p.segments.length - 1, run: run((q) => moveSegment(q, seg.id, index + 1)) },
    !manual && { id: 'swap', icon: 'swap', name: 'Đổi chỗ', disabled: p.segments.length < 2, run: () => store.set({ swapFrom: seg.id }) },
    { id: 'aspect', icon: 'ratio', name: 'Tỉ lệ khung' },
    pro && { id: 'sync', icon: 'info', name: 'Nhịp, thông tin' },
    { id: 'delete', icon: 'trash', name: 'Xóa', danger: true, disabled: !manual && p.segments.length < 2, run: () => remove(seg.id) },
  ];
  const panels = {
    length: () => lengthPanel(context, seg, index), speed: () => speedPanel(context, seg), frame: () => framePanel(context, seg),
    transform: () => transformPanel(context, seg), transition: () => transitionPanel(context, seg, index), sound: () => soundPanel(context, seg),
    aspect: () => aspectPanel(context), sync: () => syncPanel(context, seg, index),
  };
  const tool = store.tool === 'speed' && !isVideo ? 'length' : store.tool;
  return [
    head,
    el('h2', { textContent: off ? `${seg.name} lệch ${formatOffset(seg.syncOffsetSec)}` : `${seg.name}, ${formatLength(duration(seg))}`, className: off ? 'warn' : '' }),
    toolStrip(store, tools),
    ...(panels[tool]?.() ?? lengthPanel(context, seg, index)),
  ];
}

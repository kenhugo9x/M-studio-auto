// Hai nhóm Văn bản và Lớp phủ: nhiều lớp chữ, video và ảnh chồng.
import { EXITS, PHASES, TEXT_PHASES } from '../../core/animation/motions.js';
import { overlayToSegment, segmentToOverlay } from '../../core/timeline/convert.js';
import { addOverlay, addText, duplicateItem, patchItem, restackItem, spanOf, splitItem } from '../../core/timeline/layer-tools.js';
import { isReversed } from '../../core/timeline/swap-media.js';
import { mediaOf } from '../../core/timeline/time.js';
import { el, formatLength, toast } from '../dom.js';
import { button, choices, colorField, percent, row, slider } from '../fields.js';
import { warnings } from '../report.js';
import { pickFiles, readFiles } from '../media-pick.js';
import { openDraw, openStickers, openTextStyles, showText } from '../tools/art-tools.js';
import { openAuto } from '../tools/caption-tools.js';
import { openCrop } from '../tools/frame-picker.js';
import { loopFields, motionPanel } from '../tools/motion-panel.js';
import { chromaPanel, colorPanel, maskPanel, personPanel, transformPanel, turnButtons } from '../tools/picture.js';
import { openReplace, toggleReverse } from '../tools/swap-tools.js';

export const FONTS = ['Be Vietnam Pro', 'Oswald', 'Playfair Display', 'Dancing Script', 'Charm', 'Bangers'];
// Kiểu riêng của chữ đứng trước, kiểu dùng chung với clip theo sau.
const motionsOf = (names) => [['none', 'Không'], ...Object.entries({ ...TEXT_PHASES, ...Object.fromEntries(Object.entries(names).filter(([key]) => !TEXT_PHASES[key])) })];
const MOTIONS = { enter: motionsOf(PHASES), exit: motionsOf(EXITS) };
const BLENDS = [
  ['normal', 'Thường'], ['screen', 'Screen'], ['multiply', 'Multiply'], ['overlay', 'Overlay'], ['soft-light', 'Soft Light'], ['add', 'Add'],
  ['lighten', 'Lighten'], ['darken', 'Darken'], ['difference', 'Difference'],
];
const pixels = (v) => `${Math.round(v)}`;
const seconds = (v) => formatLength(v);

function textPanels(context, item) {
  const { store } = context;
  const { style } = item;
  const set = (patch) => (p, v) => patchItem(p, item.id, { style: patch(v) });
  const commit = (patch) => store.edit((p) => patchItem(p, item.id, patch), warnings);
  const field = (id, label, value, max, patch, show = pixels, step = 1) => slider(store, { id, label, value, max, step, show }, set(patch));
  const motion = (key, label) => [
    el('h3', { textContent: label }),
    choices(label, MOTIONS[key], item[key].preset, (preset) => commit({ [key]: { preset, durationSec: preset === 'none' ? 0 : item[key].durationSec || 0.4 } })),
    item[key].preset !== 'none' && row(slider(store, { id: `text-${key}`, label: 'Trong', value: item[key].durationSec, min: 0.1, max: 3, step: 0.1, show: seconds },
      (p, v) => patchItem(p, item.id, { [key]: { durationSec: v } }))),
  ];
  return {
    content: () => {
      const input = el('textarea', { id: 'text-content', rows: 2, maxLength: 300, value: item.text });
      input.oninput = () => store.peek((p) => patchItem(p, item.id, { text: input.value, words: [] }));
      input.onchange = () => (input.value.trim() ? commit({ text: input.value, words: [] }) : store.set({}));
      return [
        el('label', {}, 'Nội dung', input),
        el('h3', { textContent: 'Phông' }),
        el('div', { className: 'choices fonts' }, FONTS.map((font) => {
          const node = button(font, () => commit({ style: { fontFamily: font } }), { style: { fontFamily: `"${font}"` } });
          node.setAttribute('aria-pressed', font === style.fontFamily);
          return node;
        })),
      ];
    },
    style: () => [
      row(colorField(store, 'text-color', 'Màu chữ', style.color, set((v) => ({ color: v }))), field('text-size', 'Cỡ chữ', style.sizePx, 400, (v) => ({ sizePx: Math.max(20, v) }))),
      choices('Căn lề', [['left', 'Trái'], ['center', 'Giữa'], ['right', 'Phải']], style.align, (align) => commit({ style: { align } })),
      row(colorField(store, 'text-stroke-color', 'Màu viền', style.strokeColor, set((v) => ({ strokeColor: v }))), field('text-stroke', 'Viền', style.strokePx, 30, (v) => ({ strokePx: v }))),
      row(colorField(store, 'text-shadow-color', 'Màu bóng', style.shadow.color, set((v) => ({ shadow: { color: v } }))),
        field('text-shadow', 'Bóng', style.shadow.opacity, 1, (v) => ({ shadow: { opacity: v } }), percent, 0.01),
        field('text-shadow-blur', 'Độ nhòe', style.shadow.blurPx, 60, (v) => ({ shadow: { blurPx: v } })), field('text-shadow-far', 'Độ xa', style.shadow.offsetPx, 60, (v) => ({ shadow: { offsetPx: v } }))),
      row(colorField(store, 'text-bg-color', 'Màu nền', style.background.color, set((v) => ({ background: { color: v } }))),
        field('text-bg', 'Nền chữ', style.background.opacity, 1, (v) => ({ background: { opacity: v } }), percent, 0.01),
        field('text-bg-pad', 'Lề nền', style.background.paddingPx, 100, (v) => ({ background: { paddingPx: v } })), field('text-bg-round', 'Bo góc nền', style.background.radiusPx, 100, (v) => ({ background: { radiusPx: v } }))),
    ],
    motion: () => [...motion('enter', 'Lúc hiện ra'), ...motion('exit', 'Lúc biến mất'), ...loopFields(context, item, (loop) => ({ loop }))],
  };
}

function overlayPanels(context, item) {
  const { store } = context;
  const media = mediaOf(store.project, item.mediaId);
  const set = (key) => (p, v) => patchItem(p, item.id, { [key]: v });
  return {
    blend: () => [choices('Chế độ hòa trộn', BLENDS, item.blendMode, (blendMode) => store.edit((p) => patchItem(p, item.id, { blendMode }), warnings))],
    frame: () => [row(button('Cắt khung hình', () => openCrop(context, item), { className: 'primary' })), turnButtons(context, item)],
    motion: () => motionPanel(context, item),
    chroma: () => chromaPanel(context, item),
    mask: () => maskPanel(context, item),
    color: () => colorPanel(context, item),
    person: () => personPanel(context, item),
    speed: () => [row(slider(store, { id: 'layer-speed', label: 'Tốc độ', value: item.speed, min: 0.2, max: 4, step: 0.1, show: (v) => `${v.toFixed(1)}x` }, set('speed')))],
    sound: () => [row(
      media.hasAudio && slider(store, { id: 'layer-volume', label: 'Âm lượng', value: Math.min(1, item.volume) }, set('volume')),
      slider(store, { id: 'layer-in', label: 'Lấy hình từ giây', value: item.sourceInSec, max: Math.max(0.1, media.durationSec - 0.1), step: 0.1, show: seconds }, set('sourceInSec')))],
  };
}

// Chọn video hoặc ảnh trong máy, đặt thẳng xuống track lớp phủ tại đầu phát.
function pickLayer({ store, player }) {
  if (!store.project.segments.length) {
    toast('Hãy thêm video hoặc ảnh vào track chính trước.', true);
    return;
  }
  player.pause();
  const at = player.time;
  pickFiles('video/*,image/*', false, async (files) => {
    const [media] = await readFiles(files, ['video', 'image']);
    if (media && store.edit((p) => addOverlay(p, media, at), () => 'Đã thêm lớp phủ. Kéo trên Preview để đặt chỗ.')) store.set({ tab: 'layer', tool: null });
  });
}

function lowerHere({ store, player }, copy) {
  player.pause();
  const { segments } = store.project;
  const seg = segments.find((s) => player.time >= s.timeRange.startSec && player.time < s.timeRange.endSec) ?? segments.at(-1);
  if (store.edit((p) => segmentToOverlay(p, seg.id, { copy }), () => `Đã ${copy ? 'nhân' : 'chuyển'} ${seg.name} xuống lớp phủ.`)) store.set({ tab: 'layer', tool: null });
}

export function layerTab(context) {
  const { store, player, remove } = context;
  const p = store.project;
  const texts = store.tab === 'text';
  const all = texts ? p.textAnimations : p.overlays;
  const item = all.find((x) => x.id === store.itemId);
  const nameOf = (x) => (x.text !== undefined ? x.text.split('\n')[0] || 'Chữ' : mediaOf(p, x.mediaId).name);
  const list = all.length > 0 && el('div', { className: 'choices', role: 'group', ariaLabel: 'Mọi lớp' }, all.map((x) => {
    const node = button(nameOf(x).slice(0, 24), () => {
      const span = spanOf(p, x);
      if (player.time < span.startSec || player.time >= span.endSec) { player.pause(); player.seek(Math.min(span.startSec + 0.5, (span.startSec + span.endSec) / 2)); }
      store.set({ itemId: x.id, tool: null });
    });
    node.setAttribute('aria-pressed', x === item);
    return node;
  }));
  const adders = texts ? [
    { id: 'addText', icon: 'plus', name: 'Thêm văn bản', run: () => { player.pause(); if (store.edit((q) => addText(q, player.time), () => 'Đã thêm chữ. Kéo trên Preview để đặt chỗ.')) { showText(store, player); store.set({ tab: 'text', tool: 'content' }); } } },
    { id: 'textStyles', icon: 'style', name: 'Mẫu văn bản', run: () => openTextStyles(context) },
    { id: 'textAuto', icon: 'caption', name: 'Phụ đề tự động', run: () => openAuto(context) },
    { id: 'stickers', icon: 'sticker', name: 'Nhãn dán', run: () => openStickers(context) },
    { id: 'draw', icon: 'brush', name: 'Vẽ', run: () => openDraw(context) },
  ] : [
    { id: 'addLayer', icon: 'plus', name: 'Thêm lớp phủ', run: () => pickLayer(context) },
    { id: 'fromTrack', icon: 'down', name: 'Từ track gốc', disabled: !p.segments.length, tools: [
      { id: 'layerMove', icon: 'down', name: 'Chuyển đoạn tại đầu phát', disabled: p.segments.length < 2, run: () => lowerHere(context, false) },
      { id: 'layerCopy', icon: 'copy', name: 'Nhân đoạn tại đầu phát', run: () => lowerHere(context, true) },
    ] },
    { id: 'stickers', icon: 'sticker', name: 'Nhãn dán', run: () => openStickers(context) },
    { id: 'draw', icon: 'brush', name: 'Vẽ', run: () => openDraw(context) },
  ];
  const others = all.length > (item ? 1 : 0) && { id: 'layers', icon: 'list', name: texts ? 'Mọi văn bản' : 'Mọi lớp phủ' };
  if (!item) return { tools: [...adders, others], panel: store.tool === 'layers' && list ? [list] : null };
  const isText = item.text !== undefined;
  const run = (action, text = warnings) => () => { player.pause(); store.edit(action, text); };
  // Xong thì sang công cụ của đoạn vừa tạo trên track chính.
  const raise = (options, text) => () => { player.pause(); if (store.edit((q) => overlayToSegment(q, item.id, options), () => text)) store.set({ tab: 'edit', tool: null }); };
  const transform = { id: 'transform', icon: 'key', name: 'Vị trí, keyframe' };
  const split = { id: 'split', icon: 'split', name: 'Tách', run: run((q) => splitItem(q, item.id, player.time)) };
  const duplicate = { id: 'duplicate', icon: 'copy', name: 'Nhân đôi', run: run((q) => duplicateItem(q, item.id)) };
  const up = { id: 'up', icon: 'layer', name: 'Lên trên', run: run((q) => restackItem(q, item.id, 1)) };
  const drop = { id: 'delete', icon: 'trash', name: 'Xóa', danger: true, run: () => remove(item.id) };
  const isVideo = !isText && mediaOf(p, item.mediaId).kind === 'video';
  // Lớp phủ xếp giống đoạn trên track chính để tay quen một thứ tự.
  const tools = isText ? [
    { id: 'content', icon: 'text', name: 'Nội dung' },
    { id: 'style', icon: 'style', name: 'Kiểu chữ' },
    { id: 'motion', icon: 'motion', name: 'Chuyển động' },
    split, duplicate, transform, up, drop,
  ] : [
    split,
    { id: 'frame', icon: 'crop', name: 'Cắt xén' },
    duplicate,
    { id: 'replace', icon: 'replace', name: 'Thay thế', run: () => openReplace(context, item.id) },
    { id: 'speed', icon: 'speed', name: 'Tốc độ', disabled: !isVideo },
    { id: 'reverse', icon: 'reverse', name: 'Đảo chiều', disabled: !isVideo, on: isReversed(p, item), run: () => toggleReverse(context, item.id) },
    { id: 'main', icon: 'upTrack', name: 'Track chính', tools: [
      { id: 'toMain', icon: 'upTrack', name: 'Chuyển lên track chính', run: raise({}, 'Đã chuyển lên track chính, chèn ở điểm cắt gần nhất.') },
      { id: 'toMainCopy', icon: 'copy', name: 'Nhân lên track chính', run: raise({ copy: true }, 'Đã nhân lên track chính, chèn ở điểm cắt gần nhất.') },
    ] },
    { id: 'mask', icon: 'mask', name: 'Mặt nạ' },
    { id: 'cutout', icon: 'person', name: 'Tách nền', tools: [{ id: 'person', icon: 'person', name: 'Tách người' }, { id: 'chroma', icon: 'chroma', name: 'Phông xanh' }] },
    { id: 'color', icon: 'tune', name: 'Chỉnh màu' },
    drop,
    { id: 'blend', icon: 'blend', name: 'Hòa trộn', gap: true },
    { id: 'motion', icon: 'motion', name: 'Hoạt ảnh' },
    { id: 'sound', icon: 'volume', name: 'Âm lượng', disabled: !isVideo },
    transform, up,
  ];
  const panels = { ...(isText ? textPanels(context, item) : overlayPanels(context, item)), transform: () => transformPanel(context, item), layers: () => [list] };
  const [first, ...rest] = adders;
  return { tools: [...tools, others, { ...first, gap: true }, ...rest], panel: panels[store.tool]?.() ?? null };
}

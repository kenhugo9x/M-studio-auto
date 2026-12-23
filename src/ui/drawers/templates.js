// Thư viện Templates: 12 gói có sẵn theo bốn nhóm, và "Template của tôi".
import { applyPack, packsOf, reelPacks } from '../../core/auto/auto-edit.js';
import { packOf } from '../../core/auto/my-template.js';
import { overrideCount } from '../../core/auto/overrides.js';
import { totalDuration } from '../../core/timeline/time.js';
import { myTemplates, removeTemplate } from '../../storage/device.js';
import { ask } from '../confirm.js';
import { el, formatLength, icon } from '../dom.js';
import { button, hint, row } from '../fields.js';
import { reelPanel } from '../tools/reel-panel.js';
import { exportTemplate, importButton, openRename, openSaveTemplate } from '../my-templates.js';

export const minePacks = () => myTemplates().map((record) => ({ ...packOf(record.template), record }));
// Năm template của presets_090.json, đứng cạnh chứ không thay 12 gói gốc.
let reels = [];
export const setReels = (file) => { reels = reelPacks(file); };
export const allPacks = (styles) => [...packsOf(styles), ...reels, ...minePacks()];

function packCard(pack, currentId, onPick, extra = null) {
  const main = el('button', { type: 'button', className: 'card-main', ariaLabel: pack.name, onclick: () => onPick(pack) },
    el('span', { className: 'frame' }, el('img', { src: pack.mine ? pack.record.thumb ?? 'assets/thumbs/mine.webp' : `assets/thumbs/pack-${pack.id}.webp`, width: 432, height: pack.reel ? 576 : pack.mine || pack.styleId === 'beat' ? 432 : 288, alt: '', loading: 'lazy', draggable: false }),
    el('em', { className: 'badge time', textContent: `${Math.round(pack.lengthSec)}s` }),
    pack.id === currentId && el('i', { className: 'card-state' }, icon('check'))),
    el('span', { textContent: pack.label ?? pack.name }));
  main.setAttribute('aria-pressed', pack.id === currentId);
  return el('div', { className: 'card', id: `pack-${pack.id}` }, main, extra);
}

// Lưới gói dùng chung cho ngăn kéo và màn hình 1-Tap Auto.
export function packGrid(styles, currentId, onPick, styleId = null) {
  const packs = packsOf(styles);
  const fresh = !styleId || styleId === 'reel' ? el('section', {},
    el('h3', {}, el('small', { textContent: 'Theo thời gian' }), 'Chia khung, đổi màu, bắt nhịp', hint('Mỗi template có bố cục, màu, chuyển cảnh và hiệu ứng riêng theo từng giây. Dựng xong mở trang "Sửa theo khoảng" để chỉnh riêng một đoạn thời gian.')),
    el('div', { className: 'cards three tall' }, reels.map((pack) => packCard(pack, currentId, onPick)))) : null;
  return el('div', { className: 'packs' }, fresh, styles.filter((s) => !styleId || s.id === styleId).map((style) => el('section', {},
    el('h3', {}, el('small', { textContent: style.group }), `${style.name} · ${style.sub}`, hint(style.note)),
    el('div', { className: `cards three${style.id === 'beat' ? '' : ' film'}` }, packs.filter((x) => x.styleId === style.id).map((pack) => packCard(pack, currentId, onPick))))));
}

export function mineGrid(context, currentId, onPick, onChange) {
  const cards = minePacks().map((pack) => packCard(pack, currentId, onPick, el('div', { className: 'card-tools' },
    el('small', { textContent: [pack.record.template.tag, pack.aspect].filter(Boolean).join(' · ') }),
    button('Đổi tên', () => openRename(pack.record.template, onChange), { ariaLabel: `Đổi tên ${pack.name}` }),
    button('Xuất .json', () => exportTemplate(pack.record.template), { ariaLabel: `Xuất ${pack.name} ra tệp .json` }),
    button('Xóa', async () => {
      const yes = await ask({ title: `Xóa template "${pack.name}"?`, text: 'Video đã dựng bằng template này không bị ảnh hưởng.', choices: [['yes', 'Xóa template', 'danger'], [null, 'Hủy']] });
      if (yes) { removeTemplate(pack.id); onChange(); }
    }, { className: 'danger', ariaLabel: `Xóa ${pack.name}` }))));
  return cards.length ? el('div', { className: 'cards two' }, cards) : el('p', { textContent: 'Chưa có template nào của bạn. Dựng một video vừa ý rồi lưu lại, hoặc nhập tệp .json.' });
}

// Nhạc ngắn hơn gói thì video dừng theo nhạc, phải nói để người dùng không tưởng là lỗi.
export function shortfall(p, pack) {
  const wanted = p.template.lengthSec ?? pack.lengthSec;
  return totalDuration(p) < wanted - 3 ? ` Ngắn hơn ${wanted}s vì nhạc hết sớm.` : '';
}

const dirtyParts = (p) => [...p.segments, ...p.transitions].filter((x) => x.cacheStatus !== 'clean').length;

function switcher({ store, player }) {
  return (pack, options) => {
    const report = store.edit((project) => applyPack(project, pack, options), (_, project) => {
      const kept = overrideCount(project);
      return `${pack.shortName ?? pack.name}: ${project.segments.length} đoạn, dài ${formatLength(totalDuration(project))}.${shortfall(project, pack)}${kept ? ` Giữ nguyên ${kept} chỗ bạn đã sửa.` : ''}`;
    });
    if (report) player.preview({ startSec: 0, endSec: Math.min(8, totalDuration(store.project)) });
  };
}

// Tình trạng bản dựng: đã sửa mấy chỗ, còn bao nhiêu phần phải render.
function buildStatus(context, current) {
  const { store, showAuto, showExport } = context;
  const p = store.project;
  const start = button('1-Tap Auto', () => showAuto(), { id: 'auto-open', className: 'primary' });
  if (!p.template) return [row(start)];
  const edits = overrideCount(p);
  const parts = p.segments.length + p.transitions.length;
  const dirty = dirtyParts(p);
  const state = !dirty ? 'Đã render xong' : dirty === parts ? 'Chưa render' : `Cần render ${dirty}/${parts}`;
  return [
    el('div', { className: 'build' }, start,
      button('Dựng lại', () => showExport({ again: true }), { id: 'rebuild' }),
      edits > 0 && current && button('Về gói gốc', () => switcher(context)(current, { reset: true }), { id: 'pack-reset' }),
      el('span', { className: 'build-note', textContent: `${edits ? `Đã sửa ${edits} chỗ · ` : ''}${state}` }),
      hint('Gói gốc không bao giờ bị ghi đè. "Dựng lại" chỉ render những phần đã đổi kể từ lần xuất trước, phần còn lại dùng lại. "Về gói gốc" bỏ mọi chỗ bạn đã sửa.')),
  ];
}

export function templatesDrawer(context, wanted, go) {
  const { store, templates, showAuto } = context;
  const p = store.project;
  const packs = allPacks(templates);
  const current = packs.find((x) => x.id === p.template?.packId);
  const pages = [...(p.reel ? [['range', 'Sửa theo khoảng']] : []), ['all', 'Tất cả'], ['reel', 'Theo thời gian'], ...templates.map((s) => [s.id, s.group]), ['mine', 'Template của tôi']];
  const page = pages.some(([id]) => id === wanted) ? wanted : 'all';
  if (page === 'range') return { title: `Sửa: ${current?.name ?? 'template'}`, pages, page, content: () => reelPanel(context, () => go('range')) };
  const onPick = (pack) => (p.template ? switcher(context)(pack) : showAuto(pack));
  const refresh = () => go(page);
  return {
    title: 'Templates', pages, page,
    content: () => [
      ...buildStatus(context, current),
      ...(page === 'mine'
        ? [row(button('Lưu dự án hiện tại', () => openSaveTemplate(context, refresh), { id: 'mine-save' }), importButton(context, refresh)), mineGrid(context, current?.id, onPick, refresh)]
        : [packGrid(templates, current?.id, onPick, page === 'all' ? null : page)]),
    ],
  };
}

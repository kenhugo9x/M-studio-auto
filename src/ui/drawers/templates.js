// Thư viện Templates: 12 gói có sẵn theo bốn nhóm, và "Template của tôi".
import { applyPack, packsOf } from '../../core/auto/auto-edit.js';
import { packOf } from '../../core/auto/my-template.js';
import { overrideCount } from '../../core/auto/overrides.js';
import { totalDuration } from '../../core/timeline/time.js';
import { myTemplates, removeTemplate } from '../../storage/device.js';
import { ask } from '../confirm.js';
import { el, formatLength, icon } from '../dom.js';
import { button, row } from '../fields.js';
import { exportTemplate, importButton, openSaveTemplate } from '../my-templates.js';

export const minePacks = () => myTemplates().map((record) => ({ ...packOf(record.template), record }));
export const allPacks = (styles) => [...packsOf(styles), ...minePacks()];

function packCard(pack, currentId, onPick, extra = null) {
  const main = el('button', { type: 'button', className: 'card-main', ariaLabel: pack.name, onclick: () => onPick(pack) },
    el('span', { className: 'frame' }, el('img', { src: pack.mine ? pack.record.thumb ?? 'assets/thumbs/mine.webp' : `assets/thumbs/pack-${pack.id}.webp`, width: 216, height: 216, alt: '', loading: 'lazy', draggable: false }),
    el('em', { className: 'badge time', textContent: `${Math.round(pack.lengthSec)}s` }),
    pack.id === currentId && el('i', { className: 'card-state' }, icon('check'))),
    el('span', { textContent: pack.mine ? pack.name : pack.shortName.replace(/ \(.*/, '') }));
  main.setAttribute('aria-pressed', pack.id === currentId);
  return el('div', { className: 'card', id: `pack-${pack.id}` }, main, extra);
}

// Lưới gói dùng chung cho ngăn kéo và màn hình 1-Tap Auto.
export function packGrid(styles, currentId, onPick, styleId = null) {
  const packs = packsOf(styles);
  return el('div', { className: 'packs' }, styles.filter((s) => !styleId || s.id === styleId).map((style) => el('section', {},
    el('h3', {}, el('small', { textContent: style.group }), `${style.name} · ${style.sub}`),
    el('p', { textContent: style.note }),
    el('div', { className: 'cards three' }, packs.filter((x) => x.styleId === style.id).map((pack) => packCard(pack, currentId, onPick))))));
}

export function mineGrid(context, currentId, onPick, onChange) {
  const cards = minePacks().map((pack) => packCard(pack, currentId, onPick, el('div', { className: 'card-tools' },
    el('small', { textContent: [pack.record.template.tag, pack.aspect].filter(Boolean).join(' · ') }),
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
  const { store, showExport } = context;
  const p = store.project;
  if (!p.template) return [];
  const edits = overrideCount(p);
  const parts = p.segments.length + p.transitions.length;
  const dirty = dirtyParts(p);
  return [
    el('p', { className: 'build-note', textContent: `${edits ? `Bạn đã sửa ${edits} chỗ, gói gốc không bị ghi đè. ` : ''}${dirty ? `Dựng lại sẽ render ${dirty}/${parts} phần, phần còn lại dùng lại.` : 'Mọi phần đã render xong.'}` }),
    edits > 0 && current && row(button('Bỏ hết phần sửa, về đúng gói', () => switcher(context)(current, { reset: true }))),
  ];
}

export function templatesDrawer(context, wanted, go) {
  const { store, templates, showAuto } = context;
  const p = store.project;
  const packs = allPacks(templates);
  const current = packs.find((x) => x.id === p.template?.packId);
  const pages = [['all', 'Tất cả'], ...templates.map((s) => [s.id, s.group]), ['mine', 'Template của tôi']];
  const page = pages.some(([id]) => id === wanted) ? wanted : 'all';
  const onPick = (pack) => (p.template ? switcher(context)(pack) : showAuto(pack));
  const refresh = () => go(page);
  return {
    title: 'Templates', pages, page,
    content: () => [
      row(button('1-Tap Auto: chọn video và nhạc', () => showAuto(), { className: 'primary' })),
      ...buildStatus(context, current),
      ...(page === 'mine'
        ? [row(button('Lưu dự án hiện tại', () => openSaveTemplate(context, refresh), { id: 'mine-save' }), importButton(context, refresh)), mineGrid(context, current?.id, onPick, refresh)]
        : [packGrid(templates, current?.id, onPick, page === 'all' ? null : page)]),
    ],
  };
}

export function autoPanel(context) {
  const { store, templates, showAuto, showExport, openDrawer } = context;
  const p = store.project;
  const current = allPacks(templates).find((x) => x.id === p.template?.packId);
  return el('div', { id: 'auto-bar' },
    row(
      button('1-Tap Auto', () => showAuto(), { id: 'auto-open', className: 'primary' }),
      button(`${current ? current.shortName ?? current.name : 'Templates'} ▾`, () => openDrawer('templates'), { id: 'packs-open' }),
      p.template && button('Dựng lại', () => showExport({ start: true }), { id: 'rebuild' })),
    ...buildStatus(context, current));
}

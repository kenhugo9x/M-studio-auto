// Thư mục Templates ▾: mười hai gói chia theo bốn phong cách.
import { applyPack, packsOf } from '../core/auto/auto-edit.js';
import { overrideCount } from '../core/auto/overrides.js';
import { totalDuration } from '../core/timeline/time.js';
import { el, formatLength } from './dom.js';
import { button, row } from './fields.js';

// `onPick(pack)` chạy khi chọn một gói.
export function packFolder(styles, currentId, onPick) {
  const packs = packsOf(styles);
  return el('div', { className: 'packs' }, styles.map((style) => el('section', {},
    el('div', {}, el('b', { textContent: style.name }), el('small', { textContent: style.note })),
    el('div', { className: 'choices', role: 'group', ariaLabel: style.name }, packs.filter((x) => x.styleId === style.id).map((pack) => {
      const node = button(`${pack.lengthSec}s`, () => onPick(pack), { ariaLabel: pack.name });
      node.setAttribute('aria-pressed', pack.id === currentId);
      return node;
    })))));
}

// Nhạc ngắn hơn gói thì video dừng theo nhạc, phải nói để người dùng không tưởng là lỗi.
export function shortfall(p, pack) {
  const wanted = p.template.lengthSec ?? pack.lengthSec;
  return totalDuration(p) < wanted - 3 ? ` Ngắn hơn ${wanted}s vì nhạc hết sớm.` : '';
}

const dirtyParts = (p) => [...p.segments, ...p.transitions].filter((x) => x.cacheStatus !== 'clean').length;

export function autoPanel({ store, player, templates, showAuto, showExport }) {
  const p = store.project;
  const packs = packsOf(templates);
  const current = packs.find((x) => x.id === p.template?.packId);
  const edits = overrideCount(p);
  const switchPack = (pack, options) => {
    const report = store.edit((project) => applyPack(project, pack, options), (_, project) => {
      const kept = overrideCount(project);
      return `${pack.name}: ${project.segments.length} đoạn, dài ${formatLength(totalDuration(project))}.${shortfall(project, pack)}${kept ? ` Giữ nguyên ${kept} chỗ bạn đã sửa.` : ''}`;
    });
    if (report) player.seek(0);
  };
  const open = store.tool === 'packs';
  const folder = button(`${current?.name ?? 'Templates'} ▾`, () => store.set({ tool: open ? null : 'packs' }), { id: 'packs-open' });
  folder.setAttribute('aria-expanded', open);
  const parts = p.segments.length + p.transitions.length;
  const dirty = dirtyParts(p);
  return el('div', { id: 'auto-bar' },
    row(
      button('1-Tap Auto', () => showAuto(), { id: 'auto-open', className: 'primary' }), folder,
      p.template && button('Dựng lại', () => showExport({ start: true }), { id: 'rebuild' })),
    open && packFolder(templates, current?.id, (pack) => (p.template ? switchPack(pack) : showAuto(pack))),
    p.template && el('p', { textContent: `${edits ? `Bạn đã sửa ${edits} chỗ, gói gốc không bị ghi đè. ` : ''}${dirty ? `Dựng lại sẽ render ${dirty}/${parts} phần, phần còn lại dùng lại.` : 'Mọi phần đã render xong.'}` }),
    edits > 0 && current && row(button('Bỏ hết phần sửa, về đúng gói', () => switchPack(current, { reset: true }))));
}

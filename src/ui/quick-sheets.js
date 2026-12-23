// Bảng nhỏ mở từ thanh trên của Editor để đổi luồng dựng.
import { el, icon } from './dom.js';
import { openSheet } from './sheet.js';

const FLOWS = [['auto', 'vfx', 'Auto', 'Dựng theo gói và nhịp nhạc'], ['manual', 'edit', 'Manual', 'Tự dựng, app không tự thêm hiệu ứng']];

export function openFlows(store, onPick) {
  const sheet = openSheet('Luồng dựng', FLOWS.map(([key, glyph, name, note]) => {
    const node = el('button', { type: 'button', id: `flow-${key}`, className: 'entry', onclick: () => { sheet.close(); onPick(key); } },
      icon(glyph), el('span', {}, el('b', { textContent: name }), el('small', { textContent: note })));
    node.setAttribute('aria-pressed', store.project.mode === key);
    return node;
  }), { id: 'flow-sheet' });
}

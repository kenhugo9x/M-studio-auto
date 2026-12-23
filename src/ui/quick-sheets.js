// Hai bảng nhỏ mở từ thanh trên của Editor: đổi luồng và chất lượng xuất.
import { FRAME_RATES, RESOLUTIONS } from '../core/export/output.js';
import { setOutput } from '../core/timeline/edit.js';
import { el, icon } from './dom.js';
import { choices } from './fields.js';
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

export function openQuality(store) {
  const body = el('div');
  const draw = () => {
    const { resolution, fps } = store.project.export;
    const set = (key) => (value) => { store.edit((p) => setOutput(p, { [key]: value })); draw(); };
    body.replaceChildren(
      el('h3', { textContent: 'Độ phân giải' }), choices('Độ phân giải', RESOLUTIONS, resolution, set('resolution')),
      el('h3', { textContent: 'Tốc độ khung hình' }), choices('Tốc độ khung hình', FRAME_RATES, fps, set('fps')));
  };
  draw();
  openSheet('Chất lượng xuất', [body], { id: 'quality-sheet' });
}

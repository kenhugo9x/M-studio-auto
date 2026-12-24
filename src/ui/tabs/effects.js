// Nhóm Hiệu ứng: ba kho có sẵn trên máy, và mục AI chỉ dẫn sang thứ làm được khi không có mạng.
import { EFFECTS } from '../../render/effect-spec.js';
import { el } from '../dom.js';
import { button, row } from '../fields.js';
import { openSheet } from '../sheet.js';

const NEAR = [
  ['Đổi hoặc bỏ phông nền', 'Tách người khỏi nền ngay trên máy', 'chroma'],
  ['Hào quang, phân thân quanh người', 'Nhóm hiệu ứng cơ thể', 'body'],
  ['Biến ảnh thành tranh', `Thử ${['inkWash', 'sketch', 'halftone'].filter((x) => EFFECTS[x]).map((x) => EFFECTS[x].name).join(', ')}`, 'photo'],
];

function openAiNote(context) {
  const dialog = openSheet('Hiệu ứng AI', [
    el('p', { className: 'caution', textContent: 'Hiệu ứng AI tạo hình mới cần máy chủ và tài khoản trả phí, nên bản này không có. App xử lý hoàn toàn trên máy, video của bạn không bị gửi đi đâu.' }),
    el('h3', { textContent: 'Làm được ngay trên máy' }),
    ...NEAR.map(([title, note, page]) => el('button', { type: 'button', className: 'entry', onclick: () => { dialog.close(); context.openDrawer('effects', page); } }, el('span', {}, el('b', { textContent: title }), el('small', { textContent: note })))),
    row(button('Đóng', () => dialog.close())),
  ], { id: 'ai-sheet' });
}

export function effectsTab(context) {
  const open = (page) => () => context.openDrawer('effects', page);
  return {
    tools: [
      { id: 'fxVideo', icon: 'star', name: 'Hiệu ứng video', run: open('hot') },
      { id: 'fxPreset', icon: 'vfx', name: '30 preset', run: open('preset') },
      { id: 'fxBody', icon: 'person', name: 'Hiệu ứng cơ thể', run: open('body') },
      { id: 'fxPhoto', icon: 'image', name: 'Hiệu ứng hình ảnh', run: open('photo') },
      ...(context.store.project.reel ? [{ id: 'fxRange', icon: 'length', name: 'Sửa theo khoảng', run: () => context.openDrawer('templates', 'range') }] : []),
      { id: 'fxAi', icon: 'vfx', name: 'Hiệu ứng AI', run: () => openAiNote(context) },
      { id: 'fxTune', icon: 'tune', name: 'Đang dùng', gap: true, run: open('custom') },
      { id: 'fxPacks', icon: 'download', name: 'Gói tải về', run: open('packs') },
    ],
    panel: null,
  };
}

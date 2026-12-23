// Popup nền mờ trượt lên từ dưới, dùng cho nút "+", Export, cắt khung và lấy màu.
import { el, icon } from './dom.js';

export function openSheet(title, content, { id = '', onClose = () => {} } = {}) {
  const dialog = el('dialog', { id, className: 'sheet', ariaLabel: title },
    el('div', { className: 'sheet-head' },
      el('h2', { textContent: title }),
      el('button', { type: 'button', className: 'icon', ariaLabel: 'Đóng', onclick: () => dialog.close() }, icon('close'))),
    el('div', { className: 'sheet-body' }, content));
  // Chạm ra vùng mờ bên ngoài thì đóng.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { dialog.remove(); onClose(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

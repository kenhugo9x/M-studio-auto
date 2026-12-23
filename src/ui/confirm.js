// Popup mờ hỏi lại trước thao tác khó lấy lại.
import { deleteSegment } from '../core/timeline/edit.js';
import { isEdited } from '../core/timeline/edited.js';
import { findItem, removeItem } from '../core/timeline/layer-tools.js';
import { mediaOf } from '../core/timeline/time.js';
import { saveDraft } from '../storage/device.js';
import { el, toast } from './dom.js';
import { describe } from './report.js';

// `choices`: [giá trị, nhãn, class]. Trả về giá trị đã chọn, hoặc null khi đóng.
export function ask({ title, text, choices }) {
  return new Promise((resolve) => {
    let answer = null;
    const dialog = el('dialog', { id: 'ask', role: 'alertdialog', ariaLabel: title },
      el('h2', { textContent: title }), el('p', { textContent: text }),
      choices.map(([value, label, className = '']) => el('button', { type: 'button', textContent: label, className, onclick: () => { answer = value; dialog.close(); } })));
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const nameOf = (p, { kind, item }) => (kind === 'segments' ? item.name : item.text?.split('\n')[0].slice(0, 30) ?? mediaOf(p, item.mediaId)?.name ?? 'mục này');

// Xóa một đoạn hay một lớp. Mục đã chỉnh sửa thì hỏi trước; mục còn nguyên thì xóa ngay, vẫn hoàn tác được.
export async function removeWithCare({ store, player }, id) {
  player.pause();
  const found = findItem(store.project, id);
  if (!found) return;
  const isSegment = found.kind === 'segments';
  if (isEdited(store.project, id)) {
    const answer = await ask({
      title: `Xóa "${nameOf(store.project, found)}"?`,
      text: 'Mục này đã có chỉnh sửa. Lưu bản nháp để giữ nguyên cả dự án như hiện tại, mở lại trong màn hình Export, phần Dự án.',
      choices: [['draft', 'Lưu bản nháp & Xóa', 'primary'], ['delete', 'Chỉ xóa', 'danger'], [null, 'Hủy']],
    });
    if (!answer) return;
    if (answer === 'draft' && !(await saveDraft(store.project))) {
      toast('Máy không cho lưu bản nháp nên chưa xóa gì.', true);
      return;
    }
  }
  store.edit((p) => (isSegment ? deleteSegment(p, id) : removeItem(p, id)), (report, p) => (isSegment ? describe(report, p) || 'Đã xóa đoạn.' : 'Đã xóa.'));
}

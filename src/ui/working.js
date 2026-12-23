// Bảng tiến độ che app trong lúc máy tính toán, nên thứ đang chọn không bị sửa giữa chừng.
import { el, toast } from './dom.js';
import { button } from './fields.js';

// `begin(progress)` trả về { done, cancel }. Kết quả null nghĩa là đã hủy hoặc hỏng.
export async function working(title, begin) {
  const bar = el('progress', { max: 1, value: 0 });
  const note = el('p', { textContent: '0%' });
  const job = begin((part) => {
    bar.value = part;
    note.textContent = `${Math.round(part * 100)}%`;
  });
  const stop = button('Hủy', () => { stop.disabled = true; job.cancel(); }, { id: 'reverse-cancel' });
  const dialog = el('dialog', { id: 'ask', className: 'working', ariaLabel: title }, el('h2', { textContent: title }), bar, note, stop);
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); stop.click(); });
  document.body.append(dialog);
  dialog.showModal();
  const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    return await job.done;
  } catch (error) {
    toast(error.message, true);
    return null;
  } finally {
    lock?.release().catch(() => {});
    dialog.remove();
  }
}

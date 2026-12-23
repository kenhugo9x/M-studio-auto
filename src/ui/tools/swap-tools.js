// Nút Thay thế và Đảo chiều, dùng chung cho đoạn trên track chính và lớp phủ.
import { playedRange, replaceMedia, reverseItem } from '../../core/timeline/swap-media.js';
import { findReversed, makeReversed } from '../../media/reverse.js';
import { el, toast } from '../dom.js';
import { button } from '../fields.js';
import { readFiles } from '../media-pick.js';
import { warnings } from '../report.js';

const joined = (lead) => (report, p) => [lead, warnings(report, p)].filter(Boolean).join(' ');

export function openReplace({ store, player }, id) {
  player.pause();
  const input = el('input', { type: 'file', accept: 'video/*,image/*', id: 'replace-file', hidden: true });
  input.onchange = async () => {
    input.remove();
    const [media] = await readFiles([...input.files].slice(0, 1), ['video', 'image']);
    if (media) store.edit((p) => replaceMedia(p, id, media), joined(`Đã thay bằng ${media.name}, giữ nguyên mọi chỉnh sửa.`));
  };
  input.addEventListener('cancel', () => input.remove());
  document.getElementById('replace-file')?.remove();
  document.body.append(input);
  input.click();
}

export async function toggleReverse({ store, player }, id) {
  player.pause();
  let range;
  try {
    range = playedRange(store.project, id);
  } catch (error) {
    toast(error.message, true);
    return;
  }
  if (range.media.reversedFrom) {
    store.edit((p) => reverseItem(p, id), joined('Đã trả về chiều phát gốc.'));
    return;
  }
  const media = findReversed(range) ?? await build(range);
  if (media) store.edit((p) => reverseItem(p, id, media), joined('Đã đảo chiều. Đoạn đảo chiều không có tiếng.'));
}

// Bảng tiến độ che app trong lúc dựng, nên đoạn đang chọn không bị sửa giữa chừng.
async function build(range) {
  const bar = el('progress', { max: 1, value: 0 });
  const note = el('p', { textContent: '0%' });
  const job = makeReversed(range, (part) => {
    bar.value = part;
    note.textContent = `${Math.round(part * 100)}%`;
  });
  const stop = button('Hủy', () => { stop.disabled = true; job.cancel(); }, { id: 'reverse-cancel' });
  const dialog = el('dialog', { id: 'ask', className: 'working', ariaLabel: 'Đang đảo chiều' }, el('h2', { textContent: 'Đang đảo chiều video' }), bar, note, stop);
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

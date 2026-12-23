// Nút Thay thế và Đảo chiều, dùng chung cho đoạn trên track chính và lớp phủ.
import { playedRange, replaceMedia, reverseItem } from '../../core/timeline/swap-media.js';
import { findReversed, makeReversed } from '../../media/reverse.js';
import { el, toast } from '../dom.js';
import { readFiles } from '../media-pick.js';
import { warnings } from '../report.js';
import { working } from '../working.js';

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
  const media = findReversed(range) ?? await working('Đang đảo chiều video', (progress) => makeReversed(range, progress));
  if (media) store.edit((p) => reverseItem(p, id, media), joined('Đã đảo chiều. Đoạn đảo chiều không có tiếng.'));
}

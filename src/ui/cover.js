// Bảng Ảnh bìa: chụp khung đang xem, chọn ảnh từ máy, thêm chữ ngắn.
import { COVER_TEXT_MAX, setCover } from '../core/timeline/cover.js';
import { coverJpeg, canvasMedia, paintCover } from '../media/pictures.js';
import { el, icon, toast } from './dom.js';
import { button, choices, colorField, row } from './fields.js';
import { filePicker, readFiles } from './media-pick.js';
import { openSheet } from './sheet.js';

const PLACES = [['top', 'Trên'], ['middle', 'Giữa'], ['bottom', 'Dưới']];

export async function saveCover(project) {
  const blob = await coverJpeg(project);
  if (!blob) {
    toast('Không tạo được ảnh bìa. Hãy chọn lại ảnh.', true);
    return;
  }
  const link = el('a', { href: URL.createObjectURL(blob), download: `${project.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'M-Studio Auto'} - bìa.jpg` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function openCover({ store, player }) {
  player.pause();
  const canvas = el('canvas', { id: 'cover-view', ariaLabel: 'Ảnh bìa' });
  const empty = el('p', { textContent: 'Chưa có ảnh bìa. Chụp khung đang xem hoặc chọn ảnh từ máy.' });
  const stage = el('div', { className: 'cover-stage' }, canvas, empty);
  const controls = el('div');
  const put = (values, media = null, text = '') => store.edit((p) => setCover(p, values, media), () => text);

  // Khung không kèm watermark, lấy ở cỡ Preview đang hiện.
  const snap = async () => {
    const copy = el('canvas', { width: player.canvas.width, height: player.canvas.height });
    const mark = player.watermark;
    player.watermark = null;
    player.draw();
    copy.getContext('2d').drawImage(player.canvas, 0, 0);
    player.watermark = mark;
    try {
      put({}, await canvasMedia(copy, 'Ảnh bìa', { type: 'image/jpeg' }), 'Đã lấy khung hình tại đầu phát làm ảnh bìa.');
    } catch (error) {
      toast(error.message, true);
    }
  };
  const pick = async (files) => {
    const [media] = await readFiles(files.slice(0, 1), ['image']);
    if (media) put({}, media, 'Đã đổi ảnh bìa.');
  };

  const paint = async () => {
    const drawn = await paintCover(store.project, canvas, 480).catch(() => null);
    canvas.hidden = !drawn;
    empty.hidden = Boolean(drawn);
  };
  const render = () => {
    const { cover } = store.project;
    const text = cover && el('input', { id: 'cover-text', maxLength: COVER_TEXT_MAX, value: cover.text, placeholder: 'Không bắt buộc', autocomplete: 'off', onchange: () => put({ text: text.value }) });
    controls.replaceChildren(
      row(button('Chụp khung hiện tại', snap, { id: 'cover-snap', className: cover ? '' : 'primary' }), filePicker('Chọn ảnh từ máy', 'image/*', false, pick)),
      ...(cover ? [
        row(el('label', {}, 'Chữ trên bìa', text), colorField(store, 'cover-color', 'Màu chữ', cover.color, (p, color) => setCover(p, { color }))),
        choices('Vị trí chữ', PLACES, cover.place, (place) => put({ place })),
        row(el('button', { type: 'button', id: 'cover-save', className: 'primary', onclick: () => saveCover(store.project) }, icon('download'), 'Lưu ảnh bìa'),
          button('Đặt lại chữ', () => put({ text: '', color: '#F5C542', place: 'bottom' }), { id: 'cover-reset', disabled: !cover.text }),
          button('Xóa bìa', () => put(null, null, 'Đã xóa ảnh bìa.'), { id: 'cover-drop', className: 'danger' })),
      ] : []),
      el('p', { className: 'muted', textContent: 'Bìa được gắn vào tệp MP4 và không làm video dài thêm. TikTok, Facebook bỏ qua bìa gắn sẵn, nên khi đăng hãy chọn ảnh bìa đã lưu.' }));
    paint();
  };
  const update = ({ detail }) => { if (detail === 'project') render(); else if (detail === 'peek') paint(); };
  store.addEventListener('change', update);
  openSheet('Ảnh bìa', [stage, controls], { id: 'cover-sheet', onClose: () => store.removeEventListener('change', update) });
  render();
}

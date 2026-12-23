// Lưu, xuất và nhập "Template của tôi".
import { checkTemplate, makeTemplate } from '../core/auto/my-template.js';
import { aspectOf } from '../core/project/defaults.js';
import { BUILTIN_LUTS } from '../core/lut/builtin.js';
import { EditError, totalDuration } from '../core/timeline/time.js';
import { myTemplates, renameTemplate, saveTemplate } from '../storage/device.js';
import { el, formatLength, toast } from './dom.js';
import { filePicker } from './media-pick.js';
import { openSheet } from './sheet.js';

const THUMB = 216;

function thumbOf(player) {
  // Vẽ lại không watermark để ảnh thu nhỏ sạch, dù đang ở màn hình Export.
  const { canvas, watermark } = player;
  player.watermark = null;
  player.draw();
  const small = el('canvas', { width: THUMB, height: THUMB });
  const scale = Math.max(THUMB / canvas.width, THUMB / canvas.height);
  const [w, h] = [canvas.width * scale, canvas.height * scale];
  small.getContext('2d').drawImage(canvas, (THUMB - w) / 2, (THUMB - h) / 2, w, h);
  player.watermark = watermark;
  player.draw();
  return small.toDataURL('image/webp', 0.8);
}

export function openSaveTemplate({ store, player }, onSaved = () => {}) {
  const p = store.project;
  if (!p.segments.length) {
    toast('Dự án đang trống, chưa có gì để lưu.', true);
    return;
  }
  player.pause();
  const name = el('input', { id: 'tpl-name', required: true, maxLength: 60, value: p.name, autocomplete: 'off' });
  const tag = el('input', { id: 'tpl-tag', maxLength: 30, placeholder: 'Ví dụ: đi phượt', autocomplete: 'off' });
  const { globalLutId } = p.lut;
  const foreign = globalLutId && !BUILTIN_LUTS.some((l) => l.id === globalLutId);
  const submit = async (e) => {
    e.preventDefault();
    try {
      const template = makeTemplate(p, { name: name.value.trim() || p.name, tag: tag.value.trim() });
      const ok = await saveTemplate(template, thumbOf(player));
      toast(ok ? `Đã lưu template ${template.name}.` : 'Máy không cho lưu template.', !ok);
      dialog.close();
      onSaved();
    } catch (error) {
      if (!(error instanceof EditError)) throw error;
      toast(error.message, true);
    }
  };
  const dialog = openSheet('Lưu thành template', [
    el('form', { onsubmit: submit },
      el('label', {}, 'Tên', name), el('label', {}, 'Tag', tag),
      el('p', { textContent: `Độ dài ${formatLength(totalDuration(p))}, tỉ lệ ${aspectOf(p.settings) ?? '9:16'}, ${p.segments.length} đoạn.` }),
      el('p', { textContent: `Template giữ điểm cắt, tốc độ, chuyển cảnh, hiệu ứng, màu, LUT, keyframe và chữ. Video, ảnh, nhạc và lớp phủ không nằm trong template.${foreign ? ' LUT .cube bạn tự nhập cũng không đi kèm.' : ''}` }),
      el('button', { type: 'submit', id: 'tpl-save', className: 'primary wide', textContent: 'Lưu template' })),
  ], { id: 'tpl-sheet' });
}

export function openRename(template, onDone) {
  const name = el('input', { id: 'tpl-rename', required: true, maxLength: 60, value: template.name, autocomplete: 'off' });
  const submit = async (e) => {
    e.preventDefault();
    const value = name.value.trim();
    if (!value) return;
    const ok = await renameTemplate(template.id, value);
    toast(ok ? `Đã đổi tên thành ${value}.` : 'Máy không cho lưu tên mới.', !ok);
    dialog.close();
    onDone();
  };
  const dialog = openSheet('Đổi tên template', [
    el('form', { onsubmit: submit }, el('label', {}, 'Tên', name), el('button', { type: 'submit', className: 'primary wide', textContent: 'Lưu tên' })),
  ], { id: 'tpl-rename-sheet' });
  name.select();
}

export function exportTemplate(template) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `${template.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'template'}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const importButton = ({ schema, templateSchema }, onDone) => filePicker('Nhập .json', 'application/json,.json', false, async ([file]) => {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast('Tệp này không phải JSON hợp lệ.', true);
    return;
  }
  const errors = checkTemplate(templateSchema, schema, data);
  if (errors.length) {
    toast(`Không nhập được template. ${errors[0]}${errors.length > 1 ? ` và ${errors.length - 1} lỗi khác` : ''}.`, true);
    return;
  }
  const known = myTemplates().some((x) => x.template.id === data.id);
  await saveTemplate(data);
  toast(known ? `Đã cập nhật template ${data.name}.` : `Đã nhập template ${data.name}.`);
  onDone();
});

// Chọn tệp từ máy rồi đọc vào kho của app.
import { importFile, ImportError } from '../media/import.js';
import { el, toast } from './dom.js';

export async function readFiles(files, allowed) {
  const items = [];
  for (const file of files) {
    toast(`Đang đọc ${file.name}`);
    try {
      items.push(await importFile(file, allowed));
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      toast(error.message, true);
    }
  }
  return items;
}

// Mở thẳng bộ chọn tệp của máy từ một nút trên thanh công cụ.
export function pickFiles(accept, multiple, onFiles) {
  const input = el('input', { id: 'pick-file', type: 'file', accept, multiple, hidden: true });
  input.onchange = () => { const files = [...input.files]; input.remove(); if (files.length) onFiles(files); };
  document.getElementById('pick-file')?.remove();
  document.body.append(input);
  input.click();
}

export function filePicker(label, accept, multiple, onFiles, className = '') {
  const input = el('input', {
    type: 'file', accept, multiple, hidden: true,
    onchange: () => { const files = [...input.files]; input.value = ''; if (files.length) onFiles(files); },
  });
  return el('span', {}, el('button', { type: 'button', className, onclick: () => input.click() }, label), input);
}

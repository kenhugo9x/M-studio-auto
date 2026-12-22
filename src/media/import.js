// Đọc thông tin tệp người dùng chọn rồi lưu vào máy.
import { newId } from '../core/timeline/edit.js';
import { round } from '../core/timeline/time.js';
import { saveFile } from '../storage/files.js';

export class ImportError extends Error {}

const kindOf = (file) => {
  const kind = file.type.split('/')[0];
  return ['video', 'image', 'audio'].includes(kind) ? kind : null;
};

function probe(file, kind) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const node = kind === 'image' ? new Image() : document.createElement(kind);
    const finish = (settle, value) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      settle(value);
    };
    const fail = () => finish(reject, new ImportError(`Máy này không đọc được "${file.name}".`));
    const timer = setTimeout(fail, 15000);
    node.onerror = fail;
    if (kind === 'image') {
      node.onload = () => finish(resolve, { width: node.naturalWidth, height: node.naturalHeight, durationSec: null });
    } else {
      node.preload = 'metadata';
      const done = () => finish(resolve, {
        width: node.videoWidth || null, height: node.videoHeight || null, durationSec: round(node.duration),
      });
      node.onloadedmetadata = () => {
        if (kind === 'video' && !node.videoWidth) return fail();
        if (Number.isFinite(node.duration)) return done();
        // Tệp quay bằng trình duyệt thường thiếu độ dài; nhảy tới cuối để trình duyệt tự tính.
        node.ondurationchange = () => { if (Number.isFinite(node.duration)) done(); };
        node.currentTime = 1e7;
      };
    }
    node.src = url;
  });
}

export async function importFile(file, allowed) {
  const kind = kindOf(file);
  if (!kind || !allowed.includes(kind)) throw new ImportError(`"${file.name}" không đúng loại tệp cần chọn.`);
  const info = await probe(file, kind);
  if (kind !== 'image' && !(info.durationSec >= 0.1)) throw new ImportError(`"${file.name}" quá ngắn.`);
  const id = newId('media');
  try {
    await saveFile(id, file);
  } catch {
    throw new ImportError('Máy không đủ dung lượng trống để lưu tệp này.');
  }
  return {
    id, kind, name: file.name, mimeType: file.type, path: `media/${id}`, sizeBytes: file.size, sha256: null,
    ...info, hasAudio: kind !== 'image', proxy: { status: 'none', path: null, height: null },
  };
}

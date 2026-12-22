// Tệp media nằm trong OPFS. Trình duyệt chặn OPFS thì dùng IndexedDB; chặn cả hai thì giữ trong phiên.
import { dbDelete, dbGet, dbKeys, dbPut } from './db.js';

const session = new Map();
const urls = new Map();

async function mediaDir() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('media', { create: true });
}

export async function saveFile(id, file) {
  try {
    const handle = await (await mediaDir()).getFileHandle(id, { create: true });
    await file.stream().pipeTo(await handle.createWritable());
    return;
  } catch (error) {
    if (error.name === 'QuotaExceededError') throw error;
  }
  try {
    await dbPut('files', id, file);
  } catch (error) {
    if (error.name === 'QuotaExceededError') throw error;
    session.set(id, file);
  }
}

async function readFile(id) {
  if (session.has(id)) return session.get(id);
  try {
    return await (await (await mediaDir()).getFileHandle(id)).getFile();
  } catch {
    return (await dbGet('files', id).catch(() => null)) ?? null;
  }
}

// Tệp mẫu cũng đọc trọn vào bộ nhớ. Video đọc từng khúc qua mạng chậm có thể kẹt giữa lúc tua và không ra khung hình.
function assetUrl(path) {
  if (!urls.has(path)) {
    urls.set(path, fetch(path)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => { urls.delete(path); return path; }));
  }
  return urls.get(path);
}

// Trả về nội dung tệp cho bộ xuất, hoặc null khi tệp không còn trên máy.
export async function mediaBlob(media) {
  if (!media.path.startsWith('assets/')) return readFile(media.id);
  const response = await fetch(media.path).catch(() => null);
  return response?.ok ? response.blob() : null;
}

// Trả về URL phát được, hoặc null khi tệp không còn trên máy.
export async function mediaUrl(media) {
  if (media.path.startsWith('assets/')) return assetUrl(media.path);
  if (!urls.has(media.id)) {
    const file = await readFile(media.id);
    if (!file) return null;
    urls.set(media.id, URL.createObjectURL(new Blob([file], { type: media.mimeType })));
  }
  return urls.get(media.id);
}

// Dọn tệp không còn dự án nào dùng. Chỉ gọi lúc mở app, khi lịch sử hoàn tác đang trống.
export async function removeUnusedFiles(keep) {
  try {
    const dir = await mediaDir();
    for await (const name of dir.keys()) if (!keep.has(name)) await dir.removeEntry(name);
  } catch {
    // OPFS không khả dụng thì không có gì để dọn.
  }
  for (const id of await dbKeys('files').catch(() => [])) if (!keep.has(id)) await dbDelete('files', id);
}

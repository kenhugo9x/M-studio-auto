// Mô hình tìm khuôn mặt đi kèm app, service worker giữ sẵn nên dùng được khi mất mạng.
const FOLDER = new URL('../../vendor/face/', import.meta.url);
let files = null;

export function faceFiles() {
  files ??= Promise.all(['face.wasm', 'face.bin'].map(async (name) => {
    const reply = await fetch(new URL(name, FOLDER));
    if (!reply.ok) throw new Error('Chưa tải được bộ giữ khuôn mặt. Hãy mở mạng rồi thử lại.');
    return reply.arrayBuffer();
  })).then(([wasm, model]) => ({ wasm, model }));
  files.catch(() => { files = null; });
  return files;
}

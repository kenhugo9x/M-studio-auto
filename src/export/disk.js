// Tệp MP4 ghi dần xuống OPFS trong worker, nên video dài không chiếm bộ nhớ. Trình duyệt chặn OPFS thì ghi vào bộ nhớ.
import { BufferTarget, StreamTarget } from '../../vendor/mediabunny/mediabunny.min.js';

// `clean`: xóa các tệp cũ trong thư mục trước khi ghi. `finish` trả về tệp đã ghi xong; `onDisk` cho biết nó nằm trong OPFS hay không.
export async function openOutput(folder, name, { clean = false } = {}) {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(folder, { create: true });
    if (clean) for await (const old of dir.keys()) await dir.removeEntry(old).catch(() => {});
    const handle = await dir.getFileHandle(name, { create: true });
    const access = await handle.createSyncAccessHandle();
    access.truncate(0);
    const writable = new WritableStream({
      write({ data, position }) {
        if (access.write(data, { at: position }) !== data.byteLength) throw new DOMException('Hết chỗ trống', 'QuotaExceededError');
      },
    });
    return {
      target: new StreamTarget(writable),
      onDisk: true,
      async finish() {
        access.flush();
        access.close();
        return handle.getFile();
      },
      async abort() {
        access.close();
        await dir.removeEntry(name).catch(() => {});
      },
    };
  } catch {
    const target = new BufferTarget();
    return { target, onDisk: false, finish: async () => new Blob([target.buffer], { type: 'video/mp4' }), abort: async () => {} };
  }
}

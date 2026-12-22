// Kho các phần đã mã hóa. Mỗi tệp gồm dữ liệu nén, rồi mục lục JSON, độ dài mục lục và chữ ký ở cuối.
// App bị tắt giữa chừng thì tệp thiếu chữ ký và bị bỏ qua.
const MAGIC = 0x4d535431;
const DIR = 'chunks';

export async function chunkDir() {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
}

// Dấu vân tay của mọi phần đang có trên máy. Trình duyệt không cho dùng OPFS thì coi như trống.
export async function listChunks() {
  const names = new Set();
  try {
    for await (const name of (await chunkDir()).keys()) if (name.endsWith('.bin')) names.add(name.slice(0, -4));
  } catch {
    return names;
  }
  return names;
}

export class ChunkStore {
  static async open() {
    try {
      return new ChunkStore(await chunkDir());
    } catch {
      return new ChunkStore(null);
    }
  }

  constructor(dir) {
    this.dir = dir;
    this.memory = new Map();
  }

  async openFile(hash, create) {
    if (!this.dir) {
      if (create) this.memory.set(hash, new MemoryFile());
      return this.memory.get(hash) ?? null;
    }
    try {
      const handle = await this.dir.getFileHandle(`${hash}.bin`, { create });
      return await handle.createSyncAccessHandle();
    } catch (error) {
      if (create) throw error;
      return null;
    }
  }

  async create(hash) {
    const file = await this.openFile(hash, true);
    file.truncate(0);
    let size = 0;
    return {
      append(bytes) {
        write(file, bytes, size);
        size += bytes.byteLength;
      },
      finish(index) {
        const json = new TextEncoder().encode(JSON.stringify(index));
        const tail = new DataView(new ArrayBuffer(8));
        tail.setUint32(0, json.byteLength);
        tail.setUint32(4, MAGIC);
        write(file, json, size);
        write(file, new Uint8Array(tail.buffer), size + json.byteLength);
        file.flush();
        file.close();
      },
      abort: () => file.close(),
    };
  }

  // Trả về null khi tệp chưa có hoặc ghi dở.
  async read(hash) {
    const file = await this.openFile(hash, false);
    if (!file) return null;
    const size = file.getSize();
    const tail = new DataView(new ArrayBuffer(8));
    if (size > 8) file.read(tail, { at: size - 8 });
    const length = tail.getUint32(0);
    if (size <= 8 || tail.getUint32(4) !== MAGIC || length > size - 8) {
      file.close();
      return null;
    }
    const json = new Uint8Array(length);
    file.read(json, { at: size - 8 - length });
    return {
      index: JSON.parse(new TextDecoder().decode(json)),
      data(at, bytes) {
        const out = new Uint8Array(bytes);
        file.read(out, { at });
        return out;
      },
      close: () => file.close(),
    };
  }

  // Bỏ các phần không thuộc lần xuất vừa rồi để không chiếm chỗ mãi.
  async keepOnly(hashes) {
    if (!this.dir) return;
    for await (const name of this.dir.keys()) {
      if (!hashes.has(name.replace(/\.bin$/, ''))) await this.dir.removeEntry(name).catch(() => {});
    }
  }
}

function write(file, bytes, at) {
  const written = file.write(bytes, { at });
  if (written !== bytes.byteLength) throw new DOMException('Hết chỗ trống', 'QuotaExceededError');
}

class MemoryFile {
  bytes = new Uint8Array(1 << 16);
  size = 0;

  write(data, { at }) {
    const end = at + data.byteLength;
    if (end > this.bytes.length) {
      const grown = new Uint8Array(Math.max(end, this.bytes.length * 2));
      grown.set(this.bytes.subarray(0, this.size));
      this.bytes = grown;
    }
    this.bytes.set(data, at);
    this.size = Math.max(this.size, end);
    return data.byteLength;
  }

  read(target, { at }) {
    const view = new Uint8Array(target.buffer, target.byteOffset, target.byteLength);
    view.set(this.bytes.subarray(at, at + view.byteLength));
    return view.byteLength;
  }

  truncate(size) { this.size = size; }
  getSize() { return this.size; }
  flush() {}
  close() {}
}

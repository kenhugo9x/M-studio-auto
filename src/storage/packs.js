// Gói hiệu ứng tải về máy. Nằm trong IndexedDB, tách khỏi bộ nhớ đệm của app nên cập nhật app không làm mất gói.
import { dbDelete, dbGet, dbPut } from './db.js';
import { PACKS } from '../render/pack-catalog.js';
import { packsUsed } from '../render/effect-spec.js';

const FOLDER = new URL('../../packs/', import.meta.url);
const keyOf = (id) => `pack:${id}`;

export const packInfo = (id) => PACKS.find((p) => p.id === id);
export const packBytes = ({ files }) => files.reduce((sum, f) => sum + f.bytes, 0);
export const sizeText = (bytes) => `${Math.max(1, Math.round(bytes / 1000)).toLocaleString('vi')} KB`;

class PackStore extends EventTarget {
  constructor() {
    super();
    this.ready = new Map();
    // Gói đang tải: id và phần đã nhận, từ 0 đến 1.
    this.loading = new Map();
    this.running = new Map();
  }

  has(id) { return this.ready.has(id); }

  // Các gói dự án cần mà máy chưa có.
  missing(effects) {
    return [...packsUsed(effects)].filter((id) => !this.has(id)).map(packInfo);
  }

  announce(type, id) { this.dispatchEvent(new CustomEvent(type, { detail: id })); }

  async open() {
    const saved = await Promise.all(PACKS.map(({ id }) => dbGet('projects', keyOf(id)).catch(() => null)));
    for (const pack of saved) if (pack) this.ready.set(pack.id, pack);
  }

  // Gói có bản mới hơn bản đang nằm trên máy.
  stale(id) { return this.has(id) && this.ready.get(id).version !== packInfo(id).version; }

  install(id) {
    if (!this.running.has(id)) this.running.set(id, this.download(id).finally(() => { this.running.delete(id); this.loading.delete(id); this.announce('change', id); }));
    return this.running.get(id);
  }

  // Trả về false khi gói đã dùng được nhưng máy không cho lưu, nên lần sau phải tải lại.
  async download(id) {
    const info = packInfo(id);
    const total = packBytes(info);
    let done = 0;
    const got = (bytes) => {
      done += bytes;
      this.loading.set(id, Math.min(1, done / total));
      this.announce('progress', id);
    };
    got(0);
    const [head, ...extra] = await Promise.all(info.files.map(({ file, bytes }) => read(`${file}?v=${info.version}`, bytes, got)));
    const pack = { ...JSON.parse(new TextDecoder().decode(head)), id, version: info.version };
    info.files.slice(1).forEach(({ file }, i) => { pack[file.endsWith('.wasm') ? 'wasm' : 'model'] = extra[i]; });
    this.ready.set(id, pack);
    const saved = await dbPut('projects', keyOf(id), pack).then(() => true, () => false);
    this.announce('ready', id);
    return saved;
  }

  async remove(id) {
    await dbDelete('projects', keyOf(id));
    this.ready.delete(id);
    this.announce('removed', id);
    this.announce('change', id);
  }
}

async function read(path, bytes, got) {
  const response = await fetch(new URL(path, FOLDER), { cache: 'no-cache' }).catch(() => null);
  if (!response?.ok) throw new Error(navigator.onLine === false ? 'Máy đang mất mạng.' : 'Không tải được từ trang của app.');
  const data = new Uint8Array(bytes);
  let at = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw new Error('Mạng bị ngắt giữa chừng.'); });
    if (done) break;
    if (at + value.length > bytes) throw new Error('Gói trên trang tải khác với bản app này. Hãy cập nhật app rồi tải lại.');
    data.set(value, at);
    at += value.length;
    got(value.length);
  }
  if (at !== bytes) throw new Error('Gói tải về bị thiếu dữ liệu.');
  return data.buffer;
}

export const packs = new PackStore();

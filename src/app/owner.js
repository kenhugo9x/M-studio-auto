// Quyền chủ sở hữu nằm trên từng máy, không nằm trong project.json hay template.
// Mã nguồn chỉ chứa hash của khóa. Đây là rào cản cho người dùng thường, không phải
// biện pháp chống người tự sửa mã, vì toàn bộ app chạy trên máy người dùng.
import { dbDelete, dbGet, dbPut } from '../storage/db.js';

const OWNER_KEY_SHA256 = 'fc5c8e169457e50b1565055292185f08213c8815a175ec349c7e04c98be99397';
// Khóa ngắn dễ dò hơn nên băm chậm bằng PBKDF2 với salt riêng.
const SHORT_KEY = { iterations: 600000, salt: 'e006192d3498e736b607f5d12c32e596', hash: '6c73fb1c70f3946c99e8406e540e00ccd6df04c3605eeb46d9f13b5605ee9947' };
const RECORD = 'owner';

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (text) => Uint8Array.from(text.match(/../g), (x) => parseInt(x, 16));
const encode = (text) => new TextEncoder().encode(text);

// Bỏ qua hoa thường, dấu tiếng Việt do bàn phím tự thêm, dấu cách và gạch nối.
const plain = (key) => key.normalize('NFD').replace(/[đĐ]/g, 'D').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

async function matches(key) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encode(key.trim().toUpperCase())));
  if (toHex(digest) === OWNER_KEY_SHA256) return true;
  const base = await crypto.subtle.importKey('raw', encode(plain(key)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(SHORT_KEY.salt), iterations: SHORT_KEY.iterations }, base, 256);
  return toHex(new Uint8Array(bits)) === SHORT_KEY.hash;
}

export const owner = { unlocked: false, ownerNoWatermark: false };

export async function loadOwner() {
  const saved = await dbGet('projects', RECORD).catch(() => null);
  if (!saved || !(await matches(saved.key))) return;
  Object.assign(owner, { unlocked: true, ownerNoWatermark: saved.ownerNoWatermark === true, key: saved.key });
}

const save = () =>
  dbPut('projects', RECORD, { key: owner.key, ownerNoWatermark: owner.ownerNoWatermark }).catch(() => {});

export async function unlockOwner(input) {
  const key = input.trim();
  if (!(await matches(key))) return false;
  Object.assign(owner, { unlocked: true, ownerNoWatermark: true, key });
  await save();
  return true;
}

export async function setOwnerNoWatermark(value) {
  if (!owner.unlocked) return;
  owner.ownerNoWatermark = value;
  await save();
}

export async function lockOwner() {
  Object.assign(owner, { unlocked: false, ownerNoWatermark: false, key: null });
  await dbDelete('projects', RECORD).catch(() => {});
}

// Quyền chủ sở hữu nằm trên từng máy, không nằm trong project.json hay template.
// Mã nguồn chỉ chứa hash của khóa. Đây là rào cản cho người dùng thường, không phải
// biện pháp chống người tự sửa mã, vì toàn bộ app chạy trên máy người dùng.
import { dbDelete, dbGet, dbPut } from '../storage/db.js';

const OWNER_KEY_SHA256 = 'fc5c8e169457e50b1565055292185f08213c8815a175ec349c7e04c98be99397';
const RECORD = 'owner';

async function matches(key) {
  const bytes = new TextEncoder().encode(key);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('') === OWNER_KEY_SHA256;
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
  const key = input.trim().toUpperCase();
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

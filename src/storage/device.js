// Những thứ thuộc về máy, không thuộc dự án: hiệu ứng yêu thích, template tự lưu, bản nháp, kết quả thử mã hóa.
import { dbGet, dbPut } from './db.js';

const state = { favourites: new Set(), templates: [], drafts: [], encoder: {} };
const keep = (key, value) => dbPut('projects', key, value).then(() => true, () => false);

export async function loadDevice() {
  const read = (key) => dbGet('projects', key).catch(() => null);
  const [stars, templates, drafts, encoder] = await Promise.all(['favourites', 'templates', 'drafts', 'encoder'].map(read));
  state.favourites = new Set(stars ?? []);
  state.templates = templates ?? [];
  state.drafts = drafts ?? [];
  state.encoder = encoder ?? {};
}

export const favourites = () => state.favourites;
export function toggleFavourite(id) {
  if (!state.favourites.delete(id)) state.favourites.add(id);
  keep('favourites', [...state.favourites]);
}

// Mỗi bản ghi: { template, thumb }. Ảnh thu nhỏ chỉ ở trên máy, không nằm trong tệp .json chia sẻ.
export const myTemplates = () => state.templates;
export function saveTemplate(template, thumb = null) {
  state.templates = [{ template, thumb }, ...state.templates.filter((x) => x.template.id !== template.id)];
  return keep('templates', state.templates);
}
export function renameTemplate(id, name) {
  state.templates = state.templates.map((x) => (x.template.id === id ? { ...x, template: { ...x.template, name } } : x));
  return keep('templates', state.templates);
}
export function removeTemplate(id) {
  state.templates = state.templates.filter((x) => x.template.id !== id);
  return keep('templates', state.templates);
}

// Danh sách dự án đã lưu: bản nháp là ảnh chụp trọn dự án; `parked` là dự án tạm cất để nhường chỗ cho dự án khác.
// Không tự bỏ bản cũ, vì đó có thể là dự án duy nhất còn lại.
export const drafts = () => state.drafts;
export function saveDraft(project, { parked = false } = {}) {
  state.drafts = [{ id: `draft_${Date.now().toString(36)}`, savedAt: new Date().toISOString(), parked, project: structuredClone(project) }, ...state.drafts];
  return keep('drafts', state.drafts);
}
export function renameDraft(id, name) {
  state.drafts = state.drafts.map((d) => (d.id === id ? { ...d, project: { ...d.project, name } } : d));
  return keep('drafts', state.drafts);
}
export function removeDraft(id) {
  state.drafts = state.drafts.filter((d) => d.id !== id);
  return keep('drafts', state.drafts);
}

export const encoderResult = (key) => state.encoder[key] ?? null;
export function saveEncoderResult(key, value) {
  state.encoder[key] = value;
  return keep('encoder', state.encoder);
}

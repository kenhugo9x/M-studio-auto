// Tải, xóa gói hiệu ứng và báo khi dự án cần gói chưa có trên máy.
import { EFFECTS, packsUsed } from '../render/effect-spec.js';
import { PACKS } from '../render/pack-catalog.js';
import { packBytes, packInfo, packs, sizeText } from '../storage/packs.js';
import { ask } from './confirm.js';
import { $, el, toast } from './dom.js';
import { button } from './fields.js';

const names = (list) => list.map((p) => p.name).join(', ');
const total = (list) => sizeText(list.reduce((sum, p) => sum + packBytes(p), 0));

// Trả về true khi mọi gói đã nằm trên máy.
export async function download(ids) {
  try {
    const saved = await Promise.all(ids.map((id) => packs.install(id)));
    toast(saved.every(Boolean) ? `Đã tải gói ${names(ids.map(packInfo))}. Từ giờ dùng được cả khi mất mạng.` : 'Đã tải xong nhưng máy không cho lưu, lần mở app sau sẽ phải tải lại.', !saved.every(Boolean));
    return true;
  } catch (error) {
    toast(`Chưa tải được gói hiệu ứng. ${error.message}`, true);
    return false;
  }
}

// Hỏi trước khi xuất một dự án còn thiếu gói. Trả về true khi đã đủ để xuất.
export async function ensurePacks(project) {
  const missing = packs.missing(project);
  if (!missing.length) return true;
  const yes = await ask({
    title: 'Cần tải gói hiệu ứng trước khi xuất', text: `Dự án dùng gói ${names(missing)}, máy này chưa có. Dung lượng ${total(missing)}. Xuất khi thiếu gói thì video sẽ mất hiệu ứng hoặc không tách được người.`,
    choices: [['get', 'Tải rồi xuất', 'primary'], [null, 'Hủy']],
  });
  return yes === 'get' && download(missing.map((p) => p.id));
}

// Dải nhắc trên Preview, chỉ hiện khi dự án đang mở thiếu gói.
export function packNotice(store) {
  const box = $('pack-note');
  const draw = () => {
    const missing = packs.missing(store.project);
    box.hidden = !missing.length;
    if (!missing.length) return;
    const busy = missing.map((p) => packs.loading.get(p.id)).filter((v) => v !== undefined);
    box.replaceChildren(
      el('span', { textContent: `Chưa hiện đủ hiệu ứng: thiếu gói ${names(missing)}` }),
      busy.length
        ? el('b', { textContent: `${Math.round((busy.reduce((a, b) => a + b, 0) / missing.length) * 100)}%` })
        : button(`Tải ${total(missing)}`, () => download(missing.map((p) => p.id)), { id: 'pack-get' }));
  };
  store.addEventListener('change', ({ detail }) => { if (detail === 'project') draw(); });
  for (const type of ['progress', 'change']) packs.addEventListener(type, draw);
  draw();
}

async function removePack(store, info) {
  const used = packs.has(info.id) && packsUsed(store.project).has(info.id);
  if (used) {
    const yes = await ask({ title: `Xóa gói ${info.name}?`, text: 'Dự án đang mở có dùng gói này. Hiệu ứng và phần tách người vẫn còn trong dự án nhưng chỉ hiện lại khi bạn tải gói.', choices: [['yes', 'Xóa gói', 'danger'], [null, 'Hủy']] });
    if (!yes) return;
  }
  await packs.remove(info.id).then(() => toast(`Đã xóa gói ${info.name} khỏi máy.`), () => toast('Máy không cho xóa gói này.', true));
}

export function packList(store) {
  const have = PACKS.filter((p) => packs.has(p.id));
  return [
    el('p', { textContent: have.length ? `Đang chiếm ${total(have)} trên máy. Cập nhật app không làm mất gói đã tải.` : 'Chưa tải gói nào. Chỉ tải gói bạn dùng, tải một lần rồi dùng được khi mất mạng.' }),
    el('ul', { className: 'packs' }, PACKS.map((info) => {
      const at = packs.loading.get(info.id);
      const action = at !== undefined ? el('b', { textContent: `${Math.round(at * 100)}%` })
        : packs.stale(info.id) ? button('Cập nhật', () => download([info.id]))
          : packs.has(info.id) ? button('Xóa', () => removePack(store, info), { id: `pack-drop-${info.id}`, className: 'danger' })
            : button('Tải về', () => download([info.id]), { id: `pack-get-${info.id}`, className: 'primary' });
      return el('li', {},
        el('div', {}, el('b', { textContent: `${info.name} · ${sizeText(packBytes(info))}` }), el('small', { textContent: info.effects.map((e) => EFFECTS[e].name).join(', ') })),
        action, at !== undefined && el('progress', { max: 1, value: at }));
    })),
  ];
}

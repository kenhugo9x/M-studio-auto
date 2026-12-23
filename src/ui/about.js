import { lockOwner, owner, setOwnerNoWatermark, unlockOwner } from '../app/owner.js';
import { VERSION } from '../app/version.js';
import { el, toast } from './dom.js';
import { updateSection } from './update-bar.js';

const HOLD_MS = 1500;

export const credits = () => el('p', { className: 'credits' }, 'Developed by Nguyễn Mùa', el('br'), 'AI-Assisted Development');

// Nhấn giữ một lúc mới chạy; chạm thường không bị ảnh hưởng.
export function onHold(node, run) {
  let timer = null;
  let from = null;
  const stop = () => clearTimeout(timer);
  node.classList.add('hold');
  node.draggable = false;
  node.addEventListener('contextmenu', (e) => e.preventDefault());
  node.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    from = [e.clientX, e.clientY];
    stop();
    timer = setTimeout(run, HOLD_MS);
  });
  node.addEventListener('pointermove', (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 20) stop(); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(type, stop);
  return node;
}

export function openAbout(store, onOwnerChange, { ownerForm = false } = {}) {
  let asked = ownerForm;
  const update = updateSection(store);
  const body = el('div');
  const dialog = el('dialog', { id: 'about', ariaLabel: 'Giới thiệu M-Studio Auto' },
    onHold(el('img', { src: 'assets/icons/emblem.webp', width: 795, height: 585, alt: '' }), () => { if (!owner.unlocked) { asked = true; refresh(); body.querySelector('input')?.focus(); } }),
    el('p', { className: 'wordmark' }, el('span', { className: 'silver', textContent: 'M-STUDIO' }), ' ', el('span', { className: 'gold', textContent: 'AUTO' })),
    el('p', { className: 'muted', textContent: `Phiên bản ${VERSION}` }),
    update.node, credits(), el('p', { className: 'muted', textContent: 'Bộ nhận ra người trong gói Cơ thể dùng mô hình Selfie Segmenter của Google MediaPipe, giấy phép Apache 2.0.' }), body,
    el('button', { type: 'button', className: 'primary', textContent: 'Đóng', onclick: () => dialog.close() }));

  const refresh = () => {
    body.replaceChildren(owner.unlocked ? unlockedView() : lockedView());
    onOwnerChange();
  };

  // Máy chưa mở khóa thì không có gì ở đây, trừ khi được gọi ra.
  const lockedView = () => {
    if (!asked) return '';
    const input = el('input', { id: 'owner-key', type: 'password', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, required: true });
    const eye = el('button', {
      type: 'button', id: 'owner-show', textContent: 'Hiện',
      onclick: () => {
        const hidden = input.type === 'password';
        input.type = hidden ? 'text' : 'password';
        eye.textContent = hidden ? 'Ẩn' : 'Hiện';
      },
    });
    const go = el('button', { type: 'submit', id: 'owner-unlock', className: 'primary wide', textContent: 'Mở khóa' });
    const submit = async (e) => {
      e.preventDefault();
      go.disabled = true;
      const right = await unlockOwner(input.value);
      go.disabled = false;
      if (right) {
        toast('Đã mở khóa. Video xuất trên máy này không có watermark.');
        refresh();
      } else {
        toast('Khóa không đúng.', true);
        input.select();
      }
    };
    return el('form', { id: 'owner-form', onsubmit: submit },
      el('label', {}, 'Khóa cá nhân', el('span', { className: 'key-field' }, input, eye)), go);
  };

  const unlockedView = () => {
    const box = el('input', {
      id: 'owner-no-watermark', type: 'checkbox', checked: owner.ownerNoWatermark,
      onchange: async () => { await setOwnerNoWatermark(box.checked); onOwnerChange(); },
    });
    return el('div', {},
      el('label', { className: 'check' }, box, 'Xuất không watermark'),
      el('button', { type: 'button', textContent: 'Khóa lại trên máy này', id: 'owner-lock', onclick: async () => { await lockOwner(); asked = false; toast('Đã khóa. Video xuất ra lại có watermark.'); refresh(); } }));
  };

  body.append(owner.unlocked ? unlockedView() : lockedView());
  dialog.addEventListener('close', () => { update.stop(); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
  if (asked) body.querySelector('#owner-key')?.focus();
}

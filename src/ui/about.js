import { lockOwner, owner, setOwnerNoWatermark, unlockOwner } from '../app/owner.js';
import { VERSION } from '../app/version.js';
import { el, toast } from './dom.js';
import { updateSection } from './update-bar.js';

export const credits = () => el('p', { className: 'credits' }, 'Developed by Nguyễn Mùa', el('br'), 'AI-Assisted Development');

export function openAbout(store, onOwnerChange) {
  const update = updateSection(store);
  const body = el('div');
  const dialog = el('dialog', { id: 'about', ariaLabel: 'Giới thiệu M-Studio Auto' },
    el('img', { src: 'assets/icons/emblem.webp', width: 795, height: 585, alt: '' }),
    el('p', { className: 'wordmark' }, el('span', { className: 'silver', textContent: 'M-STUDIO' }), ' ', el('span', { className: 'gold', textContent: 'AUTO' })),
    el('p', { className: 'muted', textContent: `Phiên bản ${VERSION}` }),
    update.node, credits(), el('p', { className: 'muted', textContent: 'Bộ nhận ra người trong gói Cơ thể dùng mô hình Selfie Segmenter của Google MediaPipe, giấy phép Apache 2.0.' }), body,
    el('button', { type: 'button', className: 'primary', textContent: 'Đóng', onclick: () => dialog.close() }));

  const refresh = () => {
    body.replaceChildren(owner.unlocked ? unlockedView() : lockedView());
    onOwnerChange();
  };

  const lockedView = () => {
    const input = el('input', { id: 'owner-key', type: 'password', autocomplete: 'off', required: true });
    const submit = async (e) => {
      e.preventDefault();
      if (await unlockOwner(input.value)) {
        toast('Đã mở khóa. Video xuất trên máy này không có watermark.');
        refresh();
      } else {
        input.value = '';
        input.setCustomValidity('Khóa không đúng.');
        input.reportValidity();
        input.setCustomValidity('');
      }
    };
    return el('details', {}, el('summary', { textContent: 'Chủ sở hữu' }),
      el('form', { className: 'row', onsubmit: submit },
        el('label', {}, 'Khóa cá nhân', input), el('button', { type: 'submit', textContent: 'Mở khóa' })));
  };

  const unlockedView = () => {
    const box = el('input', {
      id: 'owner-no-watermark', type: 'checkbox', checked: owner.ownerNoWatermark,
      onchange: async () => { await setOwnerNoWatermark(box.checked); onOwnerChange(); },
    });
    return el('div', {},
      el('label', { className: 'check' }, box, 'Xuất không watermark'),
      el('button', { type: 'button', textContent: 'Khóa lại trên máy này', onclick: async () => { await lockOwner(); refresh(); } }));
  };

  body.append(owner.unlocked ? unlockedView() : lockedView());
  dialog.addEventListener('close', () => { update.stop(); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}

// Thẻ có ảnh minh họa dùng chung cho hiệu ứng, bộ lọc và chuyển cảnh.
import { el, icon } from './dom.js';

export function card({ id, name, fresh, thumb, on, link, get, progress, onPick, onStar, starred }) {
  const state = progress !== undefined ? null : link ? 'right' : get ? 'download' : on ? 'check' : 'plus';
  const main = el('button', { type: 'button', className: `card-main${get ? ' get' : ''}`, ariaLabel: get ? `${name}, cần tải gói` : name, onclick: onPick },
    el('span', { className: 'frame' },
      el('img', { src: `assets/thumbs/${thumb}.webp`, width: 216, height: 216, alt: '', loading: 'lazy', draggable: false }),
      fresh && el('em', { className: 'badge', textContent: 'Mới' }),
      el('i', { className: `card-state${progress !== undefined ? ' busy' : ''}`, style: { '--done': progress ?? 0 } }, state && icon(state))),
    el('span', { textContent: name }));
  if (!link) main.setAttribute('aria-pressed', Boolean(on));
  if (!onStar) return el('div', { className: 'card', id: `card-${id}` }, main);
  const star = el('button', { type: 'button', className: 'star', ariaLabel: starred ? `Bỏ ${name} khỏi Yêu thích` : `Thêm ${name} vào Yêu thích`, onclick: onStar }, icon('star'));
  star.setAttribute('aria-pressed', starred);
  return el('div', { className: 'card', id: `card-${id}` }, main, star);
}

export function noneCard(on, onPick, name = 'Không có') {
  const node = el('button', { type: 'button', className: 'card-main', onclick: onPick }, el('span', { className: 'frame nothing' }, icon('none')), el('span', { textContent: name }));
  node.setAttribute('aria-pressed', on);
  return el('div', { className: 'card', id: 'card-none' }, node);
}

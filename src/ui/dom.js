// Tạo phần tử DOM; chữ luôn đi qua textContent nên tên tệp lạ không chèn được HTML.
export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'style') Object.assign(node.style, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const ICONS = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  play: 'M8 5v14l11-7z',
  pause: 'M8 5v14M16 5v14',
  edit: 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
  vfx: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  audio: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4',
  export: 'M12 15V3M7 8l5-5 5 5M4 15v5h16v-5',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

export function formatTime(sec) {
  const tenths = Math.floor(sec * 10 + 1e-6);
  const minutes = Math.floor(tenths / 600);
  const rest = tenths % 600;
  return `${minutes}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}

export const formatLength = (sec) => `${Number(sec.toFixed(2)).toLocaleString('vi-VN')}s`;
export const formatOffset = (sec) => `${sec > 0 ? '+' : '−'}${formatLength(Math.abs(sec))}`;

let timer;
export function toast(message, bad = false) {
  const box = $('toast');
  box.textContent = message;
  box.className = bad ? 'show bad' : 'show';
  clearTimeout(timer);
  timer = setTimeout(() => { box.className = ''; }, bad ? 6000 : 4200);
}

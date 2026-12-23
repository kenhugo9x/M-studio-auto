// Tạo phần tử DOM; chữ luôn đi qua textContent nên tên tệp lạ không chèn được HTML.
export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'style') {
      for (const [name, v] of Object.entries(value)) {
        if (name.startsWith('--')) node.style.setProperty(name, v);
        else node.style[name] = v;
      }
    }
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
  plus: 'M5 12h14M12 5v14',
  zoomIn: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M20 20l-4.8-4.8M7.8 10.5h5.4M10.5 7.8v5.4',
  zoomOut: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M20 20l-4.8-4.8M7.8 10.5h5.4',
  close: 'M6 6l12 12M18 6 6 18',
  layer: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  split: 'M12 3v18M8 7H3v10h5M16 7h5v10h-5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  freeze: 'M12 2v20M4 7l16 10M20 7 4 17',
  speed: 'M4 17a8 8 0 1 1 16 0M12 17l4-6',
  crop: 'M7 2v15h15M2 7h15v15',
  ratio: 'M4 5h16v14H4zM8 12V9h3M16 12v3h-3',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  cut: 'M3 5h7v14H3zM14 5h7v14h-7M10 12h4',
  volume: 'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11',
  detach: 'M9 17V5l10-2v11M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M19 14a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  swap: 'M7 4 3 8l4 4M3 8h15M17 12l4 4-4 4M21 16H6',
  bar: 'M12 6v12',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  unfull: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M20 20l-4.8-4.8',
  none: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M5.600 5.600l12.800 12.800',
  square: 'M5 5h14v14H5z',
  wide: 'M3 7h18v10H3z',
  home: 'M4 11l8-7 8 7M6 10v10h12V10',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21c0-5 4-7 8-7s8 2 8 7',
  picks: 'M4 6h10M4 12h6M4 18h6M13 16l3 3 5-6',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  length: 'M3 6v12M21 6v12M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3',
  info: 'M12 11v6M12 7.5v.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  color: 'M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500S14 16 16 16h2a3 3 0 0 0 3-3c0-5.500-4-10-9-10M7.500 11h.01M11 7.500h.01M16 9h.01',
  key: 'M12 4l8 8-8 8-8-8z',
  mask: 'M4 4h16v16H4zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  chroma: 'M8 21h8M12 17v4M4 4h16v13H4zM9 13c0-4 6-4 6 0M12 9.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3',
  lut: 'M4 20V4h16M4 20c8 0 8-14 16-14',
  blend: 'M15 9.500a5.500 5.500 0 1 1-11 0 5.500 5.500 0 0 1 11 0M20 14.500a5.500 5.500 0 1 1-11 0 5.500 5.500 0 0 1 11 0',
  beat: 'M3 12h4l2-6 4 12 3-9 1.500 3H21',
  style: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  check: 'M4 12.5l5 5L20 6.500',
  star: 'M12 3l2.7 5.8 6.300.8-4.600 4.300 1.200 6.300L12 17l-5.600 3.200 1.200-6.300L3 9.600l6.300-.8z',
  lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
  unlock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 7.500-2',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5',
  fit: 'M3 5v14M21 5v14M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3',
  flag: 'M6 21V4M6 4h12l-3 4 3 4H6',
  compare: 'M12 3v18M4 6h5v12H4zM15 6h5v12h-5z',
  down: 'M4 5h16M12 9v11M7 15l5 5 5-5',
  upTrack: 'M4 19h16M12 15V4M7 9l5-5 5 5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  tune: 'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  folder: 'M3 6h6l2 2h10v11H3z',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  rebuild: 'M20 11a8 8 0 1 0-2.300 6M20 5v6h-6',
  list: 'M4 6h16M4 12h16M4 18h16',
  replace: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  reverse: 'M11 7l-7 5 7 5zM20 7l-7 5 7 5z',
  caption: 'M3 5h18v14H3zM7 11h4M13 11h4M7 15h7',
  sticker: 'M20 13a8 8 0 1 1-9-9v5a4 4 0 0 0 4 4zM11 4l9 9M8 13.500h.01M12 16.500h.01',
  brush: 'M20 4 10 14M10 14c-3 0-4 2-4 4 0 1-1 2-3 2 3 1.500 9 1 9-3a3 3 0 0 0-2-3z',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3M5 11a7 7 0 0 0 14 0M12 18v3',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  motion: 'M3 8h9M3 12h6M3 16h9M14 6l6 6-6 6z',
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

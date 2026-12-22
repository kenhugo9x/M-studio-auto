// Ảnh nhỏ cho timeline. Chụp lần lượt bằng một thẻ video duy nhất.
import { mediaUrl } from '../storage/files.js';

const HEIGHT = 56;
const cache = new Map();
let queue = Promise.resolve();

export function thumbnail(media, atSec) {
  const key = `${media.id}@${media.kind === 'image' ? 0 : atSec.toFixed(1)}`;
  if (!cache.has(key)) {
    const job = queue.then(() => capture(media, atSec)).catch(() => null);
    queue = job;
    cache.set(key, job);
  }
  return cache.get(key);
}

async function capture(media, atSec) {
  const url = await mediaUrl(media);
  if (!url) return null;
  const node = media.kind === 'image' ? new Image() : document.createElement('video');
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 8000);
    const done = () => { clearTimeout(timer); resolve(); };
    node.onerror = () => { clearTimeout(timer); reject(new Error('decode')); };
    if (media.kind === 'image') node.onload = done;
    else {
      node.muted = true;
      node.preload = 'auto';
      node.onloadeddata = () => { node.onseeked = done; node.currentTime = Math.max(0.01, atSec); };
    }
    node.src = url;
  });
  const width = Math.max(1, Math.round((HEIGHT * media.width) / media.height));
  const canvas = Object.assign(document.createElement('canvas'), { width, height: HEIGHT });
  canvas.getContext('2d').drawImage(node, 0, 0, width, HEIGHT);
  node.onerror = null;
  node.removeAttribute('src');
  return canvas.toDataURL('image/jpeg', 0.7);
}

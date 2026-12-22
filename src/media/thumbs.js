// Ảnh nhỏ cho timeline. Chụp lần lượt bằng một thẻ video duy nhất.
import { Clip } from '../preview/clip.js';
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
    // Lần này không chụp được thì lần vẽ sau thử lại.
    job.then((image) => { if (!image) cache.delete(key); });
  }
  return cache.get(key);
}

async function capture(media, atSec) {
  const url = await mediaUrl(media);
  if (!url) return null;
  const node = media.kind === 'image' ? await loadImage(url) : await grab(media, url, Math.max(0.01, atSec));
  const width = Math.max(1, Math.round((HEIGHT * media.width) / media.height));
  const canvas = Object.assign(document.createElement('canvas'), { width, height: HEIGHT });
  canvas.getContext('2d').drawImage(node, 0, 0, width, HEIGHT);
  return canvas.toDataURL('image/jpeg', 0.7);
}

function loadImage(url) {
  const node = new Image();
  node.src = url;
  return node.decode().then(() => node);
}

function grab(media, url, atSec) {
  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(timer);
      clip.drop();
      settle(value);
    };
    const fail = () => finish(reject, new Error('decode'));
    const clip = new Clip(media.id, HEIGHT * 2, () => {
      if (clip.done) finish(resolve, clip.still);
      else if (clip.stuck) fail();
    }, fail);
    const timer = setTimeout(fail, 12000);
    clip.load(url);
    clip.hold(atSec);
  });
}

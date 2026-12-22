import { Cancelled, runExport } from '../export/engine.js';
import { ExportError } from '../export/sources.js';

let cancelled = false;

// Worker không thấy phông của trang, nên nạp lại từ cùng một tệp CSS.
async function loadFonts() {
  const url = new URL('../../styles/tokens.css', import.meta.url);
  const css = await (await fetch(url)).text();
  await Promise.all([...css.matchAll(/@font-face\s*{([^}]+)}/g)].map(async ([, body]) => {
    const read = (name) => new RegExp(`${name}:\\s*([^;]+);`).exec(body)?.[1].trim();
    const source = /url\(([^)]+)\)/.exec(body)[1];
    const face = new FontFace(read('font-family').replaceAll('"', ''), `url(${new URL(source, url)})`, {
      weight: read('font-weight') ?? 'normal', style: read('font-style') ?? 'normal', unicodeRange: read('unicode-range') ?? 'U+0-10FFFF',
    });
    self.fonts.add(await face.load());
  }));
}

const explain = (error) => {
  if (error instanceof ExportError) return error.message;
  if (error.name === 'QuotaExceededError') return 'Máy hết chỗ trống. Xóa bớt tệp rồi bấm Xuất lại, các đoạn đã xong được giữ nguyên.';
  return `Xuất không thành công: ${error.message}`;
};

self.onmessage = async ({ data }) => {
  if (data.type === 'cancel') {
    cancelled = true;
    return;
  }
  try {
    await loadFonts();
    let last = 0;
    const result = await runExport({
      ...data.job,
      isCancelled: () => cancelled,
      onUnit: (hash) => self.postMessage({ type: 'unit', hash }),
      onProgress: (phase, done, total) => {
        const now = performance.now();
        if (now - last < 150 && done < total) return;
        last = now;
        self.postMessage({ type: 'progress', phase, done, total });
      },
    });
    self.postMessage({ type: 'done', result });
  } catch (error) {
    if (!(error instanceof Cancelled) && !cancelled) console.error(error);
    self.postMessage(error instanceof Cancelled || cancelled ? { type: 'cancelled' } : { type: 'failed', message: explain(error) });
  }
};

import { buildReversed, Stopped } from '../export/reverse.js';
import { ExportError } from '../export/sources.js';

let cancelled = false;

const explain = (error) => {
  if (error instanceof ExportError) return error.message;
  if (error.name === 'QuotaExceededError') return 'Máy hết chỗ trống nên chưa đảo chiều được.';
  return `Không đảo chiều được: ${error.message}`;
};

self.onmessage = async ({ data }) => {
  if (data.type === 'cancel') {
    cancelled = true;
    return;
  }
  let shown = 0;
  try {
    const result = await buildReversed({
      ...data.job,
      isCancelled: () => cancelled,
      onProgress: (part) => {
        if (part - shown < 0.01 && part < 1) return;
        shown = part;
        self.postMessage({ type: 'progress', part });
      },
    });
    self.postMessage({ type: 'done', result });
  } catch (error) {
    self.postMessage(error instanceof Stopped ? { type: 'cancelled' } : { type: 'failed', message: explain(error) });
  }
};

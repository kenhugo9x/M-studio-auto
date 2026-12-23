import { ExportError } from '../export/sources.js';
import { measure, Stopped } from '../export/steady.js';

let cancelled = false;

self.onmessage = async ({ data }) => {
  if (data.type === 'cancel') {
    cancelled = true;
    return;
  }
  let shown = 0;
  try {
    const track = await measure({
      ...data.job,
      isCancelled: () => cancelled,
      onProgress: (part) => {
        if (part - shown < 0.01) return;
        shown = part;
        self.postMessage({ type: 'progress', part });
      },
    });
    self.postMessage({ type: 'done', track });
  } catch (error) {
    self.postMessage(error instanceof Stopped ? { type: 'cancelled' } : { type: 'failed', message: error instanceof ExportError ? error.message : `Không phân tích được video: ${error.message}` });
  }
};

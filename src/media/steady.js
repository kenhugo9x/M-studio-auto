// Phân tích rung và nháy sáng trong worker, lưu kết quả thành một tệp nhỏ cạnh tệp gốc.
import { newId } from '../core/timeline/edit.js';
import { round } from '../core/timeline/time.js';
import { mediaBlob, saveFile } from '../storage/files.js';

// Dư mỗi đầu để còn nới đoạn mà không phải phân tích lại.
const SPARE_SEC = 2;

export const steadyCovers = (media, { startSec, endSec }) =>
  Boolean(media.steady) && media.steady.startSec <= startSec + 0.05 && media.steady.endSec >= Math.min(endSec, media.durationSec) - 0.05;

export const steadyFile = (steady) => ({ id: steady.id, path: `media/${steady.id}`, mimeType: 'application/json' });

export async function readSteady(steady) {
  const blob = await mediaBlob(steadyFile(steady));
  return blob ? JSON.parse(await blob.text()) : null;
}

export function analyseSteady(media, range, onProgress) {
  let worker = null;
  let cancelled = false;
  const run = async () => {
    const blob = await mediaBlob(media);
    if (!blob) throw new Error(`Không tìm thấy tệp "${media.name}" trên máy này.`);
    if (cancelled) return null;
    // Đã phân tích một khoảng khác của tệp này thì lần này gộp cả khoảng đó.
    const old = media.steady ?? range;
    const startSec = round(Math.max(0, Math.min(old.startSec, range.startSec - SPARE_SEC)));
    const endSec = round(Math.min(media.durationSec, Math.max(old.endSec, range.endSec + SPARE_SEC)));
    const track = await new Promise((resolve, reject) => {
      worker = new Worker(new URL('../workers/steady.worker.js', import.meta.url), { type: 'module' });
      worker.onerror = (e) => reject(new Error(`Bộ phân tích không chạy được: ${e.message ?? 'không rõ lý do'}`));
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') onProgress(data.part);
        else if (data.type === 'failed') reject(new Error(data.message));
        else resolve(data.track ?? null);
      };
      worker.postMessage({ type: 'start', job: { blob, name: media.name, startSec, endSec } });
    }).finally(() => worker?.terminate());
    if (!track) return null;
    const id = newId('steady');
    await saveFile(id, new File([JSON.stringify(track)], id, { type: 'application/json' }));
    return { id, startSec, endSec };
  };
  return {
    done: run(),
    cancel() {
      cancelled = true;
      worker?.postMessage({ type: 'cancel' });
    },
  };
}

// Tạo tệp đảo chiều trong worker rồi trả về mục media cho dự án.
import { coversRange } from '../core/timeline/swap-media.js';
import { newId } from '../core/timeline/edit.js';
import { round } from '../core/timeline/time.js';
import { mediaBlob, saveFile } from '../storage/files.js';

// Dư ra mỗi đầu một giây để sau này còn nới được đoạn.
const SPARE_SEC = 1;
// Tệp đã dựng trong phiên này, để bật tắt đảo chiều hay hoàn tác không phải dựng lại.
const made = [];

// `range`: { media, startSec, endSec } theo playedRange.
export const findReversed = (range) => made.find((media) => coversRange(media, range)) ?? null;

export function makeReversed(range, onProgress) {
  const { media } = range;
  let worker = null;
  let cancelled = false;
  const id = newId('media');
  const run = async () => {
    if (!('VideoEncoder' in globalThis)) throw new Error('Trình duyệt này không có WebCodecs. Mở app bằng Chrome hoặc Edge bản mới.');
    const blob = await mediaBlob(media);
    if (!blob) throw new Error(`Không tìm thấy tệp "${media.name}" trên máy này.`);
    if (cancelled) return null;
    const result = await new Promise((resolve, reject) => {
      worker = new Worker(new URL('../workers/reverse.worker.js', import.meta.url), { type: 'module' });
      worker.onerror = (e) => reject(new Error(`Bộ đảo chiều không chạy được: ${e.message ?? 'không rõ lý do'}`));
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') onProgress(data.part);
        else if (data.type === 'failed') reject(new Error(data.message));
        else resolve(data.result ?? null);
      };
      worker.postMessage({
        type: 'start',
        job: { blob, name: media.name, id, startSec: Math.max(0, range.startSec - SPARE_SEC), endSec: Math.min(media.durationSec, range.endSec + SPARE_SEC) },
      });
    }).finally(() => worker?.terminate());
    if (!result) return null;
    if (result.blob) await saveFile(id, new File([result.blob], id, { type: 'video/mp4' }));
    const entry = {
      id, kind: 'video', name: `${media.name} (đảo chiều)`, mimeType: 'video/mp4', path: `media/${id}`, sizeBytes: result.sizeBytes, sha256: null,
      durationSec: round(result.durationSec), width: result.width, height: result.height, hasAudio: false, proxy: { status: 'none', path: null, height: null },
      reversedFrom: { mediaId: media.id, startSec: round(result.startSec), endSec: round(result.endSec) },
    };
    made.push(entry);
    return entry;
  };
  return {
    done: run(),
    cancel() {
      cancelled = true;
      worker?.postMessage({ type: 'cancel' });
    },
  };
}

// Lần xuất đang chạy. Sống độc lập với giao diện để đổi tab không làm gián đoạn.
import { addRendered, setRendered } from '../core/cache/hash.js';
import { parseCube } from '../core/lut/cube.js';
import { buildRecipe, recipeOf } from '../core/lut/recipes.js';
import { packsUsed } from '../render/effect-spec.js';
import { packs } from '../storage/packs.js';
import { mediaBlob } from '../storage/files.js';
import { outputBytes, outputOf } from '../core/export/output.js';
import { coverJpeg } from '../media/pictures.js';
import { faceFiles } from '../media/face-files.js';
import { readSteady } from '../media/steady.js';
import { videoConfigs } from './encoder-check.js';
import { listChunks } from './chunks.js';

const SPARE_BYTES = 50e6;

const usedMedia = (p) => new Set([
  ...p.segments.map((s) => s.source.mediaId), ...p.overlays.map((o) => o.mediaId), ...p.audioClips.map((c) => c.mediaId),
]);

const fileNameOf = (name) => `${name.normalize('NFC').replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').trim().slice(0, 80) || 'M-Studio Auto'}.mp4`;

class ExportJob extends EventTarget {
  constructor() {
    super();
    this.state = 'idle';
    this.result = null;
    this.message = '';
    this.progress = null;
  }

  get busy() { return this.state === 'running'; }

  // Tiến độ chung từ 0 đến 1: dựng hình chiếm gần hết, ghép tiếng và đóng gói là phần cuối.
  get part() {
    if (this.state === 'done') return 1;
    if (!this.busy || !this.progress) return 0;
    const { phase, done, total } = this.progress;
    const inside = Math.min(1, done / total);
    return { prepare: 0, video: 0.95 * inside, mux: 0.95 + 0.05 * inside }[phase];
  }

  update(values) {
    Object.assign(this, values);
    this.dispatchEvent(new Event('change'));
  }

  // `mark` là ảnh watermark, hoặc null khi chủ sở hữu đã tắt.
  // `others`: dự án của luồng còn lại, để không dọn mất phần đã render của nó.
  // `fileName`: tên người dùng đặt trên màn hình Export; bỏ trống thì lấy tên dự án.
  async start(project, mark, others = [], fileName = '') {
    if (this.busy) return;
    this.dropResult();
    this.stopped = false;
    this.update({ state: 'running', message: '', progress: { phase: 'prepare', done: 0, total: 1 }, began: performance.now() });
    try {
      if (!project.segments.length) throw new Error('Dự án đang trống. Hãy thêm video hoặc ảnh trước.');
      const job = await this.collect(structuredClone(project), mark, fileName || project.name);
      job.keep = others.flatMap((p) => [...p.segments, ...p.transitions].map((x) => x.cache.renderHash)).filter(Boolean);
      if (this.stopped) throw new Error('stopped');
      await this.keepAwake();
      await this.run(job);
    } catch (error) {
      this.update(this.stopped ? { state: 'cancelled' } : { state: 'failed', message: error.message });
    }
    this.worker?.terminate();
    this.worker = null;
    this.lock?.release().catch(() => {});
    this.lock = null;
    setRendered(await listChunks());
    this.dispatchEvent(new Event('settled'));
  }

  async collect(project, mark, fileName) {
    if (!('VideoEncoder' in globalThis)) throw new Error('Trình duyệt này không có WebCodecs. Mở app bằng Chrome hoặc Edge bản mới.');
    const output = outputOf(project);
    const configs = await videoConfigs(output);
    if (!configs.length) throw new Error(`Máy này không mã hóa được H.264 ở ${output.width}×${output.height}, ${output.fps}fps. Hãy chọn mức thấp hơn.`);
    const seconds = project.segments.at(-1).timeRange.endSec;
    // Các phần đã render và tệp MP4 cùng nằm trên máy trong lúc xuất.
    const need = 2 * outputBytes(project, seconds) + SPARE_BYTES;
    const room = await navigator.storage?.estimate?.().catch(() => null);
    if (room && room.quota - room.usage < need) {
      throw new Error(`Cần khoảng ${Math.ceil(need / 1e6)} MB trống để xuất, trình duyệt chỉ còn ${Math.floor((room.quota - room.usage) / 1e6)} MB.`);
    }
    const blobs = new Map();
    const used = usedMedia(project);
    for (const media of project.media) {
      if (!used.has(media.id)) continue;
      const blob = await mediaBlob(media);
      if (!blob) throw new Error(`Không tìm thấy tệp "${media.name}" trên máy này.`);
      blobs.set(media.id, blob);
    }
    const luts = [];
    for (const item of project.lut.items) {
      const recipe = recipeOf(item);
      if (recipe) {
        luts.push([item.id, buildRecipe(recipe)]);
        continue;
      }
      const blob = await mediaBlob(item);
      if (!blob) throw new Error(`Không tìm thấy LUT "${item.name}" trên máy này.`);
      luts.push([item.id, parseCube(await blob.text())]);
    }
    const steady = [];
    for (const media of project.media) {
      if (!media.steady || !used.has(media.id)) continue;
      const track = await readSteady(media.steady);
      if (track) steady.push([media.steady.id, track]);
    }
    const missing = packs.missing(project);
    if (missing.length) throw new Error(`Dự án cần gói hiệu ứng ${missing.map((x) => x.name).join(', ')} nhưng máy chưa tải.`);
    const extra = [...packsUsed(project)].map((id) => packs.ready.get(id));
    const cover = await coverJpeg(project);
    const face = project.reel ? await faceFiles() : null;
    return { project, cover, face, steady, blobs, luts, packs: extra, configs, mark: mark && (await createImageBitmap(mark)), fileName: fileNameOf(fileName) };
  }

  run(job) {
    return new Promise((resolve, reject) => {
      this.worker = new Worker(new URL('../workers/export.worker.js', import.meta.url), { type: 'module' });
      this.worker.onerror = (e) => reject(new Error(`Bộ xuất không chạy được: ${e.message ?? 'không rõ lý do'}`));
      this.worker.onmessage = ({ data }) => {
        if (data.type === 'progress') this.track(data);
        else if (data.type === 'unit') addRendered(data.hash);
        else if (data.type === 'failed') reject(new Error(data.message));
        else {
          if (data.type === 'cancelled') this.update({ state: 'cancelled' });
          else {
            const { blob, name } = data.result;
            const file = new File([blob], name, { type: 'video/mp4' });
            this.update({
              state: 'done',
              result: { ...data.result, file, url: URL.createObjectURL(file), sec: (performance.now() - this.began) / 1000 },
            });
          }
          resolve();
        }
      };
      this.worker.postMessage({ type: 'start', job });
    });
  }

  // Thời gian còn lại tính theo tốc độ của chính lần xuất này.
  track({ phase, done, total }) {
    if (this.progress.phase !== phase) this.phaseBegan = { at: performance.now(), done };
    const spent = performance.now() - this.phaseBegan.at;
    const made = done - this.phaseBegan.done;
    const leftSec = spent > 2000 && made > 0 ? ((total - done) * spent) / made / 1000 : null;
    this.update({ progress: { phase, done, total, leftSec } });
  }

  cancel() {
    if (!this.busy) return;
    this.stopped = true;
    this.worker?.postMessage({ type: 'cancel' });
  }

  // Màn hình tắt thì Android đóng băng app và việc xuất dừng lại.
  async keepAwake() {
    try {
      this.lock = await navigator.wakeLock.request('screen');
    } catch {
      this.lock = null;
    }
  }

  dropResult() {
    if (this.result) URL.revokeObjectURL(this.result.url);
    this.result = null;
  }
}

export const exportJob = new ExportJob();

// Khóa màn hình bị nhả mỗi khi app bị che; xin lại khi quay về.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && exportJob.busy) exportJob.keepAwake();
});

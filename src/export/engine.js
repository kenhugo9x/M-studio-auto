// Bộ xuất video: dựng từng khung hình, mã hóa H.264, trộn tiếng, rồi đóng gói thành một tệp MP4.
import {
  ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, canEncodeAudio, EncodedPacket, EncodedVideoPacketSource, Input,
  Mp4OutputFormat, Output, StreamTarget,
} from '../../vendor/mediabunny/mediabunny.min.js';
import { mixBlock, planVoices } from '../core/audio/mix.js';
import { setWatermarkOn } from '../core/cache/hash.js';
import { forExport, outputOf } from '../core/export/output.js';
import { frameCount, planUnits } from '../core/export/plan.js';
import { duration, fromFrame, mediaOf, totalDuration } from '../core/timeline/time.js';
import { Compositor, layerSourceTime, needsTreat, sceneAt, sourceTime } from '../render/compositor.js';
import { lookAt } from '../render/look.js';
import { Effects } from '../render/webgl/effects.js';
import { ChunkStore } from './chunks.js';
import { ExportError, FrameReader, MediaFiles, PcmReader } from './sources.js';

const QUEUE = 4;
const STALL_MS = 30000;
const OUTPUT_DIR = 'exports';

export class Cancelled extends Error {}

// job: { project, blobs, luts, mark, configs, isCancelled, onProgress, onUnit }
export async function runExport(job) {
  setWatermarkOn(Boolean(job.mark));
  // Từ đây mọi phép tính khung hình theo lưới của tệp xuất.
  job.project = forExport(job.project);
  const { project: p } = job;
  const units = planUnits(p);
  const chunks = await ChunkStore.open();
  const files = new MediaFiles(p, job.blobs);
  try {
    const { config, reused } = await encodeWithFallback(job, units, chunks, files);
    const file = await mux(job, units, chunks, files, config);
    await verify(file.blob, frameCount(p));
    await chunks.keepOnly(new Set([...units.map((u) => u.hash), ...(job.keep ?? [])]));
    return { ...file, codec: config.codec, width: config.width, height: config.height, fps: config.framerate, reused, total: units.length };
  } finally {
    files.close();
  }
}

// Chip mã hóa hỏng giữa chừng thì thử lại bằng cấu hình kế tiếp, giữ các phần đã xong nếu còn ghép được.
async function encodeWithFallback(job, units, chunks, files) {
  let failure = new ExportError('Máy này không mã hóa được H.264 ở kích thước của dự án.');
  for (const config of job.configs) {
    try {
      return { config, reused: await encodeUnits(job, units, chunks, files, config) };
    } catch (error) {
      if (!(error instanceof EncoderFailure)) throw error;
      failure = new ExportError(`Bộ mã hóa video báo lỗi: ${error.message}`);
    }
  }
  throw failure;
}

class EncoderFailure extends Error {}

// Dùng lại các phần đã có trên máy, render phần còn thiếu. Trả về số phần được dùng lại.
async function encodeUnits(job, units, chunks, files, config) {
  const key = JSON.stringify(config);
  const inspect = async () => {
    const found = [];
    for (const unit of units) {
      const chunk = await chunks.read(unit.hash);
      chunk?.close();
      const fits = chunk?.index.key === key && chunk.index.packets.length === unit.end - unit.start;
      found.push(fits ? chunk.index.decoder.description.join() : null);
    }
    return found;
  };
  let found = await inspect();
  const missing = units.filter((_, i) => !found[i]);
  if (missing.length) {
    await renderUnits(job, unique(missing), chunks, files, config, key);
    found = await inspect();
  }
  if (found.every((x) => x && x === found[0])) return units.length - missing.length;
  // Các phần ghép chung một tệp phải có cùng thông số giải mã. Lệch thì render lại từ đầu.
  await renderUnits(job, unique(units), chunks, files, config, key);
  found = await inspect();
  if (!found.every((x) => x && x === found[0])) throw new EncoderFailure('các phần không ghép được với nhau');
  return 0;
}

// Hai đoạn giống hệt nhau chỉ cần render một lần.
const unique = (units) => [...new Map(units.map((u) => [u.hash, u])).values()];

const toBytes = (data) => (ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data));

async function renderUnits(job, units, chunks, files, config, key) {
  const { project: p } = job;
  const { fps, width, height } = outputOf(p);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false });
  const effects = new Effects(() => {});
  for (const [id, table] of job.luts) effects.addLut(id, table);
  for (const pack of job.packs) await effects.addPack(pack);
  const pictures = new Map();
  const compositor = new Compositor((media, item) => pictures.get(item.id) ?? null, effects);
  const readers = new Map();
  const totalFrames = units.reduce((sum, u) => sum + u.end - u.start, 0);
  let made = 0;

  const open = [];
  let decoder = null;
  let failure = null;
  let wake = () => {};
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        const fresh = meta?.decoderConfig;
        if (fresh?.description) {
          decoder = {
            codec: fresh.codec, codedWidth: fresh.codedWidth, codedHeight: fresh.codedHeight,
            colorSpace: fresh.colorSpace?.toJSON?.() ?? fresh.colorSpace ?? null,
            description: [...toBytes(fresh.description)],
          };
        }
        const frame = Math.round((chunk.timestamp * fps) / 1e6);
        const target = open.find((o) => frame >= o.unit.start && frame < o.unit.end);
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        target.packets.push([frame - target.unit.start, chunk.type === 'key' ? 1 : 0, bytes.byteLength]);
        target.writer.append(bytes);
        if (target.packets.length === target.unit.end - target.unit.start) {
          target.writer.finish({ key, decoder, packets: target.packets });
          open.splice(open.indexOf(target), 1);
          job.onUnit(target.unit.hash);
        }
      } catch (error) {
        failure = error;
      }
      wake();
    },
    error: (error) => {
      failure = new EncoderFailure(error.message);
      wake();
    },
  });
  encoder.ondequeue = () => wake();
  // Chờ bộ mã hóa tiến thêm; lỗi hay treo đều phải thoát được.
  const settle = (work) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new EncoderFailure('không phản hồi')), STALL_MS);
    const finish = () => {
      clearTimeout(timer);
      if (failure) reject(failure);
      else resolve();
    };
    wake = () => { if (failure || !work) finish(); };
    work?.then(finish, (error) => { failure ??= new EncoderFailure(error.message); finish(); });
  });

  try {
    try {
      encoder.configure(config);
    } catch (error) {
      throw new EncoderFailure(error.message);
    }
    for (const unit of units) {
      open.push({ unit, packets: [], writer: await chunks.create(unit.hash) });
      for (let frame = unit.start; frame < unit.end; frame += 1) {
        if (job.isCancelled()) throw new Cancelled();
        const t = fromFrame(p, frame);
        await loadPictures(p, t, files, readers, pictures);
        compositor.draw(ctx, p, t, job.mark);
        checkEffects(p, t, effects);
        const picture = new VideoFrame(canvas, { timestamp: Math.round((frame * 1e6) / fps), duration: Math.round(1e6 / fps), alpha: 'discard' });
        try {
          encoder.encode(picture, { keyFrame: (frame - unit.start) % (p.export.keyEverySec * fps) === 0 });
        } catch (error) {
          throw failure ?? new EncoderFailure(error.message);
        } finally {
          picture.close();
        }
        while (encoder.encodeQueueSize > QUEUE && !failure) await settle(null);
        if (failure) throw failure;
        made += 1;
        job.onProgress('video', made, totalFrames);
      }
    }
    await settle(encoder.flush());
    if (open.length) throw new EncoderFailure('thiếu khung hình');
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    for (const { writer } of open) writer.abort();
    for (const reader of readers.values()) await reader.close();
    effects.dispose();
  }
}

// GPU bị thu hồi thì khung hình vẫn hiện nhưng mất hiệu ứng, nên phải dừng thay vì xuất nhầm.
function checkEffects(p, t, effects) {
  if (effects.ready) return;
  const { from, to } = sceneAt(p, t);
  if (![from, to].some((seg) => seg && (lookAt(p, seg, t) || needsTreat(seg.picture))) && !p.overlays.some((o) => needsTreat(o.picture))) return;
  throw new ExportError(effects.supported
    ? 'Điện thoại vừa thu hồi bộ xử lý đồ họa. Bấm Xuất lại, các đoạn đã xong được giữ nguyên.'
    : 'Máy này không có WebGL2 nên không xuất được hiệu ứng, chỉnh màu và tách nền.');
}

async function loadPictures(p, t, files, readers, pictures) {
  const scene = sceneAt(p, t);
  const visible = [scene.from, scene.to].filter(Boolean);
  const wanted = visible.map((seg) => [seg, seg.source.mediaId, sourceTime(p, seg, t - seg.timeRange.startSec)]);
  for (const layer of p.overlays) {
    const owner = visible.find((s) => s.id === layer.segmentId);
    if (layer.segmentId !== null && !owner) continue;
    const local = owner ? Math.max(0, Math.min(t - owner.timeRange.startSec, duration(owner) - 1e-4)) : t;
    if (local < layer.timeRange.startSec || local >= layer.timeRange.endSec) continue;
    wanted.push([layer, layer.mediaId, layerSourceTime(p, layer, local - layer.timeRange.startSec)]);
  }
  const ids = new Set(wanted.map(([item]) => item.id));
  for (const [id, reader] of readers) {
    if (ids.has(id)) continue;
    readers.delete(id);
    await reader.close();
  }
  pictures.clear();
  await Promise.all(wanted.map(async ([item, mediaId, at]) => {
    if (mediaOf(p, mediaId).kind === 'image') {
      pictures.set(item.id, await files.image(mediaId));
      return;
    }
    if (!readers.has(item.id)) readers.set(item.id, await FrameReader.open(files, mediaId));
    const sample = await readers.get(item.id).at(at);
    if (!sample) throw new ExportError(`Không lấy được hình từ "${mediaOf(p, mediaId).name}" ở giây ${at.toFixed(1)}.`);
    pictures.set(item.id, sample);
  }));
}

async function openOutput(name) {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(OUTPUT_DIR, { create: true });
    for await (const old of dir.keys()) await dir.removeEntry(old).catch(() => {});
    const handle = await dir.getFileHandle(name, { create: true });
    const access = await handle.createSyncAccessHandle();
    access.truncate(0);
    const writable = new WritableStream({
      write({ data, position }) {
        if (access.write(data, { at: position }) !== data.byteLength) throw new DOMException('Hết chỗ trống', 'QuotaExceededError');
      },
    });
    return {
      target: new StreamTarget(writable),
      async finish() {
        access.flush();
        access.close();
        return handle.getFile();
      },
      async abort() {
        access.close();
        await dir.removeEntry(name).catch(() => {});
      },
    };
  } catch {
    const target = new BufferTarget();
    return { target, finish: async () => new Blob([target.buffer], { type: 'video/mp4' }), abort: async () => {} };
  }
}

async function mux(job, units, chunks, files, config) {
  const { project: p } = job;
  const { fps, sampleRate } = p.settings;
  const frames = frameCount(p);
  const voices = [];
  for (const voice of planVoices(p)) {
    const reader = await PcmReader.open(files, voice.mediaId);
    if (reader) voices.push({ ...voice, reader });
  }
  const aac = await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate, bitrate: p.export.audioBitrate });
  const audioCodec = !voices.length ? null : aac ? 'aac' : 'opus';
  const file = await openOutput(job.fileName);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'reserve' }), target: file.target });
  const video = new EncodedVideoPacketSource('avc');
  output.addVideoTrack(video, { frameRate: fps, maximumPacketCount: frames });
  const total = Math.round(totalDuration(p) * sampleRate);
  let audio = null;
  if (audioCodec) {
    audio = new AudioSampleSource({ codec: audioCodec, bitrate: p.export.audioBitrate });
    // Khối ngắn nhất của Opus là 10 ms, của AAC là 1024 mẫu.
    output.addAudioTrack(audio, { maximumPacketCount: Math.ceil(total / 480) + 64 });
  }
  const stop = () => { if (job.isCancelled()) throw new Cancelled(); };
  let halted = null;
  const guard = (work) => work.catch((error) => { halted ??= error; throw error; });

  const addVideo = async () => {
    let sent = 0;
    for (const unit of units) {
      const chunk = await chunks.read(unit.hash);
      if (!chunk) throw new ExportError('Thiếu một phần đã render. Bấm Xuất lại.');
      try {
        const { decoder, packets } = chunk.index;
        const meta = {
          decoderConfig: { ...decoder, colorSpace: decoder.colorSpace ?? undefined, description: new Uint8Array(decoder.description) },
        };
        let at = 0;
        for (const [frame, isKey, size] of packets) {
          stop();
          if (halted) return;
          const packet = new EncodedPacket(chunk.data(at, size), isKey ? 'key' : 'delta', (unit.start + frame) / fps, 1 / fps);
          at += size;
          await video.add(packet, sent ? undefined : meta);
          sent += 1;
          if (sent % fps === 0) job.onProgress('mux', sent, frames);
        }
      } finally {
        chunk.close();
      }
    }
    video.close();
  };

  const addAudio = async () => {
    if (!audio) return;
    const rateOf = (voice) => voice.reader.rate;
    const read = (voice, from, count) => voice.reader.read(from, count);
    for (let from = 0; from < total; from += sampleRate) {
      stop();
      if (halted) return;
      const count = Math.min(sampleRate, total - from);
      const [left, right] = await mixBlock(voices, rateOf, read, sampleRate, from, count);
      const data = new Float32Array(count * 2);
      data.set(left);
      data.set(right, count);
      const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate, timestamp: from / sampleRate });
      await audio.add(sample);
      sample.close();
      for (const voice of voices) if (voice.end * sampleRate <= from) await voice.reader.close();
    }
    audio.close();
  };

  try {
    await output.start();
    // Nhánh kia có thể đang chờ nhánh vừa hỏng, nên phải hủy bộ ghi để giải phóng nó.
    const results = [guard(addVideo()), guard(addAudio())];
    try {
      await Promise.all(results);
    } catch (error) {
      await output.cancel();
      await Promise.race([Promise.allSettled(results), new Promise((resolve) => { setTimeout(resolve, 1000); })]);
      throw error;
    }
    await output.finalize();
    return { blob: await file.finish(), name: job.fileName, audioCodec };
  } catch (error) {
    await file.abort();
    throw error;
  } finally {
    for (const { reader } of voices) await reader.close();
  }
}

// Mở lại tệp vừa ghi để chắc chắn đủ khung hình trước khi báo thành công.
async function verify(blob, frames) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    const { packetCount } = await track.computePacketStats();
    if (packetCount !== frames) throw new ExportError(`Tệp xuất ra chỉ có ${packetCount}/${frames} khung hình.`);
  } finally {
    input.dispose();
  }
}

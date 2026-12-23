// Dựng bản đảo chiều của một khoảng video thành tệp MP4 mới trên máy.
// Trình duyệt không phát lùi được, còn tệp đã đảo thì Preview, bộ xuất và mọi công cụ khác dùng như một video thường.
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input, Mp4OutputFormat, Output, VideoSample, VideoSampleSink, VideoSampleSource } from '../../vendor/mediabunny/mediabunny.min.js';
import { levelFor } from '../core/export/output.js';
import { groupsBackwards } from '../core/export/reverse-plan.js';
import { openOutput } from './disk.js';
import { videoConfigs } from './encoder-check.js';
import { ExportError } from './sources.js';

const MAX_LONG = 1920;
const MAX_SHORT = 1080;
// Bộ nhớ dành cho các khung đã giải mã, bốn byte mỗi điểm ảnh.
const HELD_BYTES = 128e6;
const KEY_EVERY_SEC = 0.5;

export class Stopped extends Error {}

const even = (x) => Math.max(2, Math.round(x / 2) * 2);

// Thời điểm bắt đầu của mọi khung trong khoảng, và giây kết thúc khung cuối.
async function listFrames(track, startSec, endSec) {
  const sink = new EncodedPacketSink(track);
  const first = await sink.getKeyPacket(Math.max(0, startSec), { metadataOnly: true }) ?? await sink.getFirstPacket({ metadataOnly: true });
  const all = [];
  let past = 0;
  for await (const packet of sink.packets(first ?? undefined, undefined, { metadataOnly: true })) {
    all.push({ at: packet.timestamp, end: packet.timestamp + packet.duration, key: packet.type === 'key' });
    // Khung B nằm lệch thứ tự, nên đọc dư một chút sau mốc cuối rồi mới dừng.
    if (packet.timestamp >= endSec) past += 1;
    if (past > 16) break;
  }
  all.sort((a, b) => a.at - b.at);
  all.forEach((frame, i) => { if (all[i + 1]) frame.end = all[i + 1].at; });
  return all.filter((frame) => frame.end > startSec + 1e-4 && frame.at < endSec - 1e-4);
}

export async function buildReversed({ blob, name, id, startSec, endSec, isCancelled, onProgress }) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new ExportError(`Máy này không giải mã được hình của "${name}". Thử đổi tệp sang MP4 H.264.`);
    const frames = await listFrames(track, startSec, endSec);
    if (!frames.length) throw new ExportError(`Không đọc được khung hình nào của "${name}" trong đoạn này.`);
    const [w, h] = [track.displayWidth, track.displayHeight];
    const scale = Math.min(1, MAX_LONG / Math.max(w, h), MAX_SHORT / Math.min(w, h));
    const [width, height] = [even(w * scale), even(h * scale)];
    const [from, to] = [frames[0].at, frames.at(-1).end];
    const fps = Math.min(120, Math.max(1, Math.round(frames.length / (to - from))));
    const configs = await videoConfigs({ width, height, fps, codec: `avc1.6400${levelFor(width, height, fps)}`, bitrate: Math.round(Math.min(40e6, Math.max(4e6, width * height * fps * 0.25))) });
    if (!configs.length) throw new ExportError(`Máy này không mã hóa được H.264 ở ${width}×${height}, ${fps}fps nên chưa đảo chiều được.`);
    let failure;
    for (const config of configs) {
      try {
        const file = await encode({ track, frames, config, width, height, from, to, id, isCancelled, onProgress });
        return { ...file, width, height, startSec: from, endSec: to };
      } catch (error) {
        if (error instanceof Stopped || error.name === 'QuotaExceededError') throw error;
        failure = error;
      }
    }
    throw new ExportError(`Không đảo chiều được video này: ${failure.message}`);
  } finally {
    input.dispose();
  }
}

async function encode({ track, frames, config, width, height, from, to, id, isCancelled, onProgress }) {
  const file = await openOutput('media', id);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: file.onDisk ? 'reserve' : 'in-memory' }), target: file.target });
  const video = new VideoSampleSource({
    codec: 'avc', fullCodecString: config.codec, bitrate: config.bitrate, hardwareAcceleration: config.hardwareAcceleration, keyFrameInterval: KEY_EVERY_SEC,
  });
  output.addVideoTrack(video, { maximumPacketCount: frames.length });
  const hold = Math.max(4, Math.min(48, Math.floor(HELD_BYTES / (width * height * 4))));
  const pool = Array.from({ length: Math.min(hold, frames.length) }, () => new OffscreenCanvas(width, height));
  const pens = pool.map((canvas) => canvas.getContext('2d', { alpha: false }));
  pens.forEach((pen) => { pen.imageSmoothingQuality = 'high'; });
  const sink = new VideoSampleSink(track);
  let made = 0;
  try {
    await output.start();
    for (const group of groupsBackwards(frames, hold)) {
      // Hỏi giữa khung để sai số làm tròn không làm lấy nhầm khung bên cạnh.
      const times = group.map((frame) => (frame.at + frame.end) / 2);
      let i = 0;
      for await (const sample of sink.samplesAtTimestamps(times)) {
        if (isCancelled()) { sample?.close(); throw new Stopped(); }
        if (!sample) throw new ExportError(`thiếu khung hình ở giây ${times[i].toFixed(2)}`);
        sample.draw(pens[i], 0, 0, width, height);
        sample.close();
        i += 1;
      }
      for (let k = group.length - 1; k >= 0; k -= 1) {
        if (isCancelled()) throw new Stopped();
        const { at, end } = group[k];
        const frame = new VideoSample(pool[k], { timestamp: to - end, duration: end - at });
        await video.add(frame);
        frame.close();
        made += 1;
        onProgress(made / frames.length);
      }
    }
    video.close();
    await output.finalize();
    const blob = await file.finish();
    return { blob: file.onDisk ? null : blob, sizeBytes: blob.size, durationSec: to - from };
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    await file.abort();
    throw error;
  }
}

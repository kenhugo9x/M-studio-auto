// Giải mã nhạc ở tần số lấy mẫu thấp để đỡ tốn RAM rồi dò beat ở luồng riêng.
import { detectBeats } from '../core/audio/beats.js';
import { mediaUrl } from '../storage/files.js';

export const RATE = 11025;
const MAX_SEC = 900;
const MAX_BYTES = 400e6;

export class AnalyseError extends Error {}

// Tiếng của một tệp âm thanh hoặc video, gộp về một kênh.
export async function decodeMono(media) {
  if (media.durationSec > MAX_SEC || media.sizeBytes > MAX_BYTES) throw new AnalyseError(`"${media.name}" quá dài hoặc quá nặng, app không phân tích để tránh tràn bộ nhớ.`);
  const url = await mediaUrl(media);
  if (!url) throw new AnalyseError(`Không tìm thấy tệp "${media.name}".`);
  let audio;
  try {
    const bytes = await (await fetch(url)).arrayBuffer();
    audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes);
  } catch {
    throw new AnalyseError(`Máy này không giải mã được "${media.name}".`);
  }
  const samples = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < channel.length; i++) samples[i] += channel[i] / audio.numberOfChannels;
  }
  return samples;
}

export async function analyseMusic(media) {
  const samples = await decodeMono(media);
  return inWorker(samples).catch(() => detectBeats(samples, RATE));
}

function inWorker(samples) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/beat.worker.js', import.meta.url), { type: 'module' });
    const finish = (settle, value) => { worker.terminate(); settle(value); };
    worker.onmessage = ({ data }) => finish(resolve, data);
    worker.onerror = (e) => finish(reject, e);
    worker.postMessage({ samples, rate: RATE });
  });
}

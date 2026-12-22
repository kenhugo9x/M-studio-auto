// Trộn âm thanh theo từng khối nhỏ. Thuần tính toán nên chạy được trong worker và trong bài kiểm thử.
import { duration, mediaOf, totalDuration } from '../timeline/time.js';

const TAPS = 16;
const PHASES = 1024;
const DECLICK_SEC = 0.005;
const KNEE = 0.8;
const CEILING = 0.96;

// Danh sách tiếng cần trộn, tính bằng giây trên timeline.
export function planVoices(p) {
  const voices = [];
  const total = totalDuration(p);
  for (const clip of p.audioClips) {
    const owner = clip.segmentId && p.segments.find((s) => s.id === clip.segmentId);
    const offset = owner ? owner.timeRange.startSec : 0;
    const start = offset + clip.timeRange.startSec;
    const end = Math.min(offset + clip.timeRange.endSec, total);
    if (clip.volume > 0 && end > start) {
      voices.push({
        mediaId: clip.mediaId, start, end, sourceAt: clip.sourceInSec, speed: 1, volume: Math.min(1, clip.volume),
        fadeIn: clip.fadeInSec, fadeOut: clip.fadeOutSec, smooth: false,
      });
    }
  }
  for (const seg of p.segments) {
    const { source } = seg;
    const media = mediaOf(p, source.mediaId);
    if (media?.kind !== 'video' || !media.hasAudio || source.muted || !(source.volume > 0)) continue;
    const enter = p.transitions.find((t) => t.toSegmentId === seg.id && t.durationSec > 0);
    const exit = p.transitions.find((t) => t.fromSegmentId === seg.id && t.durationSec > 0);
    // Hai đoạn chồng tiếng lên nhau suốt chuyển cảnh, giống phần hình.
    const lead = enter?.fromSegmentId ? enter.durationSec / 2 : 0;
    const tail = exit?.toSegmentId ? exit.durationSec / 2 : exit ? 0 : DECLICK_SEC;
    const start = seg.timeRange.startSec - lead;
    voices.push({
      mediaId: media.id, start, end: Math.min(start + lead + duration(seg) + tail, total),
      sourceAt: source.inSec - lead * source.speed, speed: source.speed, volume: Math.min(1, source.volume),
      fadeIn: enter?.durationSec ?? DECLICK_SEC, fadeOut: exit?.durationSec ?? DECLICK_SEC, smooth: Boolean(enter || exit),
    });
  }
  return voices;
}

export function gainAt(voice, t) {
  if (t < voice.start || t >= voice.end) return 0;
  const up = voice.fadeIn > 0 ? Math.min(1, (t - voice.start) / voice.fadeIn) : 1;
  const down = voice.fadeOut > 0 ? Math.min(1, (voice.end - t) / voice.fadeOut) : 1;
  const shape = voice.smooth ? (k) => Math.sin((k * Math.PI) / 2) : (k) => k;
  return voice.volume * shape(up) * shape(down);
}

const kernels = new Map();

// Bảng sinc có cửa sổ, đổi tần số lấy mẫu mà không sinh tiếng rít.
function kernel(ratio) {
  const key = ratio.toFixed(6);
  if (!kernels.has(key)) {
    const cutoff = Math.min(1, 1 / ratio) * 0.96;
    const half = Math.ceil(TAPS / 2 / Math.min(1, 1 / ratio));
    const size = half * 2;
    const table = new Float32Array((PHASES + 1) * size);
    for (let phase = 0; phase <= PHASES; phase += 1) {
      let sum = 0;
      for (let i = 0; i < size; i += 1) {
        const x = i - half + 1 - phase / PHASES;
        const u = x / half;
        const window = Math.abs(u) < 1 ? 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u) : 0;
        const value = (x === 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x)) * window;
        table[phase * size + i] = value;
        sum += value;
      }
      for (let i = 0; i < size; i += 1) table[phase * size + i] /= sum;
    }
    kernels.set(key, { table, half, size });
  }
  return kernels.get(key);
}

// Đỉnh quá lớn được uốn mềm thay vì cắt cụt.
const limit = (x) => {
  const size = Math.abs(x);
  return size <= KNEE ? x : Math.sign(x) * (KNEE + (CEILING - KNEE) * Math.tanh((size - KNEE) / (CEILING - KNEE)));
};

// `read(voice, from, count)` trả về { rate, channels: [trái, phải] } bắt đầu tại mẫu `from` của tệp gốc.
export async function mixBlock(voices, rateOf, read, outRate, from, count) {
  const out = [new Float32Array(count), new Float32Array(count)];
  for (const voice of voices) {
    const first = Math.max(from, Math.ceil(voice.start * outRate));
    const last = Math.min(from + count, Math.ceil(voice.end * outRate));
    if (last <= first) continue;
    const rate = rateOf(voice);
    const ratio = (voice.speed * rate) / outRate;
    const origin = (voice.sourceAt + (first / outRate - voice.start) * voice.speed) * rate;
    const direct = Math.abs(ratio - 1) < 1e-9;
    const { table, half, size } = direct ? { half: 0, size: 1 } : kernel(ratio);
    const base = direct ? Math.round(origin) : Math.floor(origin) - half + 1;
    const need = direct ? last - first : Math.ceil((last - first) * ratio) + size + 2;
    const channels = await read(voice, base, need);
    for (let c = 0; c < 2; c += 1) {
      const input = channels[c];
      const target = out[c];
      for (let i = first; i < last; i += 1) {
        let value = 0;
        if (direct) value = input[i - first];
        else {
          const at = origin + (i - first) * ratio;
          const whole = Math.floor(at);
          const row = Math.round((at - whole) * PHASES) * size;
          const start = whole - half + 1 - base;
          for (let k = 0; k < size; k += 1) value += input[start + k] * table[row + k];
        }
        target[i - from] += value * gainAt(voice, i / outRate);
      }
    }
  }
  for (const channel of out) for (let i = 0; i < count; i += 1) channel[i] = limit(channel[i]);
  return out;
}

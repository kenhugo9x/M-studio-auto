// Tìm các khoảng có tiếng nói theo độ to, chạy ngay trên máy. Dùng để đặt giờ cho phụ đề, không nhận ra lời.
import { round } from '../timeline/time.js';

const FRAME_SEC = 0.02;
const JOIN_SEC = 0.35;
const MIN_SEC = 0.25;
const PAD_SEC = 0.08;

export function speechSpans(samples, rate) {
  const size = Math.round(rate * FRAME_SEC);
  const level = [];
  for (let at = 0; at + size <= samples.length; at += size) {
    // Bỏ phần trầm dưới khoảng 150 Hz bằng hiệu hai mẫu cách nhau, để tiếng ù và trống bass không bị coi là giọng nói.
    let sum = 0;
    for (let i = at + 4; i < at + size; i += 1) sum += (samples[i] - samples[i - 4]) ** 2;
    level.push(10 * Math.log10(sum / size + 1e-10));
  }
  if (!level.length) return [];
  const sorted = [...level].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const top = sorted[Math.floor(sorted.length * 0.95)];
  if (top < -55) return [];
  // Tiếng to đều từ đầu tới cuối thì coi là nói liền mạch.
  const cut = top - floor < 9 ? -Infinity : Math.max(floor + (top - floor) * 0.45, top - 28);
  const spans = [];
  level.forEach((v, i) => {
    if (v < cut) return;
    const at = i * FRAME_SEC;
    const last = spans.at(-1);
    if (last && at - last.endSec < JOIN_SEC) last.endSec = at + FRAME_SEC;
    else spans.push({ startSec: at, endSec: at + FRAME_SEC });
  });
  const length = samples.length / rate;
  return spans.filter((s) => s.endSec - s.startSec >= MIN_SEC)
    .map((s) => ({ startSec: round(Math.max(0, s.startSec - PAD_SEC)), endSec: round(Math.min(length, s.endSec + PAD_SEC)) }));
}

// Đưa các khoảng tìm được trong tệp gốc về giờ trên timeline. `voice` lấy từ planVoices.
export function spansOnTimeline(voice, spans) {
  const { sourceAt, zero, start, end, pace } = voice;
  return spans.map((s) => ({ startSec: zero + (s.startSec - sourceAt) / pace.speed, endSec: zero + (s.endSec - sourceAt) / pace.speed }))
    .map((s) => ({ startSec: round(Math.max(start, s.startSec)), endSec: round(Math.min(end, s.endSec)) }))
    .filter((s) => s.endSec - s.startSec > 0.1);
}

export function mergeSpans(spans) {
  const out = [];
  for (const span of [...spans].sort((a, b) => a.startSec - b.startSec)) {
    const last = out.at(-1);
    if (last && span.startSec <= last.endSec + 0.05) last.endSec = Math.max(last.endSec, span.endSec);
    else out.push({ ...span });
  }
  return out;
}

// Nối nhạc với hình: mốc beat đi theo thanh nhạc, và hiệu ứng, hoạt ảnh lặp nảy theo mốc beat.
import { EFFECTS } from '../../render/effect-spec.js';
import { newId } from './edit.js';
import { sourceOffset } from './speed.js';
import { mediaOf, round } from './time.js';

// Hiệu ứng ánh sáng chạy liên tục: theo beat thì chỉ phồng lên nhẹ, không tắt giữa hai nhịp.
const SWELL = new Set(['glow', 'flare', 'lightLeak', 'lightTrails', 'rays', 'stars', 'sparks', 'bokeh', 'light_leak', 'soft_glow', 'sparkle_blink', 'ember_sparks', 'neon_body_outline', 'motion_clone_trail']);
const SWELL_FLOOR = 0.62;
// Kiểu lặp có điểm nhấn thì tự theo beat. Kiểu trôi đều thì người dùng tự bật.
const ACCENTED = new Set(['pulse', 'shake', 'swing', 'blink']);

export const musicOf = (p) => p.audioClips.find((c) => c.role === 'music' && c.segmentId === null) ?? null;

// Nhịp thật là nhịp của bài nhạc hoặc do người dùng tự đặt, khác với lưới 120 BPM dựng tạm khi chưa có nhạc.
export const hasRhythm = (p) => p.beatMarkers.length > 0 && (p.mode === 'manual' || p.beatMarkers.some((b) => b.audioClipId !== null));

// Cách một hiệu ứng mới nên nối với nhịp.
export function beatLink(type) {
  if (EFFECTS[type].beat) return { beatReactive: true };
  return SWELL.has(type) ? { beatReactive: true, beatFloor: SWELL_FLOOR } : { beatReactive: false };
}

export const loopLink = (preset) => (ACCENTED.has(preset) ? { onBeat: true } : {});

// Dự án vừa có nhịp lần đầu: mọi hiệu ứng và kiểu lặp hợp nhịp đều chuyển sang bám beat.
export function linkBeats(p) {
  for (const effect of p.effects) if (!effect.beatReactive) Object.assign(effect, beatLink(effect.type));
  for (const item of [...p.segments, ...p.overlays, ...p.textAnimations]) {
    const loop = item.loop ?? item.motion?.loop;
    if (loop) Object.assign(loop, loopLink(loop.preset));
  }
}

// ---------- Beat của tệp nhạc và mốc trên timeline ----------

const packed = (beats) => beats.map((b) => [round(b.timeSec), round(b.strength), b.isDownbeat ? 1 : 0]);

export function keepBeats(p, mediaId, beats) {
  const media = mediaOf(p, mediaId);
  if (media) media.beats = packed(beats);
}

export const beatsOfMedia = (media) => media?.beats?.map(([timeSec, strength, down]) => ({ timeSec, strength, isDownbeat: down === 1 })) ?? null;

// Thanh nhạc có thể bị cắt đầu, dời chỗ, đổi tốc độ. `open`: lấy cả phần sau điểm cuối của thanh.
export function beatsOnTimeline(clip, beats, { open = false } = {}) {
  const { startSec, endSec } = clip.timeRange;
  const length = endSec - startSec;
  const pace = { speed: clip.speed, curve: clip.speedCurve, length };
  const place = (sec) => {
    const wanted = sec - clip.sourceInSec;
    if (!clip.speedCurve) return wanted / clip.speed;
    if (wanted < 0 || wanted > sourceOffset(pace, length)) return -1;
    let [low, high] = [0, length];
    for (let i = 0; i < 40; i += 1) {
      const middle = (low + high) / 2;
      if (sourceOffset(pace, middle) < wanted) low = middle;
      else high = middle;
    }
    return low;
  };
  return beats.map((b) => ({ ...b, at: place(b.timeSec) }))
    .filter((b) => b.at >= -1e-6 && (open || b.at <= length + 1e-6))
    .map(({ at, ...b }) => ({ ...b, timeSec: round(Math.max(0, startSec + at)) }));
}

const markers = (clip, beats) => beatsOnTimeline(clip, beats).map((b) => ({ id: newId('beat'), ...b, origin: 'auto', audioClipId: clip.id }));

// Thay mốc của riêng một thanh nhạc, mốc của bài khác và mốc đặt tay ngoài thanh đó giữ nguyên.
export function placeClipBeats(p, clip, beats) {
  const { startSec, endSec } = clip.timeRange;
  const mine = (b) => b.audioClipId === clip.id || (b.audioClipId === null && b.timeSec >= startSec - 1e-6 && b.timeSec <= endSec + 1e-6);
  p.beatMarkers = [...p.beatMarkers.filter((b) => !mine(b)), ...markers(clip, beats)].sort((a, b) => a.timeSec - b.timeSec);
}

const shapeOf = (c) => JSON.stringify([c.mediaId, c.sourceInSec, c.speed, c.speedCurve, round(c.timeRange.endSec - c.timeRange.startSec)]);

// Luồng Manual: dời, cắt, đổi tốc độ, nhân đôi hay xóa thanh nhạc thì mốc beat đi theo. Không đoạn hình nào bị đổi.
export function followClips(before, p) {
  const old = new Map(before.audioClips.map((c) => [c.id, c]));
  const music = p.audioClips.filter((c) => c.role === 'music' && c.segmentId === null);
  const ids = new Set(music.map((c) => c.id));
  let changed = false;
  const gone = (b) => b.audioClipId !== null && b.origin === 'auto' && !ids.has(b.audioClipId) && old.has(b.audioClipId);
  const removed = new Set(before.audioClips.filter((c) => !ids.has(c.id)).map((c) => c.id));
  // Xóa thanh nhạc thì mốc tự dò của nó cũng đi, kể cả khi thao tác xóa đã gỡ liên kết.
  const orphan = new Set(before.beatMarkers.filter((b) => b.origin === 'auto' && removed.has(b.audioClipId)).map((b) => b.id));
  const left = p.beatMarkers.filter((b) => !gone(b) && !orphan.has(b.id));
  if (left.length !== p.beatMarkers.length) { p.beatMarkers = left; changed = true; }
  for (const clip of music) {
    const was = old.get(clip.id);
    const beats = beatsOfMedia(mediaOf(p, clip.mediaId));
    if (was && shapeOf(was) === shapeOf(clip)) {
      const shift = clip.timeRange.startSec - was.timeRange.startSec;
      if (Math.abs(shift) < 1e-6) continue;
      for (const b of p.beatMarkers) if (b.audioClipId === clip.id) b.timeSec = round(Math.max(0, b.timeSec + shift));
      changed = true;
    } else if (beats && !(was === undefined && p.beatMarkers.some((b) => b.audioClipId === clip.id))) {
      p.beatMarkers = [...p.beatMarkers.filter((b) => b.audioClipId !== clip.id), ...markers(clip, beats)];
      changed = true;
    }
  }
  if (changed) p.beatMarkers.sort((a, b) => a.timeSec - b.timeSec);
  return changed;
}

// ---------- Đồng hồ nhịp ----------

function indexAt(beats, t) {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (beats[middle].timeSec <= t + 1e-4) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

// Số nhịp đã trôi qua tính tới `t`, có phần lẻ. Ngoài vùng có beat thì đi tiếp theo khoảng cách gần nhất.
export function beatClock(beats, t) {
  if (beats.length < 2) return null;
  const i = Math.max(0, Math.min(beats.length - 2, indexAt(beats, t)));
  const [a, b] = [beats[i].timeSec, beats[i + 1].timeSec];
  return i + (t - a) / Math.max(1e-3, b - a);
}

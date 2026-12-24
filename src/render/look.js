// Gom hiệu ứng và LUT đang tác động lên một segment tại thời điểm `t`.
import { defaultParams, EFFECTS } from './effect-spec.js';
import { isPreset } from './effects-adapter.js';

const FLOOR = 0.3;
// Hạt và nhiễu đổi 30 lần mỗi giây ở mọi tốc độ khung hình xuất ra.
export const NOISE_FPS = 30;
export const noiseFrame = (sec) => Math.floor(sec * NOISE_FPS + 1e-3);

// 1 ngay tại beat rồi tắt dần; beat mạnh nảy cao hơn.
export function beatPulse(beats, t) {
  let low = 0;
  let high = beats.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (beats[mid].timeSec <= t + 1e-4) low = mid + 1;
    else high = mid;
  }
  if (!low) return 0;
  const beat = beats[low - 1];
  return Math.exp(-6 * Math.max(0, t - beat.timeSec)) * (0.5 + 0.5 * beat.strength);
}

// Không theo beat thì nảy đều theo thanh tốc độ, từ 1 tới 4 lần mỗi giây.
function steadyPulse(speed, local) {
  const rate = 1 + speed * 3;
  const phase = (((local * rate) % 1) + 1) % 1;
  return Math.exp((-6 * phase) / rate);
}

export function lookAt(p, seg, t) {
  const local = t - seg.timeRange.startSec;
  const effects = {};
  for (const e of p.effects) {
    if (isPreset(e.type) || (e.segmentId !== null && e.segmentId !== seg.id)) continue;
    const at = e.segmentId === null ? t : local;
    if (at < e.timeRange.startSec || at >= e.timeRange.endSec) continue;
    const params = { ...defaultParams(e.type), ...e.params };
    const floor = e.beatFloor ?? EFFECTS[e.type].floor ?? FLOOR;
    if (e.beatReactive) params.intensity *= floor + (1 - floor) * beatPulse(p.beatMarkers, t);
    else if (EFFECTS[e.type].pulse) params.intensity *= steadyPulse(params.speed, local);
    // Giữ đúng thứ tự tham số của danh mục vì shader của gói tải thêm nhận chúng theo vị trí.
    effects[e.type] = { ...params, seed: e.seed };
  }
  const lut = seg.lutOverride
    ? { id: seg.lutOverride.lutId, intensity: seg.lutOverride.intensity }
    : { id: p.lut.globalLutId, intensity: p.lut.globalIntensity };
  const useLut = lut.id !== null && lut.intensity > 0;
  if (!useLut && !Object.keys(effects).length) return null;
  return { effects, lut: useLut ? lut : null, time: local, frame: noiseFrame(local), key: seg.id };
}

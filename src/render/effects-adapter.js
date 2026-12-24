// Nối EFFECT_LIBRARY vào timeline. Preview và bộ xuất MP4 cùng gọi qua Compositor nên cùng một thời điểm luôn ra cùng một hình.
import { duration } from '../core/timeline/time.js';
import { EFFECT_LIBRARY, renderEffectFrame } from './effects_library.js';
import { defaultParams } from './effect-spec.js';

const FLOOR = 0.62;

export const isPreset = (type) => Object.hasOwn(EFFECT_LIBRARY, type);
export const isCutPreset = (type) => EFFECT_LIBRARY[type]?.trigger === 'cut';

function lastBeat(beats, t) {
  let found = null;
  for (const beat of beats) {
    if (beat.timeSec > t + 1e-4) break;
    found = beat;
  }
  return found;
}

// Vị trí trong một lượt chạy của preset: { progress, strength, turn }, hoặc null khi lượt đó đã xong.
// `turn` đổi theo từng lượt để hướng rung, hướng tia khác nhau, và chỉ tính từ mốc trong đoạn nên không phụ thuộc phần khác của timeline.
function hitAt(p, seg, e, { trigger, duration: length }, at, t, speed) {
  if (e.beatReactive) {
    if (trigger === 'lead') {
      // Hút vào trước rồi bung ra đúng beat kế tiếp; hết beat trong đoạn thì lấy điểm cắt cuối đoạn.
      const next = p.beatMarkers.find((b) => b.timeSec > t + 1e-4 && b.timeSec < seg.timeRange.endSec - 1e-4);
      const goal = next?.timeSec ?? seg.timeRange.endSec;
      const progress = 1 - (goal - t) / length;
      return progress > 0 && progress < 1 ? { progress, strength: 0.5 + 0.5 * (next?.strength ?? 1), turn: Math.round((goal - seg.timeRange.startSec) * 30) } : null;
    }
    const beat = lastBeat(p.beatMarkers, t);
    if (!beat) return null;
    const progress = Math.max(0, t - beat.timeSec) / length;
    return progress < 1 ? { progress, strength: 0.5 + 0.5 * beat.strength, turn: Math.round((beat.timeSec - seg.timeRange.startSec) * 30) } : null;
  }
  // Không có beat: lặp đều theo thanh nhịp, từ nửa lần tới ba lần mỗi giây, và luôn đủ chỗ cho trọn một lượt.
  const every = Math.max(length, 1 / (0.5 + speed * 2.5));
  const since = Math.max(0, at - e.timeRange.startSec);
  const turn = Math.floor(since / every + 1e-6);
  const inside = since - turn * every;
  const progress = trigger === 'lead' ? 1 - (every - inside) / length : inside / length;
  return progress >= 0 && progress < 1 ? { progress, strength: 1, turn } : null;
}

// Các preset đang tác động lên một đoạn tại thời điểm `t`, theo đúng thứ tự người dùng đã gắn.
export function presetsAt(p, seg, t) {
  const found = [];
  for (const e of p.effects) {
    if (!isPreset(e.type) || (e.segmentId !== null && e.segmentId !== seg.id)) continue;
    const at = e.segmentId === null ? t : t - seg.timeRange.startSec;
    if (at < e.timeRange.startSec || at >= e.timeRange.endSec) continue;
    const preset = EFFECT_LIBRARY[e.type];
    const { intensity, speed = 0.5 } = { ...defaultParams(e.type), ...e.params };
    const state = { id: e.type, timeSec: at, speed, seed: e.seed, intensity, progress: 0 };
    if (preset.trigger === 'beat' || preset.trigger === 'lead') {
      const hit = hitAt(p, seg, e, preset, at, t, speed);
      if (!hit) continue;
      Object.assign(state, { progress: hit.progress, intensity: intensity * hit.strength, seed: e.seed + hit.turn });
    } else {
      if (preset.trigger === 'clip') {
        const end = Math.min(e.timeRange.endSec, e.segmentId === null ? Infinity : duration(seg));
        state.progress = Math.min(1, (at - e.timeRange.startSec) / Math.max(0.1, end - e.timeRange.startSec));
      } else if (preset.trigger === 'loop') state.progress = (((at - e.timeRange.startSec) / preset.duration) * (0.5 + speed)) % 1;
      if (e.beatReactive) {
        const beat = lastBeat(p.beatMarkers, t);
        const floor = e.beatFloor ?? FLOOR;
        state.intensity *= floor + (1 - floor) * (beat ? Math.exp(-6 * Math.max(0, t - beat.timeSec)) * (0.5 + 0.5 * beat.strength) : 0);
      }
    }
    if (state.intensity > 0) found.push(state);
  }
  return found;
}

export class PresetAdapter {
  constructor() {
    this.canvases = [new OffscreenCanvas(2, 2), new OffscreenCanvas(2, 2)];
  }

  pen(i, { width, height }) {
    const canvas = this.canvases[i];
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    return canvas.getContext('2d');
  }

  // `paint(pen)` vẽ hình của đoạn; các preset lần lượt áp lên hình đó rồi ra `ctx`. `maskOf(canvas)` trả về mặt nạ người hoặc null.
  run(ctx, presets, paint, maskOf) {
    let from = this.pen(0, ctx.canvas);
    paint(from);
    const personMask = presets.some(({ id }) => EFFECT_LIBRARY[id].requiresBodyMask) ? maskOf(from.canvas) : null;
    presets.forEach(({ id, ...state }, i) => {
      const last = i === presets.length - 1;
      const to = last ? ctx : this.pen(from === this.canvases[0].getContext('2d') ? 1 : 0, ctx.canvas);
      renderEffectFrame(to, from.canvas, id, { ...state, personMask });
      from = to;
    });
  }
}

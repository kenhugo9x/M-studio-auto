// Nâng dự án của phiên bản cũ lên schema hiện tại. Mỗi bước chỉ nâng một phiên bản.
import { noLoop, noMotion } from '../animation/motions.js';
import { DEFAULT_BACKGROUND, DEFAULT_OUTPUT, defaultPicture, defaultTextStyle, withEasing } from './defaults.js';

export const DEFAULT_WATERMARK = { style: 'mark', corner: 'topRight', opacity: 0.3 };

const STEPS = {
  1: (p) => {
    p.export.watermark = { ...DEFAULT_WATERMARK };
    p.schemaVersion = 2;
  },
  // 0.5.0: hai luồng Auto và Manual, chỉnh hình từng đoạn, speed ramp, nhiều lớp âm thanh.
  2: (p) => {
    p.mode = 'auto';
    p.template = null;
    p.settings.background = { ...DEFAULT_BACKGROUND };
    p.easing = withEasing(p.easing);
    const { shadow, background } = defaultTextStyle();
    for (const seg of p.segments) {
      seg.picture = defaultPicture();
      Object.assign(seg.source, { fadeInSec: 0, fadeOutSec: 0, speedCurve: null, freeze: false });
    }
    for (const layer of p.overlays) Object.assign(layer, { picture: defaultPicture(), speed: 1, volume: 0 });
    for (const layer of p.textAnimations) Object.assign(layer.style, { shadow: { ...shadow }, background: { ...background } });
    for (const clip of p.audioClips) Object.assign(clip, { speed: 1, speedCurve: null });
    p.schemaVersion = 3;
  },
  // 0.6.0: chọn độ phân giải và tốc độ khung hình khi xuất, marker trên timeline.
  3: (p) => {
    p.markers = [];
    p.export = { ...p.export, ...DEFAULT_OUTPUT };
    for (const track of p.tracks) if (track.type === 'overlay') track.name = 'Lớp phủ';
    p.schemaVersion = 4;
  },
  // 0.8.0: hoạt ảnh vào, ra và lặp cho clip, lớp phủ; hoạt ảnh lặp cho chữ.
  4: (p) => {
    for (const item of [...p.segments, ...p.overlays]) item.motion = noMotion();
    for (const layer of p.textAnimations) layer.loop = noLoop();
    p.schemaVersion = 5;
  },
};

export function migrateProject(project) {
  if (!project?.export || !STEPS[project.schemaVersion]) return project;
  const p = structuredClone(project);
  while (STEPS[p.schemaVersion]) STEPS[p.schemaVersion](p);
  return p;
}

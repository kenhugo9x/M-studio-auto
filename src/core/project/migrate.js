// Nâng dự án của phiên bản cũ lên schema hiện tại. Mỗi bước chỉ nâng một phiên bản.
import { DEFAULT_BACKGROUND, defaultPicture, defaultTextStyle, withEasing } from './defaults.js';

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
};

export function migrateProject(project) {
  if (!project?.export || !STEPS[project.schemaVersion]) return project;
  const p = structuredClone(project);
  while (STEPS[p.schemaVersion]) STEPS[p.schemaVersion](p);
  return p;
}

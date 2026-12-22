import { duration } from '../../core/timeline/time.js';
import { layersOf } from '../../core/timeline/source.js';
import { el, formatLength } from '../dom.js';
import { fact } from './edit.js';

export function vfxTab({ store }) {
  const p = store.project;
  const seg = store.selected;
  const layers = layersOf(p, seg.id);
  const keys = p.keyframes.filter((k) => k.targetId === seg.id).length;
  const lut = seg.lutOverride ? seg.lutOverride.lutId : p.lut.globalLutId;
  const range = (l) => `${formatLength(Math.max(0, l.timeRange.startSec))} đến ${formatLength(Math.min(duration(seg), l.timeRange.endSec))}`;
  return [
    el('h2', { textContent: `Hiệu ứng của ${seg.name}` }),
    el('ul', { className: 'facts' },
      layers.map((l) => fact(l.text ?? l.presetId ?? l.type ?? 'Lớp phủ', range(l))),
      fact('Keyframe', keys ? String(keys) : 'Không'),
      fact('LUT', p.lut.items.find((x) => x.id === lut)?.name ?? 'Không')),
    el('p', { textContent: 'Bản khung này hiển thị chữ, keyframe và chuyển cảnh trong Preview. Bộ công cụ Glow, Blur, Light Leak, Film Grain, Particles và LUT chưa có, sẽ làm ở giai đoạn VFX.' }),
  ];
}

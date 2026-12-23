// Khóa và tắt tiếng từng track, cùng các mốc đánh dấu thủ công trên timeline.
import { apply, newId } from './edit.js';
import { EditError, round, snapFrame, totalDuration } from './time.js';

export const trackOfType = (p, type) => p.tracks.find((t) => t.type === type);

export const setTrack = (project, type, values) => apply(project, (p) => { Object.assign(trackOfType(p, type), values); });

const MAX_MARKERS = 100;

export function addMarker(project, atSec, name = '') {
  let made = null;
  const result = apply(project, (p) => {
    const timeSec = snapFrame(p, Math.max(0, Math.min(atSec, totalDuration(p))));
    if (p.markers.some((m) => Math.abs(m.timeSec - timeSec) < 0.5 / p.settings.fps)) throw new EditError('Chỗ này đã có marker.');
    if (p.markers.length >= MAX_MARKERS) throw new EditError(`Tối đa ${MAX_MARKERS} marker.`);
    made = newId('mark');
    p.markers.push({ id: made, timeSec, name: name || `Marker ${p.markers.length + 1}` });
    p.markers.sort((a, b) => a.timeSec - b.timeSec);
  });
  return { project: result.project, report: result.report, marker: made };
}

export const updateMarker = (project, id, values) => apply(project, (p) => {
  const marker = p.markers.find((m) => m.id === id);
  if (!marker) throw new EditError('Không tìm thấy marker này.');
  Object.assign(marker, values);
  marker.timeSec = round(Math.max(0, marker.timeSec));
  p.markers.sort((a, b) => a.timeSec - b.timeSec);
});

export const removeMarker = (project, id) => apply(project, (p) => { p.markers = p.markers.filter((m) => m.id !== id); });

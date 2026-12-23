// Chuyển báo cáo của lõi timeline thành câu thông báo cho người dùng.
import { formatLength, formatOffset } from './dom.js';

export function describe(report, project) {
  const name = (id) => project.segments.find((s) => s.id === id)?.name;
  // Manual sửa liên tục nên chỉ báo điều bất thường; chấm vàng trên đoạn đã cho biết phần cần render lại.
  if (project.mode === 'manual') return warnings(report, project);
  const parts = [];
  const changed = report.changedSegments.map(name).filter(Boolean);
  if (changed.length) {
    const few = changed.length <= 3 ? changed.join(', ') : `${changed.length} đoạn`;
    const cuts = report.changedTransitions.length;
    parts.push(`Cần render lại: ${few}${cuts ? ` và ${cuts} chuyển cảnh` : ''}.`);
  }
  return [...parts, warnings(report, project)].filter(Boolean).join(' ') || 'Đã cập nhật.';
}

// Chỉ những điều người dùng cần biết ngay: lệch nhịp, hết video gốc, mất khóa nhịp.
export function warnings(report, project) {
  const name = (id) => project.segments.find((s) => s.id === id)?.name;
  const parts = [];
  if (report.offBeat.length) {
    parts.push(`Lệch nhịp: ${report.offBeat.map((o) => `${o.name} ${formatOffset(o.offsetSec)}`).join(', ')}.`);
  }
  for (const f of report.frozenSegments) {
    parts.push(`${name(f.id)} hết video gốc nên giữ khung cuối ${formatLength(f.sec)}.`);
  }
  if (report.unlockedSegments.length) {
    parts.push(`Hết beat, đã tắt khóa nhịp: ${report.unlockedSegments.map(name).filter(Boolean).join(', ')}.`);
  }
  return parts.join(' ');
}

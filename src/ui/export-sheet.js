// Popup mở từ mũi tên Export: xem khung có watermark, xuất, cài đặt và mở, lưu dự án.
import { exportTab } from './tabs/export.js';
import { exportJob } from '../export/job.js';
import { el, icon } from './dom.js';
import { startExport } from './export-panel.js';
import { openSheet } from './sheet.js';

export function openExport(context, { start = false } = {}) {
  const { store, player, setWatermark } = context;
  if (document.getElementById('export-sheet')) return;
  player.pause();
  const shot = el('canvas', { id: 'export-shot', ariaLabel: 'Khung hình đang xem, kèm watermark' });
  const body = el('div');
  const paint = () => {
    Object.assign(shot, { width: player.canvas.width, height: player.canvas.height });
    shot.getContext('2d').drawImage(player.canvas, 0, 0);
  };
  const render = () => body.replaceChildren(...exportTab(context).filter(Boolean));
  const refresh = ({ detail }) => { if (detail !== 'peek') render(); };
  setWatermark(true);
  paint();
  render();
  store.addEventListener('change', refresh);
  player.addEventListener('time', paint);
  openSheet('Export', [shot, body], {
    id: 'export-sheet',
    onClose() {
      store.removeEventListener('change', refresh);
      player.removeEventListener('time', paint);
      setWatermark(false);
    },
  });
  if (start && !exportJob.busy) startExport(context);
}

// Mũi tên trên thanh đầu; đang xuất thì vòng tiến độ chạy quanh nó.
export function exportButton(node, open) {
  node.append(icon('export'));
  node.onclick = open;
  const show = () => {
    const { state, progress } = exportJob;
    node.classList.toggle('busy', state === 'running');
    node.style.setProperty('--done', state === 'running' && progress ? `${Math.round((progress.done / progress.total) * 100)}%` : '0%');
  };
  exportJob.addEventListener('change', show);
}

// Màn hình Xuất: chỉ có tiến trình, rồi lưu hoặc chia sẻ. Mọi lựa chọn nằm ở nút ▾ cạnh nút Xuất.
import { owner } from '../app/owner.js';
import { totalDuration } from '../core/timeline/time.js';
import { exportJob } from '../export/job.js';
import { saveEncoderResult } from '../storage/device.js';
import { el, icon, toast } from './dom.js';
import { embedded, fileName, keyOf, levelName, megabytes, openExportSettings, spell } from './export-settings.js';
import { button } from './fields.js';
import { ensurePacks } from './packs.js';
import { shareTray } from './share-tray.js';

const PHASES = { prepare: 'Đang chuẩn bị', video: 'Đang dựng hình', mux: 'Đang ghép tiếng và đóng gói' };

let screen = null;
// Bản dự án của lần xuất gần nhất. Chưa sửa gì thêm thì bấm Xuất mở lại kết quả, không xuất lại.
let exported = null;
const stampOf = (context) => {
  const p = context.store.project;
  return [p.id, p.revision, p.updatedAt, owner.ownerNoWatermark, fileName(context)].join('|');
};

exportJob.addEventListener('settled', () => {
  const { state, result } = exportJob;
  if (state === 'done') {
    if (!screen) toast('Đã xuất xong video. Bấm Xuất để lưu hoặc chia sẻ.');
    // Tốc độ thật của lần xuất trọn vẹn cho ước tính đúng hơn phép thử mã hóa.
    if (!result.reused) saveEncoderResult(`speed:${keyOf(result)}`, (exportJob.lengthSec * result.fps) / result.sec);
  } else if (state === 'failed' && !screen) toast('Xuất video không thành công. Bấm Xuất để thử lại.', true);
});

class ExportScreen {
  constructor(context) {
    this.context = context;
    this.title = el('h2');
    this.shot = el('canvas', { id: 'export-shot', ariaLabel: 'Khung hình của video đang xuất' });
    this.view = el('div', { className: 'export-view' }, this.shot);
    this.job = el('div', { id: 'export-job' });
    this.mark = el('p', { id: 'export-mark' });
    this.dialog = el('dialog', { id: 'export-screen', ariaLabel: 'Xuất video' },
      el('header', {}, el('button', { type: 'button', id: 'export-back', className: 'icon', ariaLabel: 'Quay lại dựng', onclick: () => this.dialog.close() }, icon('left')), this.title),
      el('div', { className: 'export-body' }, this.view, this.job, this.mark));
    this.onChange = () => this.render();
    exportJob.addEventListener('change', this.onChange);
    this.dialog.addEventListener('close', () => this.destroy());
    document.body.append(this.dialog);
    this.dialog.showModal();
    this.paint();
    this.render();
  }

  destroy() {
    exportJob.removeEventListener('change', this.onChange);
    this.dialog.remove();
    screen = null;
    this.context.setWatermark(false);
  }

  paint() {
    const { canvas } = this.context.player;
    Object.assign(this.shot, { width: canvas.width, height: canvas.height });
    this.shot.getContext('2d').drawImage(canvas, 0, 0);
  }

  render() {
    const { state, result } = exportJob;
    // Giữ nguyên trình phát của tệp vừa xuất khi không có gì đổi.
    if (state === 'done' && this.shownResult === result) return;
    this.shownResult = state === 'done' ? result : null;
    const level = levelName(exportJob.resolution ?? this.context.store.project.export.resolution);
    this.title.textContent = { running: `Đang xuất ở độ phân giải ${level}...`, done: `Đã xuất xong ${level}`, failed: 'Xuất không thành công', cancelled: 'Đã hủy xuất' }[state] ?? 'Xuất video';
    const clean = state === 'idle' ? owner.ownerNoWatermark : exportJob.clean;
    this.mark.textContent = clean ? 'Đã mở khóa chủ sở hữu, video không có watermark' : 'Video có watermark M-Studio Auto';
    this.mark.classList.toggle('gold', clean);
    this.dialog.classList.toggle('finished', state === 'done');
    if (state === 'done') this.view.replaceChildren(el('video', { src: result.url, controls: true, playsInline: true, preload: 'metadata' }));
    else if (!this.shot.isConnected) this.view.replaceChildren(this.shot);
    const again = (label) => button(label, () => begin(this.context), { id: 'export-start', className: 'primary wide', disabled: embedded });
    const change = () => button('Đổi cài đặt xuất', () => { this.dialog.close(); openExportSettings(this.context); }, { id: 'export-change', className: 'wide' });
    this.job.replaceChildren(...{
      idle: () => [embedded && el('p', { textContent: 'Trang xem thử không xuất được video. Mở app trong tab riêng.' }), again('Xuất video')],
      running: () => this.running(),
      done: () => this.finished(result),
      cancelled: () => [el('p', { textContent: 'Các phần đã xong được giữ lại cho lần sau.' }), again('Xuất tiếp'), change()],
      failed: () => [el('p', { className: 'warn', role: 'alert', textContent: exportJob.message }), again('Thử lại'), change()],
    }[state]().filter(Boolean));
  }

  running() {
    const { phase, leftSec } = exportJob.progress;
    const part = exportJob.part;
    return [
      el('p', { className: 'export-percent', textContent: `${Math.floor(part * 100)}%` }),
      el('progress', { max: 1, value: part, ariaLabel: PHASES[phase] }),
      el('p', { className: 'export-status', textContent: exportJob.stopped ? 'Đang dừng' : `${PHASES[phase]}${leftSec ? `, còn khoảng ${spell(leftSec)}` : ''}` }),
      el('p', { textContent: 'Đừng đóng app hay khóa màn hình trong lúc xuất.' }),
      button('Hủy xuất', () => { exportJob.cancel(); this.render(); }, { id: 'export-cancel', className: 'quiet', disabled: exportJob.stopped }),
    ];
  }

  finished(result) {
    const { file, sec, reused, total, audioCodec, width, height, fps } = result;
    return [
      el('p', { className: 'export-status' }, el('b', { className: 'export-percent', textContent: '100%' }), file.name),
      el('p', { textContent: `${width}×${height}, ${fps}fps, ${megabytes(file.size)}, mất ${spell(sec)}.${reused ? ` Dùng lại ${reused}/${total} phần đã render.` : ''}` }),
      audioCodec === 'opus' && el('p', { className: 'caution', textContent: 'Tiếng dùng Opus vì trình duyệt này không mã hóa được AAC. Một số ứng dụng có thể không phát được tiếng.' }),
      ...shareTray(this.context.store.project, result),
    ];
  }
}

async function begin(context) {
  const { store, mark, otherProjects } = context;
  if (embedded || exportJob.busy || !(await ensurePacks(store.project))) return;
  const p = store.project;
  exported = stampOf(context);
  Object.assign(exportJob, { lengthSec: totalDuration(p), resolution: p.export.resolution, clean: owner.ownerNoWatermark });
  exportJob.start(p, owner.ownerNoWatermark ? null : mark, otherProjects(), fileName(context));
}

// `again`: xuất lại dù chưa sửa gì, dùng cho nút "Dựng lại".
export async function openExport(context, { again = false } = {}) {
  if (screen) return;
  const { player, store } = context;
  player.pause();
  player.compare = null;
  if (!exportJob.busy) {
    if (!store.project.segments.length) {
      toast('Dự án đang trống. Thêm video hoặc ảnh trước khi xuất.', true);
      return;
    }
    const ready = exportJob.state === 'done' && exported === stampOf(context);
    if (again || !ready) await begin(context);
    // Gói hiệu ứng còn thiếu và người dùng chưa tải thì chưa xuất.
    if (!embedded && !exportJob.busy && !ready) return;
  }
  context.setWatermark(true);
  screen = new ExportScreen(context);
}

// Vòng tiến độ chạy quanh mũi tên Export khi đang xuất.
export function trackExport(node) {
  exportJob.addEventListener('change', () => {
    node.classList.toggle('busy', exportJob.busy);
    node.style.setProperty('--done', `${Math.round(exportJob.part * 100)}%`);
  });
}

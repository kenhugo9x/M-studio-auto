import {
  appendClips, deleteSegment, resizeSegment, setLockSync, setSwapGroup, setTransition, snapSegmentToBeat, splitSegment,
} from '../../core/timeline/edit.js';
import { duration } from '../../core/timeline/time.js';
import { TRANSITION_NAMES } from '../../render/transitions.js';
import { importFile, ImportError } from '../../media/import.js';
import { el, formatLength, formatOffset, toast } from '../dom.js';
import { describe } from '../report.js';

export async function readFiles(files, allowed) {
  const items = [];
  for (const file of files) {
    toast(`Đang đọc ${file.name}`);
    try {
      items.push(await importFile(file, allowed));
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      toast(error.message, true);
    }
  }
  return items;
}

export function filePicker(label, accept, multiple, onFiles, className = '') {
  const input = el('input', {
    type: 'file', accept, multiple, hidden: true,
    onchange: () => { const files = [...input.files]; input.value = ''; if (files.length) onFiles(files); },
  });
  return el('span', {}, el('button', { type: 'button', className, textContent: label, onclick: () => input.click() }), input);
}

export function editTab({ store, player, showAuto }) {
  const p = store.project;
  const seg = store.selected;
  const index = p.segments.indexOf(seg);
  const pro = p.settings.uiMode === 'pro';
  const off = index > 0 && seg.lockSync && seg.syncOffsetSec !== 0;
  const isSample = p.id === 'proj_demo';

  const addMedia = filePicker(isSample ? 'Tự dựng tay' : 'Thêm video, ảnh', 'video/*,image/*', true, async (files) => {
    const items = await readFiles(files, ['video', 'image']);
    if (!items.length) return;
    const report = store.edit((project) => {
      const result = appendClips(project, items, { replace: isSample });
      if (isSample) Object.assign(result.project, { id: `proj_${Date.now().toString(36)}`, name: 'Dự án mới', createdAt: result.project.updatedAt });
      return result;
    }, () => `Đã thêm ${items.length} tệp.`);
    if (report && isSample) player.seek(0);
  });

  const length = el('input', {
    id: 'seg-length', type: 'number', min: 0.1, max: 300, step: 0.1, inputMode: 'decimal', value: Number(duration(seg).toFixed(2)),
  });
  const applyLength = (e) => {
    e.preventDefault();
    const value = Number(length.value);
    if (value >= 0.1) store.edit((project) => resizeSegment(project, seg.id, value, { exact: store.exact }), describe);
    else toast('Độ dài tối thiểu là 0,1 giây.', true);
  };

  const enter = p.transitions.find((t) => t.toSegmentId === seg.id);
  const type = el('select', { id: 'trans-type' },
    el('option', { value: 'none', textContent: 'Không' }),
    Object.entries(TRANSITION_NAMES).map(([value, textContent]) => el('option', { value, textContent })));
  type.value = enter?.type ?? 'none';
  type.onchange = () => store.edit((project) => setTransition(project, seg.id, type.value, enter?.durationSec || 0.4), describe);

  return [
    el('div', { className: 'row' }, el('button', { id: 'auto-open', type: 'button', className: 'primary', textContent: '1-Tap Auto', onclick: showAuto }), addMedia),
    el('h2', { textContent: off ? `${seg.name} lệch ${formatOffset(seg.syncOffsetSec)}` : seg.name, className: off ? 'warn' : '' }),
    el('form', { className: 'row', onsubmit: applyLength },
      el('label', {}, store.exact ? 'Độ dài chính xác (giây)' : 'Độ dài, bám beat (giây)', length),
      el('button', { type: 'submit', textContent: 'Áp dụng' }),
      off && el('button', { type: 'button', textContent: 'Đưa về beat', onclick: () => store.edit((project) => snapSegmentToBeat(project, seg.id), describe) })),
    el('div', { className: 'row' },
      el('button', { type: 'button', textContent: 'Đổi chỗ', disabled: p.segments.length < 2, onclick: () => store.set({ swapFrom: seg.id }) }),
      el('button', { type: 'button', textContent: 'Tách tại đầu phát', onclick: () => store.edit((project) => splitSegment(project, player.time), describe) }),
      el('button', { type: 'button', className: 'danger', textContent: 'Xóa đoạn', disabled: p.segments.length < 2, onclick: () => store.edit((project) => deleteSegment(project, seg.id), describe) })),
    index > 0 && el('div', { className: 'row' }, el('label', {}, 'Chuyển cảnh vào đoạn này', type)),
    pro && proFields({ store, seg, enter, index }),
  ];
}

function proFields({ store, seg, enter, index }) {
  const lock = el('input', {
    type: 'checkbox', checked: seg.lockSync, id: 'seg-lock',
    onchange: () => { if (!store.edit((p) => setLockSync(p, seg.id, lock.checked), describe)) lock.checked = seg.lockSync; },
  });
  const group = el('input', {
    id: 'seg-group', value: seg.swapGroup ?? '', maxLength: 12, placeholder: 'Không có',
    onchange: () => store.edit((p) => setSwapGroup(p, seg.id, group.value.trim())),
  });
  const cut = enter && el('input', {
    id: 'trans-length', type: 'number', min: 0.1, max: 3, step: 0.1, value: Number(enter.durationSec.toFixed(2)),
    onchange: () => store.edit((p) => setTransition(p, seg.id, enter.type, Math.max(0.1, Number(cut.value) || 0.4)), describe),
  });
  const grid = el('select', { id: 'snap-to', onchange: () => store.setSettings((s) => { s.ripple.snapTo = grid.value; }) },
    el('option', { value: 'beat', textContent: 'Mọi beat' }), el('option', { value: 'downbeat', textContent: 'Phách đầu ô nhịp' }));
  grid.value = store.project.settings.ripple.snapTo;
  const { source, timeRange } = seg;
  return el('div', {},
    el('h3', { textContent: 'Pro' }),
    el('div', { className: 'row' },
      index > 0 && el('label', { className: 'check' }, lock, 'Khóa nhịp (lockSync)'),
      el('label', {}, 'Nhóm đổi chỗ (swapGroup)', group)),
    el('div', { className: 'row' },
      cut && el('label', {}, 'Độ dài chuyển cảnh (giây)', cut),
      el('label', {}, 'Bám vào', grid)),
    el('ul', { className: 'facts' },
      fact('Trên timeline', `${formatLength(timeRange.startSec)} đến ${formatLength(timeRange.endSec)}`),
      fact('Trong file gốc', `${formatLength(source.inSec)} đến ${formatLength(source.outSec)}`),
      source.freezeTailSec > 0 && fact('Giữ khung cuối', formatLength(source.freezeTailSec)),
      fact('Beat neo (anchorBeatId)', seg.anchorBeatId ?? 'Không'),
      fact('Trạng thái render', seg.cacheStatus)));
}

export const fact = (label, value, className = '') =>
  el('li', {}, el('span', { textContent: label }), el('span', { textContent: value, className }));

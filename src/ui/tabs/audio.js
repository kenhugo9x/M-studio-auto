import { addBeat, clearBeats, removeBeat } from '../../core/timeline/beat-tools.js';
import { setBeatGrid } from '../../core/timeline/edit.js';
import { duplicateItem, patchItem, removeItem, spanOf, splitItem } from '../../core/timeline/layer-tools.js';
import { mediaOf, round } from '../../core/timeline/time.js';
import { detectBeatsOf } from '../beat-detect.js';
import { el, formatLength, toast } from '../dom.js';
import { button, check, choices, percent, row, slider, toolStrip } from '../fields.js';
import { describe, warnings } from '../report.js';

export const ROLES = { music: 'Nhạc', voice: 'Tiếng nói', sfx: 'SFX' };
let taps = [];

const seconds = (v) => formatLength(v);

function clipPanel({ store }, clip) {
  const set = (key) => (p, v) => patchItem(p, clip.id, { [key]: v });
  const media = mediaOf(store.project, clip.mediaId);
  const length = clip.timeRange.endSec - clip.timeRange.startSec;
  const longest = Math.min(10, length);
  const span = length * clip.speed;
  return [
    row(
      slider(store, { id: 'music-volume', label: 'Âm lượng', value: Math.min(1, clip.volume), show: percent }, set('volume')),
      slider(store, { id: 'fade-in', label: 'Fade In', value: clip.fadeInSec, max: longest, step: 0.1, show: seconds }, set('fadeInSec')),
      slider(store, { id: 'fade-out', label: 'Fade Out', value: clip.fadeOutSec, max: longest, step: 0.1, show: seconds }, set('fadeOutSec')),
      media.durationSec - span > 0.05 && !clip.speedCurve && slider(store, { id: 'audio-in', label: 'Phát từ giây', value: clip.sourceInSec, max: media.durationSec - span, step: 0.1, show: seconds }, set('sourceInSec'))),
    choices('Loại âm thanh', Object.entries(ROLES), clip.role, (role) => store.edit((p) => patchItem(p, clip.id, { role }), () => `Đã xếp vào nhóm ${ROLES[role]}.`)),
  ];
}

function beatPanel({ store, player }) {
  const p = store.project;
  const [first, second] = p.beatMarkers;
  const bpm = el('input', { id: 'bpm', type: 'number', min: 40, max: 240, step: 0.1, inputMode: 'decimal', value: second ? Number((60 / (second.timeSec - first.timeSec)).toFixed(1)) : 120 });
  const start = el('input', { id: 'first-beat', type: 'number', min: 0, max: 59, step: 0.01, inputMode: 'decimal', value: Number((first?.timeSec ?? 0).toFixed(2)) });
  const apply = (e) => {
    e.preventDefault();
    store.edit((project) => setBeatGrid(project, Number(bpm.value), Number(start.value)), (report, project) =>
      `Đã đặt ${bpm.value} BPM.${project.mode === 'manual' ? ' Các đoạn không bị đổi.' : ` ${describe(report, project)}`}`);
  };
  // Gõ theo nhạc đang phát: khoảng cách trung bình cho BPM, cú gõ đầu cho vị trí beat.
  const tap = () => {
    const now = performance.now();
    if (taps.length && now - taps.at(-1).now > 2000) taps = [];
    taps.push({ now, time: player.time });
    if (taps.length < 4) {
      toast(`Gõ tiếp theo nhạc: ${taps.length}/4`);
      return;
    }
    const step = (taps.at(-1).now - taps[0].now) / (taps.length - 1) / 1000;
    const value = Math.min(240, Math.max(40, Math.round(60 / step)));
    bpm.value = value;
    start.value = round(taps[0].time % (60 / value)).toFixed(2);
    toast(`Khoảng ${value} BPM. Gõ thêm để chính xác hơn, rồi bấm Đặt nhịp.`);
  };
  const removeNear = () => {
    const beat = p.beatMarkers.length ? p.beatMarkers.reduce((a, b) => (Math.abs(b.timeSec - player.time) < Math.abs(a.timeSec - player.time) ? b : a)) : null;
    if (!beat || Math.abs(beat.timeSec - player.time) > 0.3) toast('Đưa đầu phát tới gần mốc cần xóa.', true);
    else store.edit((project) => removeBeat(project, beat.id), () => 'Đã xóa một mốc beat.');
  };
  return [
    row(
      button('Thêm mốc tại đầu phát', () => store.edit((project) => addBeat(project, player.time), () => 'Đã thêm một mốc beat.'), { id: 'beat-add' }),
      button('Xóa mốc gần đầu phát', removeNear, { id: 'beat-remove' }),
      p.beatMarkers.length > 0 && button('Xóa hết mốc', () => store.edit(clearBeats, () => 'Đã xóa hết mốc beat.'), { className: 'danger' })),
    check('beat-edit', 'Kéo mốc beat trên thước timeline', store.beatEdit, (beatEdit) => store.set({ beatEdit })),
    el('h3', { textContent: 'Đặt nhịp đều' }),
    el('form', { className: 'row', onsubmit: apply },
      el('label', {}, 'Tốc độ (BPM)', bpm),
      el('label', {}, 'Beat đầu ở giây', start),
      button('÷2', () => { bpm.value /= 2; }, { ariaLabel: 'Giảm nửa BPM' }),
      button('×2', () => { bpm.value *= 2; }, { ariaLabel: 'Gấp đôi BPM' }),
      button('Gõ nhịp', tap),
      el('button', { type: 'submit', className: 'primary', textContent: 'Đặt nhịp' })),
    el('p', {
      textContent: p.mode === 'manual'
        ? `${p.beatMarkers.length} mốc. Mốc chỉ để hít khi kéo lúc bật "Bám beat"; app không tự cắt hay dời đoạn nào.`
        : 'Đổi nhịp giữ nguyên bản dựng: mỗi đoạn vẫn đứng ở đúng số thứ tự beat của nó. Nếu app đếm nhanh hoặc chậm gấp đôi, bấm ÷2 hoặc ×2 rồi Đặt nhịp.',
    }),
  ];
}

export function audioTab(context) {
  const { store, player, showAdd } = context;
  const p = store.project;
  const clips = [...p.audioClips].sort((a, b) => spanOf(p, a).startSec - spanOf(p, b).startSec);
  const clip = clips.find((c) => c.id === store.itemId) ?? clips.find((c) => c.role === 'music') ?? clips[0];
  const nameOf = (c) => mediaOf(p, c.mediaId).name;
  const add = button('Thêm nhạc, SFX', () => showAdd('audio'), { className: clips.length ? '' : 'primary' });
  if (!clip) return [el('h2', { textContent: 'Chưa có âm thanh' }), row(add), ...beatPanel(context)];
  const run = (action, text = warnings) => () => { player.pause(); store.edit(action, text); };
  const tools = [
    { id: 'clip', icon: 'volume', name: 'Âm lượng, fade' },
    { id: 'beats', icon: 'beat', name: 'Mốc beat' },
    { id: 'detect', icon: 'vfx', name: 'Dò beat', run: () => detectBeatsOf(store, mediaOf(p, clip.mediaId), clip) },
    { id: 'split', icon: 'split', name: 'Tách', run: run((q) => splitItem(q, clip.id, player.time)) },
    { id: 'duplicate', icon: 'copy', name: 'Nhân đôi', run: run((q) => duplicateItem(q, clip.id)) },
    { id: 'delete', icon: 'trash', name: 'Xóa', danger: true, run: run((q) => removeItem(q, clip.id), () => 'Đã xóa âm thanh.') },
  ];
  const { startSec, endSec } = spanOf(p, clip);
  return [
    el('h2', { textContent: `${ROLES[clip.role]}: ${nameOf(clip)}, ${formatLength(startSec)} đến ${formatLength(endSec)}` }),
    toolStrip(store, tools),
    ...(store.tool === 'beats' ? beatPanel(context) : clipPanel(context, clip)),
    clips.length > 1 && choices('Mọi âm thanh', clips.map((c) => [c.id, `${ROLES[c.role]}: ${nameOf(c).slice(0, 20)}`]), clip.id, (id) => store.set({ itemId: id })),
    row(add),
  ];
}

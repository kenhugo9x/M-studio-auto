// Sửa hiệu ứng của template trong một khoảng thời gian. Ngoài khoảng đã chọn, hình giữ y nguyên.
import { ADDABLE, isLive, REEL_FX, reelAt } from '../../core/reel/reel.js';
import { editReelRange, rangeOf } from '../../core/reel/reel-edit.js';
import { totalDuration } from '../../core/timeline/time.js';
import { el } from '../dom.js';
import { button, check, choices, hint, row, select, slider } from '../fields.js';
import { warnings } from '../report.js';

const state = { id: null, range: [0, 0], type: 'all', add: 'flash' };
const clock = (sec) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, '0')}`;

export function reelPanel(context, refresh) {
  const { store, player } = context;
  const p = store.project;
  const total = totalDuration(p);
  if (state.id !== p.id || state.range[1] > total + 0.05 || state.range[1] - state.range[0] < 0.1) {
    Object.assign(state, { id: p.id, type: 'all', range: [Math.min(player.time, Math.max(0, total - 1)), Math.min(total, player.time + 3)] });
  }
  const [from, to] = state.range;
  const { reel } = p;
  const inRange = (x) => x.startSec < to - 1e-6 && x.endSec > from + 1e-6;
  const present = [...new Set(reel.fx.filter((x) => inRange(x) && isLive(reel, x)).map((x) => x.type))];
  if (state.type !== 'all' && !present.includes(state.type)) state.type = 'all';
  const types = state.type === 'all' ? undefined : [state.type];
  const own = reel.fx.filter((x) => inRange(x) && isLive(reel, x) && (!types || types.includes(x.type)));
  const guard = reelAt(reel, from + 1e-3, p.beatMarkers);
  const tone = reel.color.find(inRange);
  const change = (values) => (project) => editReelRange(project, state.range, values);

  const move = (range) => {
    const [a, b] = range.map((v) => Math.max(0, Math.min(total, v)));
    if (b - a < 0.1) return;
    state.range = [a, b];
    refresh();
  };
  const bar = el('div', { className: 'span-bar', ariaHidden: 'true' }, el('i'));
  const paint = (a, b) => Object.assign(bar.firstChild.style, { left: `${(a / total) * 100}%`, width: `${((b - a) / total) * 100}%` });
  paint(from, to);
  const edge = (index, id, label) => {
    const caption = el('span', { textContent: `${label} ${clock(state.range[index])}` });
    const input = el('input', { type: 'range', id, min: 0, max: total, step: 0.1, value: state.range[index] });
    const pair = () => {
      // Kéo mép này vượt qua mép kia thì mép kia được đẩy theo.
      const v = Number(input.value);
      const next = index ? [Math.min(from, v - 0.1), v] : [v, Math.max(to, v + 0.1)];
      if (next[0] < 0) return [0, 0.1];
      if (next[1] > total) return [total - 0.1, total];
      return next;
    };
    input.oninput = () => {
      const next = pair();
      caption.textContent = `${label} ${clock(next[index])}`;
      paint(...next);
      player.pause();
      player.seek(Math.min(next[index], total - 0.05));
    };
    input.onchange = () => move(pair());
    return el('label', {}, caption, input);
  };
  const seg = store.selected;
  const { startSec, endSec } = rangeOf(p, state.range);

  return [
    bar,
    row(edge(0, 'range-from', 'Từ'), edge(1, 'range-to', 'Đến')),
    row(button('Đầu tại vạch phát', () => move([player.time, Math.max(to, player.time + 0.5)]), { id: 'range-here-from' }),
      button('Cuối tại vạch phát', () => move([Math.min(from, player.time - 0.5), player.time]), { id: 'range-here-to' }),
      seg && button(seg.name, () => move([seg.timeRange.startSec, seg.timeRange.endSec]), { id: 'range-seg' }),
      button('Cả video', () => move([0, total]), { id: 'range-all' })),
    present.length > 0 && choices('Loại hiệu ứng', [['all', 'Tất cả hiệu ứng'], ...present.map((type) => [type, REEL_FX[type].name])], state.type, (type) => { state.type = type; refresh(); }),
    own.length > 0
      ? row(slider(store, { id: 'range-level', label: 'Mức hiệu ứng', value: own[0].level, max: 2, step: 0.05 }, (project, v) => editReelRange(project, state.range, { level: v, types })))
      : el('p', { className: 'muted', textContent: 'Khoảng này chưa có hiệu ứng nào.' }),
    tone && row(slider(store, { id: 'range-color', label: 'Mức màu', value: tone.level, max: 1.5, step: 0.05 }, (project, v) => editReelRange(project, state.range, { colorLevel: v }))),
    check('range-faces', 'Giữ nguyên khuôn mặt', guard.faces, (faces) => store.edit(change({ faces }), warnings)),
    check('range-geometry', 'Khóa hình, không méo và không lật', guard.geometry, (geometry) => store.edit(change({ geometry }), warnings)),
    row(select('range-add', 'Thêm vào khoảng', ADDABLE.map((type) => [type, REEL_FX[type].name]), state.add, (value) => { state.add = value; }),
      button('Thêm', () => {
        if (!store.edit(change({ add: state.add }), () => `Đã thêm ${REEL_FX[state.add].name} từ ${clock(startSec)} đến ${clock(endSec)}.`)) return;
        state.type = state.add;
        refresh();
        player.preview({ startSec, endSec });
      }, { id: 'range-add-go', className: 'primary' })),
    row(button('Xem khoảng này', () => player.preview({ startSec, endSec }), { id: 'range-play' }),
      button('Đặt lại khoảng này', () => store.edit(change({ reset: true }), () => 'Đã trả khoảng này về như template.'), { id: 'range-reset' })),
    hint(`${reel.onBeat ? 'Hiệu ứng nảy theo beat của bài nhạc. ' : 'Thêm nhạc thì hiệu ứng tự bám beat của bài. '}Mọi thay đổi chỉ nằm trong khoảng đang chọn. "Giữ nguyên khuôn mặt" tìm mặt ngay trên máy; mặt quay nghiêng nhiều, che kín hoặc quá nhỏ có thể không nhận ra.`),
  ];
}

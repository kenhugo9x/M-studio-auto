import { setBeatGrid, setBeats, setMusic, setMusicVolume } from '../../core/timeline/edit.js';
import { mediaOf, round } from '../../core/timeline/time.js';
import { analyseMusic, AnalyseError } from '../../audio/analyse.js';
import { el, toast } from '../dom.js';
import { describe } from '../report.js';
import { filePicker, readFiles } from './edit.js';

let taps = [];

// Dò beat rồi áp vào dự án. `place` cho phép gộp việc đổi nhạc và đặt beat thành một bước hoàn tác.
async function detect(store, media, place = null) {
  toast(`Đang dò beat của ${media.name}`);
  let result = null;
  try {
    result = await analyseMusic(media);
  } catch (error) {
    if (!(error instanceof AnalyseError)) throw error;
    toast(error.message, true);
  }
  if (!result?.beats.length) {
    if (place) store.edit(place);
    toast('Không thấy nhịp rõ trong bài này. Hãy gõ nhịp hoặc nhập BPM.', true);
    return;
  }
  store.edit((p) => setBeats(place ? place(p).project : p, result.beats, 'auto'), (report, project) =>
    `Dò được ${result.bpm} BPM${result.confidence < 0.25 ? ', nhưng nhịp không rõ, hãy nghe lại' : ''}. ${describe(report, project)}`);
}

export function audioTab({ store, player }) {
  const p = store.project;
  const clip = p.audioClips.find((c) => c.role === 'music' && c.segmentId === null);
  const [first, second] = p.beatMarkers;
  const bpm = el('input', { id: 'bpm', type: 'number', min: 40, max: 240, step: 0.1, inputMode: 'decimal', value: second ? Number((60 / (second.timeSec - first.timeSec)).toFixed(1)) : 120 });
  const start = el('input', { id: 'first-beat', type: 'number', min: 0, max: 59, step: 0.01, inputMode: 'decimal', value: Number((first?.timeSec ?? 0).toFixed(2)) });
  const apply = (e) => {
    e.preventDefault();
    store.edit((project) => setBeatGrid(project, Number(bpm.value), Number(start.value)), (report, project) =>
      `Đã đặt ${bpm.value} BPM. ${describe(report, project)}`);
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
  const volume = el('input', {
    id: 'music-volume', type: 'range', min: 0, max: 1, step: 0.05, value: Math.min(1, clip?.volume ?? 1), disabled: !clip,
    onchange: () => store.edit((project) => setMusicVolume(project, Number(volume.value)), () => 'Đã đổi âm lượng nhạc.'),
  });
  return [
    el('h2', { textContent: clip ? mediaOf(p, clip.mediaId).name : 'Chưa có nhạc' }),
    el('div', { className: 'row' },
      filePicker(clip ? 'Đổi nhạc' : 'Chọn nhạc', 'audio/*', false, async (files) => {
        const [music] = await readFiles(files, ['audio']);
        if (music) await detect(store, music, (project) => setMusic(project, music));
      }),
      clip && el('button', { type: 'button', textContent: 'Dò beat', onclick: () => detect(store, mediaOf(p, clip.mediaId)) }),
      el('label', {}, 'Âm lượng nhạc', volume)),
    el('form', { className: 'row', onsubmit: apply },
      el('label', {}, 'Tốc độ (BPM)', bpm),
      el('label', {}, 'Beat đầu ở giây', start),
      el('button', { type: 'button', textContent: '÷2', ariaLabel: 'Giảm nửa BPM', onclick: () => { bpm.value /= 2; } }),
      el('button', { type: 'button', textContent: '×2', ariaLabel: 'Gấp đôi BPM', onclick: () => { bpm.value *= 2; } }),
      el('button', { type: 'button', textContent: 'Gõ nhịp', onclick: tap }),
      el('button', { type: 'submit', className: 'primary', textContent: 'Đặt nhịp' })),
    el('p', { textContent: 'Đổi nhịp giữ nguyên bản dựng: mỗi đoạn vẫn đứng ở đúng số thứ tự beat của nó. Nếu app đếm nhanh hoặc chậm gấp đôi, bấm ÷2 hoặc ×2 rồi Đặt nhịp.' }),
  ];
}

// Các bảng của mục Âm thanh: hiệu ứng âm thanh, ghi âm, trích tiếng từ video.
import { SFX, SFX_RATE, synth, wavBytes } from '../../core/audio/sfx.js';
import { extractAudio } from '../../core/timeline/clip-tools.js';
import { addAudio } from '../../core/timeline/layer-tools.js';
import { mediaOf, totalDuration } from '../../core/timeline/time.js';
import { decodeRecording, Recorder, sfxMedia, wavMedia } from '../../media/sounds.js';
import { el, formatTime, icon, toast } from '../dom.js';
import { button, choices, row } from '../fields.js';
import { pickFiles, readFiles } from '../media-pick.js';
import { openSheet } from '../sheet.js';

const MAX_RECORD_SEC = 300;
const needClips = (store) => {
  if (totalDuration(store.project)) return true;
  toast('Hãy thêm video hoặc ảnh trước, rồi mới thêm âm thanh.', true);
  return false;
};
const put = (store, media, role, at, text) => {
  if (store.edit((p) => addAudio(p, media, role, at), () => text)) store.set({ tab: 'audio', tool: null });
};

let group = 'all';

export function openSfx({ store, player }) {
  if (!needClips(store)) return;
  player.pause();
  const at = player.time;
  const list = el('div', { className: 'sfx' });
  const sound = new Audio();
  let playing = null;
  const release = () => { if (sound.src) URL.revokeObjectURL(sound.src); };
  const listen = (item) => {
    release();
    sound.src = URL.createObjectURL(new Blob([wavBytes(synth(item.id), SFX_RATE)], { type: 'audio/wav' }));
    playing = item.id;
    sound.play().catch(() => { playing = null; render(); });
    render();
  };
  sound.onended = () => { playing = null; render(); };
  const use = async (item) => {
    dialog.close();
    try {
      // Tiếng đã có trong dự án thì dùng lại tệp cũ.
      const media = store.project.media.find((m) => m.name === item.name && Math.abs(m.durationSec - item.lengthSec) < 0.01) ?? await sfxMedia(item);
      put(store, media, 'sfx', at, `Đã thêm "${item.name}" tại đầu phát.`);
    } catch (error) {
      toast(error.message, true);
    }
  };
  const render = () => list.replaceChildren(
    choices('Nhóm', [['all', 'Tất cả'], ...new Set(SFX.map((s) => s.group))].map((g) => (Array.isArray(g) ? g : [g, g])), group, (value) => { group = value; render(); }),
    ...SFX.filter((s) => group === 'all' || s.group === group).map((item) => el('div', { className: 'sfx-row' },
      el('button', { type: 'button', className: 'icon', id: `sfx-play-${item.id}`, ariaLabel: `Nghe ${item.name}`, onclick: () => (playing === item.id ? (sound.pause(), playing = null, render()) : listen(item)) }, icon(playing === item.id ? 'pause' : 'play')),
      el('span', {}, item.name, el('small', { textContent: `${item.lengthSec.toLocaleString('vi')} giây` })),
      button('Thêm', () => use(item), { id: `sfx-add-${item.id}` }))));
  const dialog = openSheet('Hiệu ứng âm thanh', [list, el('p', { className: 'muted', textContent: 'Âm thanh do app tự tạo ngay trên máy, dùng không cần mạng và không vướng bản quyền.' })], {
    id: 'sfx-sheet', onClose: () => { sound.pause(); release(); },
  });
  render();
}

export function openRecorder({ store, player }) {
  if (!needClips(store)) return;
  player.pause();
  const from = player.time;
  const recorder = new Recorder();
  const clock = el('b', { textContent: formatTime(0) });
  const meter = el('i');
  const body = el('div', { className: 'record' });
  const review = new Audio();
  let state = 'idle';
  let take = null;
  let began = 0;
  let frame = 0;
  let closed = false;

  const tick = () => {
    if (state !== 'recording') return;
    const sec = (performance.now() - began) / 1000;
    clock.textContent = formatTime(sec);
    meter.style.setProperty('--level', recorder.level);
    if (sec >= MAX_RECORD_SEC) stop();
    else frame = requestAnimationFrame(tick);
  };
  const start = async () => {
    state = 'opening';
    render();
    try {
      if (!recorder.stream) await recorder.open();
      if (closed) { recorder.close(); return; }
      await recorder.start();
    } catch (error) {
      state = 'idle';
      render(error.message);
      return;
    }
    began = performance.now();
    state = 'recording';
    // Video chạy theo để lồng tiếng đúng chỗ, nhưng câm để micro không thu lại tiếng loa.
    player.hush = true;
    player.seek(from);
    if (from < totalDuration(store.project) - 0.2) player.play();
    render();
    tick();
  };
  const stop = async () => {
    state = 'reading';
    cancelAnimationFrame(frame);
    render();
    player.pause();
    player.hush = false;
    player.seek(from);
    try {
      const blob = await recorder.stop();
      take = await decodeRecording(blob);
      review.src = URL.createObjectURL(blob);
      state = 'done';
      render();
    } catch {
      state = 'idle';
      render('Bản ghi quá ngắn hoặc máy không đọc được. Hãy ghi lại.');
    }
  };
  const use = async () => {
    dialog.close();
    try {
      const count = store.project.audioClips.filter((c) => mediaOf(store.project, c.mediaId).name.startsWith('Bản ghi âm')).length + 1;
      put(store, await wavMedia(take.samples, take.rate, `Bản ghi âm ${count}`), 'voice', from, 'Đã thêm bản ghi âm tại đầu phát.');
    } catch (error) {
      toast(error.message, true);
    }
  };
  const render = (problem = '') => {
    const on = state === 'recording';
    body.replaceChildren(...[
      el('div', { className: `record-clock${on ? ' on' : ''}` }, clock, meter),
      problem && el('p', { className: 'warn', role: 'alert', textContent: problem }),
      state === 'done' ? row(
        el('button', { type: 'button', id: 'record-play', onclick: () => { if (review.paused) review.play(); else review.pause(); } }, icon('play'), 'Nghe lại'),
        button('Ghi lại', () => { review.pause(); start(); }, { id: 'record-again' }),
        button('Dùng bản ghi', use, { id: 'record-use', className: 'primary' }))
        : row(button({ idle: 'Bắt đầu ghi', opening: 'Đang mở micro', recording: 'Dừng ghi', reading: 'Đang xử lý' }[state], () => (on ? stop() : start()), {
          id: 'record-go', className: on ? 'danger' : 'primary', disabled: state === 'opening' || state === 'reading',
        })),
      el('p', { className: 'muted', textContent: `Bản ghi đặt từ giây ${formatTime(from)}. Lúc ghi, video chạy theo và tắt tiếng để micro không thu lẫn.` }),
    ].filter(Boolean));
  };
  const dialog = openSheet('Ghi âm', body, {
    id: 'record-sheet',
    onClose: () => {
      closed = true;
      state = 'closed';
      cancelAnimationFrame(frame);
      review.pause();
      if (review.src) URL.revokeObjectURL(review.src);
      recorder.close();
      if (player.hush) { player.pause(); player.hush = false; player.seek(from); }
    },
  });
  render();
}

// Tiếng của đoạn đang nằm dưới đầu phát thành một thanh riêng, đoạn video tắt tiếng.
export function extractHere({ store, player }) {
  player.pause();
  const { segments } = store.project;
  const seg = segments.find((s) => player.time >= s.timeRange.startSec && player.time < s.timeRange.endSec) ?? segments.at(-1);
  const media = seg && mediaOf(store.project, seg.source.mediaId);
  if (!media?.hasAudio || media.kind !== 'video' || seg.source.freeze || seg.source.muted) {
    toast(seg ? `${seg.name} không có tiếng để trích. Hãy đưa đầu phát tới một đoạn video có tiếng.` : 'Dự án chưa có video nào.', true);
    return;
  }
  if (store.edit((p) => extractAudio(p, seg.id), () => `Đã trích tiếng của ${seg.name} thành một thanh riêng.`)) store.set({ tab: 'audio', tool: null });
}

export function extractFile({ store, player }) {
  if (!needClips(store)) return;
  player.pause();
  const at = player.time;
  pickFiles('video/*', false, async (files) => {
    const [media] = await readFiles(files, ['video']);
    if (media) put(store, media, 'voice', at, `Đã lấy tiếng của ${media.name}.`);
  });
}

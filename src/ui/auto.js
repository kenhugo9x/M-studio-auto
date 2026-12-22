// Màn hình 1-Tap Auto: chọn media, nhạc rồi bấm một nút.
import { buildAuto } from '../core/auto/auto-edit.js';
import { BUILTIN_LUTS } from '../core/lut/builtin.js';
import { mediaOf, totalDuration } from '../core/timeline/time.js';
import { analyseMusic, AnalyseError } from '../audio/analyse.js';
import { el, formatLength, toast } from './dom.js';
import { filePicker, readFiles } from './tabs/edit.js';

const LENGTHS = [['', 'Vừa với media'], ['15', '15 giây'], ['30', '30 giây'], ['60', '1 phút'], ['180', '3 phút'], ['300', '5 phút']];

export function openAuto({ store, player, templates }) {
  const p = store.project;
  const isSample = p.id === 'proj_demo';
  const oldClip = p.audioClips.find((c) => c.role === 'music' && c.segmentId === null);
  const used = new Set(p.segments.map((s) => s.source.mediaId));
  const state = {
    clips: isSample ? [] : p.media.filter((m) => used.has(m.id)),
    music: isSample || !oldClip ? null : mediaOf(p, oldClip.mediaId),
    beats: isSample || !oldClip ? null : p.beatMarkers.map(({ timeSec, strength, isDownbeat }) => ({ timeSec, strength, isDownbeat })),
    template: templates[0],
    busy: false,
  };

  const clipNote = el('p', { className: 'muted' });
  const musicNote = el('p', { className: 'muted' });
  const title = el('input', { id: 'auto-title', maxLength: 60, placeholder: 'Không bắt buộc' });
  const length = el('select', { id: 'auto-length' }, LENGTHS.map(([value, textContent]) => el('option', { value, textContent })));
  const go = el('button', { id: 'auto-go', type: 'button', className: 'primary', onclick: build });
  const styles = el('div', { className: 'choices', role: 'group', ariaLabel: 'Phong cách' }, templates.map((t) =>
    el('button', { type: 'button', textContent: t.name, onclick: () => { state.template = t; refresh(); } })));

  function refresh() {
    clipNote.textContent = state.clips.length ? `${state.clips.length} tệp: ${state.clips.map((m) => m.name).join(', ')}` : 'Chưa chọn tệp nào';
    [...styles.children].forEach((b, i) => b.setAttribute('aria-pressed', templates[i] === state.template));
    go.disabled = state.busy || !state.clips.length;
    go.textContent = state.busy ? 'Đang chuẩn bị' : 'Dựng ngay';
  }

  async function during(work) {
    state.busy = true;
    refresh();
    try {
      await work();
    } finally {
      state.busy = false;
      refresh();
    }
  }

  const pickClips = (files) => during(async () => {
    const items = await readFiles(files, ['video', 'image']);
    if (items.length) state.clips = items;
  });

  const pickMusic = ([file]) => during(async () => {
    const [music] = await readFiles([file], ['audio']);
    if (!music) return;
    Object.assign(state, { music, beats: null });
    musicNote.textContent = `${music.name}: đang dò beat`;
    try {
      const result = await analyseMusic(music);
      state.beats = result.beats;
      musicNote.textContent = result.beats.length
        ? `${music.name}: ${result.bpm} BPM${result.confidence < 0.25 ? ', nhịp không rõ nên có thể lệch' : ''}`
        : `${music.name}: không thấy nhịp, sẽ cắt đều theo 120 BPM`;
    } catch (error) {
      if (!(error instanceof AnalyseError)) throw error;
      musicNote.textContent = `${error.message} Sẽ cắt đều theo 120 BPM.`;
    }
  });

  function build() {
    const { clips, music, beats, template } = state;
    const lut = template.lut ? BUILTIN_LUTS.find((l) => l.id === `lut_${template.lut}`) : null;
    const report = store.edit((project) => buildAuto(project, {
      clips, music, beats, template, lut, title: title.value, lengthSec: length.value ? Number(length.value) : null,
    }), (_, project) => `Đã dựng ${project.segments.length} đoạn, dài ${formatLength(totalDuration(project))}.`);
    if (!report) return;
    dialog.close();
    store.set({ tab: 'export', selectedId: store.project.segments[0].id });
    player.seek(0);
    player.play();
  }

  const dialog = el('dialog', { id: 'auto', ariaLabel: '1-Tap Auto' },
    el('h2', { textContent: '1-Tap Auto' }),
    filePicker('Chọn video, ảnh', 'video/*,image/*', true, pickClips), clipNote,
    filePicker('Chọn nhạc', 'audio/*', false, pickMusic), musicNote,
    el('p', { textContent: 'Phong cách' }), styles,
    el('div', { className: 'row' }, el('label', {}, 'Độ dài', length), el('label', {}, 'Tiêu đề', title)),
    go, el('button', { type: 'button', textContent: 'Hủy', onclick: () => dialog.close() }));
  musicNote.textContent = state.music ? state.music.name : 'Không có nhạc: cắt đều theo 120 BPM';
  refresh();
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  player.pause();
  dialog.showModal();
}

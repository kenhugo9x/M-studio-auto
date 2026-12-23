// Màn hình 1-Tap Auto: chọn media, nhạc rồi bấm một nút.
import { buildAuto } from '../core/auto/auto-edit.js';
import { aspectOf, ASPECTS } from '../core/project/defaults.js';
import { mediaOf, totalDuration } from '../core/timeline/time.js';
import { beatsOfMedia } from '../core/timeline/rhythm.js';
import { analyseMusic, AnalyseError } from '../audio/analyse.js';
import { blankProject } from './confirm.js';
import { el, formatLength, toast } from './dom.js';
import { button } from './fields.js';
import { filePicker, readFiles } from './media-pick.js';
import { allPacks, mineGrid, packGrid, shortfall } from './drawers/templates.js';

const LENGTHS = [['', 'Theo gói'], ['180', '3 phút'], ['300', '5 phút']];

// `fresh`: tạo dự án mới, dự án Auto đang dựng được cất vào danh sách. `browse`: mở sẵn thư viện gói.
export function openAuto(context, pack = null, { fresh = false, browse = false } = {}) {
  const { store, player, templates } = context;
  const p = fresh ? blankProject('auto') : store.project;
  const isSample = p.id === 'proj_demo';
  const oldClip = p.audioClips.find((c) => c.role === 'music' && c.segmentId === null);
  // Dựng mới thì lấy lại tệp gốc của các đoạn đang đảo chiều.
  const used = new Set(p.segments.map((s) => mediaOf(p, s.source.mediaId)).map((m) => m.reversedFrom?.mediaId ?? m.id));
  const state = {
    clips: isSample ? [] : p.media.filter((m) => used.has(m.id)),
    music: isSample || !oldClip ? null : mediaOf(p, oldClip.mediaId),
    beats: isSample || !oldClip ? null : beatsOfMedia(mediaOf(p, oldClip.mediaId)) ?? p.beatMarkers.map(({ timeSec, strength, isDownbeat }) => ({ timeSec, strength, isDownbeat })),
    pack: pack ?? allPacks(templates).find((x) => x.id === p.template?.packId) ?? allPacks(templates)[0],
    open: browse,
    busy: false,
  };

  const clipNote = el('p', { className: 'muted' });
  const musicNote = el('p', { className: 'muted' });
  const lines = el('textarea', { id: 'auto-lines', rows: 2, maxLength: 600, value: p.template?.lines.join('\n') ?? '', placeholder: 'Không bắt buộc. Dòng đầu là tiêu đề, mỗi dòng sau là một câu' });
  const aspect = el('select', { id: 'auto-aspect' }, Object.keys(ASPECTS).map((value) => el('option', { value, textContent: value })));
  aspect.value = pack?.aspect ?? aspectOf(p.settings) ?? '9:16';
  const length = el('select', { id: 'auto-length' }, LENGTHS.map(([value, textContent]) => el('option', { value, textContent })));
  const go = el('button', { id: 'auto-go', type: 'button', className: 'primary', onclick: build });
  const folder = button('', () => { state.open = !state.open; refresh(); }, { id: 'auto-packs' });
  const packNote = el('p', { id: 'auto-pack-note', className: 'muted' });
  const list = el('div');
  const pick = (picked) => {
    Object.assign(state, { pack: picked, open: false });
    if (picked.aspect) aspect.value = picked.aspect;
    refresh();
  };

  function refresh() {
    clipNote.textContent = state.clips.length ? `${state.clips.length} tệp: ${state.clips.map((m) => m.name).join(', ')}` : 'Chưa chọn tệp nào';
    folder.textContent = `Templates: ${state.pack.label ? `${state.pack.label} ${state.pack.lengthSec}s` : state.pack.name} ▾`;
    folder.setAttribute('aria-expanded', state.open);
    packNote.textContent = state.pack.mine ? '' : state.pack.note;
    list.replaceChildren(...(state.open ? [packGrid(templates, state.pack.id, pick), el('h3', { textContent: 'Template của tôi' }), mineGrid(context, state.pack.id, pick, refresh)] : []));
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

  async function build() {
    const { clips, music, beats } = state;
    const options = { clips, music, beats, pack: state.pack, lines: lines.value.split('\n'), aspect: aspect.value, lengthSec: length.value ? Number(length.value) : null };
    if (fresh) {
      if (!(await context.openProject(buildAuto(p, options).project))) return;
      dialog.close();
      const short = shortfall(store.project, state.pack);
      if (short) toast(short.trim());
      player.play();
      return;
    }
    const report = store.edit((project) => buildAuto(project, options), (_, project) => `Đã dựng ${project.segments.length} đoạn, dài ${formatLength(totalDuration(project))}.${shortfall(project, state.pack)}`);
    if (!report) return;
    dialog.close();
    store.set({ tab: null, tool: null, drawer: null, itemId: null, selectedId: store.project.segments[0].id });
    player.seek(0);
    player.play();
  }

  const dialog = el('dialog', { id: 'auto', ariaLabel: '1-Tap Auto' },
    el('h2', { textContent: '1-Tap Auto' }),
    filePicker('Chọn video, ảnh', 'video/*,image/*', true, pickClips), clipNote,
    filePicker('Chọn nhạc', 'audio/*', false, pickMusic), musicNote,
    folder, packNote, list,
    el('div', { className: 'row' }, el('label', {}, 'Khung hình', aspect), el('label', {}, 'Độ dài', length)),
    el('label', {}, 'Chữ trong video', lines),
    go, el('button', { type: 'button', textContent: 'Hủy', onclick: () => dialog.close() }));
  musicNote.textContent = state.music ? state.music.name : 'Không có nhạc: cắt đều theo 120 BPM';
  refresh();
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  player.pause();
  dialog.showModal();
}

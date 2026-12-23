// Nhập phụ đề, lời bài hát và phụ đề đặt giờ theo tiếng nói. Mọi việc chạy trên máy.
import { mergeSpans, spansOnTimeline, speechSpans } from '../../core/audio/speech.js';
import { planVoices } from '../../core/audio/mix.js';
import { decodeText, placeLines, placeLyrics, readCaptions, splitLines, toSrt } from '../../core/text/captions.js';
import { addSubtitles, CAPTION_STYLES, restyleSubtitles, subtitlesOf } from '../../core/text/styles.js';
import { spanOf } from '../../core/timeline/layer-tools.js';
import { mediaOf, totalDuration } from '../../core/timeline/time.js';
import { analyseMusic, AnalyseError, decodeMono, RATE } from '../../audio/analyse.js';
import { el, toast } from '../dom.js';
import { button, check, row } from '../fields.js';
import { filePicker } from '../media-pick.js';
import { openSheet } from '../sheet.js';
import { styleCards } from './art-tools.js';

const ACCEPT = '.srt,.vtt,.txt,.lrc,.ass,.ssa,text/plain,application/x-subrip,text/vtt';
const styleBy = (id) => CAPTION_STYLES.find((s) => s.id === id);
let lastStyle = 'clean';

const ready = (store) => {
  if (totalDuration(store.project)) return true;
  toast('Hãy thêm video hoặc ảnh trước, rồi mới thêm phụ đề.', true);
  return false;
};
const wholeVideo = (p) => [{ startSec: 0, endSec: totalDuration(p) }];

function put(store, cues, { replace, style = lastStyle, note = '' }) {
  let outside = 0;
  const done = store.edit((p) => {
    const result = addSubtitles(p, cues, styleBy(style), { replace });
    outside = result.outside;
    return result;
  }, () => [`Đã thêm ${cues.length - outside} câu phụ đề.`, outside > 0 && `Bỏ ${outside} câu nằm ngoài độ dài video.`, note].filter(Boolean).join(' '));
  if (done) store.set({ tab: 'caption', tool: 'cues', itemId: null });
  return done;
}

// Ô "thay phụ đề cũ" chỉ hiện khi dự án đã có phụ đề.
const replacer = (store, state) => subtitlesOf(store.project).length > 0
  && check('sub-replace', `Thay ${subtitlesOf(store.project).length} câu phụ đề đang có`, state.replace, (value) => { state.replace = value; });

export function openImport({ store, player }) {
  if (!ready(store)) return;
  player.pause();
  const state = { replace: true };
  const box = el('textarea', { id: 'sub-text', rows: 5, placeholder: 'Hoặc dán nội dung phụ đề vào đây, mỗi dòng một câu' });
  const use = (raw) => {
    const { cues, lines } = readCaptions(raw);
    if (!cues && !lines.length) {
      toast('Không thấy câu nào để nhập.', true);
      return;
    }
    dialog.close();
    put(store, cues ?? placeLines(lines, wholeVideo(store.project)), { replace: state.replace, note: cues ? '' : 'Nội dung không có mốc giờ nên các câu được rải đều, hãy kéo lại cho khớp.' });
  };
  const dialog = openSheet('Nhập phụ đề', [
    row(filePicker('Chọn tệp SRT, VTT, LRC, TXT', ACCEPT, false, async ([file]) => {
      if (file.size > 2e6) toast('Tệp này quá lớn, có lẽ không phải tệp phụ đề.', true);
      else use(decodeText(await file.arrayBuffer()));
    }, 'primary')),
    el('label', {}, 'Dán nội dung', box),
    replacer(store, state),
    row(button('Nhập nội dung đã dán', () => use(box.value), { id: 'sub-paste' })),
  ].filter(Boolean), { id: 'import-sheet' });
}

// Quãng có tiếng nói trên timeline: ưu tiên thanh giọng nói, không có thì lấy tiếng của video.
async function findSpeech(p) {
  const voices = planVoices(p);
  const roleOf = new Map(p.audioClips.map((c) => [c.id, c.role]));
  const spoken = voices.filter((v) => roleOf.get(v.id) === 'voice');
  const used = spoken.length ? spoken : voices.filter((v) => !roleOf.has(v.id));
  const found = new Map();
  for (const { mediaId } of used) if (!found.has(mediaId)) found.set(mediaId, speechSpans(await decodeMono(mediaOf(p, mediaId)), RATE));
  return mergeSpans(used.flatMap((v) => spansOnTimeline(v, found.get(v.mediaId))));
}

export function openAuto({ store, player }) {
  if (!ready(store)) return;
  player.pause();
  const state = { replace: true };
  const box = el('textarea', { id: 'auto-text', rows: 5, placeholder: 'Dán lời thoại vào đây, mỗi dòng một câu. Để trống thì app tạo sẵn các ô trống.' });
  const run = async () => {
    go.disabled = true;
    go.textContent = 'Đang nghe tiếng trong video';
    const p = store.project;
    try {
      const spans = await findSpeech(p);
      if (!spans.length) {
        toast('Không tìm thấy tiếng nói trong dự án. Nếu đã có lời, hãy dùng "Nhập phụ đề".', true);
        return;
      }
      const lines = splitLines(box.value);
      // Quãng nói dài được chia thành các ô khoảng 3 giây để dễ gõ.
      const blanks = spans.flatMap(({ startSec, endSec }) => {
        const count = Math.max(1, Math.round((endSec - startSec) / 3));
        const step = (endSec - startSec) / count;
        return Array.from({ length: count }, (_, i) => ({ startSec: startSec + i * step, endSec: startSec + (i + 1) * step }));
      }).map((span, i) => ({ ...span, text: `Câu ${i + 1}` }));
      if (dialog.open) dialog.close();
      put(store, lines.length ? placeLines(lines, spans) : blanks, { replace: state.replace, note: lines.length ? 'Nghe lại và sửa câu nào lệch.' : 'Gõ lời vào từng ô.' });
    } catch (error) {
      if (!(error instanceof AnalyseError)) throw error;
      toast(error.message, true);
    } finally {
      go.disabled = false;
      go.textContent = 'Tạo phụ đề';
    }
  };
  const go = button('Tạo phụ đề', run, { id: 'auto-go', className: 'primary' });
  const dialog = openSheet('Phụ đề tự động', [
    el('p', { className: 'caution', textContent: 'App chưa tự nghe ra chữ: việc đó cần máy chủ AI, mà app chạy hoàn toàn trên máy. App tìm chỗ có tiếng nói và đặt sẵn giờ cho từng câu, còn lời do bạn dán hoặc gõ.' }),
    el('label', {}, 'Lời thoại', box), replacer(store, state), row(go),
  ].filter(Boolean), { id: 'autosub-sheet' });
}

export function openLyrics({ store, player }) {
  if (!ready(store)) return;
  player.pause();
  const state = { replace: true, beats: true };
  const p = store.project;
  const music = p.audioClips.find((c) => c.role === 'music');
  const box = el('textarea', { id: 'lyric-text', rows: 6, placeholder: 'Dán lời bài hát, mỗi dòng một câu' });
  const use = async (raw) => {
    const { cues, lines } = readCaptions(raw);
    const span = music ? spanOf(p, music) : wholeVideo(p)[0];
    if (cues) {
      // Giờ trong tệp .lrc tính theo bài hát, còn bài hát có thể bị cắt đầu hoặc đặt lệch trên timeline.
      const move = (t) => (music ? (t - music.sourceInSec) / music.speed + span.startSec : t);
      dialog.close();
      put(store, cues.map((c) => ({ ...c, startSec: move(c.startSec), endSec: move(c.endSec) })), { replace: state.replace, style: 'lyric' });
      return;
    }
    if (!lines.length) {
      toast('Hãy dán lời bài hát trước.', true);
      return;
    }
    let beats = state.beats ? p.beatMarkers : [];
    if (state.beats && !beats.length && music) {
      go.disabled = true;
      go.textContent = 'Đang dò nhịp';
      const result = await analyseMusic(mediaOf(p, music.mediaId)).catch(() => null);
      beats = (result?.beats ?? []).map((b) => ({ timeSec: (b.timeSec - music.sourceInSec) / music.speed + span.startSec }));
    }
    if (dialog.open) dialog.close();
    put(store, placeLyrics(lines, span, beats), { replace: state.replace, style: 'lyric', note: beats.length ? 'Đầu câu đã khớp vào beat gần nhất.' : 'Các câu được rải đều, hãy kéo lại cho khớp.' });
  };
  const go = button('Đặt lời lên video', () => use(box.value), { id: 'lyric-go', className: 'primary' });
  const dialog = openSheet('Lời bài hát', [
    el('p', { className: 'caution', textContent: 'App không tự nghe ra lời hát khi không có máy chủ AI. Tệp .lrc có sẵn giờ sẽ khớp đúng từng câu; lời dán tay được rải theo nhạc rồi bám vào beat.' }),
    row(filePicker('Chọn tệp .lrc', '.lrc,.txt,.srt,text/plain', false, async ([file]) => use(decodeText(await file.arrayBuffer())))),
    el('label', {}, 'Lời bài hát', box),
    check('lyric-beat', 'Bám đầu câu vào beat', state.beats, (value) => { state.beats = value; }),
    replacer(store, state), row(go),
  ].filter(Boolean), { id: 'lyric-sheet' });
}

export function openCaptionStyles({ store }) {
  const all = subtitlesOf(store.project);
  const dialog = openSheet('Mẫu phụ đề', [
    el('p', { className: 'muted', textContent: all.length ? `Đổi kiểu cho cả ${all.length} câu, giữ nguyên lời và giờ.` : 'Chưa có phụ đề. Kiểu bạn chọn sẽ dùng cho lần nhập sau.' }),
    styleCards(store, CAPTION_STYLES, (preset) => {
      lastStyle = preset.id;
      dialog.close();
      if (all.length) store.edit((p) => restyleSubtitles(p, preset), () => `Đã đổi ${all.length} câu sang kiểu ${preset.name}.`);
      else toast(`Phụ đề thêm sau này sẽ dùng kiểu ${preset.name}.`);
    }),
  ], { id: 'substyle-sheet' });
}

export function saveSrt({ store }) {
  const p = store.project;
  const url = URL.createObjectURL(new Blob([toSrt(subtitlesOf(p).map((t) => ({ ...spanOf(p, t), text: t.text })))], { type: 'application/x-subrip' }));
  el('a', { href: url, download: `${p.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'M-Studio Auto'}.srt` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Mẫu văn bản và mẫu phụ đề dựng sẵn: chỉ là thông số của lớp chữ nên chỉnh tiếp được như chữ thường.
import { hasRhythm, loopLink } from '../timeline/rhythm.js';
import { noLoop } from '../animation/motions.js';
import { defaultTextStyle } from '../project/defaults.js';
import { apply, newId } from '../timeline/edit.js';
import { addText, findItem } from '../timeline/layer-tools.js';
import { EditError, round, snapFrame, totalDuration } from '../timeline/time.js';

const look = (fontFamily, sizePx, color, { stroke = null, strokePx = 0, shadow = null, back = null } = {}) => ({
  fontFamily, sizePx, color, strokeColor: stroke ?? '#000000', strokePx: stroke ? strokePx || 6 : 0,
  ...(shadow && { shadow: { color: '#000000', opacity: 0.8, blurPx: 14, offsetPx: 6, ...shadow } }),
  ...(back && { background: { color: '#000000', opacity: 0.7, radiusPx: 20, paddingPx: 24, ...back } }),
});

// [mã, tên, chữ mẫu, kiểu, vào, ra, lặp, vị trí dọc]
const make = ([id, name, sample, style, enter = 'fade', exit = 'fade', loop = null, y = 0.5]) => ({ id, name, sample, style, enter, exit, loop, y });

export const TEXT_STYLES = [
  ['gold', 'Vàng nổi', 'Tiêu đề', look('Be Vietnam Pro', 130, '#F5C542', { stroke: '#0B0B0D', strokePx: 10 }), 'pop', 'fade'],
  ['label', 'Nhãn vàng', 'Nổi bật', look('Be Vietnam Pro', 96, '#0B0B0D', { back: { color: '#F5C542', opacity: 1, radiusPx: 14, paddingPx: 30 } }), 'slideUp', 'fade'],
  ['poster', 'Áp phích', 'SỰ KIỆN', look('Oswald', 170, '#FFFFFF', { shadow: {} }), 'zoomOut', 'zoomIn'],
  ['comic', 'Truyện tranh', 'BÙM!', look('Bangers', 190, '#FFE14D', { stroke: '#C4162A', strokePx: 14 }), 'pop', 'pop', ['shake', 0.5]],
  ['neon', 'Đèn neon', 'Đêm nay', look('Dancing Script', 170, '#FFFFFF', { stroke: '#FF2E97', strokePx: 4, shadow: { color: '#FF2E97', opacity: 1, blurPx: 40, offsetPx: 0 } }), 'fade', 'fade', ['breathe', 6]],
  ['wedding', 'Thiệp cưới', 'Trăm năm', look('Charm', 150, '#FFF3E0', { shadow: { opacity: 0.5 } }), 'fade', 'fade'],
  ['editorial', 'Tạp chí', 'Mùa thu', look('Playfair Display', 140, '#FFFFFF'), 'slideRight', 'slideRight'],
  ['typed', 'Gõ máy', 'Ngày 12 tháng 5', look('Be Vietnam Pro', 80, '#FFFFFF', { back: { opacity: 0.75, radiusPx: 8 } }), 'typewriter', 'fade'],
  ['news', 'Bản tin', 'Tin nhanh', look('Oswald', 96, '#FFFFFF', { back: { color: '#C4162A', opacity: 1, radiusPx: 0, paddingPx: 26 } }), 'slideLeft', 'slideLeft', null, 0.8],
  ['price', 'Giá sốc', 'GIẢM 50%', look('Bangers', 180, '#FFFFFF', { stroke: '#E0301E', strokePx: 12, back: { color: '#FFD400', opacity: 1, radiusPx: 40, paddingPx: 36 } }), 'pop', 'fade', ['pulse', 0.8]],
  ['quote', 'Trích dẫn', '“Cứ đi rồi sẽ tới”', look('Playfair Display', 92, '#FFF3E0', { back: { opacity: 0.45, radiusPx: 24, paddingPx: 36 } }), 'fade', 'fade'],
  ['place', 'Địa điểm', 'Đà Lạt', look('Be Vietnam Pro', 76, '#FFFFFF', { shadow: { opacity: 0.9, blurPx: 10 } }), 'slideUp', 'fade', null, 0.84],
].map(make);

export const CAPTION_STYLES = [
  ['clean', 'Viền đen', 'Phụ đề mẫu', look('Be Vietnam Pro', 68, '#FFFFFF', { stroke: '#000000', strokePx: 7 }), 'none', 'none', null, 0.8],
  ['boxed', 'Nền đen', 'Phụ đề mẫu', look('Be Vietnam Pro', 60, '#FFFFFF', { back: { opacity: 0.72, radiusPx: 14, paddingPx: 20 } }), 'none', 'none', null, 0.8],
  ['yellow', 'Vàng phim', 'Phụ đề mẫu', look('Be Vietnam Pro', 66, '#F5C542', { stroke: '#000000', strokePx: 7 }), 'none', 'none', null, 0.82],
  ['big', 'Chữ to giữa', 'Phụ đề mẫu', look('Oswald', 104, '#FFFFFF', { stroke: '#000000', strokePx: 10 }), 'pop', 'none', null, 0.62],
  ['shadow', 'Bóng mềm', 'Phụ đề mẫu', look('Be Vietnam Pro', 66, '#FFFFFF', { shadow: { opacity: 1, blurPx: 18, offsetPx: 4 } }), 'fade', 'fade', null, 0.8],
  ['lyric', 'Lời bài hát', 'Phụ đề mẫu', look('Dancing Script', 104, '#FFFFFF', { shadow: { opacity: 0.9, blurPx: 22 } }), 'fade', 'fade', null, 0.7],
  ['pill', 'Vàng nền', 'Phụ đề mẫu', look('Be Vietnam Pro', 60, '#0B0B0D', { back: { color: '#F5C542', opacity: 1, radiusPx: 40, paddingPx: 24 } }), 'none', 'none', null, 0.8],
  ['comicSub', 'Vui nhộn', 'Phụ đề mẫu', look('Bangers', 92, '#FFFFFF', { stroke: '#2B59FF', strokePx: 10 }), 'bounce', 'none', null, 0.78],
].map(make);

const phase = (preset, durationSec, easingId) => ({ preset, durationSec: preset === 'none' ? 0 : durationSec, easingId });

// Lớp chữ mẫu để vẽ thẻ xem trước.
export function sampleLayer(p, preset) {
  const item = { id: 'sample', kind: 'title', text: preset.sample, words: [], transform: { position: { x: 0.5, y: 0.5 }, scale: 1, rotation: 0, opacity: 1 } };
  dress(p, item, preset, { move: false });
  return item;
}

function dress(p, item, preset, { move = true } = {}) {
  const base = defaultTextStyle();
  item.style = { ...base, ...structuredClone(preset.style), align: 'center', shadow: { ...base.shadow, ...preset.style.shadow }, background: { ...base.background, ...preset.style.background } };
  const quick = item.kind === 'subtitle' ? 0.15 : 0.4;
  item.enter = phase(preset.enter, quick, p.easing[0].id);
  item.exit = phase(preset.exit, quick, p.easing.at(-1).id);
  item.loop = preset.loop ? { preset: preset.loop[0], periodSec: preset.loop[1], ...(hasRhythm(p) && loopLink(preset.loop[0])) } : noLoop();
  if (move) item.transform.position = { x: 0.5, y: preset.y };
}

// Thêm một lớp chữ theo mẫu tại đầu phát.
export function addStyledText(project, atSec, preset) {
  const added = addText(project, atSec, preset.sample);
  return { ...apply(added.project, (p) => dress(p, p.textAnimations.find((t) => t.id === added.made), preset)), made: added.made };
}

// Đổi mẫu, giữ nguyên lời, chỗ đứng và thời gian.
export const restyleText = (project, id, preset) => apply(project, (p) => {
  const found = findItem(p, id);
  if (found?.kind !== 'textAnimations') throw new EditError('Hãy chọn một lớp chữ.');
  dress(p, found.item, preset, { move: false });
});

export const subtitlesOf = (p) => p.textAnimations.filter((t) => t.kind === 'subtitle').sort((a, b) => a.timeRange.startSec - b.timeRange.startSec);

export const restyleSubtitles = (project, preset) => apply(project, (p) => {
  const all = subtitlesOf(p);
  if (!all.length) throw new EditError('Dự án chưa có phụ đề nào.');
  for (const item of all) dress(p, item, preset);
});

// `cues`: [{ startSec, endSec, text }] theo timeline. Trả về số câu đã thêm và số câu nằm ngoài video.
export function addSubtitles(project, cues, preset, { replace = false } = {}) {
  let added = 0;
  const result = apply(project, (p) => {
    const total = totalDuration(p);
    if (!total) throw new EditError('Hãy thêm video hoặc ảnh trước.');
    if (replace) {
      const old = new Set(subtitlesOf(p).map((t) => t.id));
      p.textAnimations = p.textAnimations.filter((t) => !old.has(t.id));
      p.keyframes = p.keyframes.filter((k) => !old.has(k.targetId));
      for (const track of p.tracks) track.itemIds = track.itemIds.filter((id) => !old.has(id));
    }
    const track = p.tracks.find((t) => t.type === 'text');
    for (const { startSec, endSec, text } of cues) {
      const from = snapFrame(p, Math.max(0, startSec));
      const to = snapFrame(p, Math.min(total, endSec));
      if (to - from < 1 / p.settings.fps || !text.trim()) continue;
      const item = {
        id: newId('text_sub'), segmentId: null, timeRange: { startSec: from, endSec: round(to) }, kind: 'subtitle', text: text.trim().slice(0, 300), words: [],
        transform: { position: { x: 0.5, y: 0.8 }, scale: 1, rotation: 0, opacity: 1 },
      };
      dress(p, item, preset);
      p.textAnimations.push(item);
      track.itemIds.push(item.id);
      added += 1;
    }
    if (!added) throw new EditError('Không có câu nào nằm trong độ dài video.');
  });
  return { ...result, added, outside: cues.length - added };
}

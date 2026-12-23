// Đọc tệp phụ đề, chia lời dán vào thành câu có giờ, và ghi ra SRT.
import { round } from '../timeline/time.js';

const TIME = /(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})(?:[.,:](\d{1,3}))?/;
const secondsOf = (text) => {
  const m = TIME.exec(text);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number((m[4] ?? '0').padEnd(3, '0')) / 1000 : null;
};
// Bỏ thẻ định dạng của SRT, VTT và ASS.
const plain = (text) => text.replace(/<[^>]*>|\{\\[^}]*\}/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
const tidy = (cues) => cues.filter((c) => c.text && c.endSec > c.startSec).sort((a, b) => a.startSec - b.startSec).map((c) => ({ ...c, startSec: round(c.startSec), endSec: round(c.endSec) }));

function readBlocks(text) {
  const lines = text.split('\n');
  const cues = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('-->')) continue;
    const [from, to] = lines[i].split('-->');
    const words = [];
    while (i + 1 < lines.length && lines[i + 1].trim()) words.push(lines[i += 1]);
    // Tệp thiếu dòng trống giữa hai câu: số thứ tự của câu sau dính vào cuối câu này.
    const next = words.findIndex((line) => line.includes('-->'));
    if (next >= 0) {
      i -= words.length - next + 1;
      words.length = Math.max(0, /^\d+$/.test(words[next - 1]?.trim() ?? '') ? next - 1 : next);
    }
    const [startSec, endSec] = [secondsOf(from), secondsOf(to)];
    if (startSec !== null && endSec !== null) cues.push({ startSec, endSec, text: plain(words.join('\n')) });
  }
  return tidy(cues);
}

function readLyrics(text) {
  const marks = [];
  for (const line of text.split('\n')) {
    const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const words = plain(line.replace(/\[[^\]]*\]/g, ''));
    for (const [, min, sec, part = '0'] of stamps) marks.push({ startSec: Number(min) * 60 + Number(sec) + Number(part.padEnd(3, '0')) / 1000, text: words });
  }
  marks.sort((a, b) => a.startSec - b.startSec);
  return tidy(marks.map((m, i) => ({ ...m, endSec: Math.min(marks[i + 1]?.startSec ?? m.startSec + 4, m.startSec + 8) })));
}

// Câu ASS/SSA: Dialogue: lớp, đầu, cuối, kiểu, tên, ba lề, hiệu ứng, lời
const readScript = (text) => tidy(text.split('\n').filter((l) => l.startsWith('Dialogue:')).map((line) => {
  const parts = line.slice(9).split(',');
  return { startSec: secondsOf(parts[1] ?? '') ?? 0, endSec: secondsOf(parts[2] ?? '') ?? 0, text: plain(parts.slice(9).join(',').replace(/\\[Nn]/g, '\n')) };
}));

// Trả về { cues } khi tệp có giờ, hoặc { lines } khi chỉ có chữ.
export function readCaptions(raw) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const cues = text.includes('-->') ? readBlocks(text) : /^Dialogue:/m.test(text) ? readScript(text) : /\[\d{1,2}:\d{1,2}/.test(text) ? readLyrics(text) : [];
  return cues.length ? { cues, lines: null } : { cues: null, lines: splitLines(text) };
}

// Tệp cũ của Windows thường không phải UTF-8.
export function decodeText(bytes) {
  const head = new Uint8Array(bytes.slice(0, 2));
  if (head[0] === 0xff && head[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (head[0] === 0xfe && head[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1258').decode(bytes);
  }
}

const MAX_CHARS = 42;

// Mỗi dòng là một câu; dòng quá dài thì ngắt ở dấu câu, rồi tới khoảng trắng.
export function splitLines(text) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).flatMap((line) => {
    const out = [];
    let rest = line;
    while (rest.length > MAX_CHARS) {
      const head = rest.slice(0, MAX_CHARS + 1);
      const mark = Math.max(...['. ', ', ', '! ', '? ', '; ', ': '].map((m) => head.lastIndexOf(m) + (head.lastIndexOf(m) >= 0 ? 1 : 0)));
      const cut = mark > MAX_CHARS * 0.4 ? mark : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : MAX_CHARS;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    return rest ? [...out, rest] : out;
  });
}

const weightOf = (line) => Math.max(4, line.length);

// Rải các câu vào những khoảng có tiếng nói: câu dài chiếm nhiều thời gian hơn, không câu nào vắt qua quãng im lặng.
export function placeLines(lines, spans, { gapSec = 0.05 } = {}) {
  const voiced = spans.reduce((sum, s) => sum + s.endSec - s.startSec, 0);
  if (!lines.length || !(voiced > 0)) return [];
  const all = lines.reduce((sum, l) => sum + weightOf(l), 0);
  // Chia câu cho từng khoảng theo phần thời gian tích lũy, rồi rải kín trong khoảng đó.
  const groups = spans.map(() => []);
  let passed = 0;
  for (const line of lines) {
    const middle = ((passed + weightOf(line) / 2) / all) * voiced;
    let sum = 0;
    let index = spans.findIndex((s) => { sum += s.endSec - s.startSec; return middle < sum; });
    if (index < 0) index = spans.length - 1;
    groups[index].push(line);
    passed += weightOf(line);
  }
  return spans.flatMap(({ startSec, endSec }, i) => {
    const group = groups[i];
    const total = group.reduce((sum, l) => sum + weightOf(l), 0);
    let at = startSec;
    return group.map((text) => {
      const length = ((endSec - startSec) * weightOf(text)) / total;
      const cue = { startSec: round(at), endSec: round(at + Math.max(length * 0.5, length - gapSec)), text };
      at += length;
      return cue;
    });
  });
}

// Lời bài hát: rải đều theo nhạc rồi hít đầu câu vào beat gần nhất.
export function placeLyrics(lines, { startSec, endSec }, beats) {
  const cues = placeLines(lines, [{ startSec, endSec }]);
  const near = (t) => beats.reduce((best, b) => (Math.abs(b.timeSec - t) < Math.abs(best - t) ? b.timeSec : best), Infinity);
  let last = -Infinity;
  for (const cue of cues) {
    const beat = near(cue.startSec);
    if (Math.abs(beat - cue.startSec) < 0.5 && beat > last + 0.2) cue.startSec = round(beat);
    last = cue.startSec;
  }
  cues.forEach((cue, i) => { cue.endSec = round(Math.max(cue.startSec + 0.2, (cues[i + 1]?.startSec ?? endSec) - 0.05)); });
  return cues;
}

const stamp = (sec) => {
  const ms = Math.round(sec * 1000);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
};
export const toSrt = (cues) => `${cues.map((c, i) => `${i + 1}\n${stamp(c.startSec)} --> ${stamp(c.endSec)}\n${c.text}`).join('\n\n')}\n`;

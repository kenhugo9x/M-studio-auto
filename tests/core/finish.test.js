import assert from 'node:assert/strict';
import test from 'node:test';
import { curveTable, FLAT_CURVE, tidyGrade } from '../../src/core/color/grade.js';
import { grayPyramid, motionBetween } from '../../src/core/video/motion.js';
import { buildFixes, Steady } from '../../src/core/video/steady.js';
import { SFX, SFX_RATE, synth, wavBytes } from '../../src/core/audio/sfx.js';
import { mergeSpans, speechSpans } from '../../src/core/audio/speech.js';
import { placeLines, placeLyrics, readCaptions, splitLines, toSrt } from '../../src/core/text/captions.js';

test('đồ thị phẳng giữ nguyên màu, đồ thị cong không đảo thứ tự sáng tối', () => {
  curveTable(FLAT_CURVE).forEach((v, i) => assert.ok(Math.abs(v - i / 32) < 1e-6));
  const steep = curveTable([0, 0.05, 0.5, 0.95, 1]);
  steep.forEach((v, i) => assert.ok(i === 0 || v >= steep[i - 1] - 1e-6));
  assert.equal(tidyGrade({ tint: 0, curve: [...FLAT_CURVE], hsl: { red: [0, 0, 0] } }), null);
});

const scene = (w, h, dx, dy, angle) => {
  const out = new Uint8ClampedArray(w * h * 4);
  const [c, s] = [Math.cos(-angle), Math.sin(-angle)];
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const [px, py] = [x - (w - 1) / 2 - dx, y - (h - 1) / 2 - dy];
    const [u, v] = [c * px - s * py, s * px + c * py];
    const g = 128 + 50 * Math.sin(u * 0.13 + 1) * Math.cos(v * 0.17) + 40 * Math.sin(u * 0.05 - v * 0.07);
    out.set([g, g, g, 255], (y * w + x) * 4);
  }
  return grayPyramid(out, w, h);
};

test('đo đúng độ dời và góc xoay giữa hai khung', () => {
  const [w, h] = [108, 192];
  for (const [dx, dy, angle] of [[2.4, -1.3, 0], [7, 5, 0.01], [-3, 2, -0.02], [0, 0, 0]]) {
    const got = motionBetween(scene(w, h, 0, 0, 0), scene(w, h, dx, dy, angle));
    assert.ok(Math.abs(got.dx * w - dx) < 0.15, `${got.dx * w} thay vì ${dx}`);
    assert.ok(Math.abs(got.dy * h - dy) < 0.15, `${got.dy * h} thay vì ${dy}`);
    assert.ok(Math.abs(got.angle - angle) < 0.002, `${got.angle} thay vì ${angle}`);
  }
});

test('bù rung làm đường đi mượt hơn và không để lộ mép; bù nháy kéo độ sáng về gần nhau', () => {
  const times = Array.from({ length: 90 }, (_, i) => i / 30);
  const shake = times.map((_, i) => 0.012 * Math.sin(i * 1.9) + 0.006 * Math.sin(i * 0.8));
  const moves = times.flatMap((_, i) => [i ? shake[i] - shake[i - 1] : 0, 0, 0]);
  const luma = times.map((_, i) => 100 + (i % 2 ? 12 : -12));
  const track = { times, luma, moves, errors: times.map(() => 1) };
  const { gains } = buildFixes(track);
  const after = luma.map((v, i) => v * gains[i]).slice(10, 80);
  assert.ok(Math.max(...after) - Math.min(...after) < 5);
  const steady = new Steady();
  steady.add('s', track);
  const media = { width: 1080, height: 1920, steady: { id: 's' } };
  const left = times.map((t, i) => shake[i] + steady.at(media, { stabilize: 1 }, t).x).slice(15, 75);
  const spread = (v) => Math.max(...v) - Math.min(...v);
  assert.ok(spread(left) < spread(shake) * 0.35);
  times.forEach((t) => { const f = steady.at(media, { stabilize: 1 }, t); assert.ok(Math.abs(f.x) * f.zoom <= (f.zoom - 1) / 2 + 1e-9); });
  assert.equal(steady.at(media, { denoise: 1 }, 0), null);
});

test('mọi hiệu ứng âm thanh có tiếng, không vượt ngưỡng, WAV đúng độ dài', () => {
  for (const { id, lengthSec } of SFX) {
    const out = synth(id);
    assert.equal(out.length, Math.round(lengthSec * SFX_RATE));
    assert.ok(out.every((v) => Math.abs(v) <= 0.86));
    assert.ok(Math.sqrt(out.reduce((a, v) => a + v * v, 0) / out.length) > 0.04, id);
    assert.equal(wavBytes(out, SFX_RATE).byteLength, 44 + out.length * 2);
  }
});

test('đọc SRT, VTT, LRC, ASS và chữ thường', () => {
  const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Xin chào</i>\r\nbạn\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nHẹn gặp lại\r\n';
  assert.deepEqual(readCaptions(srt).cues, [{ startSec: 1, endSec: 2.5, text: 'Xin chào\nbạn' }, { startSec: 3, endSec: 4, text: 'Hẹn gặp lại' }]);
  assert.deepEqual(readCaptions(toSrt(readCaptions(srt).cues)).cues, readCaptions(srt).cues);
  assert.deepEqual(readCaptions('1\n00:00:01,000 --> 00:00:02,000\nA\n2\n00:00:02,000 --> 00:00:03,000\nB').cues.map((c) => c.text), ['A', 'B']);
  assert.equal(readCaptions('WEBVTT\n\n00:01.200 --> 00:02.000 align:start\nHi').cues[0].startSec, 1.2);
  assert.deepEqual(readCaptions('[ti:Bài]\n[00:01.50]Một\n[00:04.00][00:09.00]Hai').cues.map((c) => [c.startSec, c.endSec]), [[1.5, 4], [4, 9], [9, 13]]);
  assert.equal(readCaptions('Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\b1}Chào, bạn').cues[0].text, 'Chào, bạn');
  assert.deepEqual(readCaptions('Câu một\n\nCâu hai').lines, ['Câu một', 'Câu hai']);
  assert.ok(splitLines('một hai ba bốn năm sáu bảy tám chín mười mười một mười hai mười ba').every((l) => l.length <= 42));
});

test('rải lời vào quãng có tiếng, không câu nào vắt qua im lặng', () => {
  const spans = [{ startSec: 1, endSec: 3 }, { startSec: 6, endSec: 10 }];
  const cues = placeLines(['một câu ngắn', 'câu thứ hai dài hơn', 'câu thứ ba', 'câu thứ tư'], spans);
  assert.equal(cues.length, 4);
  for (const c of cues) assert.ok(spans.some((s) => c.startSec >= s.startSec - 1e-6 && c.endSec <= s.endSec + 1e-6));
  const beats = [0, 1, 2, 3, 4, 5, 6, 7].map((timeSec) => ({ timeSec }));
  const lyrics = placeLyrics(['a a a a', 'b b b b', 'c c c c'], { startSec: 0, endSec: 8 }, beats);
  assert.ok(lyrics.every((c) => Number.isInteger(c.startSec)));
});

test('tìm đúng quãng có tiếng nói', () => {
  const rate = 11025;
  const samples = Float32Array.from({ length: rate * 6 }, (_, i) => {
    const t = i / rate;
    const on = (t > 1 && t < 2.5) || (t > 4 && t < 5);
    return (on ? 0.3 * Math.sin(t * 2 * Math.PI * 420) * (0.6 + 0.4 * Math.sin(t * 30)) : 0) + 0.002 * Math.sin(i * 12.9898);
  });
  const spans = speechSpans(samples, rate);
  assert.equal(spans.length, 2);
  assert.ok(Math.abs(spans[0].startSec - 1) < 0.15 && Math.abs(spans[1].endSec - 5) < 0.15);
  assert.deepEqual(speechSpans(new Float32Array(rate * 2), rate), []);
  assert.equal(mergeSpans([{ startSec: 2, endSec: 3 }, { startSec: 0, endSec: 2.02 }]).length, 1);
});

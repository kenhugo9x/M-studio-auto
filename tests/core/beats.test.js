import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBeats } from '../../src/core/audio/beats.js';

const RATE = 11025;
let seed = 3;
const noise = () => (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1;

// Trống: kick ở mỗi beat (mạnh hơn ở phách đầu), hi-hat ở nửa beat, thêm nền hòa âm và nhiễu.
function song(beats, length, { downbeat = 0, noiseLevel = 0.02 } = {}) {
  const out = new Float32Array(Math.round(length * RATE));
  const add = (at, seconds, wave) => {
    const from = Math.round(at * RATE);
    for (let i = 0; i < seconds * RATE && from + i < out.length; i++) if (from + i >= 0) out[from + i] += wave(i / RATE);
  };
  beats.forEach((t, i) => {
    const gain = i % 4 === downbeat ? 0.9 : 0.5;
    add(t, 0.2, (s) => gain * Math.sin(2 * Math.PI * (55 * s + 1.2 * (1 - Math.exp(-s * 40)))) * Math.exp(-s * 16));
    if (beats[i + 1]) add((t + beats[i + 1]) / 2, 0.06, (s) => 0.25 * noise() * Math.exp(-s * 60));
  });
  for (let i = 0; i < out.length; i++) out[i] += 0.06 * Math.sin((2 * Math.PI * 220 * i) / RATE) + noiseLevel * noise();
  return out;
}
const steady = (bpm, first, length) => {
  const list = [];
  for (let t = first; t < length; t += 60 / bpm) list.push(t);
  return list;
};
const errors = (found, truth) => truth.map((t) => Math.min(...found.map((b) => Math.abs(b.timeSec - t))));

for (const [bpm, first] of [[72, 0.5], [93.7, 0.37], [120, 0], [128, 0.21], [150, 0.1], [174, 0.3]]) {
  test(`nhịp đều ${bpm} BPM`, () => {
    const truth = steady(bpm, first, 60);
    const result = detectBeats(song(truth, 60), RATE);
    // Trên 160 BPM, đếm nửa tốc độ cũng là cách đếm đúng; app có nút ×2 để đổi.
    const allowed = bpm > 160 ? [bpm, bpm / 2] : [bpm];
    assert.ok(allowed.some((v) => Math.abs(result.bpm / v - 1) < 0.01), `dò ra ${result.bpm}`);
    assert.ok(result.steady);
    const expected = steady(result.bpm < bpm * 0.6 ? bpm / 2 : bpm, result.beats[0].timeSec > 0.6 * (60 / bpm) + first ? first + 60 / bpm : first, 60);
    const worst = Math.max(...errors(result.beats, expected));
    assert.ok(worst < 0.02, `lệch tối đa ${worst.toFixed(3)}s`);
  });
}

test('nhịp trôi dần từ 100 lên 112 BPM', () => {
  const truth = [];
  for (let t = 0.4; t < 60; t += 60 / (100 + (12 * t) / 60)) truth.push(t);
  const result = detectBeats(song(truth, 60), RATE);
  const off = errors(result.beats, truth).filter((e) => e > 0.035).length;
  assert.ok(off / truth.length < 0.05, `${off}/${truth.length} beat lệch`);
});

test('tìm đúng phách đầu ô nhịp', () => {
  const truth = steady(120, 0.25, 40);
  const { beats } = detectBeats(song(truth, 40, { downbeat: 2 }), RATE);
  const downs = beats.filter((b) => b.isDownbeat);
  for (const b of downs) assert.ok(Math.abs(((b.timeSec - 0.25 - 1) / 2) - Math.round((b.timeSec - 0.25 - 1) / 2)) < 0.03, `${b.timeSec}`);
});

test('tiếng ồn và khoảng lặng có độ tin cậy thấp', () => {
  const hiss = Float32Array.from({ length: 30 * RATE }, () => 0.2 * noise());
  const click = detectBeats(song(steady(120, 0, 30), 30), RATE).confidence;
  const none = detectBeats(hiss, RATE).confidence;
  assert.ok(none < 0.2 && click > 0.5, `ồn ${none}, nhạc ${click}`);
  assert.equal(detectBeats(new Float32Array(30 * RATE), RATE).confidence, 0);
});

test('5 phút nhạc xử lý nhanh', () => {
  const samples = song(steady(124, 0.2, 300), 300);
  const began = performance.now();
  const { bpm } = detectBeats(samples, RATE);
  assert.ok(Math.abs(bpm - 124) < 0.5);
  assert.ok(performance.now() - began < 8000);
});

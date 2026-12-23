import { captionOf, withTags } from '../../src/core/export/caption.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gainAt, mixBlock, planVoices } from '../../src/core/audio/mix.js';
import { addRendered, refreshCacheStatus, segmentHash, setRendered, setWatermarkOn } from '../../src/core/cache/hash.js';
import { frameCount, planUnits } from '../../src/core/export/plan.js';
import { swapSegments } from '../../src/core/timeline/edit.js';

const sample = () => JSON.parse(readFileSync(new URL('../../schema/project.sample.json', import.meta.url)));
const RATE = 48000;

test('các phần render phủ kín timeline, không hở và không chồng', () => {
  const p = sample();
  const units = planUnits(p);
  assert.equal(units[0].start, 0);
  assert.equal(units.at(-1).end, frameCount(p));
  units.slice(1).forEach((u, i) => assert.equal(u.start, units[i].end));
  assert.equal(new Set(units.map((u) => u.id)).size, units.length);
});

test('đổi chỗ hai đoạn thì phần của đoạn khác giữ nguyên dấu vân tay', () => {
  const p = sample();
  const before = new Map(planUnits(p).map((u) => [u.id, u.hash]));
  const { project } = swapSegments(p, 'seg_2', 'seg_4');
  const after = new Map(planUnits(project).map((u) => [u.id, u.hash]));
  assert.equal(after.get('seg_1'), before.get('seg_1'));
  assert.equal(after.get('seg_3'), before.get('seg_3'));
  assert.notEqual(after.get('seg_2'), before.get('seg_2'));
});

test('bật tắt watermark không dùng nhầm phần đã render', () => {
  const p = sample();
  setWatermarkOn(true);
  const marked = segmentHash(p, p.segments[0]);
  setWatermarkOn(false);
  const plain = segmentHash(p, p.segments[0]);
  setWatermarkOn(true);
  assert.notEqual(marked, plain);
});

test('phần có sẵn trong kho được coi là đã render', () => {
  const p = sample();
  const hash = segmentHash(p, p.segments[1]);
  addRendered(hash);
  refreshCacheStatus(p);
  assert.equal(p.segments[1].cacheStatus, 'clean');
  assert.equal(p.segments[1].cache.renderHash, hash);
  assert.equal(p.segments[0].cacheStatus, 'dirty');
  setRendered([]);
});

test('hai đoạn cắt thẳng nối tiếng liền nhau, không hụt âm lượng', () => {
  const p = sample();
  p.transitions = [];
  p.audioClips = [];
  for (const media of p.media) if (media.kind === 'video') media.hasAudio = true;
  for (const seg of p.segments) Object.assign(seg.source, { muted: false, volume: 0.5 });
  const [a, b] = planVoices(p);
  for (let t = b.start; t < b.start + 0.005; t += 0.0005) {
    assert.ok(Math.abs(gainAt(a, t) / a.volume + gainAt(b, t) / b.volume - 1) < 1e-6);
  }
});

test('đổi 44,1 kHz sang 48 kHz giữ đúng sóng, liền mạch qua ranh giới khối', async () => {
  const from = 44100;
  const wave = (n) => 0.5 * Math.sin((2 * Math.PI * 3000 * n) / from);
  const voice = { start: 0, end: 10, sourceAt: 0, pace: { speed: 1, curve: null, length: 10 }, zero: 0, volume: 1, fadeIn: 0, fadeOut: 0, smooth: false };
  const read = async (_, at, count) => {
    const data = Float32Array.from({ length: count }, (__, i) => (at + i < 0 ? 0 : wave(at + i)));
    return [data, data];
  };
  let worst = 0;
  for (const block of [1, 2]) {
    const [left] = await mixBlock([voice], () => from, read, RATE, block * 1000, 1000);
    left.forEach((x, i) => {
      worst = Math.max(worst, Math.abs(x - 0.5 * Math.sin((2 * Math.PI * 3000 * (block * 1000 + i)) / RATE)));
    });
  }
  assert.ok(worst < 1.5e-3, `sai số ${worst}`);
});

test('cộng nhiều nguồn lớn không vượt ngưỡng', async () => {
  const voice = { start: 0, end: 1, sourceAt: 0, pace: { speed: 1, curve: null, length: 10 }, zero: 0, volume: 1, fadeIn: 0, fadeOut: 0, smooth: false };
  const read = async (_, at, count) => [new Float32Array(count).fill(1), new Float32Array(count).fill(-1)];
  const [left, right] = await mixBlock([voice, voice, voice], () => RATE, read, RATE, 0, 100);
  assert.ok(left[50] < 0.97 && left[50] > 0.9 && right[50] > -0.97);
});

const templates = JSON.parse(readFileSync(new URL('../../assets/presets/templates.json', import.meta.url)));

test('caption theo gói, tiêu đề người dùng đứng trước, Manual dùng mẫu trung tính', () => {
  const beat = captionOf({ template: { packId: 'beat-60', lines: ['Hà Giang'] } });
  assert.match(beat, /^Hà Giang\n.+\n#phuot /);
  assert.match(captionOf({ template: null }), /^Video mới của mình.+\n#video /);
  assert.equal(captionOf({ template: { packId: 'my_abc', lines: [] } }), captionOf({ template: null }));
  const texts = templates.flatMap((s) => Object.keys(s.lengths).map((sec) => captionOf({ template: { packId: `${s.id}-${sec}`, lines: [] } })));
  assert.equal(new Set(texts).size, 12);
  assert.ok(!texts.includes(captionOf({ template: null })));
});

test('hashtag của từng mạng không lặp lại thẻ đã có', () => {
  assert.equal(withTags('Chào #FYP', 'tiktok'), 'Chào #FYP #xuhuong');
  assert.equal(withTags('Chào', 'zalo'), 'Chào');
  assert.equal(withTags('Chào', 'youtube'), 'Chào #shorts');
});

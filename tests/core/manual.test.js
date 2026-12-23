import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mixBlock, planVoices, voiceSource } from '../../src/core/audio/mix.js';
import { segmentHash } from '../../src/core/cache/hash.js';
import { emptyProject } from '../../src/core/project/defaults.js';
import { migrateProject } from '../../src/core/project/migrate.js';
import { validateProject } from '../../src/core/project/validate.js';
import * as beats from '../../src/core/timeline/beat-tools.js';
import * as tools from '../../src/core/timeline/clip-tools.js';
import * as edit from '../../src/core/timeline/edit.js';
import * as layers from '../../src/core/timeline/layer-tools.js';
import { averageSpeed, curveArea, RAMPS, splitCurve } from '../../src/core/timeline/speed.js';
import { needsTreat, sceneAt, sourceTime } from '../../src/render/compositor.js';

const load = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url)));
const schema = load('schema/project.schema.json');
const sample = load('schema/project.sample.json');
const valid = (p, note) => { assert.deepEqual(validateProject(schema, p), [], note); return p; };
const near = (a, b, tol = 2e-3) => assert.ok(Math.abs(a - b) <= tol, `${a} khác ${b}`);
const clip = (id, durationSec, kind = durationSec ? 'video' : 'image') => ({ ...structuredClone(sample.media[0]), id: `media_${id}`, kind, durationSec, hasAudio: kind !== 'image' });
const song = { ...structuredClone(sample.media.at(-1)), id: 'media_song', durationSec: 30 };
const start = () => valid(edit.appendClips(emptyProject('proj_m', '2026-12-23T00:00:00Z'), [clip('a', 10), clip('b', 7.3), clip('c', null)]).project);
const lengths = (p) => p.segments.map((s) => Number((s.timeRange.endSec - s.timeRange.startSec).toFixed(3)));
const cached = start();
const firstId = () => cached.segments[0].id;

test('dự án Manual bắt đầu trống và hợp lệ', () => {
  const p = valid(emptyProject('proj_m', '2026-12-23T00:00:00Z'));
  assert.equal(p.segments.length + p.audioClips.length + p.beatMarkers.length, 0);
  assert.equal(sceneAt(p, 0).from, null);
});

test('Manual: thêm media giữ nguyên độ dài, có beat cũng không tự cắt hay khóa nhịp', () => {
  let p = edit.setBeats(start(), edit.evenBeats(97, 0.3, 60), 'auto').project;
  assert.deepEqual(lengths(p), [10, 7.3, 4]);
  p = edit.appendClips(p, [clip('d', 5.55)]).project;
  valid(p);
  near(lengths(p)[3], 5.55, 0.02);
  assert.ok(p.segments.every((s) => !s.lockSync && s.anchorBeatId === null));
  assert.equal(p.transitions.length + p.effects.length + p.textAnimations.length, 0);
});

test('tốc độ 0,2x tới 10x đổi độ dài đoạn, các đoạn sau dời theo', () => {
  for (const speed of [0.2, 0.5, 2, 10]) {
    const p = valid(tools.setSpeed(cached, firstId(), speed).project, `${speed}`);
    near(lengths(p)[0], 10 / speed, 0.04);
    near(p.segments[1].timeRange.startSec, p.segments[0].timeRange.endSec);
  }
});


test('speed ramp: đi hết đúng phần video gốc và liên tục', () => {
  for (const { points } of Object.values(RAMPS)) {
    const p = valid(tools.setSpeedCurve(cached, firstId(), points).project);
    const [seg] = p.segments;
    near(lengths(p)[0], 10 / averageSpeed(points), 0.04);
    near(sourceTime(p, seg, lengths(p)[0]), 9.98, 0.12);
    let last = 0;
    for (let t = 0; t < lengths(p)[0]; t += 1 / 30) {
      const now = sourceTime(p, seg, t);
      assert.ok(now >= last - 1e-9 && now - last < 0.4);
      last = now;
    }
  }
});

test('tách đoạn có speed ramp: hình ở mọi thời điểm không đổi', () => {
  const p = tools.setSpeedCurve(cached, firstId(), RAMPS.montage.points).project;
  const cut = Math.round(lengths(p)[0] * 0.4 * 30) / 30;
  const q = valid(edit.splitSegment(p, cut).project);
  for (let t = 0.02; t < lengths(p)[0] - 0.05; t += 0.07) {
    const { from } = sceneAt(q, t);
    near(sourceTime(q, from, t - from.timeRange.startSec), sourceTime(p, p.segments[0], t), 0.01);
  }
  const [a, b] = splitCurve(RAMPS.hero.points, 0.5);
  near(averageSpeed(a) * 0.5, curveArea(RAMPS.hero.points, 0.5), 1e-9);
  near(averageSpeed(a) * 0.5 + averageSpeed(b) * 0.5, averageSpeed(RAMPS.hero.points), 1e-9);
});

test('cắt đầu, nhân đôi, dời chỗ, xóa hết', () => {
  let p = valid(tools.trimHead(cached, firstId(), 2).project);
  assert.deepEqual(lengths(p), [8, 7.3, 4]);
  near(p.segments[0].source.inSec, 2);
  p = valid(tools.trimHead(p, firstId(), -5).project);
  assert.deepEqual(lengths(p), [10, 7.3, 4]);
  const copy = tools.duplicateSegment(p, firstId());
  p = valid(copy.project);
  assert.equal(p.segments[1].id, copy.made);
  assert.deepEqual(lengths(p), [10, 10, 7.3, 4]);
  p = edit.setTransition(p, p.segments[1].id, 'ink', 0.6).project;
  p = valid(tools.moveSegment(p, p.segments[3].id, 0).project);
  assert.deepEqual(lengths(p), [4, 10, 10, 7.3]);
  assert.equal(p.transitions[0].toSegmentId, p.segments[1].id);
  while (p.segments.length) p = valid(edit.deleteSegment(p, p.segments[0].id).project);
  assert.equal(p.transitions.length, 0);
  valid(edit.appendClips(p, [clip('z', 3)]).project);
});

test('đóng băng khung: giữa đoạn, sát đầu, sát cuối', () => {
  for (const [at, count] of [[4, 5], [0, 4], [10, 4]]) {
    const { project: p, made } = tools.freezeFrame(cached, firstId(), at);
    valid(p, `${at}`);
    assert.equal(p.segments.length, count);
    const still = p.segments.find((s) => s.id === made);
    near(sourceTime(p, still, 0), at, 0.021);
    near(sourceTime(p, still, 1.9), at, 0.021);
    near(p.segments.at(-1).timeRange.endSec, 23.3, 0.02);
  }
  assert.throws(() => tools.freezeFrame(cached, cached.segments[2].id, 18), /đứng yên/);
  const auto = tools.freezeFrame(sample, 'seg_1', 1.5);
  valid(auto.project);
});

test('tách tiếng: tiếng rời khớp từng mốc với tiếng gốc, kể cả speed ramp', () => {
  const ramp = tools.setSpeedCurve(cached, firstId(), RAMPS.hero.points).project;
  const before = planVoices(ramp).find((v) => v.id === firstId());
  const { project: p, made } = tools.extractAudio(ramp, firstId());
  valid(p);
  const voices = planVoices(p);
  assert.ok(!voices.some((v) => v.id === firstId()));
  const after = voices.find((v) => v.id === made);
  for (let t = 0; t < after.end; t += 0.11) near(voiceSource(after, t), voiceSource(before, t), 1e-3);
  assert.throws(() => tools.extractAudio(p, p.segments[2].id), /không có tiếng/);
});

test('nhiều track nhạc và SFX: thêm, dời, cắt, tách, fade; không bị kéo dài tới cuối', () => {
  let { project: p, made } = layers.addAudio(cached, song, 'music', 2);
  p = layers.addAudio(p, { ...song, id: 'media_sfx', durationSec: 1 }, 'sfx', 5).project;
  valid(p);
  assert.deepEqual(p.audioClips[1].timeRange, { startSec: 5, endSec: 6 });
  p = layers.trimItem(p, made, 'start', 4).project;
  near(p.audioClips[0].sourceInSec, 2);
  p = layers.trimItem(p, made, 'end', 12).project;
  p = layers.moveItem(p, made, 1).project;
  assert.deepEqual(p.audioClips[0].timeRange, { startSec: 1, endSec: 9 });
  p = layers.patchItem(p, made, { fadeInSec: 1, fadeOutSec: 2, volume: 0.5 }).project;
  p = valid(layers.splitItem(p, made, 5).project);
  near(p.audioClips[2].sourceInSec, 6);
  assert.equal(planVoices(p).filter((v) => p.audioClips.some((c) => c.id === v.id)).length, 3);
  p = valid(edit.deleteSegment(p, p.segments[2].id).project);
  assert.deepEqual(p.audioClips[0].timeRange, { startSec: 1, endSec: 5 });
  p = valid(layers.removeItem(p, made).project);
  assert.equal(p.audioClips.length, 2);
});

test('chữ, lớp chồng, keyframe', () => {
  let { project: p, made: text } = layers.addText(cached, 1, 'Xin chào');
  let over;
  ({ project: p, made: over } = layers.addOverlay(p, clip('pip', 3), 2));
  valid(p);
  p = layers.setTransform(p, over, 2, { 'position.x': 0.2, scale: 0.4 }).project;
  assert.equal(p.overlays[0].transform.position.x, 0.2);
  p = layers.toggleKey(p, over, 2).project;
  p = layers.setTransform(p, over, 4, { 'position.x': 0.8 }).project;
  valid(p);
  near(layers.transformNow(p, over, 3).x, 0.5, 0.01);
  assert.equal(layers.keyTimes(p, over).length, 2);
  p = layers.trimItem(p, over, 'start', 3).project;
  near(layers.transformNow(p, over, 4).x, 0.8, 1e-6);
  p = layers.toggleKey(p, over, 4).project;
  p = valid(layers.clearKeys(p, over, 3).project);
  assert.equal(p.keyframes.length, 0);
  p = valid(layers.duplicateItem(p, text).project);
  p = valid(layers.restackItem(p, text, 1).project);
  assert.equal(p.textAnimations[1].id, text);
  p = valid(layers.splitItem(p, text, 2).project);
  assert.equal(p.textAnimations.length, 3);
  p = layers.trimItem(p, over, 'end', 60).project;
  near(p.overlays[0].timeRange.endSec, 5, 0.01);
});

test('mốc beat sửa tay: Manual không đoạn nào đổi, Auto đi theo mốc', () => {
  let p = beats.addBeat(cached, 3.02).project;
  p = beats.addBeat(p, 6).project;
  const ranges = JSON.stringify(cached.segments.map((s) => s.timeRange));
  p = beats.moveBeat(p, p.beatMarkers[0].id, 3.5).project;
  p = valid(beats.removeBeat(p, p.beatMarkers[1].id).project);
  assert.equal(JSON.stringify(p.segments.map((s) => s.timeRange)), ranges);
  assert.throws(() => beats.addBeat(p, 3.52), /ngay cạnh/);
  near(beats.softSnap(p, 3.58, 0.1), 3.5);
  near(beats.softSnap(p, 3.8, 0.1), 3.8);
  const anchor = sample.segments[1].anchorBeatId;
  const time = sample.beatMarkers.find((b) => b.id === anchor).timeSec;
  const moved = valid(beats.moveBeat(sample, anchor, time + 0.2).project);
  near(moved.segments[1].timeRange.startSec, time + 0.2);
  valid(beats.removeBeat(sample, anchor).project);
  valid(beats.clearBeats(sample).project);
});

test('mọi thông số hình đổi dấu vân tay; tiếng thì không', () => {
  const seg = cached.segments[0];
  const hash = (p) => segmentHash(p, p.segments[0]);
  const base = hash(cached);
  const patches = [
    { picture: { crop: { width: 0.5 } } }, { picture: { rotate: 90 } }, { picture: { flipH: true } }, { picture: { flipV: true } },
    { picture: { mask: { type: 'circle' } } }, { picture: { mask: { feather: 0.4 } } }, { picture: { chroma: { color: '#00FF00', similarity: 0.3, feather: 0.1, spill: 0.5 } } },
    ...Object.keys(seg.picture.color).map((key) => ({ picture: { color: { [key]: 0.3 } } })), { source: { speedCurve: [[0, 1], [1, 2]] } }, { source: { freeze: true } }, { transform: { opacity: 0.5 } },
  ];
  const seen = new Set([base]);
  for (const patch of patches) seen.add(hash(layers.patchItem(cached, seg.id, patch).project));
  assert.equal(seen.size, patches.length + 1);
  assert.equal(hash(layers.patchItem(cached, seg.id, { source: { volume: 0.2, fadeInSec: 1 } }).project), base);
  assert.notEqual(hash(tools.setBackground(cached, { color: '#112233' }).project), base);
  assert.notEqual(hash(tools.setAspect(cached, '4:5').project), base);
  assert.equal(needsTreat(seg.picture), false);
});

test('trộn tiếng speed ramp: liền mạch, đúng cao độ, tắt tiếng ngoài 0,5x tới 4x', async () => {
  const rate = 48000;
  const wave = (n) => (n < 0 ? 0 : 0.5 * Math.sin((2 * Math.PI * 400 * n) / rate));
  const read = async (_, at, count) => { const d = Float32Array.from({ length: count }, (__, i) => wave(at + i)); return [d, d]; };
  const voice = (curve) => ({ start: 0, end: 4, zero: 0, sourceAt: 0, volume: 1, fadeIn: 0, fadeOut: 0, smooth: false, pace: { speed: averageSpeed(curve), curve, length: 4 } });
  const v = voice([[0, 1], [1, 3]]);
  const [left] = await mixBlock([v], () => rate, read, rate, rate, 4000);
  let worst = 0;
  left.forEach((x, i) => { worst = Math.max(worst, Math.abs(x - wave(voiceSource(v, 1 + i / rate) * rate))); });
  assert.ok(worst < 0.01, `sai số ${worst}`);
  const [mute] = await mixBlock([voice([[0, 8], [1, 8]])], () => rate, read, rate, rate, 1000);
  assert.ok(mute.every((x) => x === 0));
});

test('dự án lưu từ 0.4.0 mở được, giữ nguyên bản dựng', () => {
  const old = load('tests/fixtures/project-0.4.0.json');
  assert.equal(old.schemaVersion, 2);
  const p = valid(migrateProject(old));
  assert.equal(p.mode, 'auto');
  assert.deepEqual(p.segments.map((s) => [s.id, s.timeRange, s.source.inSec, s.source.outSec]), old.segments.map((s) => [s.id, s.timeRange, s.source.inSec, s.source.outSec]));
  assert.deepEqual(p.textAnimations.map((x) => x.text), old.textAnimations.map((x) => x.text));
  assert.equal(p.easing.at(-1).type, 'linear');
});

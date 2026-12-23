import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loopAt } from '../../src/core/animation/motions.js';
import { applyPack, buildAuto, packsOf, rebeat, reelPacks } from '../../src/core/auto/auto-edit.js';
import { segmentHash } from '../../src/core/cache/hash.js';
import { emptyProject } from '../../src/core/project/defaults.js';
import { validateProject } from '../../src/core/project/validate.js';
import { REEL_FX, reelAt } from '../../src/core/reel/reel.js';
import { editReelRange } from '../../src/core/reel/reel-edit.js';
import { addEffect, appendClips, deleteSegment, evenBeats, setTransition, splitSegment, updateEffect } from '../../src/core/timeline/edit.js';
import { addAudio, duplicateItem, patchItem, removeItem, splitItem } from '../../src/core/timeline/layer-tools.js';
import { beatClock } from '../../src/core/timeline/rhythm.js';
import { totalDuration } from '../../src/core/timeline/time.js';
import { lookAt } from '../../src/render/look.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const schema = read('schema/project.schema.json');
const sample = read('schema/project.sample.json');
const reels = reelPacks(read('assets/presets/presets_090.json'));
const packs = packsOf(read('assets/presets/templates.json'));
const video = sample.media.find((m) => m.kind === 'video');
const song = (id, durationSec = 120) => ({ ...sample.media.find((m) => m.kind === 'audio'), id, durationSec });
const clips = ['a', 'b', 'c'].map((x) => ({ ...video, id: `media_${x}`, durationSec: 60 }));
const beats = (bpm, first = 0.31) => evenBeats(bpm, first, 118);
const build = (pack, music, grid) => buildAuto(sample, { clips, music, beats: grid, pack }).project;
const ok = (p, why) => assert.deepEqual(validateProject(schema, p), [], why);
const offBeat = (p, sec) => Math.min(...p.beatMarkers.map((b) => Math.abs(b.timeSec - sec)));
const cutsOnBeat = (p, why) => { for (const s of p.segments.slice(1)) assert.ok(offBeat(p, s.timeRange.startSec) < 0.018, `${why} ${s.timeRange.startSec}`); };

// Thời điểm bắt đầu của mỗi lần nảy, đọc từ chính hàm mà Preview và MP4 dùng.
function onsets(p, type) {
  const found = [];
  let was = Infinity;
  for (let t = 0; t < totalDuration(p); t += 0.01) {
    const now = reelAt(p.reel, t, p.beatMarkers).fx.find((x) => x.type === type);
    if (now && now.k < was && now.k < 0.1) found.push(t);
    was = now ? now.k : Infinity;
  }
  return found;
}

test('5 template: có nhạc thì điểm cắt, nhịp nảy và cú chớp đều đúng beat, ở mọi tốc độ bài', () => {
  for (const pack of reels) {
    for (const bpm of [84, 128, 171]) {
      const p = build(pack, song('media_song'), beats(bpm));
      ok(p, pack.id);
      cutsOnBeat(p, `${pack.id} ${bpm}`);
      const pulses = p.reel.fx.filter((x) => x.beatEvery);
      assert.ok(pulses.length > 0, pack.id);
      for (const type of new Set(pulses.map((x) => x.type))) {
        if (p.reel.fx.some((x) => x.type === type && !x.beatEvery)) continue;
        const list = onsets(p, type);
        assert.ok(list.length > 3, `${pack.id} ${type} ${list.length}`);
        for (const t of list) assert.ok(offBeat(p, t) < 0.03, `${pack.id} ${bpm} ${type} ${t}`);
      }
      for (const x of p.reel.fx.filter((y) => ['flash', 'zoomBlur', 'burn'].includes(y.type) && !y.beatEvery)) {
        assert.ok(offBeat(p, x.originSec + x.spanSec * (x.params.peak ?? 0.3)) < 0.01, `${pack.id} ${x.type}`);
      }
    }
  }
});

test('không có nhạc thì lớp nhấn nhịp không hiện', () => {
  for (const pack of reels) {
    const p = build(pack, null, null);
    const bare = structuredClone(p);
    bare.reel.fx = bare.reel.fx.filter((x) => !x.onlyBeat);
    for (let t = 0; t < totalDuration(p); t += 0.05) assert.deepEqual(reelAt(p.reel, t, p.beatMarkers), reelAt(bare.reel, t, bare.beatMarkers));
    p.segments.forEach((s, i) => assert.equal(segmentHash(p, s), segmentHash(bare, bare.segments[i])));
  }
});

test('thêm nhạc sau khi dựng ra đúng như dựng với nhạc từ đầu; đổi bài thì bám bài mới', () => {
  const shape = (p) => ({ cuts: p.segments.map((s) => s.timeRange), fx: p.reel?.fx.map(({ id, ...x }) => x), effects: p.effects.map(({ id, segmentId, ...x }) => x) });
  for (const pack of [...reels, ...packs]) {
    const plain = build(pack, null, null);
    const later = rebeat(plain, beats(133), { music: song('media_song'), pack }).project;
    ok(later, pack.id);
    assert.deepEqual(shape(later), shape(build(pack, song('media_song'), beats(133))), pack.id);
    const other = rebeat(later, beats(96, 0.1), { music: song('media_other'), pack }).project;
    ok(other, pack.id);
    cutsOnBeat(other, pack.id);
    assert.equal(other.template.overrides.project, undefined);
  }
});

test('đổi nhạc giữ phần đã sửa theo khoảng và điểm cắt người dùng tự đặt', () => {
  for (const pack of reels) {
    const p = editReelRange(build(pack, song('media_song'), beats(120)), [4, 7], { colorLevel: 0.25, add: 'invert' }).project;
    const q = rebeat(p, beats(141), { music: song('media_other'), pack }).project;
    ok(q, pack.id);
    cutsOnBeat(q, pack.id);
    assert.ok(q.reel.color.some((x) => x.level === 0.25), pack.id);
    const added = q.reel.fx.find((x) => x.added);
    assert.ok(added && Math.abs(added.startSec - 4) < 0.6 && Math.abs(added.endSec - 7) < 0.6, pack.id);
  }
  const pack = packs[1];
  const built = build(pack, song('media_song'), beats(120));
  const p = setTransition(built, built.segments[1].id, 'zoom', 0.4).project;
  const q = rebeat(p, beats(110), { music: song('media_other'), pack }).project;
  ok(q);
  assert.equal(q.segments.length, p.segments.length);
  assert.ok(q.transitions.some((t) => t.type === 'zoom' && t.durationSec === 0.4));
});

test('Manual: thêm nhạc chỉ đặt mốc và cho hiệu ứng nảy theo, không đoạn nào bị cắt hay dời', () => {
  let p = appendClips(emptyProject('proj_x', '2026-01-01T00:00:00Z'), clips).project;
  p = addEffect(p, p.segments[0].id, 'flash', { intensity: 1, speed: 0.5 }).project;
  p = addEffect(p, p.segments[0].id, 'glow', { intensity: 1 }).project;
  p = addEffect(p, p.segments[0].id, 'filmGrain', { intensity: 1 }).project;
  const added = addAudio(p, song('media_song'), 'music', 2);
  const q = rebeat(added.project, beats(120, 0), { clipId: added.made }).project;
  ok(q);
  assert.deepEqual(q.segments.map((s) => [s.timeRange, s.source]), p.segments.map((s) => [s.timeRange, s.source]));
  assert.equal(q.transitions.length, 0);
  assert.deepEqual(q.effects.map((e) => e.beatReactive), [true, true, false]);
  assert.equal(q.beatMarkers[0].timeSec, 2);
  const at = (t, type) => lookAt(q, q.segments[0], t).effects[type].intensity;
  assert.ok(at(3.001, 'flash') > 0.7 && at(3.4, 'flash') < 0.15);
  assert.ok(at(3.45, 'glow') > 0.6);

  // Người dùng tắt bám beat của một hiệu ứng thì đổi nhạc không bật lại.
  const off = updateEffect(q, q.effects[0].id, { beatReactive: false }).project;
  assert.equal(rebeat(off, beats(90, 0), { clipId: added.made }).project.effects[0].beatReactive, false);

  const span = (x) => x.beatMarkers.map((b) => b.timeSec);
  const moved = patchItem(q, added.made, { timeRange: { startSec: 5, endSec: 60 } }).project;
  ok(moved);
  assert.equal(span(moved)[0], 5);
  const slow = patchItem(q, added.made, { speed: 0.5 }).project;
  assert.equal(slow.beatMarkers[1].timeSec - slow.beatMarkers[0].timeSec, 1);
  const cut = patchItem(q, added.made, { sourceInSec: 0.2 }).project;
  assert.ok(Math.abs(span(cut)[0] - 2.3) < 1e-6);
  const split = splitItem(q, added.made, 10.1).project;
  ok(split);
  assert.deepEqual(span(split), span(q));
  ok(duplicateItem(q, added.made).project);
  assert.equal(removeItem(q, added.made).project.beatMarkers.length, 0);
});

test('Auto: đổi điểm bắt đầu của bài thì beat và điểm cắt đi theo tiếng', () => {
  for (const pack of [reels[1], packs[4]]) {
    const p = build(pack, song('media_song'), beats(120, 0));
    const q = patchItem(p, p.audioClips[0].id, { sourceInSec: 0.2 }).project;
    ok(q);
    cutsOnBeat(q, pack.id);
    assert.ok(Math.abs((q.beatMarkers[0].timeSec % 0.5) - 0.3) < 1e-6);
  }
});

test('kiểu lặp theo beat: đỉnh nhịp đập rơi đúng mốc, dời mốc thì phải dựng lại', () => {
  const grid = evenBeats(100, 0.4, 60);
  for (const b of grid.slice(3, 9)) {
    const size = (t) => loopAt({ preset: 'pulse', periodSec: 0.8, onBeat: true }, 0, beatClock(grid, t)).scale;
    assert.ok(size(b.timeSec + 0.001) > 1.11 && size(b.timeSec - 0.02) < 1.01);
  }
  let p = build(packs[0], song('media_song'), beats(120));
  p = patchItem(p, p.segments[1].id, { motion: { loop: { preset: 'pulse', periodSec: 0.8, onBeat: true } } }).project;
  ok(p);
  const q = structuredClone(p);
  for (const b of q.beatMarkers) b.timeSec += 0.05;
  assert.notEqual(segmentHash(p, p.segments[1]), segmentHash(q, q.segments[1]));
});

test('đổi sang template khác khi đã có nhạc vẫn bám beat', () => {
  let p = build(packs[0], song('media_song'), beats(126));
  for (const pack of [...reels, packs[7]]) {
    p = applyPack(p, pack).project;
    ok(p, pack.id);
    cutsOnBeat(p, pack.id);
    if (pack.reel) assert.equal(p.reel.onBeat, true);
  }
  assert.ok(Object.values(REEL_FX).every((x) => !x.beats || x.length > 0));
});

test('cắt ngắn, xóa hay tách một đoạn thì hiệu ứng của các đoạn sau dời theo đúng đoạn của nó', () => {
  const p = build(reels[4], song('media_song'), beats(120, 0));
  const crt = (q) => q.reel.fx.find((x) => x.type === 'crtOff');
  const q = deleteSegment(p, p.segments[0].id).project;
  ok(q);
  assert.ok(!crt(q) || crt(q).endSec < 1);
  const second = p.segments[2].timeRange.startSec;
  const invert = (x) => x.reel.fx.find((y) => y.type === 'invert').startSec;
  assert.ok(Math.abs(invert(p) - second) < 0.05);
  assert.ok(Math.abs(invert(q) - q.segments[1].timeRange.startSec) < 0.05, String(invert(q)));
  const split = splitSegment(p, 9).project;
  assert.deepEqual(split.reel.fx, p.reel.fx);
});

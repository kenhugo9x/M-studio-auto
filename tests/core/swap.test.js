import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateProject } from '../../src/core/project/validate.js';
import { segmentHash } from '../../src/core/cache/hash.js';
import { emptyProject } from '../../src/core/project/defaults.js';
import { addEffect, appendClips, splitSegment, usedMediaIds } from '../../src/core/timeline/edit.js';
import { setSpeed } from '../../src/core/timeline/clip-tools.js';
import { addOverlay, patchItem, removeItem, setPerson, setTransform, toggleKey } from '../../src/core/timeline/layer-tools.js';
import { coversRange, isReversed, playedRange, replaceMedia, reverseItem } from '../../src/core/timeline/swap-media.js';
import { groupsBackwards } from '../../src/core/export/reverse-plan.js';
import { packsUsed } from '../../src/render/effect-spec.js';
import { needsTreat, sourceTime } from '../../src/render/compositor.js';
import { branchOf } from '../../src/ui/fields.js';

const schema = JSON.parse(readFileSync(new URL('../../schema/project.schema.json', import.meta.url)));
const media = (id, kind = 'video', durationSec = 10, extra = {}) => ({
  id: `media_${id}`, kind, name: `${id}.mp4`, mimeType: `${kind}/x`, path: `media/media_${id}`, sizeBytes: 1, sha256: null, durationSec: kind === 'image' ? null : durationSec,
  width: 1080, height: 1920, hasAudio: kind === 'video', proxy: { status: 'none', path: null, height: null }, ...extra,
});
const start = () => appendClips(emptyProject('proj_t', '2026-01-01T00:00:00.000Z'), [media('a'), media('b')]).project;
const valid = (p) => assert.deepEqual(validateProject(schema, p), []);
const turned = (from, startSec, endSec) => media(`r${from.id}`, 'video', endSec - startSec, { hasAudio: false, reversedFrom: { mediaId: from.id, startSec, endSec } });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} khác ${b}`);

test('thay thế: giữ độ dài, tốc độ, hiệu ứng, keyframe; tệp cũ không ai dùng thì ra khỏi dự án', () => {
  let p = start();
  const { id } = p.segments[0];
  p = setSpeed(p, id, 2).project;
  p = addEffect(p, id, 'glow', { intensity: 0.5, radius: 0.5 }).project;
  p = toggleKey(p, id, 1).project;
  p = patchItem(p, id, { picture: { color: { contrast: 0.4 } } }).project;
  const before = p.segments[0];
  const { project: q, report } = replaceMedia(p, id, media('c', 'video', 30));
  valid(q);
  const seg = q.segments[0];
  assert.deepEqual([seg.timeRange, seg.picture, seg.source.speed, seg.source.inSec, seg.source.mediaId], [before.timeRange, before.picture, 2, 0, 'media_c']);
  assert.deepEqual([q.effects.length, q.keyframes.length], [p.effects.length, p.keyframes.length]);
  assert.ok(!q.media.some((m) => m.id === 'media_a'));
  assert.deepEqual(report.changedSegments, [id]);
});

test('thay thế: video ngắn hơn thì giữ khung cuối và báo; ảnh thì bỏ tốc độ; lớp phủ ngắn lại theo tệp', () => {
  let p = start();
  const { id } = p.segments[0];
  const short = replaceMedia(p, id, media('s', 'video', 4));
  valid(short.project);
  assert.equal(short.project.segments[0].source.freezeTailSec, 6);
  assert.equal(short.report.frozenSegments.length, 1);
  const still = replaceMedia(setSpeed(p, id, 2).project, id, media('i', 'image'));
  valid(still.project);
  assert.deepEqual([still.project.segments[0].source.speed, still.project.segments[0].source.freezeTailSec], [1, 0]);
  p = addOverlay(p, media('o'), 1).project;
  const layer = p.overlays[0];
  const swapped = replaceMedia(p, layer.id, media('n', 'video', 2)).project;
  valid(swapped);
  assert.deepEqual([swapped.overlays[0].mediaId, swapped.overlays[0].timeRange.endSec], ['media_n', layer.timeRange.startSec + 2]);
});

test('đảo chiều: khung ở giây t của đoạn là khung đối xứng trong tệp gốc, và bỏ đảo chiều thì về đúng như cũ', () => {
  let p = start();
  p = splitSegment(p, 3).project;
  p = splitSegment(p, 7).project;
  const { id } = p.segments[1];
  p = setSpeed(p, id, 2).project;
  const before = p.segments[1];
  const range = playedRange(p, id);
  assert.deepEqual([range.startSec, range.endSec], [3, 7]);
  const file = turned(range.media, 2, 8);
  assert.ok(coversRange(file, range));
  assert.ok(!coversRange(turned(range.media, 3.5, 8), range));
  const q = reverseItem(p, id, file).project;
  valid(q);
  assert.ok(isReversed(q, q.segments[1]));
  assert.deepEqual(q.segments[1].timeRange, before.timeRange);
  for (const t of [0, 0.5, 1.3, 2]) near(8 - sourceTime(q, q.segments[1], t), 7 - t * 2);
  const back = reverseItem(q, id).project;
  valid(back);
  assert.deepEqual(back.segments[1].source, before.source);
  assert.equal(segmentHash(back, back.segments[1]), segmentHash(p, before));
  assert.ok(!back.media.some((m) => m.reversedFrom));
});

test('đảo chiều: tách tiếp rồi bỏ đảo chiều một nửa vẫn đúng phần; tệp gốc không bị dọn', () => {
  let p = start();
  const { id } = p.segments[0];
  p = reverseItem(p, id, turned(p.media[0], 0, 10)).project;
  p = splitSegment(p, 4).project;
  const right = p.segments[1];
  const { source } = reverseItem(p, right.id).project.segments[1];
  assert.deepEqual([source.mediaId, source.inSec, source.outSec], ['media_a', 0, 6]);
  assert.ok(usedMediaIds(p).has('media_a'));
  const o = addOverlay(p, media('o'), 0).project;
  assert.ok(removeItem(o, o.overlays[0].id).project.media.some((m) => m.id === 'media_a'));
});

test('đảo chiều lớp phủ, và từ chối ảnh hay đoạn đứng hình', () => {
  let p = addOverlay(start(), media('o', 'video', 6), 1).project;
  const { id } = p.overlays[0];
  p = patchItem(p, id, { sourceInSec: 1, timeRange: { endSec: 4 } }).project;
  const q = reverseItem(p, id, turned(p.media.find((m) => m.id === 'media_o'), 0, 5)).project;
  valid(q);
  near(q.overlays[0].sourceInSec, 1);
  near(reverseItem(q, id).project.overlays[0].sourceInSec, 1);
  const still = replaceMedia(p, p.segments[0].id, media('i', 'image')).project;
  assert.throws(() => playedRange(still, still.segments[0].id), /đang chuyển động/);
});

test('chia nhóm đảo chiều: đi từ cuối về đầu, không vắt qua khung chính, không quá số khung giữ được', () => {
  const frames = Array.from({ length: 100 }, (_, i) => ({ at: i, key: i % 30 === 0 }));
  const groups = [...groupsBackwards(frames, 12)];
  assert.deepEqual(groups.flatMap((g) => g.map((f) => f.at).reverse()), frames.map((f) => f.at).reverse());
  for (const g of groups) {
    assert.ok(g.length <= 12);
    assert.ok(g.slice(1).every((f) => !f.key));
  }
});

test('tách người: chỉ có trong dự án khi bật, cần gói nhận ra người, tắt thì dấu vân tay về như cũ', () => {
  const p = start();
  const { id } = p.segments[0];
  const on = setPerson(p, id, {}).project;
  valid(on);
  assert.ok(needsTreat(on.segments[0].picture));
  assert.deepEqual([...packsUsed(on)], ['body']);
  assert.notEqual(segmentHash(on, on.segments[0]), segmentHash(p, p.segments[0]));
  const off = setPerson(on, id, null).project;
  assert.deepEqual(off.segments[0].picture, p.segments[0].picture);
  assert.equal(segmentHash(off, off.segments[0]), segmentHash(p, p.segments[0]));
  assert.equal(packsUsed(off).size, 0);
  valid(setTransform(on, id, 0, { scale: 1.2 }).project);
});

test('nhánh con mở theo công cụ đang chọn', () => {
  const tools = [{ id: 'split' }, null, { id: 'cutout', tools: [{ id: 'person' }, false, { id: 'chroma' }] }];
  assert.equal(branchOf(tools, 'cutout'), tools[2]);
  assert.equal(branchOf(tools, 'chroma'), tools[2]);
  assert.equal(branchOf(tools, 'split'), null);
  assert.equal(branchOf(tools, null), null);
});

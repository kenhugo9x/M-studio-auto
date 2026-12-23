import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as edit from '../../src/core/timeline/edit.js';
import { migrateProject } from '../../src/core/project/migrate.js';
import { watermarkBox } from '../../src/render/watermark.js';
import { refreshCacheStatus, segmentHash, setWatermarkOn, transitionHash } from '../../src/core/cache/hash.js';
import { validateProject } from '../../src/core/project/validate.js';
import { ease, valueAt } from '../../src/core/animation/keyframes.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../../schema/${name}`, import.meta.url)));
const schema = load('project.schema.json');
const sample = load('project.sample.json');

function rendered(source = sample) {
  const p = structuredClone(source);
  for (const s of p.segments) s.cache = { renderHash: segmentHash(p, s), chunkPath: 'cache/x' };
  for (const t of p.transitions) t.cache = { renderHash: transitionHash(p, t), chunkPath: 'cache/x' };
  refreshCacheStatus(p);
  return p;
}
const ranges = (p) => p.segments.map((s) => [s.id, s.timeRange.startSec, s.timeRange.endSec]);
const dirty = (p) => p.segments.filter((s) => s.cacheStatus === 'dirty').map((s) => s.id);
const valid = (p) => assert.deepEqual(validateProject(schema, p), []);

test('dự án mẫu hợp lệ và sạch sau khi render', () => {
  valid(sample);
  assert.deepEqual(dirty(rendered()), []);
});

test('schema từ chối trường thiếu, trạng thái sai và liên kết hỏng', () => {
  for (const key of ['timeRange', 'anchorBeatId', 'lockSync', 'swapGroup', 'cacheStatus']) {
    const p = structuredClone(sample);
    delete p.segments[0][key];
    assert.notEqual(validateProject(schema, p).length, 0, key);
  }
  const bad = structuredClone(sample);
  bad.segments[0].cacheStatus = 'stale';
  assert.notEqual(validateProject(schema, bad).length, 0);
  const broken = structuredClone(sample);
  broken.segments[1].source.mediaId = 'media_none';
  assert.notEqual(validateProject(schema, broken).length, 0);
});

test('bám beat: 3.1 giây về 3.0, các đoạn khóa phía sau vẫn đúng beat', () => {
  const { project: p, report } = edit.resizeSegment(rendered(), 'seg_1', 3.1);
  valid(p);
  assert.deepEqual(ranges(p), [['seg_1', 0, 3], ['seg_2', 3, 6], ['seg_3', 6, 10], ['seg_4', 10, 15]]);
  assert.deepEqual(report.offBeat, []);
  assert.deepEqual(dirty(p), ['seg_1']);
});

test('chính xác: giữ đúng 3.1 giây, mốc các đoạn sau đứng yên, báo đúng đoạn lệch', () => {
  const { project: p, report } = edit.resizeSegment(rendered(), 'seg_1', 3.1, { exact: true });
  valid(p);
  assert.deepEqual(ranges(p), [['seg_1', 0, 3.1], ['seg_2', 3.1, 7], ['seg_3', 7, 11], ['seg_4', 11, 16]]);
  assert.deepEqual(report.offBeat, [{ id: 'seg_2', name: 'Clip B', offsetSec: 0.1 }]);
  assert.deepEqual(dirty(p), ['seg_1', 'seg_2']);
  assert.equal(p.segments[1].source.inSec, 2.1);
  assert.equal(p.textAnimations[1].timeRange.startSec, 1.4, 'chữ đứng yên trên timeline');
});

test('chính xác: kéo dài lấn vào đoạn kế, đoạn sau nữa vẫn đứng yên', () => {
  const { project: p, report } = edit.resizeSegment(rendered(), 'seg_1', 5.2, { exact: true });
  valid(p);
  assert.deepEqual(ranges(p), [['seg_1', 0, 5.2], ['seg_2', 5.2, 7], ['seg_3', 7, 11], ['seg_4', 11, 16]]);
  assert.deepEqual(report.offBeat.map((o) => [o.id, o.offsetSec]), [['seg_2', 0.2]]);
});

test('chính xác: kéo dài quá cả đoạn kế thì dời tối thiểu và vẫn hợp lệ', () => {
  const { project: p } = edit.resizeSegment(rendered(), 'seg_1', 8.2, { exact: true });
  valid(p);
  assert.equal(p.segments[0].timeRange.endSec, 8.2);
  assert.deepEqual(ranges(p)[3], ['seg_4', 15, 20]);
});

test('đưa đoạn lệch về beat chỉ chạm hai đoạn quanh điểm cắt', () => {
  const off = rendered(edit.resizeSegment(sample, 'seg_1', 3.1, { exact: true }).project);
  const { project: p, report } = edit.snapSegmentToBeat(off, 'seg_2');
  valid(p);
  assert.deepEqual(report.offBeat, []);
  assert.deepEqual(ranges(p)[1], ['seg_2', 3, 7]);
  assert.deepEqual(dirty(p), ['seg_1', 'seg_2']);
});

test('hoán đổi khác độ dài: ô nhịp đứng yên, dirty đúng hai đoạn', () => {
  const { project: p, report } = edit.swapSegments(rendered(), 'seg_2', 'seg_4');
  valid(p);
  assert.deepEqual(ranges(p), [['seg_1', 0, 4], ['seg_4', 4, 7], ['seg_3', 7, 11], ['seg_2', 11, 16]]);
  assert.deepEqual(dirty(p).sort(), ['seg_2', 'seg_4']);
  assert.deepEqual(report.changedSegments.sort(), ['seg_2', 'seg_4']);
  assert.deepEqual(p.segments.map((s) => s.anchorBeatId), ['beat_000', 'beat_008', 'beat_014', 'beat_022']);
  assert.deepEqual(p.transitions.map((t) => [t.fromSegmentId, t.toSegmentId]), [
    ['seg_1', 'seg_4'], ['seg_4', 'seg_3'], ['seg_3', 'seg_2'], ['seg_2', null],
  ]);
  assert.deepEqual(p.tracks[0].itemIds, ['seg_1', 'seg_4', 'seg_3', 'seg_2']);
});

test('hoán đổi cùng độ dài vẫn đánh dấu dirty đúng hai đoạn', () => {
  const { project: p } = edit.swapSegments(rendered(), 'seg_1', 'seg_3');
  assert.deepEqual(dirty(p).sort(), ['seg_1', 'seg_3']);
});

test('hoán đổi vào ô dài hơn video gốc thì giữ khung cuối và báo lại', () => {
  const base = structuredClone(sample);
  base.media.find((m) => m.id === 'media_b').durationSec = 4;
  base.segments[1].source.inSec = 1;
  base.segments[1].source.outSec = 4;
  const { project: p, report } = edit.swapSegments(base, 'seg_2', 'seg_4');
  valid(p);
  const seg = p.segments[3];
  assert.deepEqual([seg.source.inSec, seg.source.outSec, seg.source.freezeTailSec], [0, 4, 1]);
  assert.deepEqual(report.frozenSegments, [{ id: 'seg_2', sec: 1 }]);
});

test('hết beat thì mở khóa và báo', () => {
  const { project: p, report } = edit.resizeSegment(sample, 'seg_4', 9);
  valid(p);
  assert.deepEqual(report.unlockedSegments, []);
  const next = edit.resizeSegment(p, 'seg_1', 20);
  valid(next.project);
  assert.ok(next.report.unlockedSegments.length > 0);
});

test('đổi nhịp giữ số thứ tự beat', () => {
  const { project: p } = edit.setBeatGrid(sample, 100, 0);
  valid(p);
  assert.deepEqual(p.segments.map((s) => s.anchorBeatId), ['beat_000', 'beat_008', 'beat_014', 'beat_022']);
  assert.equal(p.segments[1].timeRange.startSec, 4.8);
});

test('tách đoạn giữ nguyên thời gian, chữ và keyframe', () => {
  const { project: p } = edit.splitSegment(sample, 9);
  valid(p);
  assert.equal(p.segments.length, 5);
  const [left, right] = [p.segments[2], p.segments[3]];
  const before = valueAt(p, left.id, 'scale', 2, 1);
  assert.ok(Math.abs(valueAt(p, right.id, 'scale', 0, 1) - before) < 1e-9);
  const text = edit.splitSegment(sample, 1.5).project;
  valid(text);
  assert.deepEqual(text.textAnimations.map((t) => t.timeRange).at(-1), { startSec: -1, endSec: 1.5 });
});

test('xóa từng đoạn, kể cả đầu và cuối', () => {
  for (const s of sample.segments) valid(edit.deleteSegment(sample, s.id).project);
  let p = sample;
  while (p.segments.length > 1) valid((p = edit.deleteSegment(p, p.segments[0].id).project));
  assert.equal(valid(edit.deleteSegment(p, p.segments[0].id).project)?.segments.length ?? 0, 0);
});

test('thêm media thay dự án mẫu', () => {
  const media = [2.3, 30, null].map((durationSec, i) => ({
    ...structuredClone(sample.media[0]), id: `media_n${i}`, kind: durationSec ? 'video' : 'image', durationSec,
  }));
  const { project: p } = edit.appendClips(sample, media, { replace: true });
  valid(p);
  assert.deepEqual(ranges(p).map((r) => r.slice(1)), [[0, 2], [2, 6], [6, 10]]);
});

test('chặn dự án dài quá 5 phút', () => {
  assert.throws(() => edit.resizeSegment(sample, 'seg_3', 400), /vượt quá/);
});

test('dự án phiên bản 1 được nâng lên và có watermark mặc định', () => {
  const old = structuredClone(sample);
  old.schemaVersion = 1;
  delete old.export.watermark;
  assert.notEqual(validateProject(schema, old).length, 0);
  valid(migrateProject(old));
  assert.equal(migrateProject(null), null);
});

test('watermark: chặn độ rõ ngoài 0,25–0,35 và cờ chủ sở hữu trong dự án', () => {
  for (const opacity of [0, 0.24, 0.36]) {
    const p = structuredClone(sample);
    p.export.watermark.opacity = opacity;
    assert.notEqual(validateProject(schema, p).length, 0);
  }
  const p = structuredClone(sample);
  p.export.ownerNoWatermark = true;
  assert.notEqual(validateProject(schema, p).length, 0);
});

test('watermark: nằm trong vùng an toàn 5% ở cả bốn góc', () => {
  for (const [w, h] of [[1080, 1920], [1920, 1080]]) {
    for (const corner of ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']) {
      const { x, y } = watermarkBox(corner, 140, 110, w, h);
      assert.ok(x >= 54 && y >= 54 && x + 140 <= w - 54 && y + 110 <= h - 54);
    }
  }
});

test('đổi quyền watermark làm cache cũ thành dirty, đổi lại thì sạch', () => {
  const p = rendered();
  setWatermarkOn(false);
  refreshCacheStatus(p);
  assert.equal(dirty(p).length, p.segments.length);
  setWatermarkOn(true);
  refreshCacheStatus(p);
  assert.deepEqual(dirty(p), []);
});

test('easing đi từ 0 tới 1', () => {
  const smooth = sample.easing[0];
  assert.ok(ease(smooth, 0) < 1e-6 && ease(smooth, 1) > 1 - 1e-6 && ease(smooth, 0.5) > 0.5);
});

test('8.000 thao tác ngẫu nhiên trên nhịp không đều vẫn hợp lệ', () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const hold = { checked: 0 };
  for (let round = 0; round < 800; round++) {
    let p = structuredClone(sample);
    let t = 0;
    p.beatMarkers.forEach((b) => { b.timeSec = Math.round(t * 1e4) / 1e4; t += 0.35 + random() * 0.4; });
    p.segments.forEach((s) => { s.lockSync = false; s.anchorBeatId = null; });
    for (const s of p.segments.slice(1)) if (random() < 0.8) p = edit.snapSegmentToBeat(p, s.id).project;
    for (let step = 0; step < 10; step++) {
      const id = pick(p.segments).id;
      const kind = random();
      const before = p;
      let result;
      try {
        if (kind < 0.35) result = edit.resizeSegment(p, id, 0.2 + random() * 5);
        else if (kind < 0.65) {
          const length = 0.2 + random() * 5;
          result = edit.resizeSegment(p, id, length, { exact: true });
          const i = p.segments.findIndex((s) => s.id === id);
          const next = p.segments[i + 1];
          const end = result.project.segments[i].timeRange.endSec;
          // Yêu cầu chính: đoạn kế đang khóa và còn chỗ thì mọi đoạn sau nó đứng yên.
          if (next?.lockSync && end <= next.timeRange.endSec - 0.1 && !result.report.unlockedSegments.length) {
            assert.deepEqual(ranges(result.project).slice(i + 2), ranges(p).slice(i + 2));
            hold.checked++;
          }
        } else if (kind < 0.85) {
          const other = pick(p.segments).id;
          if (other === id) continue;
          const base = rendered(p);
          result = edit.swapSegments(base, id, other);
          assert.deepEqual(dirty(result.project).sort(), [id, other].sort());
          assert.deepEqual(ranges(result.project).map((r) => r.slice(1)), ranges(p).map((r) => r.slice(1)));
        } else if (kind < 0.93) result = edit.splitSegment(p, random() * p.segments.at(-1).timeRange.endSec);
        else if (p.segments.length > 1) result = edit.deleteSegment(p, id);
        else continue;
      } catch (error) {
        if (!(error.constructor.name === 'EditError')) throw error;
        continue;
      }
      p = result.project;
      const errors = validateProject(schema, p);
      assert.deepEqual(errors, [], `vòng ${round} bước ${step} loại ${kind.toFixed(2)} ${JSON.stringify(ranges(before))}`);
    }
  }
  assert.ok(hold.checked > 200, `chỉ kiểm được ${hold.checked} lần`);
});

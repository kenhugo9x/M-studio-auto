import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildAuto, reelPacks } from '../../src/core/auto/auto-edit.js';
import { segmentHash } from '../../src/core/cache/hash.js';
import { validateProject } from '../../src/core/project/validate.js';
import { ADDABLE, REEL_FX, reelAt } from '../../src/core/reel/reel.js';
import { editReelRange } from '../../src/core/reel/reel-edit.js';
import { evenBeats, splitSegment } from '../../src/core/timeline/edit.js';
import { totalDuration } from '../../src/core/timeline/time.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const file = JSON.parse(read('assets/presets/presets_090.json'));
const schema = JSON.parse(read('schema/project.schema.json'));
const sample = JSON.parse(read('schema/project.sample.json'));
const video = sample.media.find((m) => m.kind === 'video');
const clip = (id, durationSec = 60) => ({ ...video, id, durationSec });
const packs = reelPacks(file);
const build = (pack, clips = [clip('media_a'), clip('media_b'), clip('media_c')], beats = null) => buildAuto(sample, { clips, music: null, beats, pack }).project;

test('presets_090.json có đúng 5 template, mỗi cái đủ trường và khác nhau', () => {
  assert.deepEqual(file.templates.map((t) => t.id), ['split_flash_doc', 'torn_paper_sunset', 'road_vibrant_ramp', 'bokeh_text_scatter', 'bw_invert_scan']);
  for (const t of file.templates) {
    for (const key of ['id', 'name', 'duration_ref', 'layout', 'color', 'transitions', 'fx_timeline', 'protect_faces', 'lock_geometry']) assert.ok(t[key] !== undefined, `${t.id}.${key}`);
    for (const x of t.fx_timeline) assert.ok(REEL_FX[x.type] && x.end > x.start && x.end <= t.duration_ref + 1e-6, `${t.id} ${x.type}`);
  }
  for (const key of ['layout', 'color', 'transitions', 'fx_timeline']) assert.equal(new Set(file.templates.map((t) => JSON.stringify(t[key]))).size, 5, key);
});

test('12 gói gốc giữ nguyên từng byte', () => {
  assert.equal(createHash('sha256').update(read('assets/presets/templates.json')).digest('hex'), '4ee8795808b53702f08d7ff7a1d1bd828e956d244251386bf6972e938718b3d0');
});

test('dựng được với ít tệp, nhiều tệp, video ngắn và ảnh; dự án luôn hợp lệ', () => {
  const photo = sample.media.find((m) => m.kind === 'image');
  const sets = [[clip('media_a')], [clip('media_a', 3), clip('media_b', 4)], Array.from({ length: 14 }, (_, i) => clip(`media_n${i}`, 8)), [photo]];
  for (const pack of packs) {
    for (const clips of sets) {
      for (const beats of [null, evenBeats(128, 0, 60)]) {
        const p = build(pack, clips, beats);
        assert.deepEqual(validateProject(schema, p), [], pack.id);
        assert.equal(p.reel.templateId, pack.id);
        assert.ok(p.reel.fx.every((x) => x.endSec <= totalDuration(p) + 1e-6));
      }
    }
  }
});

test('sửa trong [start, end] thì ngoài khoảng không đổi, chỉ đoạn chạm khoảng phải dựng lại', () => {
  for (const pack of packs) {
    const p = build(pack);
    const range = [4, 7];
    for (const change of [{ level: 0.3 }, { colorLevel: 0.2 }, { faces: false }, { geometry: !p.reel.lockGeometry }, ...ADDABLE.map((add) => ({ add }))]) {
      const { project: q } = editReelRange(p, range, change);
      assert.deepEqual(validateProject(schema, q), []);
      for (let t = 0; t < totalDuration(p); t += 0.05) if (t < range[0] - 1e-3 || t >= range[1]) assert.deepEqual(reelAt(q.reel, t), reelAt(p.reel, t), `${pack.id} ${JSON.stringify(change)} ${t}`);
      p.segments.forEach((s, i) => {
        const touches = s.timeRange.startSec < range[1] && s.timeRange.endSec > range[0];
        if (!touches) assert.equal(segmentHash(q, q.segments[i]), segmentHash(p, s), `${pack.id} ${i}`);
      });
    }
    const added = editReelRange(p, range, { add: 'invert' }).project;
    const back = editReelRange(added, range, { reset: true }).project;
    for (let t = 0; t < totalDuration(p); t += 0.1) assert.deepEqual(reelAt(back.reel, t), reelAt(p.reel, t));
  }
});

test('khóa hình tắt hẳn hiệu ứng làm méo; chia đôi đoạn không đổi hiệu ứng', () => {
  const p = build(packs[4]);
  const bent = (q) => { let n = 0; for (let t = 0; t < totalDuration(q); t += 0.05) n += reelAt(q.reel, t).fx.filter((x) => REEL_FX[x.type].bends).length; return n; };
  assert.ok(bent(p) > 0);
  assert.equal(bent(editReelRange(p, [0, 999], { geometry: true }).project), 0);
  const q = splitSegment(p, 8).project;
  assert.deepEqual(reelAt(q.reel, 9), reelAt(p.reel, 9));
  assert.deepEqual(validateProject(schema, q), []);
  assert.throws(() => editReelRange(p, [3, 3.01], { level: 1 }), /0,1 giây/);
});

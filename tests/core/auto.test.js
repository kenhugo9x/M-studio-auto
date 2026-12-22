import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as edit from '../../src/core/timeline/edit.js';
import { buildAuto } from '../../src/core/auto/auto-edit.js';
import { BUILTIN_LUTS } from '../../src/core/lut/builtin.js';
import { parseCube } from '../../src/core/lut/cube.js';
import { validateProject } from '../../src/core/project/validate.js';
import { beatPulse, lookAt } from '../../src/render/look.js';
import { segmentHash } from '../../src/core/cache/hash.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(read('schema/project.schema.json'));
const sample = JSON.parse(read('schema/project.sample.json'));
const templates = JSON.parse(read('assets/presets/templates.json'));
const valid = (p) => assert.deepEqual(validateProject(schema, p), []);
const clip = (id, durationSec, kind = durationSec ? 'video' : 'image') => ({ ...structuredClone(sample.media[0]), id: `media_${id}`, kind, durationSec });
const music = { ...structuredClone(sample.media.at(-1)), id: 'media_song', durationSec: 200 };
const beatsAt = (bpm, first, length) => edit.evenBeats(bpm, first, length).map((b, i) => ({ ...b, strength: i % 64 < 32 ? 0.2 : 0.95 }));

test('1-Tap: mọi template, nhiều kiểu media đều cho dự án hợp lệ', () => {
  const sets = [
    [clip('a', 12)], [clip('i', null)], [clip('a', 0.6)], [clip('a', 200), clip('b', 3), clip('c', null)],
    Array.from({ length: 30 }, (_, i) => clip(`p${i}`, null)),
  ];
  for (const template of templates) for (const clips of sets) for (const song of [null, music]) for (const lengthSec of [null, 15, 60, 300]) {
    const lut = BUILTIN_LUTS.find((l) => l.id === `lut_${template.lut}`) ?? null;
    const beats = song && beatsAt(127.3, 0.31, 200);
    const { project: p, report } = buildAuto(sample, { clips, music: song, beats, template, lut, title: 'Đà Lạt', lengthSec });
    const label = `${template.id} ${clips.length} tệp ${song ? 'có' : 'không'} nhạc ${lengthSec}`;
    valid(p);
    assert.deepEqual(report.offBeat, [], label);
    assert.ok(p.segments.every((s) => s.timeRange.endSec - s.timeRange.startSec <= 31), label);
    if (lengthSec === null && clips.length > 1) assert.equal(new Set(p.segments.map((s) => s.source.mediaId)).size, clips.length, `${label}: thiếu tệp`);
    if (song) assert.ok(p.segments.at(-1).timeRange.endSec <= 200);
  }
});

test('1-Tap: cắt nhanh hơn ở đoạn nhạc mạnh', () => {
  const { project: p } = buildAuto(sample, { clips: [clip('a', 100), clip('b', 100)], music, beats: beatsAt(120, 0, 200), template: templates[0], lut: null, lengthSec: 60 });
  const average = (from, to) => {
    const inside = p.segments.filter((s) => s.timeRange.startSec >= from && s.timeRange.endSec <= to);
    return inside.reduce((t, s) => t + s.timeRange.endSec - s.timeRange.startSec, 0) / inside.length;
  };
  assert.ok(average(0, 16) > average(17, 31) * 2);
});

test('1-Tap: không chọn media thì báo lỗi', () => {
  assert.throws(() => buildAuto(sample, { clips: [], template: templates[0] }), /ít nhất một/);
});

test('beat tự dò: segment giữ số thứ tự beat', () => {
  const { project: p } = edit.setBeats(sample, beatsAt(100, 0.2, 60), 'auto');
  valid(p);
  assert.equal(p.beatMarkers[0].origin, 'auto');
  assert.equal(p.segments[1].anchorBeatId, 'beat_008');
});

test('hiệu ứng: thêm, sửa, chép, xóa; chỉ đoạn được sửa đổi hash', () => {
  let p = edit.addEffect(sample, 'seg_2', 'glow', { intensity: 0.5, radius: 0.5 }).project;
  valid(p);
  const before = p.segments.map((s) => segmentHash(p, s));
  const { project, report } = edit.updateEffect(p, p.effects[0].id, { params: { intensity: 0.9 }, beatReactive: true });
  assert.deepEqual(report.changedSegments, ['seg_2']);
  assert.equal(project.segments.filter((s, i) => segmentHash(project, s) !== before[i]).length, 1);
  p = edit.copyEffectsToAll(project, 'seg_2').project;
  valid(p);
  assert.equal(p.effects.length, 4);
  p = edit.splitSegment(p, 5.5).project;
  valid(p);
  assert.ok(p.segments.every((s) => lookAt(p, s, s.timeRange.startSec)?.effects.glow));
  p = edit.removeEffect(p, p.effects[0].id).project;
  valid(p);
});

test('LUT: toàn dự án, tắt riêng từng đoạn', () => {
  let p = edit.setGlobalLut(sample, { item: BUILTIN_LUTS[0], id: BUILTIN_LUTS[0].id, intensity: 0.5 }).project;
  valid(p);
  assert.deepEqual(lookAt(p, p.segments[0], 1).lut, { id: 'lut_warm-gold', intensity: 0.5 });
  p = edit.setLutOverride(p, 'seg_1', { lutId: null, intensity: 0 }).project;
  valid(p);
  assert.equal(lookAt(p, p.segments[0], 1), null);
});

test('tệp .cube: đọc bản có sẵn, từ chối bản hỏng', () => {
  for (const item of BUILTIN_LUTS) assert.equal(parseCube(read(item.path)).size, item.size);
  assert.throws(() => parseCube('xin chào'), /không phải LUT/);
  assert.throws(() => parseCube('LUT_1D_SIZE 16'), /1D/);
  assert.throws(() => parseCube('LUT_3D_SIZE 2\n0 0 0'), /thiếu/);
  assert.throws(() => parseCube('LUT_3D_SIZE 2\nDOMAIN_MAX 2 2 2'), /miền giá trị/);
});

test('nhịp nháy cao nhất tại beat rồi tắt dần', () => {
  const beats = [{ timeSec: 1, strength: 1 }, { timeSec: 2, strength: 0 }];
  assert.equal(beatPulse(beats, 0.5), 0);
  assert.equal(beatPulse(beats, 1), 1);
  assert.ok(beatPulse(beats, 1.4) < 0.1);
  assert.equal(beatPulse(beats, 2), 0.5);
});

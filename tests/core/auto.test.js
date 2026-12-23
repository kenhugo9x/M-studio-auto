import { EFFECTS } from '../../src/render/effect-spec.js';
import { TRANSITION_NAMES } from '../../src/render/transitions.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecipe, recipeOf } from '../../src/core/lut/recipes.js';
import { readFileSync } from 'node:fs';
import * as edit from '../../src/core/timeline/edit.js';
import * as layers from '../../src/core/timeline/layer-tools.js';
import * as tools from '../../src/core/timeline/clip-tools.js';
import { applyPack, buildAuto, packsOf } from '../../src/core/auto/auto-edit.js';
import { BUILTIN_LUTS } from '../../src/core/lut/builtin.js';
import { parseCube } from '../../src/core/lut/cube.js';
import { validateProject } from '../../src/core/project/validate.js';
import { beatPulse, lookAt } from '../../src/render/look.js';
import { segmentHash } from '../../src/core/cache/hash.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(read('schema/project.schema.json'));
const sample = JSON.parse(read('schema/project.sample.json'));
const packs = packsOf(JSON.parse(read('assets/presets/templates.json')));
const valid = (p) => assert.deepEqual(validateProject(schema, p), []);
const clip = (id, durationSec, kind = durationSec ? 'video' : 'image') => ({ ...structuredClone(sample.media[0]), id: `media_${id}`, kind, durationSec });
const music = { ...structuredClone(sample.media.at(-1)), id: 'media_song', durationSec: 200 };
const beatsAt = (bpm, first, length) => edit.evenBeats(bpm, first, length).map((b, i) => ({ ...b, strength: i % 64 < 32 ? 0.2 : 0.95 }));

test('1-Tap: mọi template, nhiều kiểu media đều cho dự án hợp lệ', () => {
  const sets = [
    [clip('a', 12)], [clip('i', null)], [clip('a', 0.6)], [clip('a', 200), clip('b', 3), clip('c', null)],
    Array.from({ length: 30 }, (_, i) => clip(`p${i}`, null)),
  ];
  for (const pack of packs) for (const clips of sets) for (const song of [null, music]) for (const lengthSec of [null, 300]) {
    const beats = song && beatsAt(127.3, 0.31, 200);
    const { project: p, report } = buildAuto(sample, { clips, music: song, beats, pack, lines: ['Đà Lạt', 'Ngày một', 'Ngày hai'], lengthSec, aspect: '16:9' });
    const label = `${pack.id} ${clips.length} tệp ${song ? 'có' : 'không'} nhạc ${lengthSec}`;
    valid(p);
    assert.deepEqual(report.offBeat, [], label);
    assert.ok(p.segments.every((s) => s.timeRange.endSec - s.timeRange.startSec <= 31), label);
    if (clips.length > 1 && (clips.length < 30 || p.segments.length >= 30)) assert.equal(new Set(p.segments.map((s) => s.source.mediaId)).size, clips.length, `${label}: thiếu tệp`);
    if (song) assert.ok(p.segments.at(-1).timeRange.endSec <= 200);
  }
});

test('1-Tap: cắt nhanh hơn ở đoạn nhạc mạnh', () => {
  const { project: p } = buildAuto(sample, { clips: [clip('a', 100), clip('b', 100)], music, beats: beatsAt(120, 0, 200), pack: packs.find((x) => x.id === 'beat-60') });
  const average = (from, to) => {
    const inside = p.segments.filter((s) => s.timeRange.startSec >= from && s.timeRange.endSec <= to);
    return inside.reduce((t, s) => t + s.timeRange.endSec - s.timeRange.startSec, 0) / inside.length;
  };
  assert.ok(average(0, 16) > average(17, 31) * 2);
});

test('1-Tap: không chọn media thì báo lỗi', () => {
  assert.throws(() => buildAuto(sample, { clips: [], pack: packs[0] }), /ít nhất một/);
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
  for (const item of BUILTIN_LUTS) assert.equal((recipeOf(item) ? buildRecipe(recipeOf(item)) : parseCube(read(item.path))).size, item.size);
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

test('mười hai gói đúng tên đã chốt, dựng đúng độ dài', () => {
  const names = ['Xé Gió Beat · Giật Beat & RGB', 'Cine Frame · Màu Phim & Flare', 'Giang Hồ Ký · Loang Mực & Ken Burns', 'Hook 3 Giây · Sạch Chữ & Nhịp Gọn'].flatMap((n) => [15, 45, 60].map((sec) => `${n} (${sec}s)`));
  assert.deepEqual(packs.map((x) => x.name), names);
  // Id giữ như 0.5.0 để dự án đã lưu vẫn tìm thấy gói của mình.
  assert.deepEqual(packs.map((x) => x.id), ['beat', 'cinema', 'memory', 'clean'].flatMap((id) => [15, 45, 60].map((sec) => `${id}-${sec}`)));
  for (const pack of packs) {
    const { project: p } = buildAuto(sample, { clips: [clip('a', 90), clip('b', null)], music, beats: beatsAt(118, 0.2, 200), pack });
    assert.equal(p.segments.at(-1).timeRange.endSec, pack.lengthSec);
  }
});

test('đổi gói giữ phần đã sửa, không ghi vào gói gốc; khôi phục thì bỏ hết phần sửa', () => {
  const frozen = JSON.stringify(packs);
  const pick = (id) => packs.find((x) => x.id === id);
  let p = buildAuto(sample, { clips: [clip('a', 90), clip('b', 80), clip('c', null)], music, beats: beatsAt(118, 0.2, 200), pack: pick('beat-15'), lines: ['Tựa', 'Dòng hai'] }).project;
  assert.deepEqual(p.template.overrides, {});
  const [first, second] = p.segments;
  p = layers.patchItem(p, second.id, { picture: { color: { temp: 0.4 } } }).project;
  p = edit.addEffect(p, first.id, 'glow', {}).project;
  p = edit.setTransition(p, second.id, 'wipe', 0.2).project;
  p = layers.patchItem(p, 'text_line_0', { text: 'Tựa mới' }).project;
  p = layers.removeItem(p, 'text_line_1').project;
  p = layers.addText(p, 4, 'Tự thêm').project;
  p = tools.setSpeed(p, second.id, 2).project;
  for (const id of ['cinema-15', 'memory-45', 'clean-60']) {
    const { project: q } = applyPack(p, pick(id));
    valid(q);
    const again = q.segments.find((s) => s.id === second.id);
    assert.equal(again.picture.color.temp, 0.4, id);
    assert.equal(again.source.speed, 2, id);
    assert.ok(q.effects.some((e) => e.segmentId === first.id && e.type === 'glow'), id);
    assert.equal(q.transitions.find((t) => t.toSegmentId === second.id).type, 'wipe', id);
    assert.deepEqual(q.textAnimations.map((x) => x.text).sort(), ['Tựa mới', 'Tự thêm'].sort(), id);
    assert.equal(q.segments.at(-1).timeRange.endSec, pick(id).lengthSec);
  }
  const cut = edit.resizeSegment(p, first.id, 2.5).project;
  const kept = applyPack(cut, pick('cinema-15')).project;
  assert.deepEqual(kept.segments.map((s) => s.timeRange), cut.segments.map((s) => s.timeRange), 'giữ điểm cắt đã sửa');
  valid(kept);
  const fresh = applyPack(p, pick('beat-15'), { reset: true }).project;
  valid(fresh);
  assert.deepEqual(fresh.template.overrides, {});
  assert.deepEqual(fresh.textAnimations.map((x) => x.text), ['Tựa', 'Dòng hai']);
  assert.equal(JSON.stringify(packs), frozen);
});

test('sửa một đoạn chỉ đoạn đó phải dựng lại', () => {
  const p = buildAuto(sample, { clips: [clip('a', 90), clip('b', 80)], music, beats: beatsAt(118, 0.2, 200), pack: packs[0] }).project;
  const { report } = layers.patchItem(p, p.segments[2].id, { picture: { color: { contrast: 0.3 } } });
  assert.deepEqual(report.changedSegments, [p.segments[2].id]);
  assert.ok(report.changedTransitions.length <= 2);
  const sound = layers.patchItem(p, p.segments[2].id, { source: { volume: 0.4, muted: false } });
  assert.deepEqual(sound.report.changedSegments, []);
});

test('khung ngang và dọc: hình khác hướng hiện trọn trên nền mờ', () => {
  const wide = { ...clip('w', 60), width: 1920, height: 1080 };
  const p = buildAuto(sample, { clips: [wide, clip('v', 60)], music, beats: beatsAt(118, 0.2, 200), pack: packs[0], aspect: '9:16' }).project;
  const fits = (q) => new Set(q.segments.map((s) => `${s.source.mediaId}:${s.source.fit}`));
  assert.deepEqual([...fits(p)].sort(), ['media_v:cover', 'media_w:contain']);
  assert.equal(p.settings.background.type, 'blur');
  const q = tools.setAspect(p, '16:9').project;
  valid(q);
  assert.deepEqual([...fits(q)].sort(), ['media_v:contain', 'media_w:cover']);
  assert.deepEqual(q.template.overrides, {});
});

test('mười hai gói khác nhau về màu, hiệu ứng, chuyển cảnh và chạy ngay không cần tải thêm', () => {
  const looks = packs.map((x) => JSON.stringify([x.lut, x.effects.map((e) => e.type)]));
  assert.equal(new Set(looks).size, 12);
  assert.equal(new Set(packs.map((x) => JSON.stringify([x.transitions, x.beats, x.transitionSec]))).size, 12);
  for (const pack of packs) {
    assert.ok(pack.note && pack.label, pack.id);
    if (pack.lut) assert.ok(BUILTIN_LUTS.some((l) => l.id === `lut_${pack.lut}`), pack.lut);
    for (const e of pack.effects) assert.equal(EFFECTS[e.type].pack, undefined, e.type);
    for (const t of pack.transitions) assert.ok(TRANSITION_NAMES[t], t);
  }
});

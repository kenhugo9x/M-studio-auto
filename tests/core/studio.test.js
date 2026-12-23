// Phần mới của 0.6.0: khóa track, marker, chuyển clip, template tự lưu, độ phân giải và tốc độ khung hình.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isStill } from '../../src/core/animation/motions.js';
import { readFileSync } from 'node:fs';
import * as edit from '../../src/core/timeline/edit.js';
import * as layers from '../../src/core/timeline/layer-tools.js';
import * as tools from '../../src/core/timeline/clip-tools.js';
import { overlayToSegment, segmentToOverlay } from '../../src/core/timeline/convert.js';
import { addMarker, removeMarker, setTrack, updateMarker } from '../../src/core/timeline/tracks.js';
import { isEdited } from '../../src/core/timeline/edited.js';
import { applyPack, buildAuto, packsOf } from '../../src/core/auto/auto-edit.js';
import { checkTemplate, makeTemplate, packOf } from '../../src/core/auto/my-template.js';
import { segmentHash } from '../../src/core/cache/hash.js';
import { forExport, levelFor, outputOf, suggestName } from '../../src/core/export/output.js';
import { frameCount, planUnits } from '../../src/core/export/plan.js';
import { planVoices } from '../../src/core/audio/mix.js';
import { emptyProject } from '../../src/core/project/defaults.js';
import { migrateProject } from '../../src/core/project/migrate.js';
import { validateProject } from '../../src/core/project/validate.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const schema = read('schema/project.schema.json');
const templateSchema = read('schema/template.schema.json');
const sample = read('schema/project.sample.json');
const packs = packsOf(read('assets/presets/templates.json'));
const valid = (p) => assert.deepEqual(validateProject(schema, p), []);
const clip = (id, durationSec, kind = durationSec ? 'video' : 'image') => ({ ...structuredClone(sample.media[0]), id: `media_${id}`, kind, durationSec });
const music = { ...structuredClone(sample.media.at(-1)), id: 'media_song', durationSec: 200 };
const manual = () => edit.appendClips(emptyProject('proj_x', '2026-12-23T00:00:00Z'), [clip('a', 6), clip('i', null), clip('b', 5)]).project;

test('dự án 0.5.0 mở được, giữ nguyên bản dựng', () => {
  const old = read('tests/fixtures/project-0.5.0.json');
  const p = migrateProject(old);
  valid(p);
  assert.deepEqual(p.segments.map(({ motion, ...rest }) => rest), old.segments);
  assert.ok(p.segments.every((x) => isStill(x.motion)));
  assert.deepEqual([p.export.resolution, p.export.fps, p.markers], [1080, 30, []]);
});

test('level H.264: 1080p30 giữ avc1.640028, khung nặng hơn mới lên mức cao', () => {
  assert.deepEqual([[1080, 1920, 30], [720, 1280, 60], [1080, 1920, 60], [2160, 3840, 30], [2160, 3840, 60]].map((x) => levelFor(...x)), ['28', '28', '2a', '33', '34']);
  assert.deepEqual(outputOf(sample), { width: 1080, height: 1920, fps: 30, codec: 'avc1.640028', bitrate: 12000000 });
  const wide = tools.setAspect(sample, '4:5').project;
  assert.deepEqual([outputOf(wide, { resolution: 720 }).height, outputOf(wide, { resolution: 2160 }).height], [900, 2700]);
  assert.match(suggestName(sample, 'Xé Gió'), /^Xé Gió_9x16_\d+s_1080p30$/);
});

test('mọi tốc độ khung hình: phủ kín timeline, dấu vân tay trùng thì số khung bằng nhau', () => {
  const base = buildAuto(sample, { clips: [clip('a', 60), clip('b', 40)], music, beats: edit.evenBeats(127.3, 0.31, 200), pack: packs[2] }).project;
  for (const fps of [15, 25, 30, 60]) {
    const p = { ...base, export: { ...base.export, fps } };
    const out = forExport(p);
    const units = planUnits(out);
    assert.equal(units[0].start, 0);
    units.forEach((u, i) => assert.equal(u.start, i ? units[i - 1].end : 0));
    assert.equal(units.at(-1).end, frameCount(out));
    assert.ok(Math.abs(frameCount(out) / fps - base.segments.at(-1).timeRange.endSec) <= 0.5 / fps + 1e-6);
    const size = new Map();
    for (const u of units) {
      assert.equal(size.get(u.hash) ?? u.end - u.start, u.end - u.start);
      size.set(u.hash, u.end - u.start);
    }
    assert.equal(segmentHash(p, p.segments[0]), segmentHash(out, out.segments[0]));
  }
});

test('đổi độ phân giải, fps, khoảng keyframe thì mọi phần phải render lại; đổi về thì trùng như cũ', () => {
  const h = (values) => segmentHash({ ...sample, export: { ...sample.export, ...values } }, sample.segments[0]);
  const all = [h({}), h({ resolution: 720 }), h({ resolution: 2160 }), h({ fps: 25 }), h({ keyEverySec: 1 })];
  assert.equal(new Set(all).size, all.length);
  assert.equal(h({ resolution: 1080 }), all[0]);
  assert.equal(h({ audioBitrate: 128000 }), all[0]);
});

test('khóa track chặn mọi thao tác lên track đó, track khác vẫn sửa được', () => {
  let p = manual();
  p = layers.addText(p, 1).project;
  const text = p.textAnimations[0].id;
  p = setTrack(p, 'text', { locked: true }).project;
  valid(p);
  assert.throws(() => layers.patchItem(p, text, { text: 'x' }), /Track Chữ đang khóa/);
  assert.throws(() => layers.removeItem(p, text), /khóa/);
  assert.throws(() => layers.toggleKey(p, text, 1.2), /khóa/);
  p = tools.setSpeed(p, p.segments[0].id, 2).project;
  p = setTrack(p, 'video', { locked: true }).project;
  assert.throws(() => edit.splitSegment(p, 1), /Track Video đang khóa/);
  assert.throws(() => layers.toggleKey(p, p.segments[0].id, 0.5), /khóa/);
  assert.throws(() => edit.appendClips(p, [clip('z', 3)]), /khóa/);
  p = edit.addEffect(p, p.segments[0].id, 'windRush', { intensity: 0.5, lines: 0.5 }).project;
  p = setTrack(p, 'effect', { locked: true }).project;
  assert.throws(() => edit.removeEffect(p, p.effects[0].id), /khóa/);
  p = setTrack(p, 'text', { locked: false }).project;
  assert.equal(layers.patchItem(p, text, { text: 'x' }).project.textAnimations[0].text, 'x');
});

test('tắt tiếng track bỏ đúng nhóm tiếng và không buộc render lại hình', () => {
  const p = edit.setTransition(sample, sample.segments[1].id, 'none', 0).project;
  const ids = (q) => planVoices(q).map((v) => v.id);
  const before = ids(p);
  const quiet = setTrack(p, 'audio', { muted: true }).project;
  assert.ok(before.some((id) => id.startsWith('audio_')) && !ids(quiet).some((id) => id.startsWith('audio_')));
  assert.equal(segmentHash(quiet, quiet.segments[0]), segmentHash(p, p.segments[0]));
  assert.ok(!ids(setTrack(p, 'video', { muted: true }).project).some((id) => id.startsWith('seg_')));
});

test('marker: thêm, đổi tên, xóa; không đụng tới hình', () => {
  const { project: p, marker } = addMarker(sample, 2.013);
  valid(p);
  assert.equal(p.markers[0].timeSec, 2);
  assert.throws(() => addMarker(p, 2), /đã có marker/);
  assert.equal(updateMarker(p, marker, { name: 'Cao trào' }).project.markers[0].name, 'Cao trào');
  assert.deepEqual(removeMarker(p, marker).project.markers, []);
  assert.equal(segmentHash(p, p.segments[1]), segmentHash(sample, sample.segments[1]));
});

test('chuyển và nhân clip giữa track chính và lớp phủ', () => {
  let p = manual();
  p = layers.patchItem(p, p.segments[2].id, { picture: { chroma: { color: '#00FF00', similarity: 0.4, feather: 0.1, spill: 0.5 } } }).project;
  const copied = segmentToOverlay(p, p.segments[2].id, { copy: true });
  valid(copied.project);
  assert.equal(copied.project.segments.length, 3);
  const layer = copied.project.overlays[0];
  assert.deepEqual([layer.id, layer.timeRange, layer.picture.chroma.similarity], [copied.made, p.segments[2].timeRange, 0.4]);
  const moved = segmentToOverlay(p, p.segments[2].id);
  valid(moved.project);
  assert.equal(moved.project.segments.length, 2);
  assert.ok(moved.project.overlays[0].timeRange.endSec <= moved.project.segments.at(-1).timeRange.endSec + 1e-6);
  for (const atSec of [0, 6.2, 99]) {
    const back = overlayToSegment(moved.project, moved.made, { atSec });
    valid(back.project);
    assert.equal(back.project.overlays.length, 0);
    assert.equal(back.project.segments.findIndex((s) => s.id === back.made), { 0: 0, 6.2: 1, 99: 2 }[atSec]);
  }
  const auto = buildAuto(sample, { clips: [clip('a', 60), clip('b', 40)], music, beats: edit.evenBeats(120, 0, 200), pack: packs[0] }).project;
  for (const i of [0, 3, auto.segments.length - 1]) {
    const down = segmentToOverlay(auto, auto.segments[i].id);
    valid(down.project);
    valid(overlayToSegment(down.project, down.made).project);
    valid(overlayToSegment(down.project, down.made, { copy: true, atSec: 0 }).project);
  }
});

test('chỉ hỏi trước khi xóa với mục đã chỉnh', () => {
  let p = manual();
  const [a, b] = p.segments;
  assert.equal(isEdited(p, a.id), false);
  assert.equal(isEdited(edit.splitSegment(p, 2).project, a.id), false);
  assert.equal(isEdited(tools.setSpeed(p, a.id, 2).project, a.id), true);
  assert.equal(isEdited(edit.addEffect(p, b.id, 'flash', {}).project, b.id), true);
  assert.equal(isEdited(layers.patchItem(p, b.id, { picture: { color: { temp: 0.2 } } }).project, b.id), true);
  p = layers.addText(p, 0).project;
  assert.equal(isEdited(p, p.textAnimations[0].id), false);
  assert.equal(isEdited(layers.patchItem(p, p.textAnimations[0].id, { text: 'Chào' }).project, p.textAnimations[0].id), true);
  const auto = buildAuto(sample, { clips: [clip('a', 60)], music, beats: edit.evenBeats(120, 0, 200), pack: packs[0], lines: ['Một'] }).project;
  assert.equal(isEdited(auto, auto.segments[1].id), false);
  assert.equal(isEdited(edit.addEffect(auto, auto.segments[1].id, 'glow', {}).project, auto.segments[1].id), true);
});

test('Template của tôi: lưu, xuất nhập, dựng với media khác, giữ phần sửa', () => {
  let p = manual();
  p = tools.setSpeedCurve(p, p.segments[0].id, [[0, 1], [1, 2]]).project;
  p = edit.addEffect(p, p.segments[1].id, 'petals', { intensity: 0.4, size: 0.5, speed: 0.5 }).project;
  p = edit.setTransition(p, p.segments[1].id, 'ink', 0.5).project;
  p = layers.addText(p, 1, 'Đà Lạt').project;
  p = layers.toggleKey(p, p.textAnimations[0].id, 1.5).project;
  const template = JSON.parse(JSON.stringify(makeTemplate(p, { name: 'Gu của tôi', tag: 'du lịch' })));
  assert.deepEqual(checkTemplate(templateSchema, schema, template), []);
  assert.ok(checkTemplate(templateSchema, schema, { ...template, slots: [] }).length);
  assert.ok(checkTemplate(templateSchema, schema, { ...template, xss: '<b>' }).length);
  assert.ok(checkTemplate(templateSchema, schema, { a: 1 }).length);
  const pack = packOf(template);
  for (const song of [null, music]) for (const lengthSec of [null, 60]) for (const clips of [[clip('n', 90)], [clip('n', 2), clip('m', null)]]) {
    const { project: q, report } = buildAuto(sample, { clips, music: song, beats: song && edit.evenBeats(124, 0.2, 200), pack, lengthSec });
    valid(q);
    assert.deepEqual(report.offBeat, []);
    assert.ok(q.effects.some((e) => e.type === 'petals') && q.transitions.some((t) => t.type === 'ink') && q.textAnimations[0].text === 'Đà Lạt');
    if (!song && !lengthSec) assert.deepEqual(q.segments.map((s) => s.timeRange), p.segments.map((s) => s.timeRange));
  }
  const built = buildAuto(sample, { clips: [clip('n', 90)], pack, lines: ['Sa Pa'] }).project;
  assert.equal(built.textAnimations[0].text, 'Sa Pa');
  const edited = layers.patchItem(built, built.segments[0].id, { picture: { color: { temp: 0.5 } } }).project;
  const other = applyPack(edited, packs[0]).project;
  valid(other);
  assert.equal(other.segments[0].picture.color.temp, 0.5);
  valid(applyPack(other, pack).project);
});

test('gói Xé Gió có speed ramp, Hook 3 Giây cắt nhanh trong 3 giây đầu', () => {
  const build = (id) => buildAuto(sample, { clips: [clip('a', 100), clip('b', 100)], music, beats: edit.evenBeats(120, 0, 200), pack: packs.find((x) => x.id === id), lines: ['Mở đầu'] }).project;
  const beat = build('beat-15');
  assert.ok(beat.segments.some((s) => s.source.speedCurve));
  assert.ok(beat.segments.every((s) => s.source.freezeTailSec === 0));
  const hook = build('clean-15');
  assert.ok(hook.segments.filter((s) => s.timeRange.startSec < 2.9).length >= 5);
  assert.ok(hook.textAnimations[0].timeRange.endSec <= 3);
});

test('Auto xóa được đoạn cuối và không để lại gì của bản dựng cũ', () => {
  let p = migrateProject(structuredClone(sample));
  while (p.segments.length) p = edit.deleteSegment(p, p.segments.at(-1).id).project;
  for (const key of ['media', 'audioClips', 'textAnimations', 'effects', 'overlays', 'transitions', 'keyframes']) assert.deepEqual(p[key], [], key);
  assert.equal(p.template, null);
  valid(p);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { exitAt, LOOPS, motionAt, noMotion, phaseAt, PHASES } from '../../src/core/animation/motions.js';
import { buildAuto, packsOf } from '../../src/core/auto/auto-edit.js';
import { checkTemplate, makeTemplate, packOf } from '../../src/core/auto/my-template.js';
import { segmentHash } from '../../src/core/cache/hash.js';
import { BUILTIN_LUTS } from '../../src/core/lut/builtin.js';
import { validateProject } from '../../src/core/project/validate.js';
import { addEffect, evenBeats, setTransition, splitSegment } from '../../src/core/timeline/edit.js';
import { patchItem } from '../../src/core/timeline/layer-tools.js';
import { defaultParams, EFFECT_GROUPS, EFFECTS, packsUsed } from '../../src/render/effect-spec.js';
import { PACKS } from '../../src/render/pack-catalog.js';
import { TRANSITION_NAMES } from '../../src/render/transitions.js';

const url = (path) => new URL(`../../${path}`, import.meta.url);
const read = (path) => readFileSync(url(path), 'utf8');
const schema = JSON.parse(read('schema/project.schema.json'));
const templateSchema = JSON.parse(read('schema/template.schema.json'));
const sample = JSON.parse(read('schema/project.sample.json'));
const autoPacks = packsOf(JSON.parse(read('assets/presets/templates.json')));

test('danh mục gói khớp tệp thật: dung lượng, tên hiệu ứng, shader', () => {
  for (const pack of PACKS) {
    for (const { file, bytes } of pack.files) assert.equal(statSync(url(`packs/${file}`)).size, bytes, file);
    const data = JSON.parse(read(`packs/${pack.id}.json`));
    assert.deepEqual([data.version, Object.keys(data.shaders)], [pack.version, pack.effects]);
    for (const type of pack.effects) assert.equal(EFFECTS[type].pack, pack.id, type);
  }
  assert.deepEqual(Object.keys(EFFECTS).filter((t) => EFFECTS[t].pack).sort(), PACKS.flatMap((p) => p.effects).sort());
});

test('gói tải thêm không nằm trong phần tải sẵn của app, còn ảnh xem trước thì có', () => {
  const sw = read('sw.js');
  assert.ok(!/'(\.\/)?packs\//.test(sw));
  const thumbs = [...Object.keys(EFFECTS).map((t) => `fx-${t}`), ...Object.keys(TRANSITION_NAMES).map((t) => `tr-${t}`), ...BUILTIN_LUTS.map((l) => `lut-${l.id.slice(4)}`)];
  for (const name of thumbs) assert.ok(sw.includes(`assets/thumbs/${name}.webp`), name);
});

test('schema nhận đủ mọi hiệu ứng, chuyển cảnh, hoạt ảnh; mỗi hiệu ứng nằm trong một nhóm có thật', () => {
  const defs = schema.$defs;
  assert.deepEqual(defs.effect.properties.type.enum, Object.keys(EFFECTS));
  assert.deepEqual(defs.transition.properties.type.enum, Object.keys(TRANSITION_NAMES));
  assert.deepEqual(defs.motion.properties.enter.properties.preset.enum, ['none', ...Object.keys(PHASES)]);
  assert.deepEqual(defs.loop.properties.preset.enum, ['none', ...Object.keys(LOOPS)]);
  const slot = templateSchema.properties.slots.items.properties;
  assert.deepEqual(slot.effects.items.properties.type.enum, Object.keys(EFFECTS));
  assert.deepEqual(slot.transition.anyOf[0].properties.type.enum, Object.keys(TRANSITION_NAMES));
  const groups = new Set(EFFECT_GROUPS.map(([id]) => id));
  for (const [type, { cats, params }] of Object.entries(EFFECTS)) {
    assert.ok(cats.every((c) => groups.has(c)), type);
    assert.equal(Object.keys(params)[0], 'intensity');
    assert.ok(Object.keys(params).length <= 3, type);
  }
});

test('12 gói Auto chạy được ngay, không cần tải thêm', () => {
  const clip = { ...sample.media.find((m) => m.kind === 'video'), durationSec: 60 };
  for (const pack of autoPacks) {
    const p = buildAuto(sample, { clips: [clip], music: null, beats: evenBeats(120, 0, 60), pack }).project;
    assert.equal(packsUsed(p.effects).size, 0, pack.id);
  }
  assert.deepEqual([...packsUsed(addEffect(sample, sample.segments[0].id, 'snow', defaultParams('snow')).project.effects)], ['nature']);
});

test('hoạt ảnh: hết pha vào thì về đúng chỗ, pha ra đi tiếp theo hướng trong tên', () => {
  for (const preset of Object.keys(PHASES)) {
    const m = phaseAt(preset, 1);
    for (const [value, rest] of [[m.x, 0], [m.y, 0], [m.scale, 1], [m.rotation, 0], [m.opacity, 1]]) assert.ok(Math.abs(value - rest) < 1e-6, preset);
  }
  assert.ok(phaseAt('slideUp', 0.2).y > 0 && exitAt('slideUp', 0.2).y < 0);
  const motion = { ...noMotion(), enter: { preset: 'fade', durationSec: 1 } };
  assert.equal(motionAt(motion, 0.5, 5).opacity, 0.5);
  assert.equal(motionAt(motion, 2, 5).opacity, 1);
});

test('hoạt ảnh đổi dấu vân tay, tách đoạn thì mỗi bên giữ một đầu, template mang theo', () => {
  const [seg] = sample.segments;
  const motion = { enter: { preset: 'pop', durationSec: 0.5 }, exit: { preset: 'spin', durationSec: 0.5 }, loop: { preset: 'pulse', periodSec: 1 } };
  const { project, report } = patchItem(sample, seg.id, { motion });
  assert.deepEqual(validateProject(schema, project), []);
  assert.deepEqual(report.changedSegments, [seg.id]);
  // Độ dài chuyển cảnh kề bên làm hoạt ảnh bắt đầu ở chỗ khác nên cũng phải render lại.
  const next = project.segments[1].id;
  const longer = setTransition(project, next, 'circle', 0.9).project;
  assert.notEqual(segmentHash(project, project.segments[0]), segmentHash(longer, longer.segments[0]));
  const cut = splitSegment(project, 1).project;
  assert.deepEqual([cut.segments[0].motion.enter.preset, cut.segments[0].motion.exit.preset, cut.segments[1].motion.enter.preset, cut.segments[1].motion.exit.preset], ['pop', 'none', 'none', 'spin']);
  const template = makeTemplate(project, { name: 'Thử', tag: '' });
  assert.deepEqual(checkTemplate(templateSchema, schema, template), []);
  const clip = { ...sample.media.find((m) => m.kind === 'video'), durationSec: 60 };
  const built = buildAuto(sample, { clips: [clip], music: null, beats: null, pack: packOf(template) }).project;
  assert.deepEqual(validateProject(schema, built), []);
  assert.deepEqual(built.segments[0].motion, motion);
  // Template lưu từ 0.7.0 chưa có hai trường này.
  const old = structuredClone(template);
  for (const slot of old.slots) delete slot.motion;
  for (const text of old.texts) delete text.loop;
  assert.deepEqual(checkTemplate(templateSchema, schema, old), []);
  assert.deepEqual(validateProject(schema, buildAuto(sample, { clips: [clip], music: null, beats: null, pack: packOf(old) }).project), []);
});

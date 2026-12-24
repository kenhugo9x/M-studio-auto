import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { segmentHash, transitionHash } from '../../src/core/cache/hash.js';
import { TEXT_PHASES } from '../../src/core/animation/motions.js';
import { validateProject } from '../../src/core/project/validate.js';
import { addEffect } from '../../src/core/timeline/edit.js';
import { addText } from '../../src/core/timeline/layer-tools.js';
import { clearPreset, PresetTargetError, presetHome, putPreset, removePreset } from '../../src/core/timeline/presets.js';
import { beatLink } from '../../src/core/timeline/rhythm.js';
import { presetsAt } from '../../src/render/effects-adapter.js';
import { defaultParams, EFFECTS, packsUsed } from '../../src/render/effect-spec.js';
import { EASINGS, EFFECT_GROUP_NAMES, EFFECT_LIBRARY, LAYER_TYPES, MAX_SPARKS, renderEffectFrame, textPopAt } from '../../src/render/effects_library.js';
import { TRANSITION_NAMES } from '../../src/render/transitions.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(read('schema/project.schema.json'));
const sample = JSON.parse(read('schema/project.sample.json'));

const WANTED = `zoom_pop impact_shake velocity_curve pull_in_hole bass_flash whip_pan zoom_through white_flash film_roll mirror_slide light_leak soft_glow vintage_film
chromatic_glow sparkle_blink rgb_split_glitch digital_glitch rec_camera handheld_shake text_pop_typewriter ember_sparks slash_wipe cinematic_fog impact_flash_arc
subject_color_pop mirror_body_split shockwave_ring lightning_arc neon_body_outline motion_clone_trail`.split(/\s+/);

test('đủ 30 preset đã thống nhất, mỗi preset có chỗ đặt trên timeline và mọi layer đều có mã vẽ', () => {
  assert.deepEqual(Object.keys(EFFECT_LIBRARY).sort(), [...WANTED].sort());
  assert.equal(WANTED.length, 30);
  for (const [id, preset] of Object.entries(EFFECT_LIBRARY)) {
    const home = { cut: TRANSITION_NAMES, text: TEXT_PHASES }[preset.trigger] ?? EFFECTS;
    assert.ok(home[id], id);
    assert.ok(EFFECT_GROUP_NAMES[preset.group] && EASINGS[preset.easing], id);
    assert.equal(typeof preset.requiresBodyMask, 'boolean');
    for (const { type } of preset.layers) assert.ok(LAYER_TYPES.has(type), `${id}: ${type}`);
  }
  for (const [name, ease] of Object.entries(EASINGS)) if (!['dampedSpring', 'fastSlowFast'].includes(name)) assert.ok(Math.abs(ease(0)) < 1e-9 && Math.abs(ease(1) - 1) < 1e-9, name);
  assert.ok(Math.abs(EASINGS.fastSlowFast(0) - 3) < 1e-9 && Math.abs(EASINGS.fastSlowFast(1) - 2.5) < 1e-9);
});

// Canvas giả chỉ đếm lệnh vẽ, đủ để chắc chắn không nhánh nào ném lỗi và số hạt có giới hạn.
class FakeCanvas {
  constructor(width, height) { Object.assign(this, { width, height, calls: { stroke: 0, drawImage: 0 } }); }

  getContext() {
    const canvas = this;
    this.pen ??= new Proxy({ canvas }, {
      get(target, key) {
        if (key in target) return target[key];
        return (...args) => {
          if (key in canvas.calls) canvas.calls[key] += 1;
          if (key === 'drawImage') assert.ok(args[0] && args.slice(1).every(Number.isFinite), `drawImage ${args.slice(1)}`);
          if (/^create.*Gradient$/.test(key)) { assert.ok(args.every(Number.isFinite), key); return { addColorStop: (at, color) => assert.ok(at >= 0 && at <= 1 && !/NaN/.test(color)) }; }
          if (key === 'createImageData' || key === 'getImageData') { const [w, h] = args.slice(-2); return { data: new Uint8ClampedArray(w * h * 4).fill(200) }; }
          return undefined;
        };
      },
    });
    return this.pen;
  }
}

test('renderEffectFrame chạy được cả 30 preset ở 9:16 và 16:9, có và không có personMask', () => {
  globalThis.OffscreenCanvas = FakeCanvas;
  for (const [w, h] of [[1080, 1920], [1920, 1080]]) {
    for (const id of WANTED) {
      for (const personMask of [null, new FakeCanvas(256, 256)]) {
        for (const progress of [0, 0.01, 0.5, 0.99, 1]) {
          const out = new FakeCanvas(w, h);
          const drawn = renderEffectFrame(out.getContext('2d'), new FakeCanvas(w, h), id, { progress, timeSec: progress * 7, intensity: 1, seed: 3, personMask, nextFrame: new FakeCanvas(w, h) });
          assert.ok(out.calls.drawImage > 0, id);
          if (EFFECT_LIBRARY[id].trigger === 'text') assert.equal(drawn, false);
        }
      }
    }
  }
  const out = new FakeCanvas(100, 100);
  assert.equal(renderEffectFrame(out.getContext('2d'), new FakeCanvas(100, 100), 'khong_co', {}), false);
  assert.equal(out.calls.drawImage, 1);
  for (const { layers } of Object.values(EFFECT_LIBRARY)) for (const x of layers) if (x.type === 'sparks') assert.ok(x.count * 1.25 <= MAX_SPARKS);
  delete globalThis.OffscreenCanvas;
});

const beats = [0.5, 1, 1.5, 2, 2.5].map((timeSec, i) => ({ id: `beat_${i}`, timeSec, strength: 1, isDownbeat: i % 4 === 0, origin: 'auto', audioClipId: null }));
const scene = (type, link) => {
  const p = structuredClone(sample);
  p.effects = [];
  p.beatMarkers = beats;
  Object.assign(p.segments[0].timeRange, { startSec: 0, endSec: 3 });
  return addEffect({ ...p, segments: [p.segments[0]], transitions: [], overlays: [], textAnimations: [], keyframes: [] }, p.segments[0].id, type, defaultParams(type), link).project;
};

test('có beat thì preset giật chạy đúng từ mốc beat, preset hút kết thúc đúng mốc beat', () => {
  assert.deepEqual(beatLink('zoom_pop'), { beatReactive: true });
  const p = scene('zoom_pop', { beatReactive: true });
  const at = (q, t) => presetsAt(q, q.segments[0], t)[0] ?? null;
  assert.equal(at(p, 0.3), null);
  assert.equal(at(p, 1).progress, 0);
  assert.ok(Math.abs(at(p, 1.045).progress - 0.1) < 1e-6);
  assert.equal(at(p, 1.47), null);
  const pull = scene('pull_in_hole', { beatReactive: true });
  assert.ok(Math.abs(at(pull, 1.499).progress - 0.998) < 1e-3);
  // Hết beat trong đoạn thì bung đúng điểm cắt cuối đoạn.
  assert.ok(Math.abs(at(pull, 2.9).progress - 0.8) < 1e-3);
  // Chưa có nhạc: lặp đều.
  const free = scene('zoom_pop', {});
  assert.equal(at(free, 0).progress, 0);
  assert.ok(Math.abs(at(free, 1).progress) < 1e-6);
  assert.equal(at(free, 0.7), null);
});

test('gắn, gỡ preset hợp lệ theo schema; Đẩy Tốc Độ đổi rồi trả lại tốc độ đoạn', () => {
  const seg = sample.segments.find((s) => sample.media.find((m) => m.id === s.source.mediaId).kind === 'video' && !s.source.freeze);
  const on = putPreset(sample, seg.id, 'velocity_curve', defaultParams('velocity_curve'));
  assert.deepEqual(validateProject(schema, on.project), []);
  assert.ok(on.report.changedSegments.includes(seg.id));
  const ramp = (p) => p.segments.find((s) => s.id === seg.id).source;
  assert.deepEqual(ramp(on.project).speedCurve, [[0, 3], [0.5, 0.3], [1, 2.5]]);
  const off = removePreset(on.project, on.project.effects.at(-1).id).project;
  assert.deepEqual([ramp(off).speedCurve, ramp(off).speed], [null, 1]);

  const cut = presetHome(sample, 'whip_pan', { segmentId: sample.segments[0].id, itemId: null, atSec: 0 });
  assert.equal(cut.id, sample.segments[1].id);
  const moved = putPreset(sample, cut.id, 'whip_pan').project;
  assert.deepEqual(validateProject(schema, moved), []);
  const change = moved.transitions.find((t) => t.toSegmentId === cut.id);
  // Độ dài chuyển cảnh được làm tròn theo khung hình của dự án.
  assert.ok(change.type === 'whip_pan' && Math.abs(change.durationSec - 0.35) <= 1 / 30);
  assert.notEqual(transitionHash(moved, change), transitionHash(sample, { ...change, type: 'fade' }));
  assert.ok(!clearPreset(moved, cut.id, 'whip_pan').project.transitions.some((t) => t.toSegmentId === cut.id));

  const blank = { ...sample, textAnimations: [] };
  assert.throws(() => presetHome(blank, 'text_pop_typewriter', { segmentId: seg.id, itemId: null, atSec: 0 }), PresetTargetError);
  const words = addText(sample, 0).project;
  const text = words.textAnimations.at(-1);
  const typed = putPreset(words, presetHome(words, 'text_pop_typewriter', { segmentId: null, itemId: text.id, atSec: 0 }).id, 'text_pop_typewriter').project;
  assert.deepEqual(validateProject(schema, typed), []);
  assert.equal(typed.textAnimations.at(-1).enter.preset, 'text_pop_typewriter');
  const peak = Math.max(...Array.from({ length: 101 }, (_, i) => textPopAt(i / 100).scale));
  assert.ok(Math.abs(peak - 1.15) < 0.002 && Math.abs(textPopAt(1).scale - 1) < 1e-9);
});

test('preset đổi dấu vân tay, preset cơ thể đòi gói nhận ra người', () => {
  const [seg] = sample.segments;
  const a = addEffect(sample, seg.id, 'zoom_pop', defaultParams('zoom_pop'), { beatReactive: true }).project;
  assert.notEqual(segmentHash(sample, seg), segmentHash(a, a.segments[0]));
  for (const id of WANTED) if (EFFECTS[id]) assert.deepEqual([...packsUsed(addEffect({ ...sample, effects: [] }, seg.id, id, defaultParams(id)).project)], EFFECT_LIBRARY[id].requiresBodyMask ? ['body'] : [], id);
});

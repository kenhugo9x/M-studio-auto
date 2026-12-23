// Phần dựng riêng của năm template trong presets_090.json: bố cục, màu và hiệu ứng theo thời gian, nằm ở `project.reel`.
// Mọi mục ghi giây tuyệt đối trên timeline. Mục bị cắt đôi vẫn nhớ điểm bắt đầu gốc, nên phần không sửa ra hình y như cũ.
import { clamp } from './math.js';
import { newId } from '../timeline/edit.js';
import { duration, round, snapFrame, totalDuration } from '../timeline/time.js';

// `beats`: có nhạc thì lặp lại sau từng ấy nhịp, mỗi lần dài `length` giây. `bends`: làm lệch, méo hình nên bị tắt khi khóa hình.
export const REEL_FX = {
  fade: { name: 'Tối dần, sáng dần' },
  flash: { name: 'Chớp sáng', params: { warm: 0.5 }, length: 0.3, beats: 2 },
  burn: { name: 'Cháy sáng ấm' },
  defocus: { name: 'Mờ rồi rõ dần', params: { hold: 0.2 } },
  bokeh: { name: 'Đốm bokeh', params: { size: 0.5 } },
  specks: { name: 'Hạt sáng', params: { size: 0.5 } },
  zoomBlur: { name: 'Nhòe phóng', length: 0.32, beats: 2 },
  punch: { name: 'Nảy theo nhịp', every: 0.433, length: 0.17, beats: 1 },
  invert: { name: 'Đảo âm bản', params: { strobe: 0.1 }, length: 0.3, beats: 4 },
  brushReveal: { name: 'Vệt cọ sáng' },
  scanDot: { name: 'Chấm sáng lướt' },
  scanLines: { name: 'Dòng quét' },
  rgbSplit: { name: 'Lệch màu RGB', length: 0.18, beats: 1 },
  crtOff: { name: 'Tắt mở tivi cũ', bends: true },
  diagonal: { name: 'Mảnh gương chéo', bends: true },
  slices: { name: 'Cắt lát nhiễu', bends: true, length: 0.17, beats: 4 },
};
// Thêm tay được ở bảng sửa theo khoảng.
export const ADDABLE = ['flash', 'burn', 'zoomBlur', 'punch', 'invert', 'rgbSplit', 'slices', 'scanLines', 'bokeh', 'specks', 'defocus'];

const COLOR = { exposure: 0, contrast: 0, saturation: 0, shadows: [0, 0, 0], highlights: [0, 0, 0], vignette: 0, grain: 0, gray: 0 };
const mixed = (a, b, k) => Object.fromEntries(Object.keys(COLOR).map((key) => [key, Array.isArray(a[key]) ? a[key].map((v, i) => v + (b[key][i] - v) * k) : a[key] + (b[key] - a[key]) * k]));
const valuesOf = (item) => Object.fromEntries(Object.entries(COLOR).map(([key, value]) => [key, structuredClone(item[key] ?? value)]));

// ---------- Từ template sang timeline của dự án ----------

const lengthAt = (t, i) => (t.layout.cuts[i + 1] ?? t.duration_ref) - t.layout.cuts[i];

// Mỗi điểm cắt là một ô. Ô dài hơn video người dùng có, hoặc có nhiều tệp hơn số ô, thì chia đôi ô dài nhất để không đứng hình và không bỏ sót tệp.
export function reelSlots(t, clips) {
  const { layout } = t;
  const base = { fit: null, speed: 1, speedCurve: null, transform: null, picture: null, motion: null, keyframes: [], effects: [] };
  const slots = layout.cuts.map((atSec, i) => {
    const lengthSec = round(lengthAt(t, i));
    const change = t.transitions.find((x) => Math.abs(x.at - atSec) < 1e-3);
    const ramp = layout.ramps.find((x) => x.cut === i);
    const panels = new Set(layout.scenes.filter((s) => s.start >= atSec - 1e-3 && s.start < atSec + lengthSec - 1e-3).flatMap((s) => s.cells.map((c) => c.source)).filter(Boolean));
    return { ...base, atSec, lengthSec, speedCurve: ramp?.points ?? null, transition: change && change.type !== 'cut' ? { type: change.type, durationSec: change.duration } : null, panels: panels.size };
  });
  const reach = clips.some((m) => m.durationSec === null) ? Infinity : Math.max(...clips.map((m) => m.durationSec));
  const seats = () => slots.reduce((sum, s) => sum + 1 + s.panels, 0);
  for (;;) {
    // Ô đang chia khung thì giữ nguyên, vì các khung phải hiện cùng nhau.
    const free = slots.filter((s) => !s.panels && !layout.scenes.some((x) => x.start < s.atSec + s.lengthSec - 1e-3 && x.end > s.atSec + 1e-3)).sort((a, b) => b.lengthSec - a.lengthSec)[0];
    if (!free || free.lengthSec < 2 || (free.lengthSec <= reach + 0.05 && seats() >= clips.length)) break;
    const half = round(free.lengthSec / 2);
    const right = { ...free, atSec: round(free.atSec + half), lengthSec: round(free.lengthSec - half), transition: null, speedCurve: null };
    Object.assign(free, { lengthSec: half, speedCurve: null });
    slots.splice(slots.indexOf(free) + 1, 0, right);
  }
  return slots;
}

// Mốc của template dời theo điểm cắt thật (đã về đúng beat); giữa hai điểm cắt thì co giãn đều.
function warpOf(knots) {
  return (sec) => {
    let i = 0;
    while (i < knots.length - 2 && sec > knots[i + 1][0]) i += 1;
    const [[a, x], [b, y]] = [knots[i], knots[i + 1]];
    return x + ((sec - a) * (y - x)) / Math.max(1e-6, b - a);
  };
}

// Đổi giây của template sang giây của dự án trong một vòng lặp; null khi vòng đó không có đoạn nào.
export function roundWarp(p, t, slots, cuts, round_) {
  const mine = cuts.map((c, i) => ({ ...c, at: p.segments[i].timeRange.startSec })).filter((c) => c.round === round_);
  if (!mine.length) return null;
  const after = cuts.findIndex((c) => c.round === round_ + 1);
  const last = mine.at(-1);
  const knots = [...mine.map((c) => [slots[c.slot].atSec, c.at]), [t.duration_ref, after < 0 ? last.at + t.duration_ref - slots[last.slot].atSec : p.segments[after].timeRange.startSec]];
  // Bản dựng dài bằng template thì mốc cuối là đúng điểm hết video.
  const total = totalDuration(p);
  if (after < 0 && Math.abs(knots.at(-1)[1] - total) < 0.6) knots.at(-1)[1] = total;
  return warpOf(knots);
}

// Hiệu ứng nổ một lần: đỉnh của nó phải rơi đúng beat. Các loại khác gắn với điểm cắt hoặc đầu cuối video.
const HITS = { flash: 0.3, burn: 0.3, zoomBlur: 0.3, slices: 0, scanDot: 0.5 };

const nearestTo = (beats, sec) => beats.reduce((best, b) => (Math.abs(b.timeSec - sec) < Math.abs(best - sec) ? b.timeSec : best), Infinity);

export function snapHits(p) {
  const { reel } = p;
  if (!reel.onBeat || p.beatMarkers.length < 2) return;
  const total = totalDuration(p);
  for (const item of reel.fx) {
    if (item.beatEvery || item.everySec || HITS[item.type] === undefined) continue;
    const peak = item.originSec + item.spanSec * (item.params.peak ?? HITS[item.type]);
    const shift = nearestTo(p.beatMarkers, peak) - peak;
    // Xa nhịp hơn nửa giây là đã ra ngoài phần có nhạc.
    if (Math.abs(shift) > 0.5 || Math.abs(shift) < 1e-3) continue;
    item.originSec = round(item.originSec + shift);
    item.startSec = round(clamp(item.startSec + shift, 0, total));
    item.endSec = round(clamp(item.endSec + shift, 0, total));
  }
  reel.fx = reel.fx.filter((x) => x.endSec - x.startSec > 1e-3).sort(inOrder);
}

// Các đoạn đổi chỗ hay đổi độ dài thì hiệu ứng, màu và vùng giữ mặt dời theo đúng đoạn của nó.
// `before`: thứ tự và thời gian của các đoạn trước khi đổi.
export function retimeReel(p, before) {
  const { reel } = p;
  const now = new Map(p.segments.map((s) => [s.id, s.timeRange]));
  const kept = before.filter((s) => now.has(s.id));
  if (!kept.length) return;
  const starts = kept.map((s) => now.get(s.id).startSec);
  if (starts.some((sec, i) => i && sec <= starts[i - 1])) return;
  const total = totalDuration(p);
  const knots = [];
  const known = (sec, to) => { if (!knots.length || sec > knots.at(-1)[0] + 1e-6) knots.push([sec, Math.max(to, knots.at(-1)?.[1] ?? 0)]); };
  kept.forEach((s, i) => {
    known(s.timeRange.startSec, starts[i]);
    // Đoạn vừa tách đôi vẫn liền với phần còn lại của nó, nên lấy điểm cuối ở đầu đoạn kế tiếp.
    const next = kept[i + 1];
    known(s.timeRange.endSec, next ? starts[i + 1] : total);
  });
  if (knots[0][0] > 1e-6) knots.unshift([0, 0]);
  if (knots.every(([a, b]) => Math.abs(a - b) < 1e-6)) return;
  const warp = warpOf(knots);
  const bounded = (sec) => round(clamp(warp(sec), 0, total));
  for (const key of ['fx', 'color', 'guards']) {
    for (const item of reel[key]) {
      if (item.originSec !== undefined) {
        const origin = warp(item.originSec);
        // Nhịp nảy và hiệu ứng nổ một lần giữ nguyên độ dài, chỉ đổi chỗ.
        if (item.spanSec > 1.2 || HITS[item.type] === undefined) item.spanSec = round(Math.max(0.05, warp(item.originSec + item.spanSec) - origin));
        item.originSec = round(origin);
      }
      [item.startSec, item.endSec] = [bounded(item.startSec), bounded(item.endSec)];
    }
    reel[key] = reel[key].filter((x) => x.endSec - x.startSec > 1e-3).sort(inOrder);
  }
  for (const key of ['color', 'guards']) if (reel[key].length) reel[key].at(-1).endSec = total;
  // Bố cục chia khung kéo tới hết đoạn thì vẫn kéo tới hết đoạn mới.
  for (const { id, timeRange } of kept) {
    const [was, length] = [round(timeRange.endSec - timeRange.startSec), round(now.get(id).endSec - now.get(id).startSec)];
    if (length <= was) continue;
    for (const scene of reel.scenes) if (scene.segmentId === id && Math.abs(scene.endSec - was) < 2e-3) scene.endSec = length;
    for (const layer of p.overlays) if (layer.segmentId === id && layer.panel !== undefined && Math.abs(layer.timeRange.endSec - was) < 2e-3) layer.timeRange.endSec = length;
  }
}

// `cuts`: điểm cắt thật, mỗi điểm có số ô và vòng lặp. `synced`: có nhạc thật để nhịp nảy bám theo.
export function buildReel(p, t, slots, cuts, synced) {
  const total = totalDuration(p);
  const rounds = 1 + Math.max(...cuts.map((c) => c.round));
  const reel = { templateId: t.id, protectFaces: t.protect_faces, lockGeometry: t.lock_geometry, ...(synced && { onBeat: true }), fx: [], color: [], guards: [], scenes: [] };
  const panels = [];
  const base = valuesOf(t.color.base);
  for (let round_ = 0; round_ < rounds; round_ += 1) {
    const warp = roundWarp(p, t, slots, cuts, round_);
    if (!warp) break;
    const put = (list, item, start, stop) => {
      const range = [snapFrame(p, warp(start)), Math.min(total, snapFrame(p, warp(stop)))];
      if (range[1] - range[0] < 1e-3) return;
      list.push({ id: newId('reel'), startSec: range[0], endSec: range[1], originSec: range[0], spanSec: round(snapFrame(p, warp(stop)) - range[0]), level: 1, ...item });
    };

    for (const { id, start, end: stop, every, length, type, ...params } of t.fx_timeline) {
      put(reel.fx, { type, params, ...(every && { everySec: every, lengthSec: length, beatEvery: Math.max(1, Math.round(every / t.beat_ref)) }) }, start, stop);
    }
    // Lớp nhấn nhịp chỉ hiện khi có nhạc.
    for (const { id, start, end: stop, every_beats: beatEvery, length: lengthSec, type, ...params } of t.beat_fx ?? []) put(reel.fx, { type, params, beatEvery, lengthSec, onlyBeat: true }, start, stop);

    const marks = [...new Set([0, t.duration_ref, ...t.color.timeline.flatMap((x) => [x.start, x.end])])].sort((a, b) => a - b);
    marks.slice(0, -1).forEach((start, i) => {
      const own = t.color.timeline.find((x) => start >= x.start - 1e-6 && start < x.end - 1e-6);
      const before = reel.color.at(-1);
      put(reel.color, { ...base, ...(own && valuesOf({ ...base, ...own })), blendSec: own?.blend ?? (before ? 0.4 : 0), from: before ? valuesOf(before) : null }, start, marks[i + 1]);
    });

    for (const scene of t.layout.scenes) {
      const index = cuts.findIndex((c) => c.round === round_ && scene.start >= slots[c.slot].atSec - 1e-3 && scene.start < slots[c.slot].atSec + slots[c.slot].lengthSec - 1e-3);
      const seg = p.segments[index];
      if (!seg) continue;
      const local = (sec) => {
        const at = warp(sec);
        const beat = synced ? nearestTo(p.beatMarkers, at) : Infinity;
        return round(clamp(snapFrame(p, Math.abs(beat - at) < 0.4 ? beat : at) - seg.timeRange.startSec, 0, duration(seg)));
      };
      const ends = Math.abs(scene.end - (slots[cuts[index].slot].atSec + slots[cuts[index].slot].lengthSec)) < 1e-3 ? duration(seg) : local(scene.end);
      for (const { source, at, mono = false } of scene.cells) {
        if (source) panels.push({ segmentId: seg.id, source, mono, startSec: local(at), endSec: ends });
      }
      reel.scenes.push({
        segmentId: seg.id, startSec: local(scene.start), endSec: ends, divider: scene.divider,
        cells: scene.cells.map(({ rect, source, at }) => ({ rect, source, atSec: local(at) })),
        grow: scene.grow ? { cell: scene.grow.cell, startSec: local(scene.grow.start), endSec: local(scene.grow.end) } : null,
      });
    }
  }
  reel.fx = reel.fx.filter((x) => x.startSec < x.endSec - 1e-6).sort(inOrder);
  reel.guards = [{ id: newId('reel'), startSec: 0, endSec: total, faces: t.protect_faces, geometry: t.lock_geometry }];
  return { reel, panels };
}

// Câu chữ kèm template. Người dùng nhập dòng nào thì thay lần lượt tiêu đề và câu phụ.
export function reelTexts(t, warp = (x) => x, beats = []) {
  if (!t.layout.text) return [];
  const { title, caption, items } = t.layout.text;
  const still = { preset: 'none', periodSec: 1 };
  return items.flatMap((x) => {
    const [at, end] = [warp(x.start), warp(x.end)];
    const beat = nearestTo(beats, at);
    const start = Math.abs(beat - at) < 0.4 ? beat : at;
    const make = (kind, text, style, y, from, enter) => ({
      kind, text, style, transform: { position: { x: 0.5, y }, scale: 1, rotation: 0, opacity: 1 }, keyframes: [], loop: still, timeRange: { startSec: from, endSec: end },
      enter: { preset: enter, durationSec: enter === 'fade' ? 0.35 : Math.min(1.4, (end - from) * 0.55), easingId: 'ease_linear' }, exit: { preset: x.exit, durationSec: Math.min(x.exit_sec, (end - from) * 0.5), easingId: 'ease_linear' },
    });
    return [make('title', x.title, title, x.y, start, 'fade'), make('subtitle', x.caption, caption, x.y + x.gap, start + x.caption_delay, 'typewriter')];
  });
}

// ---------- Trạng thái tại một thời điểm, Preview và bản xuất dùng chung ----------

// Thứ tự cố định, nên cắt rồi nối lại các mục không làm đổi mã băm của đoạn nào khác.
export const inOrder = (a, b) => (a.originSec ?? 0) - (b.originSec ?? 0) || (a.type ?? '').localeCompare(b.type ?? '') || a.startSec - b.startSec;

const inside = (x, t) => t >= x.startSec - 1e-6 && t < x.endSec - 1e-6;
const smooth = (k) => k * k * (3 - 2 * k);

// Đường cường độ của từng loại, `k` là tiến độ 0..1 trong thời lượng gốc.
function strength({ type, params }, k) {
  if (type === 'fade') return params.direction === 'in' ? 1 - k : k;
  if (type === 'defocus') return k < params.hold ? 1 : 1 - smooth((k - params.hold) / (1 - params.hold));
  if (type === 'bokeh' || type === 'specks') return Math.min(1, (1 - k) * 2.2);
  if (type === 'flash' || type === 'burn' || type === 'zoomBlur') {
    const peak = params.peak ?? 0.3;
    return k < peak ? smooth(k / peak) : (1 - (k - peak) / (1 - peak)) ** (type === 'burn' ? 1.4 : 2);
  }
  if (type === 'punch') return (1 - k) ** 1.5;
  if (type === 'rgbSplit') return 1 - 0.5 * k;
  return 1;
}

// Những beat mà hiệu ứng nảy trúng, đếm từ phách mạnh đầu tiên nên nhịp 2, nhịp 4 rơi đúng phách.
function hitsOf(item, beats) {
  const first = beats.findIndex((b) => b.timeSec >= item.originSec - 0.03);
  if (first < 0) return [];
  const down = beats.findIndex((b, i) => i >= first && b.isDownbeat);
  const start = down < 0 ? first : first + ((down - first) % item.beatEvery);
  return beats.filter((_, i) => i >= start && (i - start) % item.beatEvery === 0);
}

const onBeatOf = (reel, item) => Boolean(reel.onBeat && item.beatEvery);
export const isLive = (reel, item) => Boolean(reel.onBeat) || !item.onlyBeat;

// `beats`: mốc beat của dự án. Chỉ dùng khi bản dựng có nhạc.
export function reelAt(reel, t, beats = []) {
  const guard = reel.guards.find((x) => inside(x, t)) ?? { faces: reel.protectFaces, geometry: reel.lockGeometry };
  const fx = [];
  for (const item of reel.fx) {
    if (!inside(item, t) || !(item.level > 0) || !isLive(reel, item) || (guard.geometry && REEL_FX[item.type].bends)) continue;
    let since = t - item.originSec;
    let span = item.spanSec;
    let force = 1;
    if (onBeatOf(reel, item)) {
      const hit = hitsOf(item, beats).findLast((b) => b.timeSec <= t + 1e-4);
      since = hit ? Math.max(0, t - hit.timeSec) : Infinity;
      if (since >= item.lengthSec) continue;
      span = item.lengthSec;
      // Phách mạnh nảy rõ hơn phách nhẹ.
      force = 0.7 + 0.3 * hit.strength;
    } else if (item.everySec) {
      since = (since + 1e-6) % item.everySec;
      if (since >= item.lengthSec) continue;
      span = item.lengthSec;
    }
    const k = clamp(since / Math.max(span, 1e-6), 0, 1);
    fx.push({ type: item.type, k, since: t - item.originSec, params: item.params, amount: (item.params.amount ?? 1) * strength(item, k) * item.level * force });
  }
  const tone = reel.color.find((x) => inside(x, t)) ?? reel.color.at(-1) ?? null;
  let color = tone && valuesOf(tone);
  if (tone?.from && tone.blendSec > 0) color = mixed(tone.from, color, smooth(clamp((t - tone.originSec) / tone.blendSec, 0, 1)));
  if (color && tone.level !== 1) color = mixed(valuesOf({}), color, tone.level);
  return { templateId: reel.templateId, fx, color, faces: guard.faces, geometry: guard.geometry };
}

export function sceneIn(reel, seg, local) {
  const at = clamp(local, 0, duration(seg) - 1e-4);
  return reel.scenes.find((s) => s.segmentId === seg.id && inside(s, at)) ?? null;
}

// Phần của `reel` ảnh hưởng tới một đoạn, tính theo giây trong đoạn. Sửa ngoài đoạn thì kết quả không đổi.
export function reelContent(reel, seg, beats = []) {
  const { startSec, endSec } = seg.timeRange;
  const part = (list) => list.filter((x) => x.startSec < endSec - 1e-6 && x.endSec > startSec + 1e-6 && x.level !== 0 && isLive(reel, x)).map(({ id, added, onlyBeat, beatEvery, startSec: a, endSec: b, originSec, ...rest }) => ({
    ...rest, ...(onBeatOf(reel, { beatEvery }) && { hits: hitsOf({ beatEvery, originSec }, beats).filter((x) => x.timeSec > startSec - rest.lengthSec && x.timeSec < endSec).map((x) => [round(x.timeSec - startSec), x.strength]) }), from_: round(Math.max(a, startSec) - startSec), to: round(Math.min(b, endSec) - startSec), ...(originSec !== undefined && { origin: round(originSec - startSec) }),
  }));
  return { id: reel.templateId, fx: part(reel.fx), color: part(reel.color), guards: part(reel.guards), scenes: reel.scenes.filter((s) => s.segmentId === seg.id).map(({ segmentId, ...rest }) => rest) };
}

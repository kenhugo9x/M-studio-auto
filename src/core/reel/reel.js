// Phần dựng riêng của năm template trong presets_090.json: bố cục, màu và hiệu ứng theo thời gian, nằm ở `project.reel`.
// Mọi mục ghi giây tuyệt đối trên timeline. Mục bị cắt đôi vẫn nhớ điểm bắt đầu gốc, nên phần không sửa ra hình y như cũ.
import { clamp } from './math.js';
import { newId } from '../timeline/edit.js';
import { duration, round, snapFrame, totalDuration } from '../timeline/time.js';

// `bends`: làm lệch, méo hình nên bị tắt khi khóa hình.
export const REEL_FX = {
  fade: { name: 'Tối dần, sáng dần' },
  flash: { name: 'Chớp sáng', params: { warm: 0.5 } },
  burn: { name: 'Cháy sáng ấm' },
  defocus: { name: 'Mờ rồi rõ dần', params: { hold: 0.2 } },
  bokeh: { name: 'Đốm bokeh', params: { size: 0.5 } },
  specks: { name: 'Hạt sáng', params: { size: 0.5 } },
  zoomBlur: { name: 'Nhòe phóng' },
  punch: { name: 'Nảy theo nhịp', every: 0.433, length: 0.17 },
  invert: { name: 'Đảo âm bản', params: { strobe: 0.1 } },
  brushReveal: { name: 'Vệt cọ sáng' },
  scanDot: { name: 'Chấm sáng lướt' },
  scanLines: { name: 'Dòng quét' },
  rgbSplit: { name: 'Lệch màu RGB' },
  crtOff: { name: 'Tắt mở tivi cũ', bends: true },
  diagonal: { name: 'Mảnh gương chéo', bends: true },
  slices: { name: 'Cắt lát nhiễu', bends: true },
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

const beatLength = (beats) => {
  const gaps = beats.slice(1).map((b, i) => b.timeSec - beats[i].timeSec).sort((a, b) => a - b);
  return gaps[gaps.length >> 1] ?? 0;
};

// `cuts`: điểm cắt thật, mỗi điểm có số ô và vòng lặp. `synced`: có nhạc thật để nhịp nảy bám theo.
export function buildReel(p, t, slots, cuts, synced) {
  const total = totalDuration(p);
  const rounds = 1 + Math.max(...cuts.map((c) => c.round));
  const beat = synced ? beatLength(p.beatMarkers) : 0;
  const reel = { templateId: t.id, protectFaces: t.protect_faces, lockGeometry: t.lock_geometry, fx: [], color: [], guards: [], scenes: [] };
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
      const pulse = every && beat > 0.2 ? { everySec: round(beat * Math.max(1, Math.round(every / beat))) } : { everySec: every };
      put(reel.fx, { type, params, ...(every && { ...pulse, lengthSec: Math.min(length, pulse.everySec) }) }, start, stop);
      const made = reel.fx.at(-1);
      if (every && beat > 0.2 && made?.type === type) {
        const near = p.beatMarkers.reduce((best, b) => (Math.abs(b.timeSec - made.startSec) < Math.abs(best - made.startSec) ? b.timeSec : best), made.startSec + 9);
        if (Math.abs(near - made.startSec) < beat && near < made.endSec) made.startSec = made.originSec = snapFrame(p, near);
      }
    }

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
      const local = (sec) => round(clamp(snapFrame(p, warp(sec)) - seg.timeRange.startSec, 0, duration(seg)));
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
export function reelTexts(t, warp = (x) => x) {
  if (!t.layout.text) return [];
  const { title, caption, items } = t.layout.text;
  const still = { preset: 'none', periodSec: 1 };
  return items.flatMap((x) => {
    const [start, end] = [warp(x.start), warp(x.end)];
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

export function reelAt(reel, t) {
  const guard = reel.guards.find((x) => inside(x, t)) ?? { faces: reel.protectFaces, geometry: reel.lockGeometry };
  const fx = [];
  for (const item of reel.fx) {
    if (!inside(item, t) || !(item.level > 0) || (guard.geometry && REEL_FX[item.type].bends)) continue;
    let since = t - item.originSec;
    let span = item.spanSec;
    if (item.everySec) {
      since = (since + 1e-6) % item.everySec;
      if (since >= item.lengthSec) continue;
      span = item.lengthSec;
    }
    const k = clamp(since / Math.max(span, 1e-6), 0, 1);
    fx.push({ type: item.type, k, since: t - item.originSec, params: item.params, amount: (item.params.amount ?? 1) * strength(item, k) * item.level });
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
export function reelContent(reel, seg) {
  const { startSec, endSec } = seg.timeRange;
  const part = (list) => list.filter((x) => x.startSec < endSec - 1e-6 && x.endSec > startSec + 1e-6 && x.level !== 0).map(({ id, added, startSec: a, endSec: b, originSec, ...rest }) => ({
    ...rest, from_: round(Math.max(a, startSec) - startSec), to: round(Math.min(b, endSec) - startSec), ...(originSec !== undefined && { origin: round(originSec - startSec) }),
  }));
  return { id: reel.templateId, fx: part(reel.fx), color: part(reel.color), guards: part(reel.guards), scenes: reel.scenes.filter((s) => s.segmentId === seg.id).map(({ segmentId, ...rest }) => rest) };
}

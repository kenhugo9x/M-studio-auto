// Module dựng năm template của presets_090.json. Đọc `project.reel` theo `templateId`: bố cục chia khung, màu, hiệu ứng, giữ mặt, khóa hình.
// Preview và bộ xuất cùng gọi lớp này nên ra cùng một hình.
import { transformAt } from '../core/animation/keyframes.js';
import { reelAt, sceneIn } from '../core/reel/reel.js';
import { noiseFrame } from './look.js';

// Chất liệu riêng của từng template: vạch ngăn, giấy xé, màu cháy sáng.
const DRESS = {
  split_flash_doc: { gap: 0.0022, line: '#000000', burn: [[1, 0.42, 0.45], [1, 0.72, 0.16]] },
  torn_paper_sunset: { gap: 0, paper: '#F8F6F1', burn: [[1, 0.6, 0.42], [1, 0.78, 0.3]] },
  road_vibrant_ramp: { gap: 0.002, line: '#FFFFFF', burn: [[1, 0.7, 0.4], [0.6, 0.8, 1]] },
  bokeh_text_scatter: { gap: 0.002, line: '#FFFFFF', burn: [[0.6, 1, 0.95], [1, 0.9, 0.55]] },
  bw_invert_scan: { gap: 0.003, line: '#111111', burn: [[1, 1, 1], [0.8, 0.8, 0.8]] },
};
const dressOf = (id) => DRESS[id] ?? DRESS.split_flash_doc;
const SOFTEST = 0.09;
const HEADROOM = 0.32;

export const isPanel = (p, layer) => layer.panel !== undefined && Boolean(p.reel?.scenes.some((s) => s.segmentId === layer.segmentId));

const smooth = (k) => k * k * (3 - 2 * k);
const part = (t, from, length) => Math.max(0, Math.min(1, (t - from) / length));
const jag = (i, seed) => { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };

// Mép giấy xé: vài lớp gập ghềnh to nhỏ, tính theo phần của khung nên Preview nhỏ và MP4 lớn giống nhau.
function tear(x, seed) {
  let sum = 0;
  for (const [rate, depth] of [[7, 0.5], [19, 0.3], [53, 0.2]]) {
    const at = x * rate;
    const i = Math.floor(at);
    const k = smooth(at - i);
    sum += (jag(i, seed + rate) * (1 - k) + jag(i + 1, seed + rate) * k) * depth;
  }
  return sum;
}

export class TemplateRender {
  constructor(compositor) { this.compositor = compositor; }

  // Cảnh chia khung của đoạn tại giây `t`; null nếu đoạn này hiện hình trọn khung như thường.
  sceneOf(p, seg, t) { return p.reel ? sceneIn(p.reel, seg, t - seg.timeRange.startSec) : null; }

  drawScene(ctx, p, seg, frame, tf, t, scene) {
    const { width: w, height: h } = ctx.canvas;
    const local = Math.max(0, t - seg.timeRange.startSec);
    const dress = dressOf(p.reel.templateId);
    ctx.fillStyle = scene.divider === 'torn' ? dress.paper ?? '#FFFFFF' : '#000000';
    ctx.fillRect(0, 0, w, h);
    const { grow } = scene;
    const lift = grow ? smooth(part(local, grow.startSec, Math.max(0.05, grow.endSec - grow.startSec))) : 0;
    const order = scene.cells.map((cell, i) => ({ ...cell, i })).sort((a, b) => (a.i === grow?.cell) - (b.i === grow?.cell));
    for (const cell of order) {
      const shown = part(local, cell.atSec, 0.3);
      if (local < cell.atSec - 1e-4 || (shown <= 0 && cell.atSec > 1e-4 && scene.divider !== 'none')) continue;
      const alpha = cell.atSec <= 1e-4 || scene.divider === 'none' ? 1 : shown;
      let [x, y, cw, ch] = cell.rect;
      if (cell.i === grow?.cell && lift > 0) {
        if (scene.divider === 'torn') this.drawTears(ctx, scene, dress);
        [x, y, cw, ch] = [x * (1 - lift), y * (1 - lift), cw + (1 - cw) * lift, ch + (1 - ch) * lift];
      }
      const box = [x * w, y * h, cw * w, ch * h];
      if (cell.source === 0) this.drawCell(ctx, p, seg, frame, tf, box, alpha, noiseFrame(local));
      else {
        const layer = p.overlays.find((o) => o.segmentId === seg.id && o.panel === cell.source);
        const picture = layer && this.compositor.frameOf(p.media.find((m) => m.id === layer.mediaId), layer);
        if (picture) this.drawCell(ctx, p, layer, picture, transformAt(p, layer, local - layer.timeRange.startSec), box, alpha, noiseFrame(local));
      }
    }
    if (scene.divider === 'torn' && !(lift > 0)) this.drawTears(ctx, scene, dress);
    if (scene.divider === 'line' && dress.gap) {
      ctx.fillStyle = dress.line;
      const thick = Math.max(1, dress.gap * h);
      for (const cell of scene.cells) if (cell.rect[1] > 0 && cell.i !== grow?.cell && local >= cell.atSec) ctx.fillRect(cell.rect[0] * w, cell.rect[1] * h - thick / 2, cell.rect[2] * w, lift > 0 ? 0 : thick);
    }
  }

  // Hình phủ kín ô, luôn giữ đúng tỉ lệ gốc. Vị trí và cỡ người dùng chỉnh được tính bên trong ô.
  drawCell(ctx, p, item, frame, tf, [x, y, cw, ch], alpha, step) {
    const { width: w, height: h } = ctx.canvas;
    const scale = tf.scale * this.compositor.coverRatio(frame, item.picture, [cw, ch], [w, h]);
    // Hình dọc nằm trong khung ngang bị cắt trên dưới. Mặt người thường ở nửa trên nên giữ phần trên nhiều hơn.
    const lift = this.compositor.overflow(frame, item.picture, cw, ch) * HEADROOM;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cw, ch);
    ctx.clip();
    ctx.fillStyle = '#000';
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, y, cw, ch);
    const inCell = { ...tf, x: (x + tf.x * cw) / w, y: (y + tf.y * ch + lift) / h, scale, opacity: tf.opacity };
    this.compositor.place(ctx, frame, inCell, 'cover', item, step, false);
    ctx.restore();
    this.compositor.bounds.set(item.id, { x: x + cw / 2, y: y + ch / 2, width: cw, height: ch, rotation: 0 });
  }

  drawTears(ctx, scene, dress) {
    const { width: w, height: h } = ctx.canvas;
    const thick = 0.015 * h;
    const rough = 0.014 * h;
    const points = 160;
    for (const [row, cell] of scene.cells.entries()) {
      const y = cell.rect[1] * h;
      if (y <= 0) continue;
      const edge = (side, seed, extra) => Array.from({ length: points + 1 }, (_, i) => [(i / points) * w, y + side * (thick / 2 + extra + tear(i / points, seed + row * 13) * rough)]);
      const path = (extra) => {
        ctx.beginPath();
        for (const [px, py] of edge(-1, 1, extra)) ctx.lineTo(px, py);
        for (const [px, py] of edge(1, 5, extra).reverse()) ctx.lineTo(px, py);
        ctx.closePath();
      };
      // Bóng mềm, rồi lớp giấy, rồi thớ giấy sáng ở giữa.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      for (const extra of [0.0035, 0.002]) { path(extra * h); ctx.fill(); }
      ctx.fillStyle = dress.paper ?? '#FFFFFF';
      path(0);
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 105, 85, 0.13)';
      for (let i = 0; i < 90; i += 1) ctx.fillRect(jag(i, 21 + row) * w, y + (jag(i, 33 + row) - 0.5) * thick * 1.2, (0.003 + jag(i, 41) * 0.012) * w, Math.max(1, h * 0.0006));
    }
  }

  // Áp màu và hiệu ứng lên khung đã ghép, trước khi vẽ lớp phủ, chữ và watermark.
  finish(ctx, p, t) {
    const { effects } = this.compositor;
    if (!p.reel || !effects?.ready) return;
    const state = reelAt(p.reel, t, p.beatMarkers);
    if (!state.fx.length && !state.color) return;
    const faces = state.faces && effects.face ? effects.findFaces(ctx.canvas) : [];
    ctx.drawImage(effects.reel(ctx.canvas, this.uniformsOf(state, t), faces), 0, 0);
  }

  uniformsOf({ templateId, fx, color, geometry, faces }, t) {
    const u = {
      tone: [0, 0, 0, 0], lows: [0, 0, 0], highs: [0, 0, 0], finish: [0, 0], lens: [0, 0, 1, 0], light: [0, 0.5, 0, 0],
      dots: [0, 0, 0, 0], specks: [0, 0, 0, 0], invert: [0, 0, 0, 0], brush: [0, 0, 0, 0], crt: [0, 0], split: [0, 0], slices: [0, 0], fade: 0, step_: noiseFrame(t) % 997, radius: 0,
    };
    [u.burnA, u.burnB] = dressOf(templateId).burn;
    if (color) Object.assign(u, { tone: [color.exposure, color.contrast, color.saturation, color.gray], lows: color.shadows, highs: color.highlights, finish: [color.vignette, color.grain] });
    const soften = (amount) => { u.radius = Math.max(u.radius, amount * SOFTEST); u.lens[0] = Math.max(u.lens[0], Math.min(1, amount * 10)); };
    for (const { type, k, since, params, amount } of fx) {
      const seed = params.seed ?? 1;
      if (type === 'fade') u.fade = Math.max(u.fade, Math.min(1, amount));
      else if (type === 'flash') u.light.splice(0, 2, Math.max(u.light[0], amount), params.warm ?? 0.5);
      else if (type === 'burn') { if (amount > u.light[2]) u.light.splice(2, 2, amount, seed); }
      else if (type === 'defocus') soften(amount);
      else if (type === 'bokeh') { if (amount > u.dots[0]) u.dots = [amount, params.size ?? 0.5, seed, since]; }
      else if (type === 'specks') { if (amount > u.specks[0]) u.specks = [amount, params.size ?? 0.5, seed, since]; }
      else if (type === 'zoomBlur') u.lens[1] = Math.max(u.lens[1], amount);
      else if (type === 'punch') { soften(amount * 0.42); if (!geometry) u.lens[2] = Math.max(u.lens[2], 1 + amount * 0.05); }
      // Lật ngang chỉ khi không cần giữ mặt, vì mặt giữ nguyên trên nền lật sẽ lệch chỗ.
      else if (type === 'invert') u.invert = [Math.min(1, amount), params.strobe ?? 0, !geometry && !faces ? 1 : 0, u.invert[3]];
      else if (type === 'scanLines') u.invert[3] = Math.max(u.invert[3], amount);
      else if (type === 'brushReveal') u.brush.splice(0, 2, Math.min(1, amount), k);
      else if (type === 'scanDot') u.brush.splice(2, 2, Math.min(1, amount), k);
      else if (type === 'rgbSplit') u.lens[3] = Math.max(u.lens[3], amount);
      else if (type === 'crtOff') u.crt = [1, k];
      else if (type === 'diagonal') u.split = [Math.min(1, amount), k];
      else if (type === 'slices') u.slices = [amount, seed];
    }
    return u;
  }
}

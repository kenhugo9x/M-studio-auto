// Ghép một khung hình tại thời điểm bất kỳ. Preview và bộ xuất dùng chung lớp này.
import { beatClock } from '../core/timeline/rhythm.js';
import { activeSegmentIndex, duration, mediaOf } from '../core/timeline/time.js';
import { ease, easingOf, transformAt } from '../core/animation/keyframes.js';
import { exitAt, isStill, loopAt, motionAt, moved, phaseAt, TEXT_PHASES } from '../core/animation/motions.js';
import { fullCrop } from '../core/project/defaults.js';
import { pace } from '../core/timeline/source.js';
import { sourceOffset } from '../core/timeline/speed.js';
import { isCutPreset, PresetAdapter, presetsAt } from './effects-adapter.js';
import { textPopAt } from './effects_library.js';
import { lookAt, noiseFrame } from './look.js';
import { isPanel, TemplateRender } from './template-render.js';
import { mix } from './transitions.js';
import { drawWatermark } from './watermark.js';

export const sourceTime = (p, seg, localSec) => {
  const length = mediaOf(p, seg.source.mediaId)?.durationSec ?? Infinity;
  if (seg.source.freeze) return Math.max(0, Math.min(seg.source.inSec, length - 0.02));
  return Math.max(0, Math.min(seg.source.inSec + sourceOffset(pace(seg), localSec), length - 0.02));
};

// `since` tính từ lúc lớp chồng bắt đầu hiện.
export const layerSourceTime = (p, layer, since) => {
  const length = mediaOf(p, layer.mediaId)?.durationSec ?? Infinity;
  return Math.max(0, Math.min(layer.sourceInSec + since * layer.speed, length - 0.02));
};

const isFull = ({ x, y, width, height }) => x === 0 && y === 0 && width === 1 && height === 1;

// Những chỉnh sửa phải nhờ WebGL; cắt khung, xoay và lật vẽ thẳng bằng Canvas2D.
export const needsTreat = ({ chroma, person, mask, color, grade, quality }) =>
  Boolean(chroma) || Boolean(person) || Boolean(grade) || Boolean(quality?.denoise || quality?.deflicker) || mask.type !== 'none' || Object.values(color).some((v) => v !== 0);

// Những đoạn cần có hình tại thời điểm `t`, kèm tiến độ transition nếu có.
export function sceneAt(p, t) {
  if (!p.segments.length) return { from: null, to: null, transition: null, k: 0 };
  const index = activeSegmentIndex(p, t);
  const seg = p.segments[index];
  const enter = p.transitions.find((x) => x.toSegmentId === seg.id && x.durationSec > 0);
  const exit = p.transitions.find((x) => x.fromSegmentId === seg.id && x.durationSec > 0);
  const { startSec, endSec } = seg.timeRange;
  if (enter) {
    const reach = enter.fromSegmentId ? enter.durationSec / 2 : enter.durationSec;
    const into = t - startSec;
    if (into < reach) {
      const k = enter.fromSegmentId ? 0.5 + into / enter.durationSec : into / enter.durationSec;
      return { from: enter.fromSegmentId ? p.segments[index - 1] : null, to: seg, transition: enter, k };
    }
  }
  if (exit) {
    const reach = exit.toSegmentId ? exit.durationSec / 2 : exit.durationSec;
    const left = endSec - t;
    if (left < reach) {
      const k = exit.toSegmentId ? 0.5 - left / exit.durationSec : 1 - Math.max(0, left) / exit.durationSec;
      return { from: seg, to: exit.toSegmentId ? p.segments[index + 1] : null, transition: exit, k };
    }
  }
  return { from: seg, to: null, transition: null, k: 0 };
}

// Hoạt ảnh của clip tính từ khung hình đầu tiên nhìn thấy, tức là gồm cả phần lộ ra trong chuyển cảnh.
export function motionSpan(p, seg) {
  const enter = p.transitions.find((x) => x.toSegmentId === seg.id && x.fromSegmentId);
  const exit = p.transitions.find((x) => x.fromSegmentId === seg.id && x.toSegmentId);
  return [seg.timeRange.startSec - (enter?.durationSec ?? 0) / 2, seg.timeRange.endSec + (exit?.durationSec ?? 0) / 2];
}

// Lớp phủ và chữ chỉ dời một phần khung khi trượt vào, để vẫn thấy chúng đang chuyển động.
const LAYER_REACH = 0.4;
const PORTRAIT = 512;

export class Compositor {
  // `frameOf(media, seg)` trả về ảnh hoặc video đang ở đúng khung hình, hay null khi chưa sẵn sàng.
  // `effects` là lớp WebGL2; thiếu nó thì hình vẫn hiện nhưng không có hiệu ứng và LUT.
  // `steady` cho biết độ bù rung và nháy sáng; `timeOf(item)` là giây của khung đang hiện thật khi Preview đang chạy.
  constructor(frameOf, effects = null, steady = null, timeOf = () => null) {
    this.frameOf = frameOf;
    this.steady = steady;
    this.timeOf = timeOf;
    this.effects = effects;
    this.buffers = Array.from({ length: 4 }, () => new OffscreenCanvas(2, 2));
    // Khung bao của từng mục ở lần vẽ gần nhất, để giao diện biết ngón tay đang chạm vào gì.
    this.bounds = new Map();
    this.template = new TemplateRender(this);
    this.presets = new PresetAdapter();
  }

  // `mark` là ảnh logo tối giản; bỏ trống thì khung hình không có watermark.
  draw(ctx, p, t, mark = null) {
    const { width: w, height: h } = ctx.canvas;
    for (const buffer of this.buffers) {
      if (buffer.width !== w || buffer.height !== h) Object.assign(buffer, { width: w, height: h });
    }
    this.bounds.clear();
    const scene = sceneAt(p, t);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    if (!scene.transition) {
      if (scene.from) this.drawSegment(ctx, p, scene.from, t);
    } else {
      const [a, b] = this.buffers;
      this.drawSide(a, p, scene.from, t);
      this.drawSide(b, p, scene.to, t);
      const { type } = scene.transition;
      // Preset của thư viện mang đường chuyển động riêng.
      const k = isCutPreset(type) ? scene.k : ease(easingOf(p, scene.transition.easingId), scene.k);
      // Mở đầu và kết thúc dự án chỉ có một phía nên hòa thẳng với nền đen.
      mix(ctx, a, b, type === 'fade' && !(scene.from && scene.to) ? 'dissolve' : type, k, w, h);
    }
    this.template.finish(ctx, p, t);
    for (const layer of [...p.overlays, ...p.textAnimations]) {
      if (layer.segmentId === null) this.drawLayer(ctx, p, layer, t, Infinity);
    }
    if (mark) drawWatermark(ctx, p.export.watermark, mark);
  }

  drawSide(buffer, p, seg, t) {
    const ctx = buffer.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, buffer.width, buffer.height);
    if (seg) this.drawSegment(ctx, p, seg, t);
  }

  drawSegment(ctx, p, seg, t) {
    const local = t - seg.timeRange.startSec;
    const media = mediaOf(p, seg.source.mediaId);
    const frame = this.frameOf(media, seg);
    if (frame) this.drawTreated(ctx, p, seg, frame, t);
    // Trong transition, đoạn sau hiện sớm và đoạn trước hiện muộn; chữ dừng ở biên đoạn.
    const clamped = Math.max(0, Math.min(local, duration(seg) - 1e-4));
    for (const layer of [...p.overlays, ...p.textAnimations]) {
      if (layer.segmentId === seg.id && !isPanel(p, layer)) this.drawLayer(ctx, p, layer, clamped, duration(seg));
    }
  }

  drawTreated(ctx, p, seg, frame, t) {
    // Preset của EFFECT_LIBRARY áp sau hiệu ứng WebGL và LUT, trước chữ và lớp phủ. Không gắn preset thì đường vẽ cũ giữ nguyên.
    const presets = this.effects ? presetsAt(p, seg, t) : [];
    if (presets.length) this.presets.run(ctx, presets, (pen) => this.drawLooked(pen, p, seg, frame, t), (image) => this.effects.personMask(image, `preset:${seg.id}`));
    else this.drawLooked(ctx, p, seg, frame, t);
  }

  drawLooked(ctx, p, seg, frame, t) {
    const local = t - seg.timeRange.startSec;
    let tf = transformAt(p, seg, local);
    if (!isStill(seg.motion)) {
      const [from, to] = motionSpan(p, seg);
      tf = moved(tf, motionAt(seg.motion, t - from, to - t, clockOf(p, seg.motion.loop, t)));
    }
    const look = this.effects?.ready ? lookAt(p, seg, t) : null;
    const target = look ? this.buffers[2].getContext('2d') : ctx;
    const scene = this.template.sceneOf(p, seg, t);
    if (scene) this.template.drawScene(target, p, seg, frame, tf, t, scene);
    else this.drawBackground(target, p.settings.background, frame, seg.picture);
    if (!scene) this.place(target, frame, tf, seg.source.fit, seg, noiseFrame(local), true, this.fixOf(p, seg, seg.source.mediaId, sourceTime(p, seg, local)));
    if (look) ctx.drawImage(this.effects.render(this.buffers[2], look), 0, 0);
  }

  fixOf(p, item, mediaId, at) {
    const { quality } = item.picture;
    return quality && this.steady ? this.steady.at(mediaOf(p, mediaId), quality, this.timeOf(item) ?? at) : null;
  }

  drawBackground(ctx, { type, color }, frame, picture) {
    const { width: w, height: h } = ctx.canvas;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    if (type !== 'blur') return;
    // Thu về cỡ cố định rồi phóng lên, nên độ mờ như nhau ở mọi độ phân giải.
    const small = Math.min(w, h) / 96;
    this.backdrop ??= new OffscreenCanvas(2, 2);
    const [sw, sh] = [Math.round(w / small), Math.round(h / small)];
    if (this.backdrop.width !== sw || this.backdrop.height !== sh) Object.assign(this.backdrop, { width: sw, height: sh });
    const mini = this.backdrop.getContext('2d');
    mini.filter = 'blur(5px)';
    paint(mini, frame, { x: 0.5, y: 0.5, scale: 1.2, rotation: 0 }, 'cover', picture);
    mini.filter = 'none';
    ctx.drawImage(this.backdrop, 0, 0, w, h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 0, w, h);
  }

  // Đặt một hình vào khung kèm cắt khung, xoay, lật, tách nền, chỉnh màu và mask.
  place(ctx, frame, tf, fit, item, frameNumber, whole, fix = null, blend = 'source-over') {
    const { width: w, height: h } = ctx.canvas;
    const { picture } = item;
    const box = boxOf(frame, tf, fit, picture, w, h);
    this.bounds.set(item.id, { x: tf.x * w, y: tf.y * h, width: box.width, height: box.height, rotation: tf.rotation });
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, tf.opacity));
    ctx.globalCompositeOperation = blend;
    if (this.effects?.ready && needsTreat(picture) && box.width > 0 && box.height > 0) {
      const scratch = this.buffers[3].getContext('2d');
      scratch.clearRect(0, 0, w, h);
      paint(scratch, frame, tf, fit, picture, fix);
      const angle = (tf.rotation * Math.PI) / 180;
      const [c, s, x, y] = [Math.cos(angle), Math.sin(angle), tf.x * w, tf.y * h];
      // Ma trận theo cột cho WebGL.
      const matrix = [
        c / box.width, -s / box.height, 0,
        s / box.width, c / box.height, 0,
        0.5 - (c * x + s * y) / box.width, 0.5 + (s * x - c * y) / box.height, 1,
      ];
      const portrait = picture.person && this.effects.person ? this.portraitOf(frame, picture, box, fix) : null;
      ctx.drawImage(this.effects.treat(this.buffers[3], picture, { matrix, ...box, portrait, key: item.id, gain: fix?.gain }, frameNumber, whole), 0, 0);
    } else paint(ctx, frame, tf, fit, picture, fix);
    ctx.restore();
  }

  // Phần hình thừa ra trên và dưới khi phủ kín ô, tính bằng điểm ảnh.
  overflow(frame, picture, cw, ch) { return Math.max(0, boxOf(frame, { scale: 1 }, 'cover', picture, cw, ch).height - ch); }

  // Tỉ lệ phóng để hình phủ kín một ô thay vì phủ kín cả khung.
  coverRatio(frame, picture, [cw, ch], [w, h]) {
    const plain = { scale: 1 };
    return boxOf(frame, plain, 'cover', picture, cw, ch).scale / boxOf(frame, plain, 'cover', picture, w, h).scale;
  }

  // Trọn hình sau khi cắt, xoay, lật, để bộ tách người luôn thấy cả người dù hình bị thu nhỏ hay trượt ra mép khung.
  portraitOf(frame, picture, box, fix) {
    this.portrait ??= new OffscreenCanvas(2, 2);
    const k = PORTRAIT / Math.max(box.width, box.height);
    const [w, h] = [Math.max(1, Math.round(box.width * k)), Math.max(1, Math.round(box.height * k))];
    if (this.portrait.width !== w || this.portrait.height !== h) Object.assign(this.portrait, { width: w, height: h });
    const ctx = this.portrait.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    paint(ctx, frame, { x: 0.5, y: 0.5, scale: 1, rotation: 0 }, 'cover', picture, fix);
    return this.portrait;
  }

  drawLayer(ctx, p, layer, time, limit) {
    const start = layer.timeRange.startSec;
    const end = Math.min(layer.timeRange.endSec, limit);
    if (time < Math.max(0, start) || time >= end) return;
    let tf = transformAt(p, layer, time - start);
    if (layer.text !== undefined) {
      this.drawText(ctx, p, layer, time - start, end - time, tf, clockOf(p, layer.loop, startOf(p, layer) + time));
      return;
    }
    const frame = this.frameOf(mediaOf(p, layer.mediaId), layer);
    if (!frame) return;
    if (!isStill(layer.motion)) tf = moved(tf, motionAt(layer.motion, time - start, end - time, clockOf(p, layer.motion.loop, startOf(p, layer) + time)), LAYER_REACH);
    const blend = { normal: 'source-over', add: 'lighter' }[layer.blendMode] ?? layer.blendMode;
    this.place(ctx, frame, tf, 'contain', layer, noiseFrame(time - start), false, this.fixOf(p, layer, layer.mediaId, layerSourceTime(p, layer, time - start)), blend);
  }

  drawText(ctx, p, layer, since, left, tf, clock = null) {
    const { width: w, height: h } = ctx.canvas;
    const unit = w / p.settings.width;
    const { style } = layer;
    const size = style.sizePx * unit;
    if (layer.loop.preset !== 'none') tf = moved(tf, loopAt(layer.loop, since, clock));
    let alpha = tf.opacity;
    let lift = 0;
    let { scale } = tf;
    let letters = Infinity;
    let burst = 0;
    let typed = null;
    for (const [phase, elapsed] of [[layer.enter, since], [layer.exit, left]]) {
      if (phase.preset === 'none' || elapsed >= phase.durationSec) continue;
      if (!TEXT_PHASES[phase.preset]) {
        const m = (phase === layer.exit ? exitAt : phaseAt)(phase.preset, elapsed / phase.durationSec);
        tf = moved(tf, m, LAYER_REACH);
        alpha *= m.opacity;
        scale *= m.scale;
        continue;
      }
      if (phase.preset === 'text_pop_typewriter') {
        typed = textPopAt(elapsed / phase.durationSec);
        alpha *= typed.opacity;
        scale *= typed.scale;
        letters = Math.ceil(typed.typed * layer.text.length);
        continue;
      }
      const k = ease(easingOf(p, phase.easingId), elapsed / phase.durationSec);
      if (phase.preset === 'typewriter') letters = Math.ceil(k * layer.text.length);
      else if (phase.preset === 'scatter') burst = 1 - k;
      else alpha *= k;
      if (phase.preset === 'slideUp') lift += (1 - k) * size;
      if (phase.preset === 'pop') scale *= 0.6 + 0.4 * k + 0.25 * Math.sin(k * Math.PI);
      if (phase.preset === 'bounce') lift -= Math.abs(Math.cos(k * Math.PI * 1.5)) * (1 - k) * size * 1.2;
    }
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
    ctx.translate(tf.x * w, tf.y * h + lift);
    ctx.rotate((tf.rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.font = `600 ${size}px "${style.fontFamily}", "Be Vietnam Pro", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = style.strokePx * 2 * unit;
    ctx.strokeStyle = style.strokeColor;
    const lines = wrap(ctx, layer.text, w * 0.88);
    const widths = lines.map((line) => ctx.measureText(line).width);
    const wide = Math.max(1, ...widths);
    const tall = lines.length * size * 1.25;
    const from = style.align === 'left' ? 0 : style.align === 'right' ? -wide : -wide / 2;
    const { background, shadow } = style;
    const pad = background.opacity > 0 ? background.paddingPx * unit : 0;
    const middle = style.align === 'left' ? wide / 2 : style.align === 'right' ? -wide / 2 : 0;
    const turn = (tf.rotation * Math.PI) / 180;
    this.bounds.set(layer.id, {
      x: tf.x * w + Math.cos(turn) * middle * scale, y: tf.y * h + lift + Math.sin(turn) * middle * scale,
      width: (wide + pad * 2) * scale, height: (tall + pad * 2) * scale, rotation: tf.rotation,
    });
    if (background.opacity > 0) {
      ctx.save();
      ctx.globalAlpha *= background.opacity;
      ctx.fillStyle = background.color;
      ctx.beginPath();
      ctx.roundRect(from - pad, -tall / 2 - pad * 0.6, wide + pad * 2, tall + pad * 1.2, background.radiusPx * unit);
      ctx.fill();
      ctx.restore();
    }
    const write = () => {
      if (burst > 0) {
        scatter(ctx, lines, widths, size, style, burst);
        return;
      }
      let wordIndex = 0;
      let written = 0;
      lines.forEach((line, row) => {
        const shown = line.slice(0, Math.max(0, letters - written));
        written += line.length + 1;
        let x = style.align === 'left' ? 0 : style.align === 'right' ? -widths[row] : -widths[row] / 2;
        const y = (row - (lines.length - 1) / 2) * size * 1.25;
        if (style.strokePx > 0) ctx.strokeText(shown, x, y);
        if (!layer.words.length) {
          ctx.fillStyle = style.color;
          ctx.fillText(shown, x, y);
          return;
        }
        for (const word of shown.split(' ')) {
          const timing = layer.words[wordIndex++];
          const spoken = timing && since >= timing.startSec && since < timing.endSec;
          ctx.fillStyle = spoken ? style.color : '#FFFFFF';
          ctx.fillText(word, x, y);
          x += ctx.measureText(`${word} `).width;
        }
      });
    };
    if (typed && shadow.opacity === 0) {
      ctx.save();
      const reach = (Math.min(w, h) / 720) * scale;
      Object.assign(ctx, { shadowColor: `rgba(0, 0, 0, ${typed.shadow.alpha})`, shadowBlur: typed.shadow.blur * reach, shadowOffsetY: typed.shadow.y * reach });
      write();
      ctx.restore();
    }
    if (shadow.opacity > 0) {
      // Bóng vẽ ở lượt riêng để không đổ lên chữ bên cạnh. Canvas không phóng bóng theo tỉ lệ nên phải tự nhân.
      ctx.save();
      const reach = unit * scale;
      ctx.shadowColor = `${shadow.color}${Math.round(shadow.opacity * 255).toString(16).padStart(2, '0')}`;
      ctx.shadowBlur = shadow.blurPx * reach;
      ctx.shadowOffsetX = ctx.shadowOffsetY = shadow.offsetPx * reach;
      write();
      ctx.restore();
    }
    write();
    ctx.restore();
  }
}

// Từng chữ cái văng ra, xoay và mờ dần. Hướng bay cố định theo vị trí chữ nên Preview và MP4 giống nhau.
function scatter(ctx, lines, widths, size, style, burst) {
  let n = 0;
  lines.forEach((line, row) => {
    let x = style.align === 'left' ? 0 : style.align === 'right' ? -widths[row] : -widths[row] / 2;
    const y = (row - (lines.length - 1) / 2) * size * 1.25;
    for (const letter of line) {
      const roll = (k) => { const v = Math.sin((n + 1) * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
      const width = ctx.measureText(letter).width;
      const far = (1 - (1 - burst) ** 2) * size;
      ctx.save();
      ctx.globalAlpha *= Math.max(0, 1 - burst ** 1.6);
      ctx.translate(x + width / 2 + (roll(1) - 0.5) * 9 * far, y + ((roll(2) - 0.62) * 7 + burst * 2.4) * far);
      ctx.rotate((roll(3) - 0.5) * 9 * burst);
      const shrink = 1 - 0.45 * burst * roll(4);
      ctx.scale(shrink, shrink);
      if (style.strokePx > 0) ctx.strokeText(letter, -width / 2, 0);
      ctx.fillStyle = style.color;
      ctx.fillText(letter, -width / 2, 0);
      ctx.restore();
      x += width;
      n += 1;
    }
  });
}

const sizeOf = (frame) => [
  frame.videoWidth || frame.naturalWidth || frame.displayWidth || frame.width,
  frame.videoHeight || frame.naturalHeight || frame.displayHeight || frame.height,
];

// Kích thước hình trong khung sau khi cắt khung và xoay góc vuông.
const clockOf = (p, loop, t) => (loop.onBeat ? beatClock(p.beatMarkers, t) : null);
const startOf = (p, layer) => (layer.segmentId === null ? 0 : p.segments.find((s) => s.id === layer.segmentId)?.timeRange.startSec ?? 0);

function boxOf(frame, tf, fit, { crop, rotate }, w, h) {
  const [fw, fh] = sizeOf(frame);
  const [cw, ch] = [fw * crop.width, fh * crop.height];
  const [bw, bh] = rotate % 180 ? [ch, cw] : [cw, ch];
  const scale = (fit === 'contain' ? Math.min : Math.max)(w / bw, h / bh) * tf.scale;
  return { width: bw * scale, height: bh * scale, scale };
}

// `fix`: bù rung bằng cách phóng nhẹ rồi dời và xoay hình ngược với chuyển động của tay, vẫn nằm gọn trong khung cắt.
function paint(ctx, frame, tf, fit, picture, fix = null) {
  const { width: w, height: h } = ctx.canvas;
  const [fw, fh] = sizeOf(frame);
  const { crop = fullCrop(), rotate, flipH, flipV } = picture;
  const { scale } = boxOf(frame, tf, fit, picture, w, h);
  if (!(scale > 0)) return;
  ctx.save();
  ctx.translate(tf.x * w, tf.y * h);
  ctx.rotate((tf.rotation * Math.PI) / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  ctx.rotate((rotate * Math.PI) / 180);
  const [dw, dh] = [fw * scale, fh * scale];
  const box = [-(crop.x + crop.width / 2) * dw, -(crop.y + crop.height / 2) * dh, dw, dh];
  const steady = fix && fix.zoom > 1;
  if (!isFull(crop) || steady) {
    ctx.beginPath();
    ctx.rect((-crop.width * dw) / 2, (-crop.height * dh) / 2, crop.width * dw, crop.height * dh);
    ctx.clip();
  }
  if (steady) {
    const [mx, my] = [box[0] + dw / 2, box[1] + dh / 2];
    ctx.scale(fix.zoom, fix.zoom);
    ctx.translate(mx + fix.x * dw, my + fix.y * dh);
    ctx.rotate(fix.angle);
    ctx.translate(-mx, -my);
  }
  // Khung hình của bộ xuất tự vẽ để áp đúng góc xoay ghi trong tệp quay bằng điện thoại.
  if (frame.draw) frame.draw(ctx, ...box);
  else ctx.drawImage(frame, ...box);
  ctx.restore();
}

function wrap(ctx, text, max) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

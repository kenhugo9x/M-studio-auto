// Ghép một khung hình tại thời điểm bất kỳ. Preview và bộ xuất dùng chung lớp này.
import { activeSegmentIndex, duration, mediaOf } from '../core/timeline/time.js';
import { ease, easingOf, transformAt } from '../core/animation/keyframes.js';
import { lookAt } from './look.js';
import { mix } from './transitions.js';
import { drawWatermark } from './watermark.js';

export const sourceTime = (p, seg, localSec) => {
  const length = mediaOf(p, seg.source.mediaId)?.durationSec ?? Infinity;
  return Math.max(0, Math.min(seg.source.inSec + localSec * seg.source.speed, length - 0.02));
};

// Những đoạn cần có hình tại thời điểm `t`, kèm tiến độ transition nếu có.
export function sceneAt(p, t) {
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

export class Compositor {
  // `frameOf(media, seg)` trả về ảnh hoặc video đang ở đúng khung hình, hay null khi chưa sẵn sàng.
  // `effects` là lớp WebGL2; thiếu nó thì hình vẫn hiện nhưng không có hiệu ứng và LUT.
  constructor(frameOf, effects = null) {
    this.frameOf = frameOf;
    this.effects = effects;
    this.buffers = [new OffscreenCanvas(2, 2), new OffscreenCanvas(2, 2), new OffscreenCanvas(2, 2)];
  }

  // `mark` là ảnh logo tối giản; bỏ trống thì khung hình không có watermark.
  draw(ctx, p, t, mark = null) {
    const { width: w, height: h } = ctx.canvas;
    for (const buffer of this.buffers) {
      if (buffer.width !== w || buffer.height !== h) Object.assign(buffer, { width: w, height: h });
    }
    const scene = sceneAt(p, t);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    if (!scene.transition) {
      this.drawSegment(ctx, p, scene.from, t);
    } else {
      const [a, b] = this.buffers;
      this.drawSide(a, p, scene.from, t);
      this.drawSide(b, p, scene.to, t);
      const k = ease(easingOf(p, scene.transition.easingId), scene.k);
      const { type } = scene.transition;
      // Mở đầu và kết thúc dự án chỉ có một phía nên hòa thẳng với nền đen.
      mix(ctx, a, b, type === 'fade' && !(scene.from && scene.to) ? 'dissolve' : type, k, w, h);
    }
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
      if (layer.segmentId === seg.id) this.drawLayer(ctx, p, layer, clamped, duration(seg));
    }
  }

  drawTreated(ctx, p, seg, frame, t) {
    const local = t - seg.timeRange.startSec;
    const tf = transformAt(p, seg, local);
    const look = this.effects?.ready ? lookAt(p, seg, t) : null;
    if (!look) {
      this.drawPicture(ctx, frame, tf, seg.source.fit);
      return;
    }
    const scratch = this.buffers[2].getContext('2d');
    scratch.fillStyle = '#000';
    scratch.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    this.drawPicture(scratch, frame, tf, seg.source.fit);
    ctx.drawImage(this.effects.render(this.buffers[2], look), 0, 0);
  }

  drawPicture(ctx, frame, tf, fit) {
    const { width: w, height: h } = ctx.canvas;
    const fw = frame.videoWidth || frame.naturalWidth || frame.displayWidth || frame.width;
    const fh = frame.videoHeight || frame.naturalHeight || frame.displayHeight || frame.height;
    const scale = (fit === 'contain' ? Math.min : Math.max)(w / fw, h / fh) * tf.scale;
    ctx.save();
    ctx.globalAlpha *= tf.opacity;
    ctx.translate(tf.x * w, tf.y * h);
    ctx.rotate((tf.rotation * Math.PI) / 180);
    const box = [(-fw * scale) / 2, (-fh * scale) / 2, fw * scale, fh * scale];
    // Khung hình của bộ xuất tự vẽ để áp đúng góc xoay ghi trong tệp quay bằng điện thoại.
    if (frame.draw) frame.draw(ctx, ...box);
    else ctx.drawImage(frame, ...box);
    ctx.restore();
  }

  drawLayer(ctx, p, layer, time, limit) {
    const start = layer.timeRange.startSec;
    const end = Math.min(layer.timeRange.endSec, limit);
    if (time < Math.max(0, start) || time >= end) return;
    const tf = transformAt(p, layer, time - start);
    if (layer.text !== undefined) {
      this.drawText(ctx, p, layer, time - start, end - time, tf);
      return;
    }
    const frame = this.frameOf(mediaOf(p, layer.mediaId), layer);
    if (!frame) return;
    ctx.save();
    ctx.globalCompositeOperation = { normal: 'source-over', add: 'lighter' }[layer.blendMode] ?? layer.blendMode;
    this.drawPicture(ctx, frame, tf, 'contain');
    ctx.restore();
  }

  drawText(ctx, p, layer, since, left, tf) {
    const { width: w, height: h } = ctx.canvas;
    const unit = w / p.settings.width;
    const { style } = layer;
    const size = style.sizePx * unit;
    let alpha = tf.opacity;
    let lift = 0;
    let scale = tf.scale;
    let letters = Infinity;
    for (const [phase, elapsed] of [[layer.enter, since], [layer.exit, left]]) {
      if (phase.preset === 'none' || elapsed >= phase.durationSec) continue;
      const k = ease(easingOf(p, phase.easingId), elapsed / phase.durationSec);
      if (phase.preset === 'typewriter') letters = Math.ceil(k * layer.text.length);
      else alpha *= k;
      if (phase.preset === 'slideUp') lift += (1 - k) * size;
      if (phase.preset === 'pop') scale *= 0.6 + 0.4 * k + 0.25 * Math.sin(k * Math.PI);
      if (phase.preset === 'bounce') lift -= Math.abs(Math.cos(k * Math.PI * 1.5)) * (1 - k) * size * 1.2;
    }
    ctx.save();
    ctx.globalAlpha *= Math.min(1, alpha);
    ctx.translate(tf.x * w, tf.y * h + lift);
    ctx.rotate((tf.rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.font = `600 ${size}px "${style.fontFamily}", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = style.strokePx * 2 * unit;
    ctx.strokeStyle = style.strokeColor;
    const lines = wrap(ctx, layer.text.slice(0, letters), w * 0.88);
    let wordIndex = 0;
    lines.forEach((line, row) => {
      const width = ctx.measureText(line).width;
      let x = style.align === 'left' ? 0 : style.align === 'right' ? -width : -width / 2;
      const y = (row - (lines.length - 1) / 2) * size * 1.25;
      if (style.strokePx > 0) ctx.strokeText(line, x, y);
      if (!layer.words.length) {
        ctx.fillStyle = style.color;
        ctx.fillText(line, x, y);
        return;
      }
      for (const word of line.split(' ')) {
        const timing = layer.words[wordIndex++];
        const spoken = timing && since >= timing.startSec && since < timing.endSec;
        ctx.fillStyle = spoken ? style.color : '#FFFFFF';
        ctx.fillText(word, x, y);
        x += ctx.measureText(`${word} `).width;
      }
    });
    ctx.restore();
  }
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

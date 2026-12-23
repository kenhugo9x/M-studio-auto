// Tìm khuôn mặt bằng mô hình BlazeFace của Google MediaPipe, chạy WebAssembly ngay trên máy, không gửi hình đi đâu.
// Kết quả chỉ phụ thuộc vào chính khung hình đang xét nên Preview và bản xuất giữ đúng cùng một khuôn mặt.
const SIDE = 128;
const HEAD_BYTES = 36;
const OP_BYTES = 72;
export const MAX_FACES = 4;
const MIN_SCORE = 0.55;

const align = (n) => (n + 15) & ~15;

function halfToFloat(v) {
  const sign = v & 0x8000 ? -1 : 1;
  const exp = (v >> 10) & 31;
  const frac = v & 1023;
  return sign * (exp ? 2 ** (exp - 15) * (1 + frac / 1024) : 2 ** -14 * (frac / 1024));
}

const overlap = (a, b) => {
  const w = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
  const h = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
  const both = Math.max(0, w) * Math.max(0, h);
  return both / Math.max(1e-9, Math.min(a.w * a.h, b.w * b.h));
};

export class Face {
  static async load(wasm, model) {
    const { instance } = await WebAssembly.instantiate(wasm, {});
    return new Face(instance.exports, model);
  }

  constructor(engine, model) {
    const head = new DataView(model, 0, HEAD_BYTES);
    const [ops, weights, arena, input, ...outputs] = [4, 8, 12, 16, 20, 24, 28, 32].map((at) => head.getInt32(at, true));
    const base = engine.base();
    const weightsAt = align(base + ops * OP_BYTES);
    const arenaAt = align(weightsAt + weights * 4);
    engine.grow(arenaAt + arena * 4);
    const { buffer } = engine.memory;
    new Uint8Array(buffer).set(new Uint8Array(model, HEAD_BYTES, ops * OP_BYTES), base);
    const packed = new Uint16Array(model.slice(HEAD_BYTES + ops * OP_BYTES));
    const wide = new Float32Array(buffer, weightsAt, weights);
    for (let i = 0; i < weights; i++) wide[i] = halfToFloat(packed[i]);
    this.input = new Float32Array(buffer, arenaAt + input * 4, SIDE * SIDE * 3);
    // Hai lưới 16×16 và 8×8; mỗi ô có 2 và 6 khung đoán, mỗi khung 16 số.
    this.grids = [[16, 2], [8, 6]].map(([side, each], i) => ({
      side, each,
      score: new Float32Array(buffer, arenaAt + outputs[i] * 4, side * side * each),
      box: new Float32Array(buffer, arenaAt + outputs[i + 2] * 4, side * side * each * 16),
    }));
    this.call = () => engine.run(base, ops, weightsAt, arenaAt);
    this.small = new OffscreenCanvas(SIDE, SIDE);
    this.ctx = this.small.getContext('2d', { alpha: false, willReadFrequently: true });
    this.ctx.imageSmoothingQuality = 'high';
    this.costMs = 0;
  }

  // Tìm trong một ô vuông của hình; ô có thể lớn hơn hình, phần dư là nền đen.
  scan(image, left, top, side) {
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, SIDE, SIDE);
    const k = SIDE / side;
    this.ctx.drawImage(image, -left * k, -top * k, image.width * k, image.height * k);
    const { data } = this.ctx.getImageData(0, 0, SIDE, SIDE);
    const { input } = this;
    for (let i = 0, n = 0; n < input.length; i += 4) {
      input[n++] = data[i] / 127.5 - 1;
      input[n++] = data[i + 1] / 127.5 - 1;
      input[n++] = data[i + 2] / 127.5 - 1;
    }
    this.call();
    const found = [];
    const limit = Math.log(MIN_SCORE / (1 - MIN_SCORE));
    for (const { side: cells, each, score, box } of this.grids) {
      for (let i = 0; i < score.length; i++) {
        if (score[i] < limit) continue;
        const cell = Math.floor(i / each);
        const at = i * 16;
        found.push({
          score: score[i],
          x: left + (((cell % cells) + 0.5) / cells + box[at] / SIDE) * side,
          y: top + ((Math.floor(cell / cells) + 0.5) / cells + box[at + 1] / SIDE) * side,
          w: (box[at + 2] / SIDE) * side,
          h: (box[at + 3] / SIDE) * side,
        });
      }
    }
    return found;
  }

  // Trả về các khuôn mặt theo phần của khung hình: tâm và nửa kích thước, đã nới ra để ôm cả trán và cằm.
  find(image) {
    const began = performance.now();
    const { width: w, height: h } = image;
    const long = Math.max(w, h);
    const short = Math.min(w, h);
    let found = this.scan(image, (w - long) / 2, (h - long) / 2, long);
    // Người đứng xa thì mặt quá nhỏ trong cả khung: soi kỹ từng ô vuông.
    if (!found.length && long > short * 1.2) {
      for (const k of [0, 0.5, 1]) found.push(...this.scan(image, w > h ? (w - h) * k : 0, h > w ? (h - w) * k : 0, short));
    }
    found = found.sort((a, b) => b.score - a.score);
    const faces = [];
    for (const box of found) {
      if (faces.length === MAX_FACES) break;
      if (!faces.some((f) => overlap(f, box) > 0.4)) faces.push(box);
    }
    this.costMs = performance.now() - began;
    return faces.map((f) => ({ x: f.x / w, y: (f.y - f.h * 0.12) / h, rx: (f.w * 0.62) / w, ry: (f.h * 0.82) / h }));
  }
}

// Tách người khỏi nền bằng mô hình selfie_segmenter chạy bằng WebAssembly ngay trên máy, không gửi hình đi đâu.
// Kết quả chỉ phụ thuộc vào chính khung hình đang xét nên Preview và bản xuất nhận ra người giống nhau.
export const SIDE = 256;
const HEAD_BYTES = 24;
const OP_BYTES = 72;

const align = (n) => (n + 15) & ~15;

function halfToFloat(v) {
  const sign = v & 0x8000 ? -1 : 1;
  const exp = (v >> 10) & 31;
  const frac = v & 1023;
  return sign * (exp ? 2 ** (exp - 15) * (1 + frac / 1024) : 2 ** -14 * (frac / 1024));
}

export class Person {
  static async load(wasm, model) {
    const { instance } = await WebAssembly.instantiate(wasm, {});
    return new Person(instance.exports, model);
  }

  constructor(engine, model) {
    this.engine = engine;
    const head = new DataView(model, 0, HEAD_BYTES);
    const [ops, weights, arena, input, output] = [4, 8, 12, 16, 20].map((at) => head.getInt32(at, true));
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
    this.output = new Float32Array(buffer, arenaAt + output * 4, SIDE * SIDE);
    this.call = () => engine.run(base, ops, weightsAt, arenaAt);
    this.small = new OffscreenCanvas(SIDE, SIDE);
    this.ctx = this.small.getContext('2d', { alpha: false, willReadFrequently: true });
    this.ctx.imageSmoothingQuality = 'high';
    this.costMs = 0;
  }

  // Trả về mặt nạ 256×256, mỗi điểm từ 0 (nền) tới 255 (người).
  find(image) {
    const began = performance.now();
    this.ctx.drawImage(image, 0, 0, SIDE, SIDE);
    const { data } = this.ctx.getImageData(0, 0, SIDE, SIDE);
    const { input, output } = this;
    for (let i = 0, k = 0; k < input.length; i += 4) {
      input[k++] = data[i] / 255;
      input[k++] = data[i + 1] / 255;
      input[k++] = data[i + 2] / 255;
    }
    this.call();
    const mask = new Uint8Array(SIDE * SIDE);
    for (let i = 0; i < mask.length; i++) mask[i] = Math.max(0, Math.min(255, Math.round(output[i] * 255)));
    this.costMs = performance.now() - began;
    return mask;
  }
}

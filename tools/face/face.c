// Chạy mạng tìm khuôn mặt bằng WebAssembly. Không thư viện, không mạng, cùng hình vào thì luôn ra cùng kết quả.
// Dựng: python -m ziglang cc --target=wasm32-freestanding -O3 -msimd128 -ffast-math -nostdlib -Wl,--no-entry
//       -Wl,--export-memory -Wl,-z,stack-size=65536 -o vendor/face/face.wasm tools/face/face.c
#define EXPORT(name) __attribute__((export_name(name)))
extern unsigned char __heap_base;

typedef struct { int code, a, b, c, out, ih, iw, ic, oh, ow, oc, kh, kw, sh, sw, top, left, act; } Op;

EXPORT("base") int base(void) { return ((int)&__heap_base + 15) & ~15; }
EXPORT("grow") int grow(int bytes) {
  int missing = bytes - __builtin_wasm_memory_size(0) * 65536;
  return missing <= 0 ? 0 : __builtin_wasm_memory_grow(0, (missing + 65535) / 65536);
}

static float line[160] __attribute__((aligned(16)));

static void flush_(const Op *o, float *restrict out) {
  if (o->act) for (int c = 0; c < o->oc; c++) out[c] = line[c] > 0.f ? line[c] : 0.f;
  else for (int c = 0; c < o->oc; c++) out[c] = line[c];
}

static void conv(const Op *o, const float *in, const float *w, const float *bias, float *out) {
  const int oc = o->oc;
  for (int y = 0; y < o->oh; y++) for (int x = 0; x < o->ow; x++, out += oc) {
    for (int c = 0; c < oc; c++) line[c] = bias[c];
    for (int ky = 0; ky < o->kh; ky++) for (int kx = 0; kx < o->kw; kx++) {
      const int sy = y * o->sh - o->top + ky, sx = x * o->sw - o->left + kx;
      if (sy < 0 || sy >= o->ih || sx < 0 || sx >= o->iw) continue;
      const float *p = in + (sy * o->iw + sx) * o->ic;
      const float *k = w + (ky * o->kw + kx) * o->ic * oc;
      for (int i = 0; i < o->ic; i++, k += oc) {
        const float v = p[i];
        for (int c = 0; c < oc; c++) line[c] += v * k[c];
      }
    }
    flush_(o, out);
  }
}

static void depthwise(const Op *o, const float *in, const float *w, const float *bias, float *out) {
  const int oc = o->oc;
  for (int y = 0; y < o->oh; y++) for (int x = 0; x < o->ow; x++, out += oc) {
    for (int c = 0; c < oc; c++) line[c] = bias[c];
    for (int ky = 0; ky < o->kh; ky++) for (int kx = 0; kx < o->kw; kx++) {
      const int sy = y * o->sh - o->top + ky, sx = x * o->sw - o->left + kx;
      if (sy < 0 || sy >= o->ih || sx < 0 || sx >= o->iw) continue;
      const float *p = in + (sy * o->iw + sx) * oc, *k = w + (ky * o->kw + kx) * oc;
      for (int c = 0; c < oc; c++) line[c] += p[c] * k[c];
    }
    flush_(o, out);
  }
}

// Lấy số lớn nhất trong từng ô 2×2.
static void pool(const Op *o, const float *in, float *out) {
  const int oc = o->oc, row = o->iw * oc;
  for (int y = 0; y < o->oh; y++) for (int x = 0; x < o->ow; x++, out += oc) {
    const float *a = in + y * 2 * row + x * 2 * oc, *b = a + oc, *c = a + row, *d = c + oc;
    for (int i = 0; i < oc; i++) {
      const float p = a[i] > b[i] ? a[i] : b[i], q = c[i] > d[i] ? c[i] : d[i];
      out[i] = p > q ? p : q;
    }
  }
}

EXPORT("run") void run(const Op *o, int count, const float *weights, float *arena) {
  for (const Op *end = o + count; o < end; o++) {
    const float *in = arena + o->a;
    float *out = arena + o->out;
    const int cells = o->oh * o->ow, size = cells * o->oc;
    if (o->code == 1) conv(o, in, weights + o->b, weights + o->c, out);
    else if (o->code == 2) depthwise(o, in, weights + o->b, weights + o->c, out);
    else if (o->code == 3) for (int i = 0; i < size; i++) out[i] = in[i] + arena[o->b + i];
    else if (o->code == 4) for (int i = 0; i < size; i++) out[i] = in[i] > 0.f ? in[i] : 0.f;
    else if (o->code == 5) pool(o, in, out);
    else if (o->code == 6) for (int i = 0; i < cells; i++) for (int c = 0; c < o->oc; c++) out[i * o->oc + c] = c < o->ic ? in[i * o->ic + c] : 0.f;
  }
}

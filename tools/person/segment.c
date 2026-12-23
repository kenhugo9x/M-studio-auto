// Chạy mạng tách người bằng WebAssembly SIMD. Không thư viện, không mạng, cùng hình vào thì luôn ra cùng mặt nạ.
// Dựng: python -m ziglang cc --target=wasm32-freestanding -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--export-memory
//       -Wl,-z,stack-size=65536 -o segment.wasm segment.c
#include <wasm_simd128.h>

#define EXPORT(name) __attribute__((export_name(name)))
extern unsigned char __heap_base;

typedef struct { int code, a, b, c, out, ih, iw, ic, oh, ow, oc, kh, kw, sh, sw, top, left, act; } Op;

static inline v128_t load(const float *p) { return wasm_v128_load(p); }
static inline void save(float *p, v128_t v) { wasm_v128_store(p, v); }
static inline v128_t relu4(v128_t v) { return wasm_f32x4_pmax(wasm_f32x4_const_splat(0.f), v); }

EXPORT("base") int base(void) { return ((int)&__heap_base + 15) & ~15; }
EXPORT("grow") int grow(int bytes) {
  int missing = bytes - __builtin_wasm_memory_size(0) * 65536;
  return missing <= 0 ? 0 : __builtin_wasm_memory_grow(0, (missing + 65535) / 65536);
}

static float exp_(float x) {
  if (x > 60.f) x = 60.f;
  if (x < -60.f) return 0.f;
  float n = __builtin_floorf(x * 1.44269504f + .5f);
  float r = x - n * .693359375f + n * 2.12194440e-4f;
  float y = 1.f + r * (1.f + r * (.5f + r * (.16666667f + r * (.041666667f + r * (.0083333333f + r * .0013888889f)))));
  union { int i; float f; } u = { ((int)n + 127) << 23 };
  return y * u.f;
}

// Số kênh ra được làm tròn lên bội của 4 trong bộ đệm cộng dồn.
static float line[160] __attribute__((aligned(16)));

static void conv(const Op *o, const float *in, const float *w, const float *bias, float *out) {
  const int wide = (o->oc + 3) & ~3;
  for (int y = 0; y < o->oh; y++) for (int x = 0; x < o->ow; x++) {
    for (int c = 0; c < wide; c += 4) save(line + c, load(bias + c));
    for (int ky = 0; ky < o->kh; ky++) {
      const int sy = y * o->sh - o->top + ky;
      if (sy < 0 || sy >= o->ih) continue;
      for (int kx = 0; kx < o->kw; kx++) {
        const int sx = x * o->sw - o->left + kx;
        if (sx < 0 || sx >= o->iw) continue;
        const float *p = in + (sy * o->iw + sx) * o->ic;
        const float *k = w + (ky * o->kw + kx) * o->ic * o->oc;
        int i = 0;
        for (; i + 4 <= o->ic; i += 4, k += 4 * o->oc) {
          const v128_t p0 = wasm_v128_load32_splat(p + i), p1 = wasm_v128_load32_splat(p + i + 1);
          const v128_t p2 = wasm_v128_load32_splat(p + i + 2), p3 = wasm_v128_load32_splat(p + i + 3);
          for (int c = 0; c < o->oc; c += 4) {
            v128_t s = load(line + c);
            s = wasm_f32x4_add(s, wasm_f32x4_mul(p0, load(k + c)));
            s = wasm_f32x4_add(s, wasm_f32x4_mul(p1, load(k + o->oc + c)));
            s = wasm_f32x4_add(s, wasm_f32x4_mul(p2, load(k + 2 * o->oc + c)));
            s = wasm_f32x4_add(s, wasm_f32x4_mul(p3, load(k + 3 * o->oc + c)));
            save(line + c, s);
          }
        }
        for (; i < o->ic; i++, k += o->oc) {
          const v128_t p0 = wasm_v128_load32_splat(p + i);
          for (int c = 0; c < o->oc; c += 4) save(line + c, wasm_f32x4_add(load(line + c), wasm_f32x4_mul(p0, load(k + c))));
        }
      }
    }
    for (int c = 0; c < o->oc; c += 4, out += 4) save(out, o->act ? relu4(load(line + c)) : load(line + c));
  }
}

static void depthwise(const Op *o, const float *in, const float *w, const float *bias, float *out) {
  for (int y = 0; y < o->oh; y++) for (int x = 0; x < o->ow; x++) {
    for (int c = 0; c < o->oc; c += 4) save(line + c, load(bias + c));
    for (int ky = 0; ky < o->kh; ky++) {
      const int sy = y * o->sh - o->top + ky;
      if (sy < 0 || sy >= o->ih) continue;
      for (int kx = 0; kx < o->kw; kx++) {
        const int sx = x * o->sw - o->left + kx;
        if (sx < 0 || sx >= o->iw) continue;
        const float *p = in + (sy * o->iw + sx) * o->ic;
        const float *k = w + (ky * o->kw + kx) * o->ic;
        for (int c = 0; c < o->oc; c += 4) save(line + c, wasm_f32x4_add(load(line + c), wasm_f32x4_mul(load(p + c), load(k + c))));
      }
    }
    for (int c = 0; c < o->oc; c += 4, out += 4) save(out, o->act ? relu4(load(line + c)) : load(line + c));
  }
}

static void resize(const Op *o, const float *in, float *out) {
  const float ry = (float)o->ih / o->oh, rx = (float)o->iw / o->ow;
  const float ay = o->oh > 1 ? (float)(o->ih - 1) / (o->oh - 1) : 0.f, ax = o->ow > 1 ? (float)(o->iw - 1) / (o->ow - 1) : 0.f;
  for (int y = 0; y < o->oh; y++) {
    float fy = o->kh ? y * ay : o->kw ? (y + .5f) * ry - .5f : y * ry;
    if (fy < 0.f) fy = 0.f;
    int y0 = (int)fy, y1 = y0 + 1 < o->ih ? y0 + 1 : o->ih - 1;
    fy -= y0;
    for (int x = 0; x < o->ow; x++) {
      float fx = o->kh ? x * ax : o->kw ? (x + .5f) * rx - .5f : x * rx;
      if (fx < 0.f) fx = 0.f;
      int x0 = (int)fx, x1 = x0 + 1 < o->iw ? x0 + 1 : o->iw - 1;
      fx -= x0;
      const float *a = in + (y0 * o->iw + x0) * o->ic, *b = in + (y0 * o->iw + x1) * o->ic;
      const float *c = in + (y1 * o->iw + x0) * o->ic, *d = in + (y1 * o->iw + x1) * o->ic;
      const v128_t wa = wasm_f32x4_splat((1.f - fy) * (1.f - fx)), wb = wasm_f32x4_splat((1.f - fy) * fx);
      const v128_t wc = wasm_f32x4_splat(fy * (1.f - fx)), wd = wasm_f32x4_splat(fy * fx);
      for (int i = 0; i < o->oc; i += 4, out += 4) {
        const v128_t top = wasm_f32x4_add(wasm_f32x4_mul(load(a + i), wa), wasm_f32x4_mul(load(b + i), wb));
        save(out, wasm_f32x4_add(top, wasm_f32x4_add(wasm_f32x4_mul(load(c + i), wc), wasm_f32x4_mul(load(d + i), wd))));
      }
    }
  }
}

static void upscale(const Op *o, const float *in, const float *w, const float *bias, float *out) {
  for (int y = 0; y < o->ih; y++) for (int x = 0; x < o->iw; x++, in += o->ic)
    for (int ky = 0; ky < o->kh; ky++) for (int kx = 0; kx < o->kw; kx++) {
      const float *k = w + (ky * o->kw + kx) * o->ic;
      float s = bias[0];
      for (int c = 0; c < o->ic; c++) s += in[c] * k[c];
      out[(y * o->sh + ky) * o->ow + x * o->sw + kx] = s;
    }
}

EXPORT("run") void run(const Op *o, int count, const float *weights, float *arena) {
  for (const Op *end = o + count; o < end; o++) {
    const float *in = arena + o->a;
    float *out = arena + o->out;
    const int size = o->oh * o->ow * o->oc;
    if (o->code == 1) conv(o, in, weights + o->b, weights + o->c, out);
    else if (o->code == 2) depthwise(o, in, weights + o->b, weights + o->c, out);
    else if (o->code == 3 || o->code == 4) {
      const float *other = arena + o->b;
      const int one = o->kh == 1 && o->ih > 1;
      for (int i = 0; i < size; i += o->oc) for (int c = 0; c < o->oc; c += 4) {
        const v128_t p = load(in + i + c), q = load(other + (one ? c : i + c));
        const v128_t r = o->code == 3 ? wasm_f32x4_add(p, q) : wasm_f32x4_mul(p, q);
        save(out + i + c, o->act ? relu4(r) : r);
      }
    } else if (o->code == 5) for (int i = 0; i < size; i += 4) save(out + i, relu4(load(in + i)));
    else if (o->code == 6) {
      const v128_t three = wasm_f32x4_const_splat(3.f), six = wasm_f32x4_const_splat(6.f), sixth = wasm_f32x4_const_splat(1.f / 6.f);
      for (int i = 0; i < size; i += 4) {
        const v128_t v = load(in + i);
        save(out + i, wasm_f32x4_mul(wasm_f32x4_mul(v, wasm_f32x4_pmin(six, relu4(wasm_f32x4_add(v, three)))), sixth));
      }
    } else if (o->code == 7) for (int i = 0; i < size; i++) out[i] = 1.f / (1.f + exp_(-in[i]));
    else if (o->code == 8) {
      for (int c = 0; c < o->oc; c += 4) save(line + c, wasm_f32x4_const_splat(0.f));
      const int cells = o->ih * o->iw;
      for (int i = 0; i < cells; i++) for (int c = 0; c < o->oc; c += 4) save(line + c, wasm_f32x4_add(load(line + c), load(in + i * o->ic + c)));
      for (int c = 0; c < o->oc; c += 4) save(out + c, wasm_f32x4_div(load(line + c), wasm_f32x4_splat((float)cells)));
    } else if (o->code == 9) resize(o, in, out);
    else if (o->code == 10) upscale(o, in, weights + o->b, weights + o->c, out);
  }
}

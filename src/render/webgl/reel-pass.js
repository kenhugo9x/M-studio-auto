// Shader của module dựng theo template: màu theo thời gian, hiệu ứng theo thời gian, chừa khuôn mặt.
export const REEL = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D image, soft;
uniform vec2 size;
uniform vec4 tone;       // sáng, tương phản, bão hòa, đen trắng
uniform vec3 lows, highs;
uniform vec2 finish;     // tối góc, hạt
uniform vec4 faces[4];   // tâm, nửa kích thước
uniform int faceCount;
uniform vec4 lens;       // mờ, nhòe phóng, phóng to, lệch màu
uniform vec4 light;      // chớp, độ ấm của chớp, cháy sáng, hạt giống
uniform vec3 burnA, burnB;
uniform vec4 dots;       // bokeh: mật độ, cỡ, hạt giống, giây
uniform vec4 specks;     // hạt sáng: mật độ, cỡ, hạt giống, giây
uniform vec4 invert;     // độ đảo, nhấp nháy, lật ngang, dòng quét
uniform vec4 brush;      // độ tối ngoài vệt cọ, tiến độ, chấm sáng, vị trí chấm
uniform vec2 crt;        // bật, tiến độ
uniform vec2 split;      // mảnh gương: độ rõ, tiến độ
uniform vec2 slices;     // độ cắt lát, hạt giống
uniform float fade, step_;

float hash(vec2 v) { vec3 q = fract(vec3(v.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 v) {
  vec2 i = floor(v), f = fract(v); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
}
float cloud(vec2 v) { return noise(v) * .55 + noise(v * 2.1 + 7.) * .3 + noise(v * 4.3 + 19.) * .15; }
vec2 mirror(vec2 v) { return 1. - abs(1. - mod(v, 2.)); }
// 1 ở giữa khuôn mặt, giảm mềm về 0 ở ngoài viền.
float faceAt(vec2 at) {
  float keep = 0.;
  for (int i = 0; i < 4; i++) {
    if (i >= faceCount) break;
    keep = max(keep, 1. - smoothstep(.82, 1.38, length((at - faces[i].xy) / faces[i].zw)));
  }
  return keep;
}
vec3 pick(vec2 at, float blur) { at = mirror(at); return blur > .001 ? mix(texture(image, at).rgb, texture(soft, at).rgb, min(1., blur)) : texture(image, at).rgb; }
vec3 screen(vec3 a, vec3 b) { return 1. - (1. - a) * (1. - clamp(b, 0., 1.)); }

vec3 grade(vec3 c, float face) {
  vec3 kept = c * exp2(tone.x);
  c = kept;
  float l = dot(clamp(c, 0., 1.), vec3(.2126, .7152, .0722));
  c += lows * (1. - smoothstep(0., .62, l)) + highs * smoothstep(.38, 1., l);
  c = (c - .5) * (1. + tone.y) + .5;
  l = dot(c, vec3(.2126, .7152, .0722));
  // Màu đã rực sẵn thì đẩy ít hơn, để không bệt thành mảng.
  float have = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1. + tone.z * (tone.z > 0. ? 1.35 * (1. - .45 * clamp(have, 0., 1.)) : 1.));
  // Da mặt chỉ nhận một nửa phần đổi màu, nên không bị xanh hay cháy.
  c = mix(c, kept, face * .55);
  l = dot(c, vec3(.2126, .7152, .0722));
  return clamp(mix(c, vec3(l), tone.w), 0., 1.);
}

void main() {
  float ratio = size.x / size.y;
  float face = faceAt(uv), open = 1. - face;
  vec2 at = uv;
  if (invert.z > .5) at.x = 1. - at.x;
  at = (at - .5) / mix(lens.z, 1., face) + .5;
  float dark = 1.;
  vec3 over = vec3(0.);

  if (crt.x > .5) {
    // Hình sập thành một vạch, lóe trắng rồi mở lại kèm gợn sóng.
    float k = crt.y;
    float open_ = k < .12 ? 1. - k / .12 : k < .52 ? 0. : smoothstep(.52, .8, k);
    float half_ = max(.004, open_ * .5);
    float y = (uv.y - .5) / half_;
    if (k < .52) {
      vec2 q = (uv - .5) * vec2(ratio, 1.);
      float flare = k < .12 ? 0. : smoothstep(.12, .2, k) * (1. - smoothstep(.36, .5, k));
      float blob = exp(-pow(length(q / vec2(.05 + .42 * flare, .012 + .42 * flare)), 4.));
      over = vec3(max(blob * step(.12, k), exp(-abs(y) * 1.5) * step(.06, k) * .8));
      if (k < .12) at.y = .5 + y * .5;
      dark = k < .12 ? step(abs(y), 1.) : 0.;
    } else {
      dark = step(abs(y), 1.);
      float wave = (1. - smoothstep(.6, 1., k)) * open;
      at.y = mix(.5 + y * .5, at.y, smoothstep(.62, .82, k));
      at.x += sin(uv.y * 46. + k * 40.) * .06 * wave;
    }
  }
  if (slices.x > 0.) {
    float row = floor(uv.y * 22.), roll = hash(vec2(row, slices.y + step_));
    if (roll < slices.x * .5) at.x += (hash(vec2(row, slices.y + step_ + 9.)) - .5) * .5 * slices.x * open;
  }

  float edge = 0.;
  if (split.x > 0.) {
    // Hai mảnh hình lật nằm ở hai góc đối nhau, trượt chéo và ngăn bằng vạch tối.
    vec2 q = (uv - .5) * vec2(1., 1. / ratio);
    float along = q.x * .5 + q.y * .866;
    float gap = mix(.18, .5, split.y);
    float side = q.x * .86 - q.y * .5;
    float d = abs(side) - gap;
    float inside = smoothstep(0., .004, d) * split.x * open;
    if (inside > .5) at = vec2(1. - at.x + sign(side) * (.12 + .2 * split.y), at.y + sign(side) * (.34 - .3 * split.y));
    edge = (1. - smoothstep(.003, .009, abs(d))) * split.x * open;
  }

  float blur = lens.x * open;
  vec3 c = pick(at, blur);
  if (lens.w > 0.) {
    vec2 d = vec2(.022, .005) * lens.w * open;
    c.r = pick(at + d, blur).r;
    c.b = pick(at - d, blur).b;
  }
  if (lens.y > 0.) {
    float total = 1., reach = lens.y * .3 * open;
    for (int i = 1; i <= 14; i++) {
      float k = float(i) / 14., w = 1. - k * .6;
      c += pick(at + (vec2(.5) - at) * k * reach, blur) * w;
      total += w;
    }
    c /= total;
  }
  c = grade(c, face);
  if (invert.x > 0.) c = mix(c, (1. - c) * vec3(.94), invert.x * open);
  if (invert.y > 0.) c *= 1. - invert.y * mod(step_, 2.) * open;
  c *= 1. - edge * .85;

  if (brush.x > 0.) {
    vec2 q = vec2((uv.x - .5), uv.y - .53);
    float rough = (cloud(vec2(uv.x * 9., uv.y * 42.)) - .5) * .26;
    float reach = smoothstep(.3, .62, brush.y) * .56;
    float along = 1. - smoothstep(reach - .06, reach, abs(q.x) + rough);
    float across = 1. - smoothstep(.1, .135, abs(q.y + .03 * sin(uv.x * 9.)) + rough * .3);
    float lit = max(along * across * step(.3, brush.y), face * smoothstep(.3, .5, brush.y));
    c *= mix(1. - brush.x, 1.12, lit);
  }
  if (brush.z > 0.) {
    vec2 q = (uv - vec2(1.1 - brush.w * 1.0, .63 + .02 * sin(brush.w * 9.))) * vec2(ratio, 1.);
    over += vec3(brush.z * (1. - smoothstep(.026, .034, length(q))));
  }
  if (invert.w > 0.) c *= 1. - invert.w * .5 * (.5 + .5 * sin(uv.y * 960.)) * (1. - .5 * face);

  if (light.z > 0.) {
    // Hai quầng ấm tràn từ mép và một vệt chéo, như rò sáng trên phim nhựa.
    float s = light.w * 1.7;
    vec2 q = vec2(uv.x * ratio, uv.y);
    float top = exp(-2.1 * distance(q, vec2(ratio * (.75 + .2 * sin(s)), 1.05)));
    float low = exp(-2.3 * distance(q, vec2(ratio * (.12 + .2 * cos(s)), .06)));
    float band = exp(-pow((uv.x * .8 + uv.y * .35 - .35 - light.z * .4) * 3.2, 2.)) * .55;
    vec3 warm = burnA * (top * 1.35 + band) + burnB * (low * 1.45 + band * .6);
    float a = light.z * (1. - .55 * face);
    c = screen(c, warm * a);
    c = mix(c, vec3(1., .93, .8), smoothstep(.72, 1.25, a) * .8 * (1. - .4 * face));
  }
  if (dots.x > 0.) {
    vec3 sum = vec3(0.);
    for (int i = 0; i < 26; i++) {
      if (float(i) >= dots.x * 26. + 1.) break;
      float n = float(i) + dots.z * 31.;
      float r = (.02 + .07 * hash(vec2(n, 3.))) * (.4 + dots.y);
      vec2 p = vec2(hash(vec2(n, 1.)) * ratio + .02 * sin(dots.w * .7 + n), fract(hash(vec2(n, 2.)) + dots.w * .015 * (1. + hash(vec2(n, 5.)))));
      float d = distance(vec2(uv.x * ratio, uv.y), p);
      float ring = smoothstep(r, r * .92, d) * (.4 + .6 * smoothstep(r * .5, r, d));
      sum += mix(vec3(1., .82, .5), vec3(.65, .9, 1.), hash(vec2(n, 7.))) * ring * (.1 + .2 * hash(vec2(n, 6.)));
    }
    c = screen(c, sum * min(1., dots.x * 1.6) * (1. - .8 * face));
  }
  if (specks.x > 0.) {
    // Mỗi ô lưới một hạt vuông nhỏ lấp lánh, dày hơn ở nửa dưới.
    vec2 grid = vec2(uv.x * ratio, uv.y) * (52. - 26. * specks.y);
    vec2 cell = floor(grid), q = fract(grid) - .5;
    float n = hash(cell + specks.z * 7.);
    q -= (vec2(hash(cell + 3.1), hash(cell + 8.7)) - .5) * .6;
    float lit = step(1. - .32 * specks.x * mix(1.2, .35, uv.y), n) * (.5 + .5 * sin(specks.w * (5. + 6. * n) + n * 40.));
    c = screen(c, vec3(1., .98, .92) * smoothstep(.2, .1, abs(q.x) + abs(q.y)) * lit * .75 * (1. - .9 * face));
  }
  c = mix(c, mix(vec3(1.), vec3(1., .9, .72), light.y), clamp(light.x * (1. - .5 * face), 0., 1.));
  if (finish.x > 0.) c *= 1. - finish.x * .9 * smoothstep(.3, .86, length(uv - .5) * 1.18) * open;
  if (finish.y > 0.) c += (hash(floor(vec2(uv.x * ratio, uv.y) * 620.) + step_ * 3.7) - .5) * finish.y * .5;
  c = screen(c * dark, over);
  color = vec4(clamp(c * (1. - fade), 0., 1.), 1.);
}`;

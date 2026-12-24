import { curveTable, HSL_BANDS } from '../../core/color/grade.js';
import { PASS_MAIN, PASS_PRELUDE } from './pass-prelude.js';
import { Person, SIDE } from './person.js';
import { Face, MAX_FACES } from './face.js';
import { REEL } from './reel-pass.js';

// Lớp hiệu ứng WebGL2. Nhận một canvas đã có hình, trả về canvas đã áp hiệu ứng và LUT.

const VERTEX = `#version 300 es
in vec2 p;
out vec2 uv;
void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const BLUR = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D image;
uniform vec2 delta;
uniform float threshold;
void main() {
  vec3 sum = vec3(0.);
  float total = 0.;
  for (int i = -8; i <= 8; i++) {
    float w = exp(-float(i * i) / 24.);
    vec3 c = texture(image, uv + delta * float(i)).rgb;
    if (threshold > 0.) c *= smoothstep(threshold, threshold + .35, max(c.r, max(c.g, c.b)));
    sum += c * w;
    total += w;
  }
  color = vec4(sum / total, 1.);
}`;

// Chỉnh màu, tách nền và mask trên một hình đã đặt đúng chỗ trong khung. Nền quanh hình trong suốt.
const TREAT = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D image;
uniform vec2 size;
uniform mat3 toLocal;   // từ điểm ảnh của khung sang tọa độ 0..1 trong hình
uniform vec2 box;       // kích thước hình theo điểm ảnh
uniform vec4 tone;      // sáng, tương phản, bão hòa, ấm lạnh
uniform vec4 tone2;     // vùng sáng, vùng tối, nét, tối góc
uniform vec2 grain;     // cường độ, số khung
uniform float useFrame; // 1: tối góc tính theo cả khung thay vì theo hình
uniform vec3 key;
uniform vec4 keying;    // bật, độ giống, làm mềm, khử ám
uniform int maskType;
uniform vec4 maskBox;   // tâm, rộng, cao
uniform vec4 maskMore;  // góc, làm mềm, bo góc, đảo
uniform sampler2D person;
uniform vec3 cutout;    // bật, độ sát mép, làm mềm
uniform vec4 extra;     // tông màu, giảm nhiễu, bù nháy sáng, có đồ thị
uniform float curve[33];
uniform int bandsOn;
uniform vec3 bands[8];  // xoay màu, bão hòa, độ sáng của từng dải màu

float hash(vec2 v) {
  vec3 q = fract(vec3(v.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Hạt mịn nối mềm trên lưới gắn với khung hình chứ không theo điểm ảnh, nên Preview nhỏ và MP4 lớn ra cùng một hoa văn.
float grainAt(vec2 v, float step_) {
  vec2 i = floor(v), f = fract(v), s = vec2(step_ * 17.13, step_ * 9.71);
  f = f * f * (3. - 2. * f);
  return (mix(mix(hash(i + s), hash(i + s + vec2(1., 0.)), f.x), mix(hash(i + s + vec2(0., 1.)), hash(i + s + vec2(1.)), f.x), f.y) - .5) * 1.7;
}
vec3 plain(vec4 c) { return c.a > .001 ? c.rgb / c.a : vec3(0.); }
vec2 chroma(vec3 c) {
  return vec2(-.168736 * c.r - .331264 * c.g + .5 * c.b, .5 * c.r - .418688 * c.g - .081312 * c.b);
}

// Mặt nạ người chỉ 256×256 điểm. Lấy các điểm quanh đó, ưu tiên điểm có màu giống điểm đang xét, thì mép bám theo đường viền thật.
float personAt(vec2 at, vec3 c) {
  mat2 back = inverse(mat2(toLocal));
  float sum = 0., total = 0.;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    vec2 step_ = vec2(float(i), float(j)) * (1.5 / 256.);
    vec2 near = clamp(at + step_, vec2(.002), vec2(.998));
    vec2 move = back * (near - at);
    vec3 d = plain(texture(image, uv + vec2(move.x, -move.y) / size)) - c;
    float w = exp(-dot(d, d) * 40.) * exp(-float(i * i + j * j) * .18);
    sum += texture(person, vec2(near.x, 1. - near.y)).r * w;
    total += w;
  }
  return sum / max(total, 1e-4);
}

float curveAt(float v) {
  float x = clamp(v, 0., 1.) * 32.;
  int i = min(31, int(x));
  return mix(curve[i], curve[i + 1], x - float(i));
}

// Lấy trung bình các điểm quanh đó có màu gần giống, nên hạt nhiễu mịn đi mà đường nét còn nguyên.
vec3 calm(vec3 c, float amount) {
  vec2 d = max(1., min(size.x, size.y) / 1080. * 1.7) / size;
  float loose = 1. / (2. * pow(.03 + .13 * amount, 2.));
  vec3 sum = c;
  float total = 1.;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    if (i == 0 && j == 0) continue;
    vec4 near = texture(image, uv + vec2(float(i), float(j)) * d);
    vec3 v = plain(near), gap = v - c;
    float w = near.a * exp(-dot(gap, gap) * loose) * exp(-float(i * i + j * j) * .14);
    sum += v * w;
    total += w;
  }
  return mix(c, sum / total, min(1., amount * 1.6));
}

// Chỉnh riêng từng dải màu. Màu càng nhạt thì chịu tác động càng ít.
vec3 bandShift(vec3 c) {
  const float middle[9] = float[9](0., 30., 58., 120., 178., 222., 272., 322., 360.);
  float high = max(c.r, max(c.g, c.b)), low = min(c.r, min(c.g, c.b)), span = high - low;
  if (span < .004) return c;
  float hue = high == c.r ? mod((c.g - c.b) / span, 6.) : high == c.g ? (c.b - c.r) / span + 2. : (c.r - c.g) / span + 4.;
  hue *= 60.;
  vec3 change = vec3(0.);
  for (int i = 0; i < 8; i++) {
    if (hue < middle[i] || hue > middle[i + 1]) continue;
    change = mix(bands[i], bands[(i + 1) % 8], smoothstep(0., 1., (hue - middle[i]) / (middle[i + 1] - middle[i])));
  }
  float sat = span / max(high, 1e-4), hold = smoothstep(.04, .28, sat);
  hue = mod(hue + change.x * 32. * hold, 360.) / 60.;
  sat = clamp(sat * (1. + change.y * hold * (change.y > 0. ? .9 : 1.)), 0., 1.);
  float top = clamp(high * (1. + change.z * hold * .55), 0., 1.);
  vec3 pure = clamp(abs(mod(hue + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.);
  return top * mix(vec3(1.), pure, sat);
}

void main() {
  vec4 raw = texture(image, uv);
  vec3 c = plain(raw);
  if (extra.y > 0. && raw.a > .001) c = calm(c, extra.y);
  float a = raw.a;
  vec2 px = vec2(uv.x, 1. - uv.y) * size;
  vec2 at = (toLocal * vec3(px, 1.)).xy;

  if (keying.x > .5) {
    vec2 target = chroma(key);
    float gap = distance(chroma(c), target);
    float edge = keying.y * .55;
    float soft = max(.004, keying.z * .3);
    a *= smoothstep(edge, edge + soft, gap);
    // Ám màu nền trên tóc và viền: giảm phần màu cùng hướng với nền.
    vec2 dir = normalize(target + vec2(1e-5));
    float along = max(0., dot(chroma(c), dir));
    float near = 1. - smoothstep(edge, edge + soft + .35, gap);
    float cut = along * keying.w * (.35 + .65 * near);
    vec2 cc = chroma(c) - dir * cut;
    float y = dot(c, vec3(.299, .587, .114));
    c = clamp(vec3(y + 1.402 * cc.y, y - .344136 * cc.x - .714136 * cc.y, y + 1.772 * cc.x), 0., 1.);
  }

  if (cutout.x > .5) {
    float middle = .15 + cutout.y * .7, soft = .02 + cutout.z * .28;
    a *= smoothstep(middle - soft, middle + soft, personAt(at, plain(raw)));
  }

  if (tone2.z > 0.) {
    vec2 d = vec2(min(size.x, size.y) / 1080.) / size * 1.4;
    vec3 around = plain(texture(image, uv + vec2(d.x, 0.))) + plain(texture(image, uv - vec2(d.x, 0.)))
      + plain(texture(image, uv + vec2(0., d.y))) + plain(texture(image, uv - vec2(0., d.y)));
    c = clamp(c + (c - around * .25) * tone2.z * 2.2, 0., 1.);
  }
  c *= exp2(tone.x * 1.2);
  if (extra.z != 1.) c *= extra.z;
  if (extra.x != 0.) c *= vec3(1. + extra.x * .1, 1. - extra.x * .16, 1. + extra.x * .1);
  c.r *= 1. + tone.w * .22;
  c.b *= 1. - tone.w * .22;
  c.g *= 1. + tone.w * .03;
  float l = dot(clamp(c, 0., 1.), vec3(.2126, .7152, .0722));
  c += (tone2.x * .38) * smoothstep(.35, 1., l) * (tone2.x > 0. ? (1.05 - c) : c);
  c += (tone2.y * .42) * (1. - smoothstep(0., .55, l)) * (tone2.y > 0. ? vec3(.75) * (l + .12) * 2. * (1. - c) : c);
  c = (c - .5) * (tone.y > 0. ? 1. + tone.y * 1.2 : 1. + tone.y * .8) + .5;
  l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, tone.z > 0. ? 1. + tone.z * 1.3 : 1. + tone.z);
  if (extra.w > .5) c = vec3(curveAt(c.r), curveAt(c.g), curveAt(c.b));
  if (bandsOn > 0) c = bandShift(clamp(c, 0., 1.));
  if (tone2.w > 0.) {
    vec2 q = (useFrame > .5 ? uv : at) - .5;
    c *= 1. - tone2.w * .95 * smoothstep(.28, .82, length(q) * 1.18);
  }
  if (grain.x > 0.) {
    c += grainAt(px * 480. / min(size.x, size.y), grain.y) * grain.x * .36;
  }

  if (maskType > 0) {
    float s = sin(maskMore.x), k = cos(maskMore.x);
    vec2 q = (at - maskBox.xy) * box;
    q = vec2(k * q.x + s * q.y, -s * q.x + k * q.y);
    vec2 half_ = max(vec2(1.), maskBox.zw * box * .5);
    float soft = max(1., maskMore.y * min(box.x, box.y) * .5);
    float d;
    if (maskType == 1) d = q.y;
    else if (maskType == 2) d = abs(q.y) - half_.y;
    else if (maskType == 3) d = (length(q / half_) - 1.) * min(half_.x, half_.y);
    else {
      float r = maskMore.z * min(half_.x, half_.y);
      vec2 e = abs(q) - half_ + r;
      d = length(max(e, 0.)) + min(max(e.x, e.y), 0.) - r;
    }
    float keep = 1. - smoothstep(-soft * .5, soft * .5, d);
    a *= maskMore.w > .5 ? 1. - keep : keep;
  }
  c = clamp(c, 0., 1.);
  color = vec4(c * a, a);
}`;

const FINAL = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 color;
uniform sampler2D image, soft, bloom;
uniform sampler3D lut;
uniform vec2 size;
uniform float time, frame, lutMix, lutSize, blurMix, glow;
uniform vec3 leak;      // cường độ, tốc độ, hạt giống
uniform vec3 grain;     // cường độ, cỡ hạt, hạt giống
uniform vec4 particles; // mật độ, cỡ hạt, tốc độ, hạt giống
uniform vec4 motion;    // phóng, lệch ngang, lệch dọc, xoay
uniform vec3 split;     // lệch màu, nhiễu, bước nhiễu
uniform float flash;
uniform vec2 ink;       // độ đậm, loang mép
uniform vec3 flare;     // cường độ, vị trí, tốc độ
uniform vec3 wind;      // độ xé gió, vệt gió, bước vệt gió
uniform vec2 cine;      // độ dày viền phim, tối quanh khung
uniform vec4 petals;    // mật độ, cỡ, tốc độ, hạt giống
uniform vec4 leaves;    // mật độ, cỡ, tốc độ, hạt giống
uniform vec4 trails;    // độ sáng, số vệt, tốc độ, hạt giống

float hash(vec2 v) {
  vec3 q = fract(vec3(v.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Hạt mịn nối mềm trên lưới gắn với khung hình chứ không theo điểm ảnh, nên Preview nhỏ và MP4 lớn ra cùng một hoa văn.
float grainAt(vec2 v, float step_) {
  vec2 i = floor(v), f = fract(v), s = vec2(step_ * 17.13, step_ * 9.71);
  f = f * f * (3. - 2. * f);
  return (mix(mix(hash(i + s), hash(i + s + vec2(1., 0.)), f.x), mix(hash(i + s + vec2(0., 1.)), hash(i + s + vec2(1.)), f.x), f.y) - .5) * 1.7;
}

float noise(vec2 v) {
  vec2 i = floor(v), f = fract(v);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
}
float cloud(vec2 v) { return noise(v) * .55 + noise(v * 2.1 + 7.) * .3 + noise(v * 4.3 + 19.) * .15; }

// Rung và phóng làm lộ mép hình nên lấy đối xứng gương thay vì viền đen.
vec2 mirror(vec2 v) { return 1. - abs(1. - mod(v, 2.)); }

vec3 pick(vec2 at) { return mix(texture(image, at).rgb, texture(soft, at).rgb, blurMix); }

void main() {
  float frameRatio = size.x / size.y;
  vec2 q0 = (uv - .5) * vec2(frameRatio, 1.);
  float turn = motion.w;
  q0 = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q0 / motion.x;
  vec2 at0 = q0 / vec2(frameRatio, 1.) + .5 - motion.yz;
  if (split.y > 0.) {
    float row = floor(uv.y * 26.);
    float roll = hash(vec2(row, split.z));
    if (roll < split.y * .7) at0.x += (hash(vec2(row, split.z + 9.)) - .5) * split.y * .3;
    vec2 cell = floor(uv * vec2(6., 14.));
    if (hash(cell + split.z * 3.7) < split.y * .1) at0 += (vec2(hash(cell + 1.7 + split.z), hash(cell + 5.3 + split.z)) - .5) * split.y * .24;
  }
  at0 = mirror(at0);
  float shift = split.x * .022 + split.y * .012;
  vec3 c = pick(at0);
  if (shift > 0.) {
    vec2 d = vec2(shift, shift * .25);
    c.r = pick(mirror(at0 + d)).r;
    c.b = pick(mirror(at0 - d)).b;
  }
  if (wind.x > 0.) {
    // Nhòe tỏa từ tâm như lao về phía trước.
    float total = 1.;
    for (int i = 1; i <= 12; i++) {
      float k = float(i) / 12., weight = 1. - k * .7;
      c += pick(mirror(at0 + (.5 - at0) * k * wind.x * .34)) * weight;
      total += weight;
    }
    c /= total;
  }
  c = 1. - (1. - c) * (1. - clamp(texture(bloom, at0).rgb * glow, 0., 1.));
  if (lutMix > 0.) {
    vec3 at = (clamp(c, 0., 1.) * (lutSize - 1.) + .5) / lutSize;
    c = mix(c, texture(lut, at).rgb, lutMix);
  }
  float ratio = size.x / size.y;
  if (leak.x > 0.) {
    float t = time * (.15 + leak.y * 1.2) + leak.z * 7.3;
    vec2 a = vec2(.5 + .7 * sin(t), .5 + .45 * cos(t * .7));
    vec2 b = vec2(.5 - .8 * cos(t * .6), .5 + .6 * sin(t * .9 + 2.));
    vec2 q = vec2(uv.x * ratio, uv.y);
    float la = exp(-3.2 * distance(q, vec2(a.x * ratio, a.y)));
    float lb = exp(-4. * distance(q, vec2(b.x * ratio, b.y)));
    vec3 light = vec3(1., .55, .18) * la + vec3(1., .25, .3) * lb;
    c = 1. - (1. - c) * (1. - clamp(light * leak.x, 0., 1.));
  }
  if (wind.x > 0. && wind.y > 0.) {
    vec2 q = (uv - .5) * vec2(frameRatio, 1.) / min(frameRatio, 1.);
    float ray = (atan(q.y, q.x) / 6.28318 + .5) * 220.;
    float id = floor(ray);
    float lit = smoothstep(.8, 1., hash(vec2(id, wind.z))) * (1. - abs(fract(ray) - .5) * 2.);
    float reach = smoothstep(.34, .95, length(q) + .3 * hash(vec2(id, wind.z + 31.)));
    c = 1. - (1. - c) * (1. - clamp(lit * reach * wind.y * min(1., wind.x * 2.2), 0., 1.));
  }
  if (trails.x > 0.) {
    // Vệt đèn xe phơi sáng chạy dọc mặt đường: đỏ một bên, trắng vàng một bên, tụ về chân trời.
    vec2 q = vec2((uv.x - .5) * frameRatio / min(frameRatio, 1.), uv.y - .56);
    float down = max(-q.y, 1e-4);
    float bend = .32 * exp(-down * 5.) * sin(time * .25 + trails.w);
    vec3 sum = vec3(0.);
    for (int i = 0; i < 14; i++) {
      if (float(i) >= 3. + trails.y * 11.) break;
      float n = float(i) + trails.w * 29.;
      float side = mod(float(i), 2.) < .5 ? 1. : -1.;
      float lane = side * (.35 + 1.5 * hash(vec2(n, 21.)));
      float wide = .003 + down * (.007 + .012 * hash(vec2(n, 22.)));
      float off = abs(q.x - bend - lane * down);
      float run = fract(log(down * 9. + .08) * .42 - side * time * (.12 + trails.z * .5) * (.7 + .6 * hash(vec2(n, 23.))) + hash(vec2(n, 24.)));
      float body = smoothstep(0., .12, run) * smoothstep(1., .45, run);
      float line = exp(-off * off / (wide * wide)) + .28 * exp(-off / (wide * 4.5));
      vec3 tint = side > 0. ? vec3(1., .13, .08) : mix(vec3(1., .9, .72), vec3(1., .66, .25), hash(vec2(n, 25.)));
      sum += tint * line * body;
    }
    sum *= smoothstep(.02, .2, -q.y) * trails.x * 1.5;
    c = 1. - (1. - c) * (1. - clamp(sum, 0., 1.));
  }
  if (petals.x > 0.) {
    vec2 q = vec2(uv.x * ratio, uv.y);
    for (int i = 0; i < 30; i++) {
      if (float(i) >= petals.x * 30.) break;
      float n = float(i) + petals.w * 37.;
      float r = (.011 + .014 * hash(vec2(n, 11.))) * (.5 + petals.y * 1.5) * min(1., .55 + ratio * .6);
      float fall = (.05 + .22 * petals.z) * (.6 + .8 * hash(vec2(n, 12.)));
      float drop_ = fract(hash(vec2(n, 13.)) + time * fall);
      vec2 at = vec2((hash(vec2(n, 14.)) * 1.2 - .1 + .07 * sin(time * 1.1 + n * 2.1) + drop_ * .16) * ratio, 1.12 - drop_ * 1.24);
      float spin = time * (.7 + hash(vec2(n, 15.))) + n * 1.9;
      vec2 v = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * (q - at) / r;
      v.x /= .3 + .7 * abs(cos(time * 1.6 + n));
      float body = length(vec2(v.x * (1.55 + .5 * v.y), v.y));
      vec3 tint = mix(vec3(1., .8, .84), vec3(.93, .42, .5), clamp(.5 - v.y * .5, 0., 1.) * .8 + .2 * hash(vec2(n, 16.)));
      c = mix(c, tint, (1. - smoothstep(.86, 1.02, body)) * .94);
    }
  }
  if (leaves.x > 0.) {
    vec2 q = vec2(uv.x * ratio, uv.y);
    for (int i = 0; i < 24; i++) {
      if (float(i) >= leaves.x * 24.) break;
      float n = float(i) + leaves.w * 43.;
      float near = hash(vec2(n, 31.));
      float r = (.016 + .024 * near) * (.5 + leaves.y * 1.4) * min(1., .55 + ratio * .6);
      float fall = (.04 + .16 * leaves.z) * (.55 + .8 * near);
      float drop_ = fract(hash(vec2(n, 32.)) + time * fall);
      vec2 at = vec2((hash(vec2(n, 33.)) * 1.2 - .1 + .1 * sin(time * .9 + n * 2.3) - drop_ * .12) * ratio, 1.12 - drop_ * 1.24);
      float spin = sin(time * 1.1 + n) * 1.3 + n * 1.7;
      vec2 v = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * (q - at) / r;
      v.x /= .35 + .65 * abs(cos(time * 1.3 + n * 1.3));
      // Phiến lá nhọn hai đầu, có gân giữa và cuống.
      float half_ = .5 * pow(max(0., 1. - v.y * v.y), .8) * (1. + .1 * sin(v.y * 16.));
      float blade = smoothstep(.07, -.03, abs(v.x) - half_) * step(abs(v.y), 1.);
      float stem = smoothstep(.07, .02, abs(v.x)) * step(-1.45, v.y) * step(v.y, -.8);
      vec3 tint = mix(vec3(.93, .62, .16), vec3(.72, .27, .09), hash(vec2(n, 34.)));
      tint *= .82 + .3 * smoothstep(-.5, .5, v.x) - .22 * smoothstep(.07, .0, abs(v.x));
      c = mix(c, tint, max(blade, stem) * .95);
    }
  }
  if (particles.x > 0.) {
    vec3 sum = vec3(0.);
    for (int i = 0; i < 40; i++) {
      if (float(i) >= particles.x * 40.) break;
      float n = float(i) + particles.w * 41.;
      float r = (.006 + .03 * hash(vec2(n, 3.))) * (.35 + particles.y * 1.6);
      float speed = (.02 + .16 * particles.z) * (.5 + hash(vec2(n, 5.)));
      vec2 at = vec2(hash(vec2(n, 1.)) + .04 * sin(time * .8 + n), fract(hash(vec2(n, 2.)) + time * speed) * 1.2 - .1);
      float d = distance(vec2(uv.x * ratio, uv.y), vec2(at.x * ratio, at.y));
      float shine = .55 + .45 * sin(time * 2. + n * 1.7);
      sum += vec3(1., .82, .45) * smoothstep(r, r * .3, d) * shine * .6;
    }
    c = 1. - (1. - c) * (1. - clamp(sum, 0., 1.));
  }
  if (ink.x > 0.) {
    vec2 d = 1.6 * min(size.x, size.y) / 1080. / size;
    vec3 lum = vec3(.2126, .7152, .0722);
    float gx = dot(texture(image, mirror(at0 + vec2(d.x, 0.))).rgb - texture(image, mirror(at0 - vec2(d.x, 0.))).rgb, lum);
    float gy = dot(texture(image, mirror(at0 + vec2(0., d.y))).rgb - texture(image, mirror(at0 - vec2(0., d.y))).rgb, lum);
    float line = smoothstep(.05, .34, length(vec2(gx, gy)));
    vec2 paperAt = vec2(uv.x * frameRatio, uv.y);
    float fibre = cloud(paperAt * 34.);
    float wash = dot(c, lum);
    wash = clamp((wash - .5) * 1.25 + .56 + (cloud(paperAt * 6. + 3.) - .5) * .2, 0., 1.);
    // Mép giữa các mảng mực chuyển mềm, để sai lệch nhỏ khi giải mã không làm mảng mực đổi hình.
    float tone = wash * 5. + .5;
    wash = mix(wash, (floor(tone) - .5 + smoothstep(.3, .7, fract(tone))) / 5., .45);
    vec3 paper = vec3(.95, .925, .865) * (.95 + .08 * fibre);
    vec3 painted = mix(vec3(.09, .1, .12), paper, wash);
    painted = mix(painted, painted * (.55 + c * .9), .35);
    painted *= 1. - line * .75;
    c = mix(c, painted, ink.x);
    // Mép tranh loang như mực thấm giấy, đậm nhạt theo vân nhiễu.
    float rim = max(abs(uv.x - .5), abs(uv.y - .5)) * 2.;
    float bleed = smoothstep(1.02 - ink.y * .55, 1.16, rim + (cloud(paperAt * 5. + time * .02) - .5) * .6 * ink.y);
    c = mix(c, vec3(.05, .055, .07), bleed * step(.001, ink.y) * .92);
  }
  if (flare.x > 0.) {
    vec2 q = vec2(uv.x * frameRatio, uv.y);
    vec2 sun = vec2((.08 + .84 * fract(flare.y + time * flare.z * .05)) * frameRatio, .76 + .06 * sin(time * .4));
    vec2 centre = vec2(.5 * frameRatio, .5);
    float d = distance(q, sun);
    vec3 light = vec3(1., .86, .62) * exp(-d * 7.) * 1.3 + vec3(.45, .62, 1.) * exp(-abs(q.y - sun.y) * 90.) * exp(-abs(q.x - sun.x) * 1.7) * .9;
    for (int i = 1; i <= 5; i++) {
      float along = float(i) * .42;
      vec2 ghost = mix(sun, centre, along);
      float r = .025 + .028 * hash(vec2(float(i), 4.));
      vec3 tint = .5 + .5 * cos(6.28 * (float(i) * .21 + vec3(0., .33, .67)));
      light += tint * smoothstep(r, r * .55, distance(q, ghost)) * .16;
    }
    c = 1. - (1. - c) * (1. - clamp(light * flare.x, 0., 1.));
  }
  c = mix(c, vec3(1.), clamp(flash, 0., 1.) * .9);
  if (grain.x > 0.) {
    float n = grainAt(uv * size / min(size.x, size.y) * 480. / (1. + grain.y * 2.5) + grain.z * 53., frame);
    float l = dot(c, vec3(.2126, .7152, .0722));
    c += n * grain.x * .42 * (1. - .55 * l);
  }
  if (cine.x > 0.) {
    vec2 q = uv - .5;
    c *= 1. - cine.y * .75 * smoothstep(.3, .8, length(q) * 1.12);
    c *= step(abs(q.y), .5 - cine.x * (frameRatio > 1. ? .2 : .16));
  }
  color = vec4(clamp(c, 0., 1.), 1.);
}`;

// Khi đang phát Preview, máy nhận diện càng chậm thì càng nhiều khung liền nhau dùng chung một mặt nạ, tối đa ba khung thêm.
// Lúc dừng hình và khi xuất luôn tính từng khung.
const MASK_BUDGET_MS = 16;
const MAX_REUSE = 3;

export class Effects {
  constructor(onRestore) {
    // Gói hiệu ứng đã nạp: shader theo tên hiệu ứng, và bộ tách người nếu gói có kèm.
    this.passes = new Map();
    this.person = null;
    this.masks = new Map();
    // Bộ tìm khuôn mặt, chỉ nạp khi dự án dựng bằng template có giữ mặt.
    this.face = null;
    this.seen = null;
    this.hurry = false;
    this.canvas = globalThis.document ? document.createElement('canvas') : new OffscreenCanvas(2, 2);
    this.luts = new Map();
    this.ready = false;
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    this.supported = Boolean(gl);
    if (!gl) return;
    this.gl = gl;
    this.setup();
    // Android có thể thu hồi GPU khi app chạy nền; dựng lại khi được trả về.
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.setup(); onRestore(); });
  }

  dispose() {
    this.ready = false;
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  setup() {
    const { gl } = this;
    this.blur = this.program(BLUR);
    this.final = this.program(FINAL);
    this.treating = this.program(TREAT);
    // Dịch ở lần dùng đầu, dự án không dùng template thì không tốn thời gian.
    this.reeling = null;
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.source = this.texture();
    this.targets = [this.target(), this.target(), this.target()];
    this.size = '';
    this.wideSize = '';
    this.wide = [this.target(), this.target()];
    this.maskTexture = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const pass of this.passes.values()) pass.program = null;
    this.neutral = this.upload3d({ size: 2, data: Float32Array.from({ length: 32 }, () => 0) });
    for (const lut of this.luts.values()) lut.texture = this.upload3d(lut);
    this.ready = true;
  }

  program(fragment) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`Shader lỗi: ${logs || gl.getProgramInfoLog(program)}`);
    }
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, u: uniforms };
  }

  texture() {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    return texture;
  }

  target() {
    return { texture: this.texture(), frame: this.gl.createFramebuffer() };
  }

  upload3d({ size, data }) {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, size, size, size, 0, gl.RGBA, gl.FLOAT, data);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_3D, key, value);
    return texture;
  }

  addLut(id, { size, data }) {
    this.luts.set(id, { size, data, texture: this.ready ? this.upload3d({ size, data }) : null });
  }

  // `pack`: { version, soft, shaders, wasm, model } đã tải về máy.
  async addPack({ version, soft, shaders, wasm, model }) {
    if (wasm && !this.person) this.person = await Person.load(wasm, model);
    for (const [type, code] of Object.entries(shaders)) {
      this.passes.set(type, { version, code, soft: soft[type] ?? null, person: /\bbody\(/.test(code), program: null });
    }
  }

  dropPack(types) {
    for (const type of types) {
      const pass = this.passes.get(type);
      if (pass?.program) this.gl.deleteProgram(pass.program.program);
      this.passes.delete(type);
    }
  }

  async addFace({ wasm, model }) { this.face ??= await Face.load(wasm, model); }

  // Lúc đang phát trên máy chậm thì vài khung liền nhau dùng chung kết quả; dừng hình và khi xuất luôn tính lại.
  findFaces(image) {
    const old = this.seen;
    if (this.hurry && old && old.reused < Math.min(MAX_REUSE, Math.floor(this.face.costMs / 6))) {
      old.reused += 1;
      return old.faces;
    }
    this.seen = { faces: this.face.find(image), reused: 0 };
    return this.seen.faces;
  }

  // Một lượt vẽ cho mọi màu và hiệu ứng theo thời gian của template. `values` do template-render.js tính.
  reel(image, values, faces) {
    const { gl } = this;
    this.reeling ??= this.program(REEL);
    this.upload(image, false);
    const [soft] = this.targets;
    if (values.radius > 0.0005) this.soften(soft, values.radius, 0);
    const { program, u } = this.reeling;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, image.width, image.height);
    gl.useProgram(program);
    this.bind(0, this.source);
    this.bind(1, soft.texture);
    gl.uniform1i(u.image, 0);
    gl.uniform1i(u.soft, 1);
    gl.uniform2f(u.size, image.width, image.height);
    for (const [name, value] of Object.entries(values)) {
      if (name === 'radius') continue;
      if (Array.isArray(value)) gl[`uniform${value.length}f`](u[name], ...value);
      else gl.uniform1f(u[name], value);
    }
    gl.uniform1i(u.faceCount, faces.length);
    // Ảnh nạp vào WebGL lật dọc nên trục tung đảo lại.
    if (faces.length) gl.uniform4fv(u['faces[0]'], Array.from({ length: MAX_FACES }, (_, i) => faces[i]).flatMap((f) => (f ? [f.x, 1 - f.y, f.rx, f.ry] : [0, 0, 1, 1])));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }

  widen(w, h) {
    if (this.wideSize === `${w}x${h}`) return;
    this.wideSize = `${w}x${h}`;
    const { gl } = this;
    for (const { texture, frame } of this.wide) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    }
  }

  // Mặt nạ người dạng canvas có kênh alpha, dùng cho các preset vẽ bằng Canvas2D. Chưa có mô hình thì trả về null.
  personMask(image, key) {
    if (!this.person) return null;
    const data = this.maskOf(image, key);
    this.stencil ??= new OffscreenCanvas(SIDE, SIDE);
    const pen = this.stencil.getContext('2d');
    const pixels = pen.createImageData(SIDE, SIDE);
    for (let i = 0; i < data.length; i += 1) {
      const v = Math.min(1, Math.max(0, (data[i] / 255 - 0.3) / 0.4));
      pixels.data[i * 4 + 3] = v * v * (3 - 2 * v) * 255;
    }
    pen.putImageData(pixels, 0, 0);
    return this.stencil;
  }

  maskOf(image, key) {
    const old = this.masks.get(key);
    const reuse = this.hurry && old && old.reused < Math.min(MAX_REUSE, Math.floor(this.person.costMs / MASK_BUDGET_MS));
    const data = reuse ? old.data : this.person.find(image);
    this.masks.set(key, { data, reused: reuse ? old.reused + 1 : 0 });
    if (this.masks.size > 4) this.masks.delete(this.masks.keys().next().value);
    return data;
  }

  findPerson(image, key) {
    const data = this.maskOf(image, key);
    const { gl } = this;
    this.bind(2, this.maskTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SIDE, SIDE, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  // Dịch shader ở lần dùng đầu. Bản xuất không gắn `onFault` nên lỗi dừng hẳn việc xuất thay vì ra video thiếu hiệu ứng.
  prepare(type) {
    const pass = this.passes.get(type);
    if (!pass || pass.broken) return false;
    try {
      pass.program ??= this.program(PASS_PRELUDE + pass.code + PASS_MAIN);
    } catch (error) {
      if (!this.onFault) throw error;
      pass.broken = true;
      this.onFault(type, error);
      return false;
    }
    return true;
  }

  // Chạy lần lượt từng hiệu ứng của gói tải thêm. Trả về texture chứa hình sau cùng.
  runPasses(image, passes, { time, frame, key }) {
    const { gl } = this;
    const [w, h] = [image.width, image.height];
    this.widen(w, h);
    if (passes.some(([pass]) => pass.person)) this.findPerson(image, key);
    let input = this.source;
    passes.forEach(([pass, params], i) => {
      const [soft] = this.targets;
      const values = Object.entries(params).filter(([name]) => name !== 'seed').map(([, value]) => value);
      if (pass.soft) this.soften(soft, pass.soft[0] + pass.soft[1] * values[0], 0, input);
      const { program, u } = pass.program;
      const to = this.wide[i % 2];
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
      gl.viewport(0, 0, w, h);
      gl.useProgram(program);
      this.bind(0, input);
      this.bind(1, soft.texture);
      this.bind(2, this.maskTexture);
      gl.uniform1i(u.image, 0);
      gl.uniform1i(u.soft, 1);
      gl.uniform1i(u.person, 2);
      gl.uniform2f(u.size, w, h);
      gl.uniform1f(u.time, time + 300);
      gl.uniform1f(u.frame, (frame + 9000) % 997);
      gl.uniform1f(u.seed, params.seed);
      gl.uniform3f(u.v, values[0] ?? 0, values[1] ?? 0, values[2] ?? 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      input = to.texture;
    });
    return input;
  }

  resize(w, h) {
    if (this.size === `${w}x${h}`) return;
    this.size = `${w}x${h}`;
    Object.assign(this.canvas, { width: w, height: h });
    // Nhòe ở kích thước một phần tư: nhanh hơn nhiều mà mắt không phân biệt được.
    this.smallW = Math.max(1, w >> 2);
    this.smallH = Math.max(1, h >> 2);
    const { gl } = this;
    for (const { texture, frame } of this.targets) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.smallW, this.smallH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    }
  }

  bind(unit, texture, kind = this.gl.TEXTURE_2D) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(kind, texture);
  }

  // Nhòe ngang rồi dọc. `radius` tính theo phần của cạnh ngắn để preview và bản xuất giống nhau.
  soften(output, radius, threshold, from = this.source) {
    const { gl } = this;
    const { program, u } = this.blur;
    const [, , scratch] = this.targets;
    const step = (radius * Math.min(this.smallW, this.smallH)) / 8;
    gl.useProgram(program);
    gl.viewport(0, 0, this.smallW, this.smallH);
    gl.uniform1i(u.image, 0);
    for (const [input, to, dx, dy, cut] of [
      [from, scratch, step / this.smallW, 0, threshold],
      [scratch.texture, output, 0, step / this.smallH, 0],
    ]) {
      this.bind(0, input);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
      gl.uniform2f(u.delta, dx, dy);
      gl.uniform1f(u.threshold, cut);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  upload(image, premultiply) {
    const { gl } = this;
    this.resize(image.width, image.height);
    this.bind(0, this.source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  // `place`: { matrix, width, height } mô tả chỗ của hình trong khung; matrix đổi điểm ảnh sang tọa độ 0..1 của hình.
  // `place.portrait` là trọn hình để tìm người; thiếu nó thì không tách người.
  treat(image, { color, chroma, person, mask, grade, quality }, place, frame, wholeFrame) {
    const { gl } = this;
    this.upload(image, true);
    if (place.portrait) this.findPerson(place.portrait, `cut:${place.key}`);
    this.bind(0, this.source);
    this.bind(2, this.maskTexture);
    const { program, u } = this.treating;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, image.width, image.height);
    gl.useProgram(program);
    gl.uniform1i(u.image, 0);
    gl.uniform1i(u.person, 2);
    gl.uniform3f(u.cutout, place.portrait ? 1 : 0, person?.edge ?? 0, person?.feather ?? 0);
    gl.uniform2f(u.size, image.width, image.height);
    gl.uniformMatrix3fv(u.toLocal, false, place.matrix);
    gl.uniform2f(u.box, place.width, place.height);
    gl.uniform4f(u.tone, color.brightness, color.contrast, color.saturation, color.temp);
    gl.uniform4f(u.tone2, color.highlights, color.shadows, color.sharpen, color.vignette);
    gl.uniform2f(u.grain, color.grain, (frame + 9000) % 997);
    gl.uniform1f(u.useFrame, wholeFrame ? 1 : 0);
    gl.uniform4f(u.extra, grade?.tint ?? 0, quality?.denoise ?? 0, place.gain ?? 1, grade?.curve ? 1 : 0);
    if (grade?.curve) gl.uniform1fv(u['curve[0]'], curveTable(grade.curve));
    gl.uniform1i(u.bandsOn, grade?.hsl ? 1 : 0);
    if (grade?.hsl) gl.uniform3fv(u['bands[0]'], HSL_BANDS.flatMap(([id]) => grade.hsl[id] ?? [0, 0, 0]));
    const key = chroma ? [1, 3, 5].map((i) => parseInt(chroma.color.slice(i, i + 2), 16) / 255) : [0, 0, 0];
    gl.uniform3f(u.key, ...key);
    gl.uniform4f(u.keying, chroma ? 1 : 0, chroma?.similarity ?? 0, chroma?.feather ?? 0, chroma?.spill ?? 0);
    gl.uniform1i(u.maskType, ['none', 'linear', 'mirror', 'circle', 'rect'].indexOf(mask.type));
    gl.uniform4f(u.maskBox, mask.x, mask.y, mask.width, mask.height);
    gl.uniform4f(u.maskMore, (mask.rotation * Math.PI) / 180, mask.feather, mask.roundness, mask.invert ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }

  render(image, { effects, lut, time, frame, key }) {
    const { gl } = this;
    this.upload(image, false);
    const passes = Object.entries(effects).filter(([type]) => this.prepare(type)).map(([type, params]) => [this.passes.get(type), params]);
    const input = passes.length ? this.runPasses(image, passes, { time, frame, key }) : this.source;

    const { glow, blur, lightLeak, filmGrain, particles, beatBounce, shake, flash, rgbSplit, glitch, inkWash, flare, windRush, cineFrame, petals, leaves, lightTrails } = effects;
    const [soft, bloom] = this.targets;
    if (blur) this.soften(soft, blur.intensity * 0.09, 0, input);
    if (glow) this.soften(bloom, 0.02 + glow.radius * 0.1, 0.45, input);

    const { program, u } = this.final;
    const table = lut && this.luts.get(lut.id);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, image.width, image.height);
    gl.useProgram(program);
    this.bind(0, input);
    this.bind(1, soft.texture);
    this.bind(2, bloom.texture);
    this.bind(3, table ? table.texture : this.neutral, gl.TEXTURE_3D);
    gl.uniform1i(u.image, 0);
    gl.uniform1i(u.soft, 1);
    gl.uniform1i(u.bloom, 2);
    gl.uniform1i(u.lut, 3);
    gl.uniform2f(u.size, image.width, image.height);
    gl.uniform1f(u.time, time + 300);
    gl.uniform1f(u.frame, (frame + 9000) % 997);
    gl.uniform1f(u.lutMix, table ? lut.intensity : 0);
    gl.uniform1f(u.lutSize, table ? table.size : 2);
    gl.uniform1f(u.blurMix, blur ? Math.min(1, blur.intensity * 12) : 0);
    gl.uniform1f(u.glow, glow ? glow.intensity * 1.5 : 0);
    gl.uniform3f(u.leak, lightLeak?.intensity ?? 0, lightLeak?.speed ?? 0, lightLeak?.seed ?? 0);
    gl.uniform3f(u.grain, filmGrain?.intensity ?? 0, filmGrain?.size ?? 0, filmGrain?.seed ?? 0);
    gl.uniform4f(u.particles, particles?.intensity ?? 0, particles?.size ?? 0, particles?.speed ?? 0, particles?.seed ?? 0);
    const wobble = (speed, seed) => Math.sin(time * speed + seed) * 0.6 + Math.sin(time * speed * 2.3 + seed * 1.7) * 0.4;
    const amount = shake?.intensity ?? 0;
    const pace = 14 + (shake?.speed ?? 0) * 40;
    gl.uniform4f(u.motion, 1 + (beatBounce?.intensity ?? 0) * 0.3 + (windRush?.intensity ?? 0) * 0.14 + amount * 0.06,
      wobble(pace, 1.3) * amount * 0.035, wobble(pace * 1.13, 4.1) * amount * 0.035, wobble(pace * 0.7, 2.2) * amount * 0.03);
    gl.uniform3f(u.split, rgbSplit?.intensity ?? 0, glitch?.intensity ?? 0,
      glitch ? Math.floor((time + 300) * (6 + glitch.speed * 18) + 1e-3) % 997 : 0);
    gl.uniform1f(u.flash, flash?.intensity ?? 0);
    gl.uniform2f(u.ink, inkWash?.intensity ?? 0, inkWash?.bleed ?? 0);
    gl.uniform3f(u.wind, windRush?.intensity ?? 0, windRush?.lines ?? 0, Math.floor((time + 300) * 15 + 1e-3) % 997);
    gl.uniform2f(u.cine, cineFrame?.intensity ?? 0, cineFrame?.shade ?? 0);
    gl.uniform4f(u.petals, petals?.intensity ?? 0, petals?.size ?? 0, petals?.speed ?? 0, petals?.seed ?? 0);
    gl.uniform4f(u.leaves, leaves?.intensity ?? 0, leaves?.size ?? 0, leaves?.speed ?? 0, leaves?.seed ?? 0);
    gl.uniform4f(u.trails, lightTrails?.intensity ?? 0, lightTrails?.density ?? 0, lightTrails?.speed ?? 0, lightTrails?.seed ?? 0);
    gl.uniform3f(u.flare, flare?.intensity ?? 0, flare?.position ?? 0, flare?.speed ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}

// Phần đầu chung cho shader của mọi gói hiệu ứng tải thêm. Mỗi gói chỉ chứa hàm `vec3 effect()`.
export const PASS_PRELUDE = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D image, soft, person;
uniform vec2 size;
uniform float time, frame, seed;
uniform vec3 v;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
}
float cloud(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 19.) * .15; }
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
vec3 screen_(vec3 a, vec3 b) { return 1. - (1. - a) * (1. - b); }
vec2 turn(vec2 p, float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)) * p; }
// Mặt phẳng lấy cạnh ngắn làm đơn vị, gốc ở giữa khung: hình tròn luôn tròn ở mọi tỉ lệ khung.
vec2 plane(vec2 at) { return (at - .5) * size / min(size.x, size.y); }
vec2 fromPlane(vec2 p) { return p * min(size.x, size.y) / size + .5; }
vec3 img(vec2 at) { return texture(image, 1. - abs(1. - mod(at, 2.))).rgb; }
float body(vec2 at) { return smoothstep(.25, .75, texture(person, at).r); }
float skin(vec3 c) {
  float y = dot(c, vec3(.299, .587, .114));
  float cb = (c.b - y) * .564, cr = (c.r - y) * .713;
  return smoothstep(.005, .04, cr) * smoothstep(.24, .17, cr) * smoothstep(.02, -.02, cb) * smoothstep(-.26, -.19, cb) * smoothstep(.06, .16, y);
}
`;

export const PASS_MAIN = `
void main() { color = vec4(clamp(effect(), 0., 1.), 1.); }`;

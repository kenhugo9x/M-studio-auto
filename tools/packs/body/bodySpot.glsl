vec3 effect() {
  vec3 c = img(uv);
  float m = body(uv), ratio = size.x / size.y;
  vec2 d = vec2((uv.x - .5) * ratio, 1.15 - uv.y);
  float cone = smoothstep(.34, .18, abs(d.x) / max(d.y, .05)) * exp(-d.y * .5);
  vec3 back = c * (1. - v.x * .9) + vec3(1., .9, .7) * cone * v.x * v.y * .42;
  vec3 front = c * (1. + .12 * v.x);
  return mix(back, front, m);
}

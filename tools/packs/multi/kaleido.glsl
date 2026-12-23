vec3 effect() {
  vec2 p = plane(uv);
  float spin = time * v.y * .8, part = 6.28318 / 8.;
  float a = atan(p.y, p.x) + spin, d = length(p);
  a = abs(mod(a, part) - part * .5);
  vec2 q = vec2(cos(a), sin(a)) * d * .95 - vec2(.12, .06);
  return mix(img(uv), img(fromPlane(turn(q, -spin * .5))) * (1.05 - .25 * smoothstep(.3, 1., d)), v.x);
}

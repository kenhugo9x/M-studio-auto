vec3 effect() {
  vec2 p = plane(uv);
  float t = time * (1. + v.y * 7.), n = 7. + v.z * 26.;
  vec2 off = vec2(sin(p.y * n + t) + .5 * sin(p.y * n * 1.7 - t * .8), cos(p.x * n * .8 + t * .9) + .5 * cos(p.x * n * 1.9 - t * .6));
  vec2 q = p + off * v.x * .034;
  vec3 c = img(fromPlane(q));
  float lit = (off.x + off.y) * .25;
  return c * (1. + lit * v.x * .28);
}

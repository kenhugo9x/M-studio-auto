vec3 effect() {
  float snow = 0.;
  vec2 p = plane(uv);
  for (int i = 0; i < 6; i++) {
    float n = float(i), scale = 2.6 + n * 1.9;
    vec2 q = p * scale;
    q.y += time * (.35 + v.z * 2.4) * (1. + n * .28);
    q.x += sin(time * .45 + n * 1.7 + q.y * .35) * .35 + n * 5.3;
    vec2 cell = floor(q), f = fract(q) - .5;
    float roll = hash(cell + n * 17. + seed);
    if (roll > .12 + v.x * .85) continue;
    vec2 at = (vec2(hash(cell + 3.1 + n), hash(cell + 7.7 + n)) - .5) * .55;
    float r = (.045 + .085 * hash(cell + 11.3)) * (.55 + v.y * 1.2);
    snow += smoothstep(r, r * (i < 2 ? .1 : .45), length(f - at)) * (i < 2 ? .7 : .95);
  }
  vec3 c = img(uv);
  c = mix(c, c * vec3(.94, .98, 1.05) + vec3(.02, .03, .05), min(1., v.x));
  return screen_(c, vec3(.96, .98, 1.) * min(1., snow));
}

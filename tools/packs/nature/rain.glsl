vec3 effect() {
  float rain = 0.;
  vec2 p = plane(uv);
  p.x += p.y * .16;
  for (int i = 0; i < 4; i++) {
    float n = float(i), scale = 1. + n * .55;
    vec2 q = p * vec2(17., 1.9) * scale;
    float lane = floor(q.x);
    q.y += time * (3. + v.y * 7.) * (.8 + .5 * hash(vec2(lane, n + seed)));
    q.y += hash(vec2(lane, n + 4.)) * 9.;
    vec2 cell = vec2(lane, floor(q.y));
    if (hash(cell + n * 19.) > v.x * .8) continue;
    vec2 f = fract(q);
    float w = smoothstep(.16, .02, abs(f.x - .2 - .6 * hash(cell + 5.)));
    rain += w * smoothstep(0., .1, f.y) * smoothstep(.75, .1, f.y) * (.62 - n * .09);
  }
  vec3 c = img(uv);
  float on = min(1., v.x * 1.6);
  c = mix(c, (mix(vec3(luma(c)), c, .68)) * vec3(.72, .8, .9), on * .75);
  float haze = cloud(vec2(p.x * 2., p.y * 2. + time * .3)) * smoothstep(.1, -.9, p.y);
  return screen_(c, vec3(.78, .88, 1.) * min(1., rain) + haze * .16 * on);
}

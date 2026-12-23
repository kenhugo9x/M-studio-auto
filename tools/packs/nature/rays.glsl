vec3 effect() {
  float ratio = size.x / size.y;
  vec2 from = vec2((v.y * 1.6 - .3) * ratio, 1.12);
  vec2 d = vec2(uv.x * ratio, uv.y) - from;
  float a = atan(d.x, -d.y), t = time * .12;
  float beams = noise(vec2(a * 9. + t, seed)) * .6 + noise(vec2(a * 21. - t * 1.6, seed + 4.)) * .4;
  beams = smoothstep(.36, .8, beams);
  float fall = exp(-length(d) * 1.05) * 1.7;
  float dust = .8 + .35 * cloud(vec2(uv.x * ratio * 5. + t, uv.y * 5. - t));
  vec3 c = img(uv);
  c *= 1. - .22 * v.x;
  return screen_(c, clamp(vec3(1., .86, .58) * (beams * .95 + .18) * fall * dust * v.x * 1.25, 0., 1.));
}

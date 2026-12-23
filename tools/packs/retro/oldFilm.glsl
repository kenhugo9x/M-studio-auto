vec3 effect() {
  float slow = floor((time + .001) * 12.);
  vec2 at = uv + vec2(hash(vec2(slow, 1.)) - .5, hash(vec2(slow, 2.)) - .5) * vec2(.004, .012) * v.x;
  float g = luma(img(at));
  g = clamp((g - .5) * 1.18 + .52, 0., 1.);
  vec3 c = mix(vec3(g), vec3(1.05, .9, .68) * g + vec3(.05, .025, 0.), .8);
  c *= .9 + .2 * hash(vec2(slow, 5.));
  vec2 q = vec2(uv.x * size.x / size.y, uv.y);
  for (int i = 0; i < 4; i++) {
    float n = float(i) * 13. + floor(slow / 5.);
    if (hash(vec2(n, 21.)) > .25 + v.y * .7) continue;
    float x = hash(vec2(n, 22.)) + (hash(vec2(slow, n)) - .5) * .004;
    float line = smoothstep(.0022, 0., abs(uv.x - x)) * (.4 + .6 * noise(vec2(uv.y * 9., n + slow)));
    c = mix(c, vec3(i % 2 == 0 ? .95 : .08), line * .7);
  }
  for (int i = 0; i < 9; i++) {
    float n = float(i) * 7. + slow * 3.;
    if (hash(vec2(n, 31.)) > v.y) continue;
    vec2 o = q - vec2(hash(vec2(n, 32.)) * size.x / size.y, hash(vec2(n, 33.)));
    float r = .002 + .007 * hash(vec2(n, 34.));
    c = mix(c, vec3(hash(vec2(n, 35.)) > .5 ? .93 : .06), smoothstep(r, r * .5, length(o * vec2(1., .5 + hash(vec2(n, 36.)))) - .3 * r * noise(o * 900.)) * .85);
  }
  c *= 1. - .85 * smoothstep(.3, .78, length(uv - .5));
  return mix(img(uv), c, min(1., v.x * 1.4));
}

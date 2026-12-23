vec3 effect() {
  if (v.x < .01) return img(uv);
  float n = mix(120., 13., pow(v.x, .55));
  vec2 q = plane(uv) * n, cell = floor(q);
  vec3 c = vec3(0.);
  for (int i = 0; i < 9; i++) c += img(fromPlane((cell + vec2(float(i % 3) + .5, float(i / 3) + .5) / 3.) / n));
  c /= 9.;
  vec2 f = fract(q);
  float edge = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y));
  c = floor(c * 14. + .5) / 14.;
  return c * (1. - v.y * .45 * smoothstep(.1, .04, edge)) + v.y * .1 * smoothstep(.72, .95, f.y);
}

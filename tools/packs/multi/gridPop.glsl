vec3 effect() {
  float n = floor(2. + v.y * 2.99);
  vec2 q = uv * n, cell = floor(q);
  vec3 c = img(fract(q));
  float k = mod(cell.x + cell.y * (n > 2.5 ? 2. : 1.) + (n < 2.5 ? cell.y : 0.), 4.);
  vec3 tint = k < .5 ? vec3(1., .35, .45) : k < 1.5 ? vec3(.25, .85, .9) : k < 2.5 ? vec3(1., .8, .2) : vec3(.62, .42, 1.);
  float y = luma(c);
  vec3 pop = y < .5 ? tint * y * 1.5 : mix(tint * .75, vec3(1.), y * 2. - 1.);
  c = mix(c, pop, v.x);
  vec2 f = abs(fract(q) - .5) * vec2(size.x / size.y, 1.) / min(size.x / size.y, 1.);
  float edge = .5 * max(1., size.x / size.y) - f.x, edgeY = .5 * max(1., size.y / size.x) - f.y;
  return c * smoothstep(.004 * n, .007 * n, min(edge, edgeY));
}

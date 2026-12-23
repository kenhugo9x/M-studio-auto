vec3 effect() {
  vec3 c = img(uv);
  vec2 d = 1.3 / 1080. * min(size.x, size.y) / size;
  float gx = luma(img(uv + vec2(d.x, 0.))) - luma(img(uv - vec2(d.x, 0.)));
  float gy = luma(img(uv + vec2(0., d.y))) - luma(img(uv - vec2(0., d.y)));
  float g = luma(c), wide = luma(texture(soft, uv).rgb);
  float line = clamp((g + .04) / (wide + .04), 0., 1.);
  line = smoothstep(.42, .98, line) * (1. - smoothstep(.05, .3, length(vec2(gx, gy))) * .75);
  vec2 p = plane(uv) * 95.;
  float a = .5 + .5 * sin((p.x + p.y) * 3.1 + noise(p * .35) * 5.);
  float b = .5 + .5 * sin((p.x - p.y) * 3.1 + noise(p * .35 + 9.) * 5.);
  float shade = 1. - smoothstep(.55, .12, wide) * .55 * a - smoothstep(.32, .04, wide) * .5 * b;
  vec3 paper = vec3(.965, .95, .92) * (.96 + .05 * noise(p * 6.));
  vec3 drawn = paper * (line * shade * .88 + .12);
  drawn = mix(drawn, drawn * (.35 + c * 1.1), v.y);
  return mix(c, drawn, v.x);
}

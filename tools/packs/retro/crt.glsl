vec3 effect() {
  vec2 p = uv * 2. - 1.;
  vec2 q = p * (1. + v.x * .16 * p.yx * p.yx);
  vec2 at = q * .5 + .5;
  float inside = smoothstep(1.005, .985, abs(q.x)) * smoothstep(1.005, .99, abs(q.y));
  vec2 d = vec2(.0035 * v.x, 0.);
  vec3 c = vec3(img(at + d).r, img(at).g, img(at - d).b);
  float lines = min(size.x, size.y) < size.y ? 210. : 130.;
  float scan = .5 + .5 * cos(at.y * lines * 6.28318);
  c *= 1. - v.y * .5 * scan * (1.2 - luma(c));
  float stripe = fract(at.x * lines * .62);
  vec3 phosphor = vec3(smoothstep(.5, .1, abs(stripe - .17)), smoothstep(.5, .1, abs(stripe - .5)), smoothstep(.5, .1, abs(stripe - .83)));
  c *= mix(vec3(1.), .62 + .75 * phosphor, v.y * .8);
  c *= 1.12 + .05 * sin(at.y * 5. - time * 5.);
  c *= 1. - .6 * v.x * smoothstep(.55, 1.35, length(p));
  return mix(img(uv), c * inside, min(1., v.x * 3.));
}

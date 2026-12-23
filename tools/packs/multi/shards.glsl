vec3 effect() {
  vec2 p = plane(uv) * mix(2.6, 7., v.y);
  vec2 base = floor(p), best = vec2(0.);
  float near_ = 9., next_ = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 cell = base + vec2(float(x), float(y));
    vec2 dot_ = cell + vec2(hash(cell + seed), hash(cell + 41.3 + seed)) * .9 + .05;
    float d = distance(p, dot_);
    if (d < near_) { next_ = near_; near_ = d; best = cell; } else next_ = min(next_, d);
  }
  vec2 kick = vec2(hash(best + 3.7), hash(best + 8.1)) - .5;
  vec2 at = (uv - .5) * (1. - kick.x * v.x * .5) + .5 + kick * v.x * .24;
  float shift = v.x * .008;
  vec3 c = vec3(img(at + shift).r, img(at).g, img(at - shift).b);
  c *= 1. + (hash(best + 5.5) - .5) * v.x * .7;
  float crack = smoothstep(.07, .0, next_ - near_) * min(1., v.x * 2.5);
  return c + crack * .55;
}

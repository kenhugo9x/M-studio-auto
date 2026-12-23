vec3 effect() {
  vec3 light = vec3(0.);
  float ratio = size.x / size.y, unit = min(ratio, 1.);
  vec2 q = vec2(uv.x * ratio, uv.y);
  for (int i = 0; i < 30; i++) {
    if (float(i) >= 5. + v.x * 25.) break;
    float n = float(i) + seed * 29.;
    float clock_ = time * (.35 + v.z * 1.6) + hash(vec2(n, 1.)) * 9.;
    float turn_ = floor(clock_), k = fract(clock_);
    float shine = sin(k * 3.14159);
    shine *= shine;
    vec2 d = q - vec2(hash(vec2(n, turn_ + 2.)) * ratio, hash(vec2(n, turn_ + 5.)));
    float r = (.03 + .07 * hash(vec2(n, turn_ + 8.))) * unit * (.5 + v.y * 1.2);
    d = abs(d) / r;
    float cross_ = exp(-d.x * 3.2) * exp(-d.y * 34.) + exp(-d.y * 3.2) * exp(-d.x * 34.);
    float core = exp(-length(d) * 9.);
    light += mix(vec3(1., .93, .72), vec3(.8, .9, 1.), hash(vec2(n, 9.))) * (cross_ * 1.2 + core * 1.4) * shine;
  }
  return screen_(img(uv), clamp(light, 0., 1.));
}

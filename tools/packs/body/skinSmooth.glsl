vec3 effect() {
  vec3 c = img(uv), sum = c;
  float total = 1., y = luma(c);
  float s = skin(c) * body(uv);
  if (s < .01 || v.x < .01) return c;
  vec2 p = plane(uv);
  for (int i = 0; i < 40; i++) {
    float n = float(i) + .5, a = n * 2.39996;
    vec3 k = img(fromPlane(p + vec2(cos(a), sin(a)) * sqrt(n / 40.) * (.008 + .016 * v.y)));
    float gap = luma(k) - y;
    float w = exp(-gap * gap * 120.) * (.15 + skin(k));
    sum += k * w;
    total += w;
  }
  vec3 smooth_ = sum / total;
  return mix(c, smooth_ + (c - smooth_) * .12, s * min(1., v.x * 1.15));
}

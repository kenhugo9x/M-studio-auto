vec3 effect() {
  float k = v.x;
  vec2 p = plane(uv);
  float d = length(p);
  float ring = .12 + (1. - k) * .8;
  float wall = exp(-pow((d - ring) / .09, 2.)) * k;
  vec2 dir = p / max(d, .001);
  vec2 at = fromPlane(p * (1. - .26 * k) - dir * wall * .1);
  vec3 c = vec3(0.);
  float total = 0.;
  for (int i = 0; i < 12; i++) {
    float s = float(i) / 12., w = 1. - s * .7;
    vec2 q = at + (.5 - at) * s * k * .2;
    float shift = v.y * k * .03;
    c += vec3(img(q + dir * shift).r, img(q).g, img(q - dir * shift).b) * w;
    total += w;
  }
  c /= total;
  return c + wall * .35 + k * k * .16;
}

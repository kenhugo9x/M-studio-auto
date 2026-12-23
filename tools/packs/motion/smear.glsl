vec3 effect() {
  float a = v.y * 3.14159;
  vec2 dir = vec2(cos(a), sin(a)) * v.x * .3;
  vec2 p = plane(uv);
  vec3 c = vec3(0.);
  float total = 0.;
  for (int i = 0; i < 24; i++) {
    float s = float(i) / 23. - .5, w = 1. - abs(s) * 1.4;
    c += img(fromPlane(p + dir * s)) * w;
    total += w;
  }
  return c / total;
}

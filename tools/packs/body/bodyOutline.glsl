vec3 effect() {
  float m = body(uv), reach = 0., halo = 0.;
  float r = .004 + v.z * .02;
  vec2 p = plane(uv);
  for (int i = 0; i < 20; i++) {
    float a = float(i) * .31416;
    vec2 d = vec2(cos(a), sin(a));
    reach = max(reach, body(fromPlane(p + d * r)));
    halo += body(fromPlane(p + d * r * 2.6)) + body(fromPlane(p + d * r * 5.));
  }
  float line = clamp(reach - m, 0., 1.);
  float pulse = .88 + .12 * sin(time * 4.);
  vec3 tint = clamp(.55 + .6 * cos(6.28318 * (v.y + vec3(0., .67, .33))), 0., 1.);
  vec3 c = screen_(img(uv), tint * halo / 40. * (1. - m) * v.x * .95 * pulse);
  return mix(c, mix(tint, vec3(1.), .62), line * min(1., v.x * 1.6));
}

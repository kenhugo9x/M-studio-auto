vec3 effect() {
  vec2 p = plane(uv);
  float d = length(p);
  float twist = v.x * v.y * 2.2 * (1. - smoothstep(0., .8, d));
  vec3 c = vec3(0.);
  float total = 0.;
  for (int i = -9; i <= 9; i++) {
    float s = float(i) / 9., w = 1. - abs(s) * .5;
    c += img(fromPlane(turn(p, twist + s * v.x * .42 * smoothstep(.02, .45, d)))) * w;
    total += w;
  }
  return c / total;
}

vec3 effect() {
  vec3 c = img(uv);
  float gap = .1 + v.y * .28;
  vec2 p = plane(uv);
  for (int i = 3; i >= 1; i--) {
    float n = float(i);
    for (int side = -1; side <= 1; side += 2) {
      vec2 at = fromPlane((p - vec2(float(side) * gap * n, 0.)) * (1. + .05 * n));
      if (at.x < 0. || at.x > 1. || at.y < 0. || at.y > 1.) continue;
      vec3 copy = img(at);
      copy = mix(copy, copy * (side < 0 ? vec3(.55, .9, 1.25) : vec3(1.25, .6, .85)), v.z);
      c = mix(c, copy * (1. - .12 * n), body(at) * v.x * (1.12 - .24 * n));
    }
  }
  return mix(c, img(uv), body(uv));
}

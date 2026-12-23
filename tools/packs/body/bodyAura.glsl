vec3 effect() {
  vec2 p = plane(uv);
  float m = body(uv), fire = 0.;
  for (int i = 1; i <= 16; i++) {
    float s = float(i) / 16.;
    vec2 lift = vec2((noise(vec2(p.x * 9., p.y * 7. - time * 2.6) + s * 2.) - .5) * .16 * s, -.23 * s * (.4 + v.z));
    float side = (noise(vec2(p.y * 11. - time * 2., s * 4.)) - .5) * .05;
    fire = max(fire, body(fromPlane(p + lift + vec2(side, 0.))) * (1. - s * s));
  }
  float tongues = cloud(vec2(p.x * 7., p.y * 5. - time * 2.4) + seed);
  fire = clamp(fire * (.45 + 1.1 * tongues), 0., 1.) * (1. - m);
  vec3 tint = clamp(.55 + .6 * cos(6.28318 * (v.y + vec3(0., .67, .33))), 0., 1.);
  vec3 c = img(uv);
  c = mix(c * (1. - .4 * v.x * (1. - m)), c, m);
  c = screen_(c, clamp(tint * fire * 1.7 + vec3(1.) * pow(fire, 3.) * .8, 0., 1.) * v.x);
  return c;
}

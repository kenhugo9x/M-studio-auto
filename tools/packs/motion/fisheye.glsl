vec3 effect() {
  vec2 p = plane(uv);
  float d = length(p) / .72;
  float bend = v.x * .85;
  vec2 q = p * mix(1., mix(.45, 1.5, smoothstep(0., 1.25, d)), bend);
  vec3 c = img(fromPlane(q));
  return c * (1. - v.y * .85 * smoothstep(.72, 1.2, d));
}

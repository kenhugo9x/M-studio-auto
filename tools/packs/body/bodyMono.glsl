vec3 effect() {
  vec3 c = img(uv);
  float y = luma(c);
  vec3 back = mix(c, vec3(clamp((y - .5) * 1.1 + .46, 0., 1.)), v.x);
  vec3 front = clamp(y + (c - y) * (1. + v.y * .7), 0., 1.);
  return mix(back, front, body(uv));
}

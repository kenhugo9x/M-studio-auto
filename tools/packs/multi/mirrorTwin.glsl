vec3 effect() {
  float x = .5 - abs(uv.x - .5);
  vec2 at = vec2(x + (v.y - .5) * .5, uv.y);
  return mix(img(uv), img(at), smoothstep(0., 1., v.x));
}

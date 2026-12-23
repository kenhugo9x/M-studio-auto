vec3 hue(float h) { return .5 + .5 * cos(6.28318 * (h - vec3(0., .333, .667))); }
vec3 effect() {
  vec3 c = img(uv);
  float y = clamp((luma(c) - .42) * 1.3 + .46, 0., 1.);
  vec3 low = hue(v.y + .68) * vec3(.3, .22, .42);
  vec3 mid = mix(hue(v.y + .9), vec3(1.), .12) * .92;
  vec3 high = mix(hue(v.y + .11), vec3(1.), .45);
  vec3 d = y < .5 ? mix(low, mid, y * 2.) : mix(mid, high, y * 2. - 1.);
  return mix(c, d, v.x);
}

vec3 effect() {
  bool tall = size.y >= size.x;
  float along = tall ? uv.y : uv.x;
  float k = along * 3., i = floor(k), f = fract(k);
  float zoom_ = i == 1. ? 1. : 1.35;
  float slide_ = i == 1. ? 0. : (i - 1.) * .05 * sin(time * .7);
  // Mỗi dải là một phần ba khung, cắt đúng tỉ lệ nên hình không bị bè ra.
  float at_ = (f - .5) / 3. / zoom_ + (tall ? .7 : .5);
  float across = ((tall ? uv.x : uv.y) - .5) / zoom_ + .5 + slide_;
  vec3 c = img(tall ? vec2(across, at_) : vec2(at_, across));
  if (i != 1.) c = mix(c, vec3(luma(c)) * vec3(.82, .86, .95), v.x);
  float edge = min(f, 1. - f) * (tall ? size.y / size.x : size.x / size.y);
  if ((i == 0. && f < .5) || (i == 2. && f > .5)) edge = 1.;
  return mix(vec3(.96), c, smoothstep(.012, .02, edge + (1. - v.y) * .02));
}

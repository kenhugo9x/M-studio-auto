vec3 effect() {
  vec3 c = img(uv);
  vec3 wide = texture(soft, uv).rgb;
  float s = body(uv) * max(skin(c), skin(wide) * .7);
  vec3 lit = 1. - (1. - c) * (1. - c * .95);
  float y = luma(lit);
  lit = mix(vec3(y), lit, .9) + vec3(.035, -.004, .012) * (v.y * 2.);
  return mix(c, lit, s * v.x);
}

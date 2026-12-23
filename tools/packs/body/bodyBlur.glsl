vec3 effect() {
  vec3 far = texture(soft, uv).rgb;
  return mix(far * (1. - v.y * .6), img(uv), mix(1., body(uv), min(1., v.x * 8.)));
}

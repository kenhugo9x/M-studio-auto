vec3 effect() {
  vec2 p = plane(uv);
  float t = time * (.04 + v.y * .4);
  float a = cloud(vec2(p.x * 2.1 + t, p.y * 3.4 + seed));
  float b = cloud(vec2(p.x * 3.7 - t * 1.4, p.y * 5.2 - seed + a * 1.6));
  float mist = smoothstep(.22, .85, a * .6 + b * .55 + .32 * (.6 - uv.y));
  vec3 c = img(uv);
  c = mix(c, mix(vec3(luma(c)), c, .6), v.x * .7);
  return mix(c, vec3(.86, .89, .92), clamp(mist * v.x * 1.35, 0., .94));
}

vec3 effect() {
  vec3 light = vec3(0.);
  float ratio = size.x / size.y;
  vec2 q = vec2(uv.x * ratio, uv.y);
  for (int i = 0; i < 64; i++) {
    if (float(i) >= 10. + v.x * 54.) break;
    float n = float(i) + seed * 31.;
    float life = fract(hash(vec2(n, 1.)) + time * (.12 + .4 * v.z) * (.5 + hash(vec2(n, 2.))));
    float x = hash(vec2(n, 3.)) * 1.1 - .05;
    float sway = sin(life * 7. + n) * .06 + (hash(vec2(n, 4.)) - .5) * .3 * life;
    vec2 at = vec2((x + sway) * ratio, life * 1.1 - .05);
    vec2 d = q - at;
    vec2 dir = normalize(vec2(cos(life * 7. + n) * .42 + (hash(vec2(n, 4.)) - .5) * .3, 1.1));
    float along = dot(d, dir), across = dot(d, vec2(-dir.y, dir.x));
    float r = (.0022 + .005 * hash(vec2(n, 5.))) * (.5 + v.y * 1.3) * (1.2 - life);
    float body_ = exp(-abs(across) / r) * smoothstep(-r * 9., 0., along) * smoothstep(r * 3., 0., along);
    float halo = exp(-length(d) / (r * 5.)) * .35;
    light += mix(vec3(1., .78, .32), vec3(1., .26, .05), life) * (body_ + halo) * (1. - life * .75) * (.6 + .4 * sin(time * 17. + n * 5.));
  }
  vec3 c = img(uv);
  c = mix(c, c * vec3(1.02, .92, .84), min(1., v.x));
  c += vec3(.42, .13, .02) * v.x * smoothstep(.45, 0., uv.y) * (.8 + .2 * noise(vec2(time * 4., 1.)));
  return screen_(c, min(light * 2., 1.));
}

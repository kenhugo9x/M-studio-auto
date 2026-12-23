vec3 effect() {
  vec2 p = plane(uv);
  float d = length(p);
  vec3 c = img(uv), ghosts = vec3(0.);
  float base = time * v.y * .6 + .5;
  for (int i = 0; i < 3; i++) {
    float a = base + float(i) * 2.0944;
    vec2 dir = vec2(cos(a), sin(a)) * (.06 + .2 * v.x);
    vec3 tint = i == 0 ? vec3(1.25, .3, .5) : i == 1 ? vec3(.3, 1.15, .75) : vec3(.4, .5, 1.4);
    ghosts += (img(fromPlane(p * .94 + dir)) * .75 + img(fromPlane(p * .9 + dir * 1.8)) * .3) * tint;
  }
  float rim = smoothstep(.06, .4, d) * min(1., v.x * 1.8);
  return mix(c, ghosts * .85, rim * .85);
}

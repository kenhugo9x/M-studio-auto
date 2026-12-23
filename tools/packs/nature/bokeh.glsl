vec3 effect() {
  vec3 light = vec3(0.);
  float ratio = size.x / size.y, unit = min(ratio, 1.);
  vec2 q = vec2(uv.x * ratio, uv.y);
  for (int i = 0; i < 26; i++) {
    if (float(i) >= 5. + v.x * 21.) break;
    float n = float(i) + seed * 23.;
    float r = (.035 + .085 * hash(vec2(n, 1.))) * unit * (.5 + v.y * 1.2);
    vec2 at = vec2(hash(vec2(n, 2.)) * ratio, hash(vec2(n, 3.)));
    at += vec2(sin(time * .22 + n), cos(time * .17 + n * 1.3)) * .06;
    float d = length(q - at);
    float disc = smoothstep(r, r * .93, d) * (.5 + .5 * smoothstep(r * .55, r, d));
    vec3 tint = hash(vec2(n, 4.)) < .6 ? vec3(1., .74, .36) : hash(vec2(n, 5.)) < .5 ? vec3(1., .42, .52) : vec3(.45, .66, 1.);
    light += tint * disc * (.22 + .2 * sin(time * .9 + n * 2.7));
  }
  return screen_(img(uv), clamp(light * (.7 + v.x * .7), 0., 1.));
}

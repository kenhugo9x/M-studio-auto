float wing(vec2 p) {
  float upper = length(vec2((p.x - .5) * 1.05 + (p.y - .3) * .45, (p.y - .36) * 1.55 - (p.x - .5) * .55)) - .5;
  float lower = length(vec2((p.x - .33) * 1.5, (p.y + .3) * 1.3 + (p.x - .33) * .5)) - .4;
  return min(upper, lower);
}
vec3 effect() {
  vec3 c = img(uv);
  float ratio = size.x / size.y, unit = min(ratio, 1.);
  vec2 q = vec2(uv.x * ratio, uv.y);
  float count = 2. + v.x * 10.;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= count) break;
    float n = float(i) + seed * 19.;
    float pace = time * (.05 + v.z * .22) * (.7 + .6 * hash(vec2(n, 1.)));
    float r = (.05 + .055 * hash(vec2(n, 2.))) * unit * (.5 + v.y * 1.2);
    float way = hash(vec2(n, 3.)) < .5 ? 1. : -1.;
    float along = fract(hash(vec2(n, 4.)) + pace);
    vec2 at = vec2(((way > 0. ? along : 1. - along) * 1.3 - .15) * ratio, hash(vec2(n, 5.)) * .9 + .05 + .07 * sin(pace * 21. + n) + .02 * sin(time * 5. + n * 3.));
    vec2 d = turn(q - at, way * (.5 + .3 * sin(pace * 17. + n))) / r;
    if (length(d) > 2.2) continue;
    float flap = .25 + .75 * abs(cos(time * (6. + 3. * hash(vec2(n, 6.))) + n * 2.));
    vec2 w = vec2(abs(d.x) / flap, d.y);
    float shape = wing(w);
    float hue = hash(vec2(n, 7.));
    vec3 inner = hue < .45 ? vec3(.36, .72, 1.) : hue < .75 ? vec3(.86, .55, 1.) : vec3(1., .78, .4);
    vec3 paint_ = mix(inner * 1.15 + .12, inner * vec3(.35, .3, .55), smoothstep(-.42, -.05, shape));
    paint_ = mix(paint_, vec3(.97), smoothstep(.07, .03, length(w - vec2(.72, .56))));
    paint_ *= .75 + .35 * flap;
    float vein = smoothstep(.05, .0, abs(fract(atan(w.y + .05, w.x + .02) * 2.4) - .5) - .02) * .25;
    paint_ *= 1. - vein;
    float glow_ = exp(-max(shape, 0.) * 6.) * .28;
    c = screen_(c, inner * glow_);
    c = mix(c, clamp(paint_, 0., 1.), smoothstep(.04, -.02, shape) * .96);
    float body_ = length(vec2(d.x * 9., d.y * 1.6)) - .8;
    c = mix(c, vec3(.1, .08, .14), smoothstep(.12, -.05, body_));
  }
  return c;
}

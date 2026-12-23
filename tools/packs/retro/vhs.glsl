vec3 effect() {
  float on = min(1., v.x * 3.), row = floor(uv.y * 220.);
  vec2 at = uv;
  at.x += ((hash(vec2(row, frame)) - .5) * .008 + sin(uv.y * 9. + time * 2.) * .003) * v.x;
  float place = 1.1 - fract(time * .13) * 1.2;
  float band = smoothstep(.075, 0., abs(uv.y - place));
  at.x += band * (hash(vec2(row, frame + 3.)) - .25) * .13 * v.x;
  float foot = smoothstep(.035, 0., uv.y);
  at.x += foot * (hash(vec2(row, frame + 9.)) * .2 + .05) * v.x;
  vec3 c = img(at), wide = vec3(0.);
  for (int i = 1; i <= 7; i++) wide += img(at - vec2(float(i) * .006 * v.x, 0.));
  wide /= 7.;
  float y = luma(c) * .96 + .03;
  vec3 tape = y + (wide - luma(wide)) * 1.35;
  tape.r = mix(tape.r, luma(img(at + vec2(.012 * v.x, 0.))) + (wide.r - luma(wide)) * 1.35, .55);
  tape.b = mix(tape.b, luma(img(at - vec2(.01 * v.x, 0.))) + (wide.b - luma(wide)) * 1.35, .55);
  tape += (band * .5 + foot * .5 + .05) * (hash(vec2(floor(uv.x * 150.) + frame, row)) - .35) * v.x;
  tape *= 1. - v.y * .3 * (.5 + .5 * cos(uv.y * 220. * 6.28318));
  return mix(c, tape * vec3(1.04, 1., .96) + vec3(.02, .0, .035), on);
}

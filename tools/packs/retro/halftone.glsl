vec3 effect() {
  float n = mix(105., 34., v.y);
  vec2 q = turn(plane(uv), .52) * n;
  vec2 cell = (floor(q) + .5) / n;
  vec3 c = img(fromPlane(turn(cell, -.52)));
  float dark = 1. - luma(c);
  float r = sqrt(pow(dark, 1.7)) * .7;
  float dot_ = smoothstep(.09, -.09, length(fract(q) - .5) - r);
  vec3 vivid = clamp(luma(c) + (c - luma(c)) * 1.9, 0., 1.);
  vec3 paper = mix(vec3(.97, .94, .86), vivid + .22, .42);
  return mix(img(uv), mix(paper, vec3(.09, .08, .15) + vivid * .4, dot_), v.x);
}

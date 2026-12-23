vec3 effect() {
  float beat = floor((time + .001) * (6. + v.y * 14.));
  vec2 jump = vec2(hash(vec2(beat, seed + 1.)), hash(vec2(beat, seed + 7.))) - .5;
  vec3 c = img(uv + jump * v.x * .05);
  vec3 a = img((uv - .5) * (1. - v.x * .12) + .5 + jump * v.x * .22);
  vec3 b = img((uv - .5) * (1. - v.x * .22) + .5 - jump.yx * v.x * .2);
  float on = min(1., v.x * 4.);
  return mix(c, max(c * .72, max(a * vec3(1., .82, .82), b * vec3(.8, .92, 1.)) * .78), on);
}

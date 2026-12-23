vec3 effect() {
  float y = clamp(luma(img(uv)) * .55 + luma(texture(soft, uv).rgb) * .5 + (v.y - .5) * .5, 0., 1.);
  vec3 c = mix(vec3(.02, .01, .2), vec3(.35, .02, .62), smoothstep(0., .25, y));
  c = mix(c, vec3(.93, .12, .35), smoothstep(.22, .45, y));
  c = mix(c, vec3(1., .55, .08), smoothstep(.42, .65, y));
  c = mix(c, vec3(1., .93, .3), smoothstep(.62, .83, y));
  c = mix(c, vec3(1.), smoothstep(.85, 1., y));
  return mix(img(uv), c, v.x);
}

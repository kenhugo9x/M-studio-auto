// Lớp hiệu ứng WebGL2. Nhận một canvas đã có hình, trả về canvas đã áp hiệu ứng và LUT.

const VERTEX = `#version 300 es
in vec2 p;
out vec2 uv;
void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const BLUR = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D image;
uniform vec2 delta;
uniform float threshold;
void main() {
  vec3 sum = vec3(0.);
  float total = 0.;
  for (int i = -8; i <= 8; i++) {
    float w = exp(-float(i * i) / 24.);
    vec3 c = texture(image, uv + delta * float(i)).rgb;
    if (threshold > 0.) c *= smoothstep(threshold, threshold + .35, max(c.r, max(c.g, c.b)));
    sum += c * w;
    total += w;
  }
  color = vec4(sum / total, 1.);
}`;

const FINAL = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 color;
uniform sampler2D image, soft, bloom;
uniform sampler3D lut;
uniform vec2 size;
uniform float time, frame, lutMix, lutSize, blurMix, glow;
uniform vec3 leak;      // cường độ, tốc độ, hạt giống
uniform vec3 grain;     // cường độ, cỡ hạt, hạt giống
uniform vec4 particles; // mật độ, cỡ hạt, tốc độ, hạt giống

float hash(vec2 v) {
  vec3 q = fract(vec3(v.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec3 c = mix(texture(image, uv).rgb, texture(soft, uv).rgb, blurMix);
  c = 1. - (1. - c) * (1. - clamp(texture(bloom, uv).rgb * glow, 0., 1.));
  if (lutMix > 0.) {
    vec3 at = (clamp(c, 0., 1.) * (lutSize - 1.) + .5) / lutSize;
    c = mix(c, texture(lut, at).rgb, lutMix);
  }
  float ratio = size.x / size.y;
  if (leak.x > 0.) {
    float t = time * (.15 + leak.y * 1.2) + leak.z * 7.3;
    vec2 a = vec2(.5 + .7 * sin(t), .5 + .45 * cos(t * .7));
    vec2 b = vec2(.5 - .8 * cos(t * .6), .5 + .6 * sin(t * .9 + 2.));
    vec2 q = vec2(uv.x * ratio, uv.y);
    float la = exp(-3.2 * distance(q, vec2(a.x * ratio, a.y)));
    float lb = exp(-4. * distance(q, vec2(b.x * ratio, b.y)));
    vec3 light = vec3(1., .55, .18) * la + vec3(1., .25, .3) * lb;
    c = 1. - (1. - c) * (1. - clamp(light * leak.x, 0., 1.));
  }
  if (particles.x > 0.) {
    vec3 sum = vec3(0.);
    for (int i = 0; i < 40; i++) {
      if (float(i) >= particles.x * 40.) break;
      float n = float(i) + particles.w * 41.;
      float r = (.006 + .03 * hash(vec2(n, 3.))) * (.35 + particles.y * 1.6);
      float speed = (.02 + .16 * particles.z) * (.5 + hash(vec2(n, 5.)));
      vec2 at = vec2(hash(vec2(n, 1.)) + .04 * sin(time * .8 + n), fract(hash(vec2(n, 2.)) + time * speed) * 1.2 - .1);
      float d = distance(vec2(uv.x * ratio, uv.y), vec2(at.x * ratio, at.y));
      float shine = .55 + .45 * sin(time * 2. + n * 1.7);
      sum += vec3(1., .82, .45) * smoothstep(r, r * .3, d) * shine * .6;
    }
    c = 1. - (1. - c) * (1. - clamp(sum, 0., 1.));
  }
  if (grain.x > 0.) {
    vec2 cell = floor(uv * size / (1. + grain.y * 4. * size.x / 1080.));
    float n = hash(cell + vec2(frame * 17.13, frame * 9.71 + grain.z * 53.)) - .5;
    float l = dot(c, vec3(.2126, .7152, .0722));
    c += n * grain.x * .42 * (1. - .55 * l);
  }
  color = vec4(clamp(c, 0., 1.), 1.);
}`;

export class Effects {
  constructor(onRestore) {
    this.canvas = globalThis.document ? document.createElement('canvas') : new OffscreenCanvas(2, 2);
    this.luts = new Map();
    this.ready = false;
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
    this.supported = Boolean(gl);
    if (!gl) return;
    this.gl = gl;
    this.setup();
    // Android có thể thu hồi GPU khi app chạy nền; dựng lại khi được trả về.
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.setup(); onRestore(); });
  }

  dispose() {
    this.ready = false;
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  setup() {
    const { gl } = this;
    this.blur = this.program(BLUR);
    this.final = this.program(FINAL);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.source = this.texture();
    this.targets = [this.target(), this.target(), this.target()];
    this.size = '';
    this.neutral = this.upload3d({ size: 2, data: Float32Array.from({ length: 32 }, () => 0) });
    for (const lut of this.luts.values()) lut.texture = this.upload3d(lut);
    this.ready = true;
  }

  program(fragment) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join('\n');
      throw new Error(`Shader lỗi: ${logs || gl.getProgramInfoLog(program)}`);
    }
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, u: uniforms };
  }

  texture() {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    return texture;
  }

  target() {
    return { texture: this.texture(), frame: this.gl.createFramebuffer() };
  }

  upload3d({ size, data }) {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, size, size, size, 0, gl.RGBA, gl.FLOAT, data);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_3D, key, value);
    return texture;
  }

  addLut(id, { size, data }) {
    this.luts.set(id, { size, data, texture: this.ready ? this.upload3d({ size, data }) : null });
  }

  resize(w, h) {
    if (this.size === `${w}x${h}`) return;
    this.size = `${w}x${h}`;
    Object.assign(this.canvas, { width: w, height: h });
    // Nhòe ở kích thước một phần tư: nhanh hơn nhiều mà mắt không phân biệt được.
    this.smallW = Math.max(1, w >> 2);
    this.smallH = Math.max(1, h >> 2);
    const { gl } = this;
    for (const { texture, frame } of this.targets) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.smallW, this.smallH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    }
  }

  bind(unit, texture, kind = this.gl.TEXTURE_2D) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(kind, texture);
  }

  // Nhòe ngang rồi dọc. `radius` tính theo phần của cạnh ngắn để preview và bản xuất giống nhau.
  soften(output, radius, threshold) {
    const { gl } = this;
    const { program, u } = this.blur;
    const [, , scratch] = this.targets;
    const step = (radius * Math.min(this.smallW, this.smallH)) / 8;
    gl.useProgram(program);
    gl.viewport(0, 0, this.smallW, this.smallH);
    gl.uniform1i(u.image, 0);
    for (const [input, to, dx, dy, cut] of [
      [this.source, scratch, step / this.smallW, 0, threshold],
      [scratch.texture, output, 0, step / this.smallH, 0],
    ]) {
      this.bind(0, input);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
      gl.uniform2f(u.delta, dx, dy);
      gl.uniform1f(u.threshold, cut);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  render(image, { effects, lut, time, frame }) {
    const { gl } = this;
    this.resize(image.width, image.height);
    this.bind(0, this.source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);

    const { glow, blur, lightLeak, filmGrain, particles } = effects;
    const [soft, bloom] = this.targets;
    if (blur) this.soften(soft, blur.intensity * 0.09, 0);
    if (glow) this.soften(bloom, 0.02 + glow.radius * 0.1, 0.45);

    const { program, u } = this.final;
    const table = lut && this.luts.get(lut.id);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, image.width, image.height);
    gl.useProgram(program);
    this.bind(0, this.source);
    this.bind(1, soft.texture);
    this.bind(2, bloom.texture);
    this.bind(3, table ? table.texture : this.neutral, gl.TEXTURE_3D);
    gl.uniform1i(u.image, 0);
    gl.uniform1i(u.soft, 1);
    gl.uniform1i(u.bloom, 2);
    gl.uniform1i(u.lut, 3);
    gl.uniform2f(u.size, image.width, image.height);
    gl.uniform1f(u.time, time + 300);
    gl.uniform1f(u.frame, (frame + 9000) % 997);
    gl.uniform1f(u.lutMix, table ? lut.intensity : 0);
    gl.uniform1f(u.lutSize, table ? table.size : 2);
    gl.uniform1f(u.blurMix, blur ? Math.min(1, blur.intensity * 12) : 0);
    gl.uniform1f(u.glow, glow ? glow.intensity * 1.5 : 0);
    gl.uniform3f(u.leak, lightLeak?.intensity ?? 0, lightLeak?.speed ?? 0, lightLeak?.seed ?? 0);
    gl.uniform3f(u.grain, filmGrain?.intensity ?? 0, filmGrain?.size ?? 0, filmGrain?.seed ?? 0);
    gl.uniform4f(u.particles, particles?.intensity ?? 0, particles?.size ?? 0, particles?.speed ?? 0, particles?.seed ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}

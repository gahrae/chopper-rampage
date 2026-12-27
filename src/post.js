// "Gritty" look: a WebGL pass over the finished 2D frame. It softens the hard pixel edges, adds bloom on
// fire and tracers, grades the colour towards a dusty war-film palette, lays moving grime over the ground,
// adds film grain and a vignette, and bends the picture around explosion shockwaves.
// If WebGL is unavailable, or the Look option is Clean, the plain 2D canvas is shown instead.

const VERT = 'attribute vec2 p; varying vec2 uv; void main() { uv = p * 0.5 + 0.5; uv.y = 1.0 - uv.y; gl_Position = vec4(p, 0.0, 1.0); }';

const FRAG = [
  'precision mediump float;',
  'varying vec2 uv;',
  'uniform sampler2D tex;',
  'uniform vec2 res;',      // backing pixels
  'uniform vec2 logical;',  // game units (1280 x H)
  'uniform float time;',
  'uniform float travel;',  // how far the ground has scrolled, in game units
  'uniform float hudH;',    // top HUD strip height in game units (no grime there)
  'uniform vec4 shocks[8];',
  'uniform int nShock;',
  'uniform vec4 heat[8];',
  'uniform int nHeat;',
  'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'void main() {',
  '  vec2 q = uv;',
  '  for (int i = 0; i < 8; i++) {',
  '    if (i >= nShock) break;',
  '    vec4 s = shocks[i];',
  '    vec2 d = (q - s.xy) * logical;',
  '    float dist = length(d);',
  '    float band = 1.0 - smoothstep(0.0, 22.0, abs(dist - s.z));',
  '    if (dist > 0.5) q -= (d / dist) / logical * band * s.w * 9.0;',
  '  }',
  '  for (int i = 0; i < 8; i++) {',
  '    if (i >= nHeat) break;',
  '    vec4 h = heat[i];',
  '    vec2 d = (q - h.xy) * logical;',
  '    d.y *= 0.6;',
  '    float k = (1.0 - smoothstep(h.z * 0.4, h.z, length(d))) * h.w;',
  '    q.x += sin(q.y * logical.y * 0.11 - time * 9.0 + h.x * 40.0) * k * 2.2 / logical.x;',
  '    q.y += sin(q.x * logical.x * 0.09 + time * 6.0) * k * 1.6 / logical.y;',
  '  }',
  '  vec2 c = q - 0.5;',
  '  float edge = dot(c, c);',
  '  vec2 px = 1.0 / res;',
  '  vec3 col;',
  '  col.r = texture2D(tex, q + c * edge * 0.006).r;',
  '  col.g = texture2D(tex, q).g;',
  '  col.b = texture2D(tex, q - c * edge * 0.006).b;',
  '  vec3 soft = (texture2D(tex, q + vec2(px.x, 0.0)).rgb + texture2D(tex, q - vec2(px.x, 0.0)).rgb +',
  '               texture2D(tex, q + vec2(0.0, px.y)).rgb + texture2D(tex, q - vec2(0.0, px.y)).rgb) * 0.25;',
  '  col = mix(col, soft, 0.3);',
  '  vec3 glow = vec3(0.0);',
  '  for (int k = 0; k < 8; k++) {',
  '    float a = float(k) * 0.785 + 0.3;',
  '    vec3 t = texture2D(tex, q + vec2(cos(a), sin(a)) * px * (4.0 + 3.0 * mod(float(k), 2.0)) * (res.x / logical.x)).rgb;',
  '    float hot = max(max(t.r, t.g), t.b) - min(min(t.r, t.g), t.b);',
  '    glow += max(t - 0.72, 0.0) * smoothstep(0.35, 0.7, hot) * step(t.b, t.g + 0.05);',
  '  }',
  '  col += glow * vec3(0.7, 0.45, 0.25);',
  '  vec2 world = vec2(q.x * logical.x, q.y * logical.y - travel);',
  '  if (q.y * logical.y > hudH) {',
  '    float g = vnoise(world / 90.0) * 0.6 + vnoise(world / 23.0) * 0.3 + vnoise(world / 6.0) * 0.1;',
  '    col *= 0.86 + 0.22 * g;',
  '    col = mix(col, col * vec3(0.92, 0.86, 0.74), smoothstep(0.55, 0.8, vnoise(world / 160.0 + 7.0)) * 0.5);',
  '  }',
  '  float l = dot(col, vec3(0.299, 0.587, 0.114));',
  '  col = mix(vec3(l), col, 0.74);',
  '  col = (col - 0.5) * 1.12 + 0.5;',
  '  col *= mix(vec3(0.86, 0.92, 0.95), vec3(1.06, 1.0, 0.86), smoothstep(0.1, 0.7, l));',
  '  float v = length(c * vec2(1.0, logical.y / logical.x * 1.2));',
  '  col *= 1.0 - 0.5 * smoothstep(0.4, 0.9, v);',
  '  col += (hash(uv * res + fract(time * 7.13) * 100.0) - 0.5) * 0.075;',
  '  col -= 0.025 * step(0.5, fract(uv.y * res.y / 3.0)) * 0.6;',
  '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
  '}',
].join('\n');

export class Post {
  constructor(src) {
    this.src = src;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:fixed;pointer-events:none;z-index:1;';
    const gl = this.canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    this.ok = false;
    if (!gl) return;
    this.gl = gl;
    const sh = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      this.prog = prog;
    } catch (e) {
      console.warn('Gritty look unavailable:', e.message);
      return;
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.u = {};
    for (const n of ['res', 'logical', 'time', 'travel', 'hudH', 'shocks', 'nShock', 'heat', 'nHeat']) this.u[n] = gl.getUniformLocation(this.prog, n);
    this.shockData = new Float32Array(32);
    this.heatData = new Float32Array(32);
    document.body.appendChild(this.canvas);
    this.ok = true;
    this.setEnabled(true);
  }

  setEnabled(on) {
    this.on = on && this.ok;
    if (this.ok) this.canvas.style.display = this.on ? 'block' : 'none';
    this.src.style.opacity = this.on ? '0' : '1';
  }

  // Match the visible 2D canvas exactly (it stays underneath and keeps receiving the mouse).
  layout() {
    if (!this.ok) return;
    const r = this.src.getBoundingClientRect();
    Object.assign(this.canvas.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    this.canvas.width = this.src.width;
    this.canvas.height = this.src.height;
  }

  render(game, W, H) {
    if (!this.on) return;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, this.src);
    gl.uniform2f(this.u.res, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.u.logical, W, H);
    gl.uniform1f(this.u.time, game.time);
    gl.uniform1f(this.u.travel, (game.travel || 0) % 100000);
    const top = game.hudTop || 0; // world y + top = canvas y; no grime on the header strip
    gl.uniform1f(this.u.hudH, top);
    let n = 0;
    for (const q of game.parts) {
      if (q.type !== 'shock' || n >= 8) continue;
      const f = q.t / q.life;
      this.shockData.set([q.x / W, (q.y + top) / H, q.r * (0.15 + f), (1 - f) * (q.r > 120 ? 1.4 : 1)], n * 4);
      n++;
    }
    gl.uniform4fv(this.u.shocks, this.shockData);
    gl.uniform1i(this.u.nShock, n);
    const hs = game.heatSources ? game.heatSources() : [];
    hs.forEach((h, k) => this.heatData.set([h[0] / W, (h[1] + top) / H, h[2], h[3]], k * 4));
    gl.uniform4fv(this.u.heat, this.heatData);
    gl.uniform1i(this.u.nHeat, hs.length);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

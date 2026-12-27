// GPU renderer: the game's drawing goes through PixiJS (WebGL) instead of the 2D canvas.
// The game's draw code is written against the Canvas 2D API, so GpuCtx offers the part of that API the game
// uses (rects, images, simple paths, transforms, alpha, additive blending) and turns each call into pooled
// Pixi sprites and graphics, in draw order. Images become cached GPU textures; canvases flagged `dynamic`
// (the terrain rows, which get scorched and wrecked) are re-uploaded each frame they're drawn.
// The "gritty" look runs as a Pixi filter over the whole frame.
// PixiJS is vendored in ../vendor (MIT licence), so there's still no build step and no network needed.

const VERT = `in vec2 aPosition;
out vec2 vTextureCoord;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec4 uOutputTexture;
vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}
void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}`;

const FRAG = "in vec2 vTextureCoord;\nout vec4 finalColor;\nuniform sampler2D uTexture;\nuniform highp vec4 uInputSize;\nuniform highp vec4 uOutputFrame;\nuniform vec2 res;\nuniform vec2 logical;\nuniform float time;\nuniform float travel;\nuniform float hudH;\nuniform vec4 uS0; uniform vec4 uS1; uniform vec4 uS2; uniform vec4 uS3; uniform vec4 uS4; uniform vec4 uS5; uniform vec4 uS6; uniform vec4 uS7;\nuniform int nShock;\nuniform vec4 uH0; uniform vec4 uH1; uniform vec4 uH2; uniform vec4 uH3; uniform vec4 uH4; uniform vec4 uH5; uniform vec4 uH6; uniform vec4 uH7;\nuniform int nHeat;\nfloat hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }\nvec4 shockAt(int i) { if (i == 0) return uS0; if (i == 1) return uS1; if (i == 2) return uS2; if (i == 3) return uS3; if (i == 4) return uS4; if (i == 5) return uS5; if (i == 6) return uS6; return uS7; }\nvec4 heatAt(int i) { if (i == 0) return uH0; if (i == 1) return uH1; if (i == 2) return uH2; if (i == 3) return uH3; if (i == 4) return uH4; if (i == 5) return uH5; if (i == 6) return uH6; return uH7; }\nvec4 T(vec2 p) { return texture(uTexture, clamp(p, vec2(0.0), vec2(1.0)) * uOutputFrame.zw * uInputSize.zw); }\nvoid main() {\n  vec2 uv = vTextureCoord * uInputSize.xy / uOutputFrame.zw;\n  vec2 q = uv;\n  for (int i = 0; i < 8; i++) {\n    if (i >= nShock) break;\n    vec4 s = shockAt(i);\n    vec2 d = (q - s.xy) * logical;\n    float dist = length(d);\n    float band = 1.0 - smoothstep(0.0, 22.0, abs(dist - s.z));\n    if (dist > 0.5) q -= (d / dist) / logical * band * s.w * 9.0;\n  }\n  for (int i = 0; i < 8; i++) {\n    if (i >= nHeat) break;\n    vec4 h = heatAt(i);\n    vec2 d = (q - h.xy) * logical;\n    d.y *= 0.6;\n    float k = (1.0 - smoothstep(h.z * 0.4, h.z, length(d))) * h.w;\n    q.x += sin(q.y * logical.y * 0.11 - time * 9.0 + h.x * 40.0) * k * 2.2 / logical.x;\n    q.y += sin(q.x * logical.x * 0.09 + time * 6.0) * k * 1.6 / logical.y;\n  }\n  vec2 c = q - 0.5;\n  float edge = dot(c, c);\n  vec2 px = 1.0 / res;\n  vec3 col;\n  col.r = T(q + c * edge * 0.006).r;\n  col.g = T(q).g;\n  col.b = T(q - c * edge * 0.006).b;\n  vec3 soft = (T(q + vec2(px.x, 0.0)).rgb + T(q - vec2(px.x, 0.0)).rgb +\n               T(q + vec2(0.0, px.y)).rgb + T(q - vec2(0.0, px.y)).rgb) * 0.25;\n  col = mix(col, soft, 0.3);\n  vec3 glow = vec3(0.0);\n  for (int k = 0; k < 8; k++) {\n    float a = float(k) * 0.785 + 0.3;\n    vec3 t = T(q + vec2(cos(a), sin(a)) * px * (4.0 + 3.0 * mod(float(k), 2.0)) * (res.x / logical.x)).rgb;\n    float hot = max(max(t.r, t.g), t.b) - min(min(t.r, t.g), t.b);\n    glow += max(t - 0.72, 0.0) * smoothstep(0.35, 0.7, hot) * step(t.b, t.g + 0.05);\n  }\n  col += glow * vec3(0.7, 0.45, 0.25);\n  vec2 world = vec2(q.x * logical.x, q.y * logical.y - travel);\n  if (q.y * logical.y > hudH) {\n    float g = vnoise(world / 90.0) * 0.6 + vnoise(world / 23.0) * 0.3 + vnoise(world / 6.0) * 0.1;\n    col *= 0.86 + 0.22 * g;\n    col = mix(col, col * vec3(0.92, 0.86, 0.74), smoothstep(0.55, 0.8, vnoise(world / 160.0 + 7.0)) * 0.5);\n  }\n  float l = dot(col, vec3(0.299, 0.587, 0.114));\n  col = mix(vec3(l), col, 0.74);\n  col = (col - 0.5) * 1.12 + 0.5;\n  col *= mix(vec3(0.86, 0.92, 0.95), vec3(1.06, 1.0, 0.86), smoothstep(0.1, 0.7, l));\n  float v = length(c * vec2(1.0, logical.y / logical.x * 1.2));\n  col *= 1.0 - 0.5 * smoothstep(0.4, 0.9, v);\n  col += (hash(uv * res + fract(time * 7.13) * 100.0) - 0.5) * 0.075;\n  col -= 0.025 * step(0.5, fract(uv.y * res.y / 3.0)) * 0.6;\n  finalColor = vec4(clamp(col, 0.0, 1.0), 1.0);\n}";

export async function createGpu(W, H) {
  let PIXI;
  try {
    PIXI = await import('../vendor/pixi.min.mjs');
  } catch (e) {
    console.warn('PixiJS failed to load, using the 2D canvas:', e);
    return null;
  }
  if (PIXI.TextureSource && PIXI.TextureSource.defaultOptions) PIXI.TextureSource.defaultOptions.scaleMode = 'nearest';
  const app = new PIXI.Application();
  try {
    await app.init({ width: W, height: H, preference: 'webgl', antialias: false, background: 0x000000, autoStart: false, resolution: 1, autoDensity: false, powerPreference: 'high-performance' });
  } catch (e) {
    console.warn('WebGL renderer unavailable, using the 2D canvas:', e);
    return null;
  }
  if (app.ticker) app.ticker.stop();
  return new Gpu(PIXI, app, W, H);
}

class Gpu {
  constructor(PIXI, app, W, H) {
    this.PIXI = PIXI;
    this.app = app;
    this.W = W;
    this.H = H;
    this.res = 1;
    this.canvas = app.canvas;
    this.world = new PIXI.Container();
    app.stage.addChild(this.world);
    this.world.filterArea = new PIXI.Rectangle(0, 0, W, H);
    this.ctx = new GpuCtx(PIXI, this.world);
    this.look = false;
    try {
      const u = { res: { value: new Float32Array([W, H]), type: 'vec2<f32>' }, logical: { value: new Float32Array([W, H]), type: 'vec2<f32>' },
        time: { value: 0, type: 'f32' }, travel: { value: 0, type: 'f32' }, hudH: { value: 0, type: 'f32' },
        nShock: { value: 0, type: 'i32' }, nHeat: { value: 0, type: 'i32' } };
      for (let k = 0; k < 8; k++) { u['uS' + k] = { value: new Float32Array(4), type: 'vec4<f32>' }; u['uH' + k] = { value: new Float32Array(4), type: 'vec4<f32>' }; }
      this.filter = new PIXI.Filter({ glProgram: PIXI.GlProgram.from({ vertex: VERT, fragment: FRAG, name: 'gritty' }), resources: { grit: u } });
      this.grit = this.filter.resources.grit.uniforms;
    } catch (e) {
      console.warn('Gritty filter unavailable:', e);
      this.filter = null;
    }
  }

  // Backing resolution: the canvas is shown at cssW x cssH and drawn at that size times the pixel ratio.
  layout(cssW, cssH, dpr) {
    const res = (cssW / this.W) * dpr;
    this.app.renderer.resize(this.W, this.H, res);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.res = res;
    if (this.filter) this.filter.resolution = res;
  }

  begin() { this.ctx.begin(); }

  setLook(on) {
    on = on && !!this.filter;
    if (on === this.look) return;
    this.look = on;
    this.world.filters = on ? [this.filter] : [];
  }

  render(game) {
    this.ctx.end();
    if (this.look) {
      const g = this.grit, W = this.W, H = this.H;
      g.res[0] = W * this.res; g.res[1] = H * this.res;
      g.time = game.time;
      g.travel = (game.travel || 0) % 100000;
      const top = game.hudTop || 0; // world y + top = canvas y
      g.hudH = top;
      let n = 0;
      for (const q of game.parts) {
        if (q.type !== 'shock' || n >= 8) continue;
        const f = q.t / q.life;
        g['uS' + n].set([q.x / W, (q.y + top) / H, q.r * (0.15 + f), (1 - f) * (q.r > 120 ? 1.4 : 1)]);
        n++;
      }
      g.nShock = n;
      const hs = game.heatSources ? game.heatSources() : [];
      hs.forEach((h, k) => g['uH' + k].set([h[0] / W, (h[1] + top) / H, h[2], h[3]]));
      g.nHeat = hs.length;
    }
    this.app.renderer.render(this.app.stage);
  }
}

const NAMED = { black: '#000000', white: '#ffffff', red: '#ff0000', transparent: 'rgba(0,0,0,0)' };

export class GpuCtx {
  constructor(PIXI, root) {
    this.P = PIXI;
    this.root = root;
    this.sprites = [];
    this.gfx = [];
    this.list = [];
    this.texCache = new Map();
    this.colCache = new Map();
    this.mat = new PIXI.Matrix();
    this.frame = 0;
    this.si = 0;
    this.gi = 0;
    this.reset();
  }

  reset() {
    this.m = [1, 0, 0, 1, 0, 0];
    this.stack = [];
    this.fillStyle = '#000000';
    this.strokeStyle = '#000000';
    this.lineWidth = 1;
    this.globalAlpha = 1;
    this.globalCompositeOperation = 'source-over';
    this.imageSmoothingEnabled = false;
    this.textAlign = 'left';
    this.textBaseline = 'alphabetic';
    this.path = [];
  }

  begin() {
    this.frame++;
    this.si = 0;
    this.gi = 0;
    this.list.length = 0;
    this.reset();
  }

  end() {
    const root = this.root;
    root.removeChildren();
    for (let i = 0; i < this.list.length; i += 5000) root.addChild(...this.list.slice(i, i + 5000));
    // Free GPU textures for images that haven't been drawn for a while (score text, old decals...).
    if (this.frame % 240 === 0) {
      for (const [img, e] of this.texCache) {
        if (this.frame - e.used < 480) continue;
        for (const s of e.subs.values()) s.destroy(false);
        e.tex.destroy(true);
        this.texCache.delete(img);
      }
    }
  }

  // ---- state
  save() { this.stack.push([this.m.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.globalCompositeOperation]); }
  restore() {
    const s = this.stack.pop();
    if (!s) return;
    [this.m, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.globalCompositeOperation] = s;
  }
  setTransform(a, b, c, d, e, f) { this.m = [a, b, c, d, e, f]; }
  resetTransform() { this.m = [1, 0, 0, 1, 0, 0]; }
  translate(x, y) { const m = this.m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; }
  scale(x, y) { const m = this.m; m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y; }
  rotate(a) {
    const m = this.m, c = Math.cos(a), s = Math.sin(a);
    const a0 = m[0], a1 = m[1], a2 = m[2], a3 = m[3];
    m[0] = a0 * c + a2 * s; m[1] = a1 * c + a3 * s;
    m[2] = a2 * c - a0 * s; m[3] = a3 * c - a1 * s;
  }

  // ---- colours: '#rgb', '#rrggbb', 'rgb()', 'rgba()' -> { c: 0xrrggbb, a }
  col(str) {
    let v = this.colCache.get(str);
    if (v) return v;
    let s = String(str).trim().toLowerCase();
    if (NAMED[s]) s = NAMED[s];
    let r = 0, g = 0, b = 0, a = 1;
    if (s[0] === '#') {
      if (s.length === 4) { r = parseInt(s[1] + s[1], 16); g = parseInt(s[2] + s[2], 16); b = parseInt(s[3] + s[3], 16); }
      else { r = parseInt(s.slice(1, 3), 16); g = parseInt(s.slice(3, 5), 16); b = parseInt(s.slice(5, 7), 16); if (s.length === 9) a = parseInt(s.slice(7, 9), 16) / 255; }
    } else {
      const n = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')).split(',').map(Number);
      [r, g, b] = n;
      if (n.length > 3) a = n[3];
    }
    v = { c: ((r & 255) << 16) | ((g & 255) << 8) | (b & 255), a: Number.isFinite(a) ? a : 1 };
    if (this.colCache.size > 4000) this.colCache.clear();
    this.colCache.set(str, v);
    return v;
  }

  // ---- textures
  texFor(img) {
    let e = this.texCache.get(img);
    if (!e) {
      const P = this.P;
      const source = img instanceof HTMLCanvasElement ? new P.CanvasSource({ resource: img, scaleMode: 'nearest' }) : new P.ImageSource({ resource: img, scaleMode: 'nearest' });
      e = { tex: new P.Texture({ source }), subs: new Map(), used: 0, up: this.frame, w: img.width, h: img.height };
      this.texCache.set(img, e);
    } else if (img.dynamic && e.up !== this.frame && img.dirty !== false) {
      // dirty undefined: changes every frame (night overlay); true: changed since the last upload.
      e.up = this.frame;
      e.tex.source.update();
      if (img.dirty) img.dirty = false;
    }
    e.used = this.frame;
    return e;
  }

  sub(e, sx, sy, sw, sh) {
    const key = sx + ',' + sy + ',' + sw + ',' + sh;
    let t = e.subs.get(key);
    if (!t) {
      const P = this.P;
      const fx = Math.max(0, Math.min(sx, e.w - 1)), fy = Math.max(0, Math.min(sy, e.h - 1));
      t = new P.Texture({ source: e.tex.source, frame: new P.Rectangle(fx, fy, Math.max(1, Math.min(sw, e.w - fx)), Math.max(1, Math.min(sh, e.h - fy))) });
      e.subs.set(key, t);
    }
    return t;
  }

  // Place a pooled sprite showing tex over the local rect (x, y, w, h).
  quad(tex, x, y, w, h, tint, alpha) {
    if (!(alpha > 0) || !w || !h) return;
    let s = this.sprites[this.si];
    if (!s) { s = new this.P.Sprite(); this.sprites.push(s); }
    this.si++;
    s.texture = tex;
    s.tint = tint;
    s.alpha = alpha > 1 ? 1 : alpha;
    s.blendMode = this.globalCompositeOperation === 'lighter' ? 'add' : 'normal';
    const m = this.m, sx = w / tex.frame.width, sy = h / tex.frame.height;
    if (m[1] === 0 && m[2] === 0) {
      s.rotation = 0;
      s.skew.set(0, 0);
      s.scale.set(m[0] * sx, m[3] * sy);
      s.position.set(m[0] * x + m[4], m[3] * y + m[5]);
    } else {
      this.mat.set(m[0] * sx, m[1] * sx, m[2] * sy, m[3] * sy, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
      s.setFromMatrix(this.mat);
    }
    this.list.push(s);
  }

  fillRect(x, y, w, h) {
    const c = this.col(this.fillStyle);
    this.quad(this.P.Texture.WHITE, x, y, w, h, c.c, c.a * this.globalAlpha);
  }

  strokeRect(x, y, w, h) {
    const c = this.col(this.strokeStyle), a = c.a * this.globalAlpha, lw = this.lineWidth, T = this.P.Texture.WHITE;
    this.quad(T, x - lw / 2, y - lw / 2, w + lw, lw, c.c, a);
    this.quad(T, x - lw / 2, y + h - lw / 2, w + lw, lw, c.c, a);
    this.quad(T, x - lw / 2, y + lw / 2, lw, h - lw, c.c, a);
    this.quad(T, x + w - lw / 2, y + lw / 2, lw, h - lw, c.c, a);
  }

  clearRect() {}

  drawImage(img, a, b, c, d, e, f, g, h) {
    if (!img || !img.width || !img.height) return;
    const ent = this.texFor(img);
    if (e === undefined) this.quad(ent.tex, a, b, c === undefined ? img.width : c, d === undefined ? img.height : d, 0xffffff, this.globalAlpha);
    else this.quad(this.sub(ent, a, b, c, d), e, f, g, h, 0xffffff, this.globalAlpha);
  }

  // ---- paths (rarer: rings, cables, arrows); each fill or stroke becomes one pooled Graphics
  beginPath() { this.path = []; }
  moveTo(x, y) { this.path.push(['moveTo', x, y]); }
  lineTo(x, y) { this.path.push(['lineTo', x, y]); }
  arc(x, y, r, a0, a1, ccw) { this.path.push(['arc', x, y, r, a0, a1, !!ccw]); }
  rect(x, y, w, h) { this.path.push(['rect', x, y, w, h]); }
  closePath() { this.path.push(['closePath']); }

  shape(style, isFill) {
    const c = this.col(style), a = c.a * this.globalAlpha;
    if (!(a > 0) || !this.path.length) return;
    let g = this.gfx[this.gi];
    if (!g) { g = new this.P.Graphics(); this.gfx.push(g); }
    this.gi++;
    g.clear();
    const m = this.m;
    this.mat.set(m[0], m[1], m[2], m[3], m[4], m[5]);
    g.setFromMatrix(this.mat);
    for (const op of this.path) {
      if (op[0] === 'closePath') g.closePath();
      else if (op[0] === 'arc') g.arc(op[1], op[2], op[3], op[4], op[5], op[6]);
      else if (op[0] === 'rect') g.rect(op[1], op[2], op[3], op[4]);
      else g[op[0]](op[1], op[2]);
    }
    if (isFill) g.fill({ color: c.c, alpha: a });
    else g.stroke({ width: this.lineWidth, color: c.c, alpha: a });
    g.blendMode = this.globalCompositeOperation === 'lighter' ? 'add' : 'normal';
    this.list.push(g);
  }

  fill() { this.shape(this.fillStyle, true); }
  stroke() { this.shape(this.strokeStyle, false); }
}

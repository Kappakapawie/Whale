// Pixel-art look (CONFIG.pixelArt): a WebGL post-process over the finished world picture (before the speech, talk
// lane and HUD, which stay crisp). Built from the usual pixel-art shader tricks:
//  1. Resolution: each block of `size` screen px becomes one art pixel (its linear-filtered average). Flat areas take a
//     wider neighbourhood's average (`smooth`) so faint source texture never turns into speckle; a much brighter sample
//     wins (`keepBright`) so thin sonar lines, glows and sparks stay bright pixels.
//  2. Glow: bright pixels bleed a soft halo onto DARKER neighbours (never onto big bright areas like the sky) (`glow`, from lightness `glowFrom`, `glowRadius`
//     blocks), which the banding then turns into stepped pixel halos - like glowing mushrooms in pixel art.
//  3. Colour in OKLab/OKLCH (perceptual): lightness, chroma and hue are each snapped to steps (`lightSteps`,
//     `chromaSteps`, `hueSteps`). Dark noise has ~no chroma in OKLCH, so the hue can't jitter in the dark.
//  4. Hue-shifted ramps (`hueShift`): darker steps lean toward blue-violet, lighter ones toward warm yellow, the way
//     pixel artists build colour ramps.
//  5. Edges: on a strong lightness edge (`edge`) the darker side drops `outline` steps (a dark sprite outline) and the
//     brighter side gains `rim` steps (a rim highlight), so creatures and rocks read as crisp sprites.
//  6. Blacks are lifted to deep navy (`navy`, `lift`).
// The LINE renders (self-outline, holograms, sonar echo lines) are drawn on their own layer and get their own, finer
// pass (pixelLinePass): pixels of `lineSize`, colour in OKLCH bands, alpha (the fade) in `lineAlphaSteps` steps and a
// small stepped glow (`lineGlow`) - pixel art too, just at a higher pixel count so thin lines stay readable.
// Rendered at block resolution and scaled up with smoothing off. V toggles it. Without WebGL it does nothing.
const PIXEL = { gl: null, failed: false, line: null, lineFailed: false };
// shared GLSL: luminance and OKLab conversions (sRGB in/out)
const PIXEL_GLSL_LAB = `
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    vec3 toLab(vec3 c) {
      c = pow(max(c, 0.0), vec3(2.2));
      float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
      float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
      float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
      l = pow(l, 1.0 / 3.0); m = pow(m, 1.0 / 3.0); s = pow(s, 1.0 / 3.0);
      return vec3(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                  1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                  0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
    }
    vec3 fromLab(vec3 c) {
      float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
      float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
      float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
      l = l * l * l; m = m * m * m; s = s * s * s;
      vec3 r = vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
      return pow(clamp(r, 0.0, 1.0), vec3(1.0 / 2.2));
    }`;
const PIXEL_UNIFORMS = ['smoothK', 'keepBright', 'glow', 'glowFrom', 'glowRadius', 'lightSteps', 'chromaSteps', 'hueSteps',
  'hueShift', 'edge', 'outline', 'rim', 'saturation', 'lift', 'darkChroma', 'deepChroma', 'deepHue', 'bandHue', 'bandTop'];

function pixelInit() {
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: false, antialias: false });
  if (!gl) { PIXEL.failed = true; return null; }
  const vs = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  const fs = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D tex; uniform vec2 res; uniform vec2 ores; uniform float P; uniform vec3 navy;
    uniform float smoothK, keepBright, glow, glowFrom, glowRadius, lightSteps, chromaSteps, hueSteps, hueShift, edge, outline, rim, saturation, lift, darkChroma, deepChroma, deepHue, bandHue, bandTop;
    const float PI = 3.14159265;
    vec3 at(vec2 s) { return texture2D(tex, s / res).rgb; }
${PIXEL_GLSL_LAB}
    float angTo(float h, float t, float k) { float d = mod(t - h + PI, 2.0 * PI) - PI; return h + d * k; }
    void main() {
      vec2 blk = floor(gl_FragCoord.xy);
      // gl_FragCoord is bottom-up; the source canvas was uploaded flipped, so uv (0,0) is its bottom-left too
      vec2 base = vec2(blk.x * P, res.y - (ores.y - blk.y) * P), mid = base + 0.5 * P;
      // 1. the block's colour
      vec3 sum = vec3(0.0), hi = vec3(0.0); float hl = -1.0;
      for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { // 2x2 samples (at size 2: exactly the block's pixels)
        vec3 c = at(base + (vec2(float(i), float(j)) + 0.5) * P / 2.0); sum += c;
        float l = lum(c); if (l > hl) { hl = l; hi = c; }
      }
      vec3 col = sum / 4.0;
      // neighbours: only fetched when a feature that needs them is on (smoothing, outlines/rims) - saves texture reads
      vec3 nR = col, nL = col, nU = col, nD = col;
      if (smoothK > 0.0 || outline > 0.0 || rim > 0.0) {
        nR = at(mid + vec2(P, 0.0)); nL = at(mid - vec2(P, 0.0)); nU = at(mid + vec2(0.0, P)); nD = at(mid - vec2(0.0, P));
      }
      if (smoothK > 0.0) { // 0 = off (it smeared thin things)
        float W = 1.5 * P;
        vec3 wide = (at(mid + vec2(W, W)) + at(mid + vec2(-W, W)) + at(mid + vec2(W, -W)) + at(mid + vec2(-W, -W))
          + nR + nL + nU + nD + 2.0 * col) / 10.0;
        col = mix(wide, col, smoothstep(smoothK, 2.5 * smoothK, length(col - wide)));
      }
      col = mix(col, hi, smoothstep(keepBright, keepBright + 0.12, hl - lum(col)));
      // 2. glow from bright neighbours
      vec3 g = vec3(0.0); float own = max(lum(col), glowFrom);
      if (glow > 0.0) for (int k = 0; k < 8; k++) {
        float a = float(k) * PI / 4.0 + 0.39;
        for (int r = 1; r <= 2; r++) {
          vec3 c = at(mid + vec2(cos(a), sin(a)) * glowRadius * P * float(r) * 0.5);
          g += c * max(lum(c) - own, 0.0) / (1.0 - glowFrom) / float(r); // only light spilling from something BRIGHTER than here
        }
      }
      col += glow * g / 12.0; // 0 = off: a halo is a band of colour round things
      // 3-5. OKLCH bands, hue-shifted ramps, outlines and rims
      vec3 lab = toLab(col);
      float L = lab.x, C = length(lab.yz) * saturation, h = atan(lab.z, lab.y);
      float Lr = lum(col), en = max(max(lum(nR), lum(nL)), max(lum(nU), lum(nD))), ex = min(min(lum(nR), lum(nL)), min(lum(nU), lum(nD)));
      float st = 1.0 / lightSteps;
      if (en - Lr > edge) L -= outline * st;                                   // the dark side of an edge: outline
      else if (Lr - ex > edge && lum(nU) < Lr - edge * 0.5) L += rim * st;     // the lit top side: rim highlight
      L = clamp(floor(L * lightSteps + 0.5) / lightSteps, 0.0, 1.0);
      // darker, not greyer: the darkness overlay drains chroma, so give it back as the light drops (darkChroma) and
      // never let a dark band fall below a deep-sea colour (deepChroma at hue deepHue) - it fades into deep blue
      float dk = clamp(1.0 - L / 0.75, 0.0, 1.0);
      C *= 1.0 + darkChroma * dk;
      float minC = deepChroma * dk * clamp(L / 0.22, 0.0, 1.0);
      if (C < minC) { h = angTo(h, deepHue, 1.0 - C / minC); C = minC; }
      // colour shifts between bands: every lighter-to-darker step of a cool (water) colour turns its hue a little
      // further from cyan toward blue and violet (bandHue rad per unit of lightness below bandTop), so the bands read as
      // different colours all the way from the surface down, not just lighter and darker
      float cool = smoothstep(0.2, 0.7, cos(h + 2.1));
      h += bandHue * cool * (bandTop - L);
      // chroma steps are relative to the lightness, so the faint colour of a dark band isn't rounded down to grey
      float cs = 0.3 / chromaSteps * (0.3 + 0.7 * L); C = max(floor(C / cs + 0.5), C > cs * 0.2 ? 1.0 : 0.0) * cs;
      h = floor(h / (2.0 * PI) * hueSteps + 0.5) / hueSteps * 2.0 * PI;
      float sh = hueShift * clamp(abs(L - 0.55) * 2.0, 0.0, 1.0);
      h = L < 0.55 ? angTo(h, -1.65, sh) : angTo(h, 1.6, sh * 0.6); // shadows toward blue-violet, lights toward warm
      col = fromLab(vec3(L, C * cos(h), C * sin(h)));
      col = navy + col * (1.0 - navy * lift);
      gl_FragColor = vec4(col, 1.0);
    }`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('pixel shader:', gl.getShaderInfoLog(s)); return null; } return s; };
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) { PIXEL.failed = true; return null; }
  const prog = gl.createProgram(); gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('pixel shader link:', gl.getProgramInfoLog(prog)); PIXEL.failed = true; return null; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const u = {}; for (const n of ['tex', 'res', 'ores', 'P', 'navy', ...PIXEL_UNIFORMS]) u[n] = gl.getUniformLocation(prog, n);
  return (PIXEL.gl = { cv, gl, u });
}

// Called from drawGame once the world (and the darkness, echoes, vignette) is drawn: replaces it with the pixel version.
function pixelPass(ctx, game, W, H) {
  const C = CONFIG.pixelArt;
  if (!C.on || PIXEL.failed) return;
  const S = PIXEL.gl || pixelInit(); if (!S) return;
  const { cv, gl, u } = S, P = Math.max(2, C.size), ow = Math.ceil(W / P), oh = Math.ceil(H / P);
  if (cv.width !== ow || cv.height !== oh) { cv.width = ow; cv.height = oh; }
  gl.viewport(0, 0, ow, oh);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
  gl.uniform1i(u.tex, 0); gl.uniform2f(u.res, W, H); gl.uniform2f(u.ores, ow, oh); gl.uniform1f(u.P, P);
  gl.uniform3f(u.navy, C.navy[0] / 255, C.navy[1] / 255, C.navy[2] / 255);
  for (const n of PIXEL_UNIFORMS) gl.uniform1f(u[n], C[n === 'smoothK' ? 'smooth' : n]);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cv, 0, 0, ow * P, oh * P); ctx.restore();
}

// ---- the line layer: a transparent canvas the line renders draw into, pixelated finer and laid over the world
function pixelLineLayer(ctx, game, W, H) {
  const C = CONFIG.pixelArt;
  if (!C.on || PIXEL.failed || PIXEL.lineFailed || !PIXEL.gl) return null;
  let lc = game.lineCanvas;
  if (!lc) { lc = game.lineCanvas = document.createElement('canvas'); game.lineCtx = lc.getContext('2d'); }
  if (lc.width !== W || lc.height !== H) { lc.width = W; lc.height = H; }
  const l = game.lineCtx; l.setTransform(1, 0, 0, 1, 0, 0); l.clearRect(0, 0, W, H);
  l.setTransform(ctx.getTransform()); l.globalAlpha = 1; l.globalCompositeOperation = 'source-over';
  return l;
}
function pixelLineInit() {
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: false, antialias: false, alpha: true });
  if (!gl) { PIXEL.lineFailed = true; return null; }
  const vs = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  const fs = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D tex; uniform vec2 res; uniform vec2 ores; uniform float P;
    uniform float lightSteps, chromaSteps, hueSteps, saturation, alphaSteps, glow;
    const float PI = 3.14159265;
    ${PIXEL_GLSL_LAB}
    vec4 at(vec2 s) { return texture2D(tex, s / res); }
    void main() {
      vec2 blk = floor(gl_FragCoord.xy);
      vec2 base = vec2(blk.x * P, res.y - (ores.y - blk.y) * P), mid = base + 0.5 * P;
      vec4 hi = at(mid);
      if (P > 1.5) { float hs = -1.0; // bigger line pixels: the strongest of 2x2 samples
        for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
          vec4 c = at(base + (vec2(float(i), float(j)) + 0.5) * P / 2.0);
          float sc = c.a * (0.3 + lum(c.rgb)); if (sc > hs) { hs = sc; hi = c; }
        }
      }
      if (hi.a < 0.004 && glow <= 0.0) { gl_FragColor = vec4(0.0); return; } // empty: nothing to do
      float a = floor(hi.a * alphaSteps + 0.5) / alphaSteps;      // the fade, in steps; soft AA edges drop out: crisp pixels
      vec3 gc = vec3(0.0); float ga = 0.0;                         // glow from the line pixels around
      if (glow > 0.0) for (int k = 0; k < 8; k++) {
        float an = float(k) * PI / 4.0 + 0.39;
        for (int r = 1; r <= 2; r++) { vec4 c = at(mid + vec2(cos(an), sin(an)) * P * float(r) * 1.2); float w = c.a / float(r); gc += c.rgb * w; ga += w; }
      }
      vec3 col = a > 0.0 ? hi.rgb : (ga > 0.001 ? gc / ga : vec3(0.0));
      float outA = a > 0.0 ? a : floor(min(ga / 12.0 * glow, 0.5) * alphaSteps + 0.5) / alphaSteps;
      vec3 lab = toLab(col);
      float L = clamp(floor(lab.x * lightSteps + 0.5) / lightSteps, 0.0, 1.0);
      float C = length(lab.yz) * saturation, h = atan(lab.z, lab.y), cs = 0.3 / chromaSteps;
      C = floor(C / cs + 0.5) * cs; h = floor(h / (2.0 * PI) * hueSteps + 0.5) / hueSteps * 2.0 * PI;
      gl_FragColor = vec4(fromLab(vec3(L, C * cos(h), C * sin(h))), outA);
    }`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('pixel line shader:', gl.getShaderInfoLog(s)); return null; } return s; };
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) { PIXEL.lineFailed = true; return null; }
  const prog = gl.createProgram(); gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { PIXEL.lineFailed = true; return null; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const u = {}; for (const n of ['tex', 'res', 'ores', 'P', 'lightSteps', 'chromaSteps', 'hueSteps', 'saturation', 'alphaSteps', 'glow']) u[n] = gl.getUniformLocation(prog, n);
  return (PIXEL.line = { cv, gl, u });
}
// Pixelate the line layer (finer than the world) and lay it over the main canvas.
function pixelLinePass(ctx, game, W, H) {
  const C = CONFIG.pixelArt, lc = game.lineCanvas;
  const S = PIXEL.line || (PIXEL.lineFailed ? null : pixelLineInit());
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!S) { ctx.drawImage(lc, 0, 0); ctx.restore(); return; } // no shader: just the plain lines
  const { cv, gl, u } = S, P = Math.max(1, C.lineSize), ow = Math.ceil(W / P), oh = Math.ceil(H / P);
  if (cv.width !== ow || cv.height !== oh) { cv.width = ow; cv.height = oh; }
  gl.viewport(0, 0, ow, oh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lc);
  gl.uniform1i(u.tex, 0); gl.uniform2f(u.res, W, H); gl.uniform2f(u.ores, ow, oh); gl.uniform1f(u.P, P);
  gl.uniform1f(u.lightSteps, C.lightSteps * 1.5); gl.uniform1f(u.chromaSteps, C.chromaSteps); gl.uniform1f(u.hueSteps, C.hueSteps);
  gl.uniform1f(u.saturation, C.saturation); gl.uniform1f(u.alphaSteps, C.lineAlphaSteps); gl.uniform1f(u.glow, C.lineGlow);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  ctx.imageSmoothingEnabled = false; ctx.drawImage(cv, 0, 0, ow * P, oh * P); ctx.restore();
}

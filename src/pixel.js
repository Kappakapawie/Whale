// Pixel-art look (CONFIG.pixelArt): a WebGL post-process over the finished world picture (before the speech, talk
// lane and HUD, which stay crisp). Each block of `size` screen px becomes one art pixel:
//  - its colour is the block's (linear-filtered) average;
//  - in FLAT areas the colour comes from a wider neighbourhood instead (`smooth`), so faint texture/noise in the
//    source never turns into speckles or ragged band edges - flat water becomes clean bands;
//  - a MUCH brighter sample wins (`keepBright`): thin sonar lines, glows and sparks stay bright pixels;
//  - then the brightness is stepped into `levels` bands, keeping the hue and saturation as they are (no colour jitter
//    in the dark), and the blacks are lifted to a deep navy.
// Rendered at block resolution and scaled up with smoothing off, so it is cheap. V toggles it. Without WebGL it does nothing.
const PIXEL = { gl: null, failed: false };

function pixelInit() {
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
  if (!gl) { PIXEL.failed = true; return null; }
  const vs = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  const fs = `precision mediump float;
    uniform sampler2D tex; uniform vec2 res; uniform vec2 ores; uniform float P;
    uniform float lv, smth, keep, lift, sat, gam; uniform vec3 navy;
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    vec3 at(vec2 s) { return texture2D(tex, s / res).rgb; }
    void main() {
      vec2 blk = floor(gl_FragCoord.xy);
      // gl_FragCoord is bottom-up; the source canvas was uploaded flipped, so uv (0,0) is its bottom-left too
      vec2 base = vec2(blk.x * P, res.y - (ores.y - blk.y) * P), mid = base + 0.5 * P;
      vec3 sum = vec3(0.0), hi = vec3(0.0); float hl = -1.0;
      for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
        vec3 c = at(base + (vec2(float(i), float(j)) + 0.5) * P / 3.0); sum += c;
        float l = lum(c); if (l > hl) { hl = l; hi = c; }
      }
      vec3 col = sum / 9.0;
      // wide neighbourhood (about 4 blocks across): used where the picture is flat
      float W = 1.5 * P;
      vec3 wide = (at(mid + vec2(W, W)) + at(mid + vec2(-W, W)) + at(mid + vec2(W, -W)) + at(mid + vec2(-W, -W))
        + at(mid + vec2(2.0 * W, 0.0)) + at(mid - vec2(2.0 * W, 0.0)) + at(mid + vec2(0.0, 2.0 * W)) + at(mid - vec2(0.0, 2.0 * W)) + 2.0 * col) / 10.0;
      float dv = length(col - wide);
      col = mix(wide, col, smoothstep(smth, 2.5 * smth, dv));
      col = mix(col, hi, smoothstep(keep, keep + 0.12, hl - lum(col)));
      col = pow(col, vec3(gam));
      col = max(mix(vec3(lum(col)), col, sat), 0.0);
      float v = max(max(col.r, col.g), col.b);
      float vq = floor(v * lv + 0.5) / lv;
      col = v > 0.0005 ? col * (vq / v) : vec3(0.0);
      col = navy + col * (1.0 - navy * lift);
      gl_FragColor = vec4(col, 1.0);
    }`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('pixel shader:', gl.getShaderInfoLog(s)); return null; } return s; };
  const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) { PIXEL.failed = true; return null; }
  const prog = gl.createProgram(); gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { PIXEL.failed = true; return null; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const u = {}; for (const n of ['tex', 'res', 'ores', 'P', 'lv', 'smth', 'keep', 'lift', 'sat', 'gam', 'navy']) u[n] = gl.getUniformLocation(prog, n);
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
  gl.uniform1f(u.lv, C.levels); gl.uniform1f(u.smth, C.smooth); gl.uniform1f(u.keep, C.keepBright); gl.uniform1f(u.lift, C.lift);
  gl.uniform1f(u.sat, C.saturation); gl.uniform1f(u.gam, C.gamma);
  gl.uniform3f(u.navy, C.navy[0] / 255, C.navy[1] / 255, C.navy[2] / 255);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cv, 0, 0, ow * P, oh * P); ctx.restore();
}

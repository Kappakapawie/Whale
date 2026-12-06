const TAU = Math.PI * 2;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function wrapAngle(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
function angleDiff(a, b) { return wrapAngle(b - a); }
// Small seeded RNG (returns 0..1)
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// A natural cluster (CONFIG.cluster): one or more BIG items in the middle, MEDIUM ones on each side and SMALL ones
// outside those - big -> small toward the edges, with a random, uneven count per side (e.g. 2 medium + 1 small on the
// left, 1 medium + 3 small on the right). Returns [{ off, k }]: off = position in units of a big item's width (0 =
// cluster centre), k = size factor (1 big). rng defaults to Math.random.
function clusterLayout(rng) {
  const C = CONFIG.cluster, r = rng || Math.random, ri = ([a, b]) => a + Math.floor(r() * (b - a + 1)), out = [];
  const nb = ri(C.big), step = k => k * C.spacing;
  const kOf = t => C.scale[t] * (1 + (r() - 0.5) * 2 * C.jitter);
  let half = 0; // big ones side by side in the middle
  const bigs = []; for (let i = 0; i < nb; i++) bigs.push(kOf(0));
  const span = bigs.reduce((a, k) => a + step(k), 0) - step(bigs[0]) / 2 - step(bigs[nb - 1]) / 2;
  let x = -span / 2;
  bigs.forEach((k, i) => { if (i) x += (step(bigs[i - 1]) + step(k)) / 2; out.push({ off: x, k }); });
  half = span / 2;
  for (const side of [-1, 1]) {
    let edge = half + step(bigs[side < 0 ? 0 : nb - 1]) / 2; // the outer rim of the last big one
    for (let t = 1; t < C.scale.length; t++) {
      for (let n = ri(t === 1 ? C.mid : C.small); n > 0; n--) { const k = kOf(t);
        out.push({ off: side * (edge + step(k) / 2), k }); edge += step(k); }
    }
  }
  return out;
}
function hash(a, b) { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); }

// The sea surface (CONFIG.surface): a few travelling swells summed, with sharp crests and flat troughs (a Gerstner-
// like second harmonic, `steep`). Only the picture and the ships ride it; the physics still treats y = 0 as the surface.
function waveY(x, t) {
  const S = CONFIG.surface; let y = 0;
  for (const [A, L, c, ph] of S.waves) { const th = TAU / L * (x - c * t) + ph; y -= A * (Math.cos(th) + S.steep * Math.cos(2 * th)); }
  return y;
}
function waveSlope(x, t) { return (waveY(x + 2, t) - waveY(x - 2, t)) / 4; }
function waveMax() { const S = CONFIG.surface; return S.waves.reduce((m, w) => m + w[0], 0) * (1 + S.steep); }

// 1 at the surface, falling off exponentially with depth.
// Time of day: DAYLIGHT.k = 1 at midday, 0 at night (set every frame by Game.updateDay). Night lets less light into
// the water, so everything in lightAt (darkness, sight, stealth, glows) gets darker at night.
const DAYLIGHT = { k: 1 };
function lightAt(y) {
  const sun = CONFIG.dayNight.nightLight + (1 - CONFIG.dayNight.nightLight) * DAYLIGHT.k;
  return (y <= 0 ? 1 : Math.exp(-y / CONFIG.light.falloff)) * sun;
}

// Ray (o + t*d) vs segment AB. Returns t >= 0 or -1.
function raySeg(ox, oy, dx, dy, ax, ay, bx, by) {
  const sx = bx - ax, sy = by - ay;
  const den = dx * sy - dy * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const qx = ax - ox, qy = ay - oy;
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * dy - qy * dx) / den;
  return (t >= 0 && u >= 0 && u <= 1) ? t : -1;
}

// Local shapes face +x. Facing left mirrors vertically first so the back stays up.
function transformShape(shape, x, y, angle, scale = 1) {
  const flip = Math.cos(angle) < 0 ? -1 : 1;
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = new Array(shape.length);
  for (let i = 0; i < shape.length; i++) {
    const lx = shape[i][0] * scale, ly = shape[i][1] * scale * flip;
    out[i] = [x + lx * c - ly * s, y + lx * s + ly * c];
  }
  return out;
}

function closestOnSeg(px, py, ax, ay, bx, by) {
  const sx = bx - ax, sy = by - ay, l2 = sx * sx + sy * sy;
  const t = l2 ? clamp(((px - ax) * sx + (py - ay) * sy) / l2, 0, 1) : 0;
  return [ax + sx * t, ay + sy * t];
}

function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

// A "solid" is anything sonar can hit.
function makeSolid(kind, poly, owner = null) {
  const s = { kind, poly, bx: 0, by: 0, br: 0, owner };
  refreshSolid(s);
  return s;
}
function refreshSolid(s) {
  if (!s.poly.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of s.poly) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  s.bx = (x0 + x1) / 2; s.by = (y0 + y1) / 2;
  s.br = Math.hypot(x1 - x0, y1 - y0) / 2;
  s.x0 = x0; s.y0 = y0; s.x1 = x1; s.y1 = y1;
}

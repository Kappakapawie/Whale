// The Kraken: a gigantic deep-sea monster. Not food - a hazard and a discovery.
//
// It is scanned DIFFERENTLY from fish. Fish are learned per species by click count. The kraken's body is split
// into scan cells (every edge of the mantle polygon + every segment of every arm). A sonar ray that hits a cell
// reveals it permanently (whale.krakenKnown). Its hologram only ever shows the cells you have revealed, drawn
// in its current pose, so the monster is pieced together bit by bit as you sweep your sonar over it.
// It is "complete" at kraken.completeAt of all cells (some edges can always hide behind others).

// Mantle + head, normalized like other shapes (length 100 overall; the body takes x 0..50, arms trail into -x).
SHAPES.krakenBody = [[50, 0], [47, -6], [38, -11], [24, -13], [12, -12], [5, -9], [0, -10], [-4, -6],
                     [-4, 6], [0, 10], [5, 9], [12, 12], [24, 13], [38, 11], [47, 6]];

class Kraken {
  constructor(x, y) {
    const K = CONFIG.kraken;
    this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.angle = Math.random() < 0.5 ? 0 : Math.PI;
    this.yaw = this.angle; this.sx = Math.cos(this.yaw); this.tilt = 0; // 3D turning (see update)
    this.strike = null; this.strikeCd = rand(4, 8); this.warned = false; // the tentacle lash
    this.scale = K.length / 100; this.t = rand(0, 100);
    this.homeX = x; this.homeY = y; this.wx = x; this.wy = y; this.wt = 0;
    this.grabT = 0; this.dead = false; this.hp = K.hp;
    this.bodySolid = makeSolid('predator', [], this); this.bodySolid.part = 'body';
    this.armSolids = [];
    for (let a = 0; a < K.arms; a++) { const s = makeSolid('predator', [], this); s.part = 'arm' + a; this.armSolids.push(s); }
    this.solids = [this.bodySolid, ...this.armSolids];
    this.updatePolys();
  }

  static totalCells() { const K = CONFIG.kraken; return SHAPES.krakenBody.length + K.arms * K.armSegments; }

  // Local (normalized) arm centerline + half-widths for animation time t.
  // spreadY: arms fan out up/down when the kraken faces you head-on (a cheap 3D look)
  static armLocal(a, t, spreadY = 1) {
    const K = CONFIG.kraken, N = K.armSegments, f = a / (K.arms - 1);
    const baseY = lerp(-8, 8, f), spread = lerp(-0.55, 0.55, f);
    const len = (a === 2 || a === 5 ? 62 : 44 + hash(a, 3) * 10); // two long feeding tentacles
    const zf = kArmZ(a); // each arm also fans out in depth (toward / away from you)
    const pts = [[-2, baseY, zf * 0.25]], half = [];
    let x = -2, y = baseY;
    for (let k = 1; k <= N; k++) {
      const s = k / N;
      const ang = Math.PI + spread * (0.4 + s) + Math.sin(t * K.waveSpeed + a * 1.7 + s * 3.2) * K.waveAmp * s;
      x += Math.cos(ang) * len / N; y += Math.sin(ang) * len / N;
      pts.push([x, y * spreadY, zf * (0.25 + s)]);
    }
    for (let k = 0; k <= N; k++) half.push(lerp(2.4, 0.35, k / N));
    return { pts, half };
  }

  // Thin polygon around a centerline: left side base->tip, then right side tip->base.
  // Edge j maps to arm segment: j < N -> j; j == N (tip cap) -> N-1; then N+1+i -> N-1-i; last (base cap) -> 0.
  static armPoly({ pts, half }) {
    const L = [], R = [];
    for (let k = 0; k < pts.length; k++) {
      const p0 = pts[Math.max(0, k - 1)], p1 = pts[Math.min(pts.length - 1, k + 1)];
      let nx = -(p1[1] - p0[1]), ny = p1[0] - p0[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      L.push([pts[k][0] + nx * half[k], pts[k][1] + ny * half[k]]);
      R.push([pts[k][0] - nx * half[k], pts[k][1] - ny * half[k]]);
    }
    return [...L, ...R.reverse()];
  }
  static armEdgeToSegment(j) {
    const N = CONFIG.kraken.armSegments;
    if (j < N) return j;
    if (j === N) return N - 1;
    if (j <= 2 * N) return Math.max(0, 2 * N - j);
    return 0;
  }
  // Scan cell key for a ray hit on one of our solids at polygon edge j.
  static cellKey(solid, j) {
    return solid.part === 'body' ? `body:${j}` : `${solid.part}:${Kraken.armEdgeToSegment(j)}`;
  }

  // local -> world: x is foreshortened by the yaw (sx = cos(yaw): 1 side-on, ~0 head-on, negative facing left -
  // mirroring x keeps the back up), then pitched by the tilt
  xf(pts) { const P = krakenPose(this); return pts.map(p => kProj(P, p[0], p[1], p[2] || 0)); } // real 3D (krakenPose/kProj below)
  spreadY() { return 1 + 0.7 * (1 - Math.abs(Math.cos(this.yaw))); }
  static strikeArms() { return [2, 5]; } // the two long feeding tentacles

  updatePolys() {
    const K = CONFIG.kraken;
    this.bodySolid.poly = this.xf(SHAPES.krakenBody);
    refreshSolid(this.bodySolid);
    this.armWorld = [];
    const lashing = this.strike && this.strike.phase !== 'wind';
    for (let a = 0; a < K.arms; a++) {
      const s = this.armSolids[a];
      let arm;
      if (lashing && Kraken.strikeArms().includes(a)) arm = this.lashArm(a); // shooting out at you (world coords)
      else { const loc = Kraken.armLocal(a, this.t, this.spreadY()); arm = { pts: this.xf(loc.pts), half: loc.half.map(h => h * this.scale) }; }
      s.poly = Kraken.armPoly(arm); refreshSolid(s);
      this.armWorld.push(arm);
    }
  }

  // A lashing tentacle: a curve from its root on the body out to the tip, slightly sagging and rippling.
  lashArm(a) {
    const N = CONFIG.kraken.armSegments, tip = this.strike.tips[Kraken.strikeArms().indexOf(a)];
    const loc = Kraken.armLocal(a, this.t, this.spreadY()), base = this.xf([loc.pts[0]])[0];
    const dx = tip.x - base[0], dy = tip.y - base[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const pts = [];
    for (let k = 0; k <= N; k++) {
      const f = k / N, sag = Math.sin(f * Math.PI) * l * 0.12 * tip.side + Math.sin(this.t * 6 + f * 8) * 18 * f;
      pts.push([base[0] + dx * f + nx * sag, base[1] + dy * f + ny * sag]);
    }
    return { pts, half: loc.half.map(h => h * this.scale * 0.8) };
  }

  // The tentacle lash: wind up (tips glow), shoot out at you with limited tracking, then pull back.
  updateStrike(dt, game, d) {
    const K = CONFIG.kraken, w = game.whale;
    this.strikeCd -= dt;
    // it only lashes at a whale that hangs around: the linger clock fills while you are within range
    const inRange = w.alive && d < K.strikeRange * Math.max(1, w.size * 0.7);
    this.lingerT = clamp((this.lingerT || 0) + (inRange ? dt : -2 * dt), 0, K.lingerTime * 1.5);
    if (!this.strike) {
      if (this.lingerT < K.lingerTime) return;
      if (this.strikeCd > 0 || !w.alive || d > K.strikeRange * Math.max(1, w.size * 0.7) || d < K.length * 0.35) return;
      this.strike = { phase: 'wind', t: 0, tips: [] };
      if (!this.warned) { this.warned = true; game.say('Two glowing tentacle tips rear back in the dark - dodge!', 4, '#ffd166'); }
      return;
    }
    const S = this.strike; S.t += dt;
    if (S.phase === 'wind') {
      if (S.t < K.windup) return;
      S.phase = 'reach'; S.t = 0;
      S.tips = Kraken.strikeArms().map((a, i) => { // shot out from the tentacle roots, aimed at you
        const tp = this.armWorld[a].pts[0];
        return { x: tp[0], y: tp[1], a: Math.atan2(w.y - tp[1], w.x - tp[0]) + (i ? 0.25 : -0.25), side: i ? 1 : -1, hit: false };
      });
      return;
    }
    if (S.phase === 'reach') {
      let done = S.t > K.strikeReach / K.strikeSpeed * 1.6;
      for (const tip of S.tips) {
        const want = Math.atan2(w.y - tip.y, w.x - tip.x); // turns toward you, but slowly: a sharp dodge beats it
        tip.a += clamp(angleDiff(tip.a, want), -K.strikeTurn * dt, K.strikeTurn * dt);
        tip.x += Math.cos(tip.a) * K.strikeSpeed * dt; tip.y += Math.sin(tip.a) * K.strikeSpeed * dt;
        if (dist(tip.x, tip.y, this.x, this.y) > K.strikeReach) done = true;
        const ax = whaleAxis(w), c = closestOnSeg(tip.x, tip.y, ax[0], ax[1], ax[2], ax[3]);
        if (!tip.hit && w.alive && dist(tip.x, tip.y, c[0], c[1]) < 35 * w.bodyScale() + 30) {
          tip.hit = true; done = true;
          w.damage(K.strikeDamage, 'Speared by the Kraken\'s tentacles.', game);
          const a = Math.atan2(this.y - w.y, this.x - w.x);
          w.vx += Math.cos(a) * K.strikePull; w.vy += Math.sin(a) * K.strikePull;
          game.shake = Math.max(game.shake || 0, CONFIG.grab.shake * 1.5);
          game.say('The tentacles strike you!', 2, '#ffd166');
        }
      }
      if (done) { S.phase = 'retract'; S.t = 0; S.from = S.tips.map(t => ({ x: t.x, y: t.y })); }
      return;
    }
    // retract: the tips are pulled back to the body
    const f = Math.min(1, S.t / K.retract);
    Kraken.strikeArms().forEach((a, i) => {
      const loc = Kraken.armLocal(a, this.t, this.spreadY()), home = this.xf([loc.pts[loc.pts.length - 1]])[0], fr = S.from[i];
      S.tips[i].x = lerp(fr.x, home[0], f * f); S.tips[i].y = lerp(fr.y, home[1], f * f);
    });
    if (f >= 1) { this.strike = null; this.strikeCd = rand(K.strikeCooldown[0], K.strikeCooldown[1]); }
  }

  // Weak spots (CONFIG.kraken.weakSpots, local 3D points on the body): bite one and it hurts the Kraken; you slip off.
  weakSpots() { const P = krakenPose(this); return CONFIG.kraken.weakSpots.map(ws => ({ ...ws, p: kWeakPos(P, ws) })); }
  biteWeak(game) {
    const K = CONFIG.kraken, w = game.whale;
    if (this.biteT > 0) return false;
    const hit = this.weakSpots().find(ws => w.canReach(ws.p[0], ws.p[1], K.weakReach * this.scale));
    if (!hit) return false;
    this.biteT = K.biteCooldown;
    this.weakChain = game.time - (this.weakAtT || -99) < CONFIG.grab.weakChainTime ? (this.weakChain || 0) + 1 : 1; this.weakAtT = game.time;
    const m = chainMult(this.weakChain), dmg = w.stats.bite * CONFIG.perfection.weakMult * m;
    this.hp -= dmg;
    game.sfx.chomp(1); game.shake = Math.max(game.shake || 0, CONFIG.grab.shake);
    game.spawnGore(hit.p[0], hit.p[1], 60 * w.bodyScale(), 'inedible', 0, 0, true);
    game.popup(hit.p[0], hit.p[1] - 60, `${hit.name.toUpperCase()}!${m > 1 ? ` x${m}` : ''}  ${Math.max(0, Math.round(100 * this.hp / K.hp))}%`, '#ffe9a0');
    const a = Math.atan2(w.y - hit.p[1], w.x - hit.p[0]), v = CONFIG.grab.bootSpeed * Math.sqrt(w.size) * 0.7; // you slip off
    w.vx = Math.cos(a) * v; w.vy = Math.sin(a) * v;
    this.lingerT = K.lingerTime * 1.5; // it is furious: the lash is ready
    if (this.hp <= 0) krakenSlain(game, this);
    return true;
  }

  update(dt, game) {
    const K = CONFIG.kraken, w = game.whale;
    this.t += dt; this.grabT -= dt; this.biteT = (this.biteT || 0) - dt;
    const d = dist(this.x, this.y, w.x, w.y);
    let tx, ty, speed;
    if (w.alive && d < K.senseRange * Math.max(1, w.size * 0.7)) {
      // slowly turns toward and creeps closer to anything that comes near
      tx = w.x; ty = Math.max(w.y, K.depthMin); speed = K.huntSpeed;
    } else {
      this.wt -= dt;
      if (this.wt <= 0 || dist(this.x, this.y, this.wx, this.wy) < 100) {
        this.wx = this.homeX + rand(-1500, 1500);
        this.wy = Math.max(K.depthMin, game.world.floorAt(this.wx) - K.hover + rand(-300, 300));
        this.wt = rand(15, 30);
      }
      tx = this.wx; ty = this.wy; speed = K.speed;
    }
    const dx = tx - this.x, dy = ty - this.y, dl = Math.hypot(dx, dy) || 1;
    // A huge 3D animal: it turns its whole body slowly (yaw, through a head-on view) and only swims the way it faces.
    if (Math.abs(dx) > 250) this.yawTarget = dx > 0 ? 0 : Math.PI;
    if (this.yawTarget !== undefined) this.yaw += clamp(angleDiff(this.yaw, this.yawTarget), -K.turnRate * dt, K.turnRate * dt);
    const cy = Math.cos(this.yaw), lashing = this.strike && this.strike.phase !== 'wind';
    const k = Math.min(1, dt * 0.5), sp = lashing ? speed * 0.2 : speed;
    this.vx += (cy * Math.max(0, Math.sign(dx) * Math.sign(cy)) * sp * Math.min(1, Math.abs(dx) / 300) - this.vx) * k;
    this.vy += (dy / dl * sp * 0.7 - this.vy) * k;
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.y = Math.max(K.maxY, Math.min(this.y, game.world.floorAt(this.x) - K.hover * 0.5)); // never above 2000 m
    const sgn = cy >= 0 ? 1 : -1;
    this.sx = sgn * Math.max(0.22, Math.abs(cy));
    this.tilt = lerp(this.tilt, clamp(this.vy / Math.max(10, K.huntSpeed) * 0.25, -0.25, 0.25), Math.min(1, dt));
    this.tiltEff = this.tilt * sgn;
    this.angle = sgn > 0 ? this.tiltEff : Math.PI + this.tiltEff; // (for anything that only needs a heading)
    this.updatePolys();
    this.updateStrike(dt, game, d);

    if (!w.alive || d > K.length * 1.2 + 300 * w.size) return;
    if (this.biteWeak(game)) return; // your jaws on one of its weak spots
    // Arms grab whatever they touch: damage + drag toward the mantle. (Ruling the Abyss doesn't protect you from it.)
    let grabbed = false;
    for (let ai = 0; ai < this.armWorld.length; ai++) {
      const arm = this.armWorld[ai];
      if (lashing && Kraken.strikeArms().includes(ai)) continue; // the lashing tentacles hit with their tips (updateStrike)
      for (let k = 2; k < arm.pts.length && !grabbed; k++) {
        const p = arm.pts[k];
        if (dist(p[0], p[1], w.x, w.y) < 45 * w.size + arm.half[k] ||
            dist(p[0], p[1], w.head.x, w.head.y) < 25 * w.size + arm.half[k]) grabbed = true;
      }
      if (grabbed) break;
    }
    if (grabbed) {
      w.vx += (this.x - w.x) / (d || 1) * K.pull * dt; w.vy += (this.y - w.y) / (d || 1) * K.pull * dt;
      if (this.grabT <= 0) {
        w.damage(K.damage, 'Dragged into the abyss by the Kraken.', game);
        this.grabT = K.grabCooldown;
        game.say('The Kraken has you — swim away!', 2, '#ffd166');
      }
    }
  }
}

// The lashing tentacles' tips glow faintly (drawn after the darkness) - your only warning before they strike.
function drawKrakenLash(ctx, k, t, px) {
  if (!k.strike) return;
  const S = k.strike, tips = S.phase === 'wind' ? Kraken.strikeArms().map(a => { const p = k.armWorld[a].pts; return { x: p[p.length - 1][0], y: p[p.length - 1][1] }; }) : S.tips;
  const a = S.phase === 'wind' ? Math.min(1, S.t / CONFIG.kraken.windup) * (0.6 + 0.4 * Math.sin(t * 14)) : S.phase === 'reach' ? 1 : 0.5;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const tp of tips) { glowDot(ctx, tp.x, tp.y, Math.max(60, 26 * px), [255, 150, 110], 0.5 * a); glowDot(ctx, tp.x, tp.y, Math.max(12, 5 * px), [255, 230, 210], 0.9 * a); }
  ctx.restore();
}

// ---- 3D: the Kraken is a real 3D body. Local frame: x forward, y down, z toward the viewer (side-on). Its yaw turns
// it around the vertical axis (screen x = x cos(yaw) + z sin(yaw), foreshortened like Kraken.xf), then it pitches
// (tilt). Collision, sonar and the drawings all use this same projection, so what you see is what grabs you.
function krakenPose(o) {
  const yaw = o.yaw || 0, tilt = o instanceof Kraken ? (o.tiltEff || 0) : (o.tilt || 0);
  return { x: o.x, y: o.y, sx: o.sx ?? Math.cos(yaw), sy: Math.sin(yaw), cz: Math.cos(yaw), c: Math.cos(tilt), s: Math.sin(tilt), S: o.scale };
}
function kProj(P, lx, ly, lz) {
  const px = (lx * P.sx + lz * P.sy) * P.S, py = ly * P.S;
  return [P.x + px * P.c - py * P.s, P.y + px * P.s + py * P.c];
}
function kDepth(P, lx, lz) { return -lx * P.sy + lz * P.cz; } // + = toward you
// a weak spot in the world (its z is on the side of the body that faces you, like the eye)
function kWeakPos(P, ws) { return kProj(P, ws.at[0], ws.at[1], ws.at[2] * (P.cz >= 0 ? 1 : -1)); }
function kArmZ(a) { return Math.cos(a * 2.1 + 0.4) * CONFIG.kraken.armFanZ; }

// The mantle as a lofted mesh: rings along x from the body profile (SHAPES.krakenBody), round in z.
let KRAKEN_RINGS = null;
function krakenRings() {
  if (KRAKEN_RINGS) return KRAKEN_RINGS;
  const B = SHAPES.krakenBody, top = B.filter(p => p[1] <= 0).sort((a, b) => a[0] - b[0]), bot = B.filter(p => p[1] >= 0).sort((a, b) => a[0] - b[0]);
  const at = (L, x) => { for (let i = 0; i < L.length - 1; i++) if (x >= L[i][0] && x <= L[i + 1][0]) return lerp(L[i][1], L[i + 1][1], (x - L[i][0]) / ((L[i + 1][0] - L[i][0]) || 1)); return x < L[0][0] ? L[0][1] : L[L.length - 1][1]; };
  KRAKEN_RINGS = [50, 48.5, 46, 42, 37, 31, 24, 18, 12, 8, 5, 2, 0, -2, -4].map(x => {
    const t = at(top, x), b = at(bot, x), hh = (b - t) / 2;
    return { x, yc: (t + b) / 2, hh, zw: hh * 0.95 };
  });
  return KRAKEN_RINGS;
}
const K_LIGHT = (() => { const l = [-0.35, -0.8, 0.5], n = Math.hypot(...l); return l.map(q => q / n); })();
// Visible mantle quads, far to near: { pts (world), lam (0..1 light), z }
function krakenMantleQuads(P) {
  const R = krakenRings(), N = 16, out = [];
  const view = (lx, ly, lz) => [lx * P.cz + lz * P.sy, ly, -lx * P.sy + lz * P.cz];
  const ring = R.map(r => { const a = []; for (let j = 0; j < N; j++) { const th = j / N * TAU; a.push([r.x, r.yc - r.hh * Math.cos(th), r.zw * Math.sin(th)]); } return a; });
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < N; j++) {
    const q = [ring[i][j], ring[i][(j + 1) % N], ring[i + 1][(j + 1) % N], ring[i + 1][j]];
    const v = q.map(p => view(...p));
    const ux = v[2][0] - v[0][0], uy = v[2][1] - v[0][1], uz = v[2][2] - v[0][2];
    const wx = v[3][0] - v[1][0], wy = v[3][1] - v[1][1], wz = v[3][2] - v[1][2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const cx = (q[0][0] + q[2][0]) / 2, cyc = (R[i].yc + R[i + 1].yc) / 2;
    const o = view((q[0][0] + q[2][0]) / 2 - cx, (q[0][1] + q[2][1]) / 2 - cyc, (q[0][2] + q[2][2]) / 2); // outward
    if (nx * o[0] + ny * o[1] + nz * o[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
    if (nz < -0.05) continue; // facing away
    const lam = Math.max(0, nx * K_LIGHT[0] + ny * K_LIGHT[1] + nz * K_LIGHT[2]);
    out.push({ pts: q.map(p => kProj(P, ...p)), lam, z: (v[0][2] + v[2][2]) / 2 });
  }
  return out.sort((a, b) => a.z - b.z);
}
// the visible eye: on the side of the head that faces you
function krakenEye(P) { return { z: 9 * (P.cz >= 0 ? 1 : -1) }; }

// A tapered tube along a world-space centerline: per segment the quad between its sides.
function kSegQuad(pts, half, k) {
  const A = pts[k], B = pts[k + 1], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  return { A, B, nx, ny, ha: half[k], hb: half[k + 1],
           q: [[A[0] + nx * half[k], A[1] + ny * half[k]], [B[0] + nx * half[k + 1], B[1] + ny * half[k + 1]],
               [B[0] - nx * half[k + 1], B[1] - ny * half[k + 1]], [A[0] - nx * half[k], A[1] - ny * half[k]]] };
}

// Lit drawing (before the darkness overlay): a shaded 3D body - you will see it only in some light down there.
function drawKrakenBody(ctx, k) {
  const P = krakenPose(k), base = [92, 44, 58], K = CONFIG.kraken;
  const shade = f => `rgb(${Math.min(255, base[0] * f) | 0},${Math.min(255, base[1] * f) | 0},${Math.min(255, base[2] * f) | 0})`;
  const arm = a => { // a tube: dark body, a lighter top band, a highlight, pale suckers underneath
    const { pts, half } = k.armWorld[a];
    ctx.lineCap = 'round';
    for (let i = 0; i < pts.length - 1; i++) {
      const s = kSegQuad(pts, half, i), w = s.ha + s.hb;
      ctx.strokeStyle = shade(0.55); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(s.A[0], s.A[1]); ctx.lineTo(s.B[0], s.B[1]); ctx.stroke();
      ctx.strokeStyle = shade(1.0); ctx.lineWidth = w * 0.5;
      ctx.beginPath(); ctx.moveTo(s.A[0], s.A[1] - s.ha * 0.3); ctx.lineTo(s.B[0], s.B[1] - s.hb * 0.3); ctx.stroke();
      ctx.strokeStyle = shade(1.6); ctx.lineWidth = w * 0.14;
      ctx.beginPath(); ctx.moveTo(s.A[0], s.A[1] - s.ha * 0.55); ctx.lineTo(s.B[0], s.B[1] - s.hb * 0.55); ctx.stroke();
      ctx.fillStyle = '#d6aab0'; ctx.beginPath(); ctx.arc((s.A[0] + s.B[0]) / 2, (s.A[1] + s.B[1]) / 2 + s.ha * 0.55, Math.max(1, s.ha * 0.26), 0, TAU); ctx.fill();
    }
  };
  const order = [...Array(K.arms).keys()].map(a => ({ a, z: kDepth(P, -20, kArmZ(a) * 0.7) })).sort((p, q) => p.z - q.z);
  for (const o of order) if (o.z < 0) arm(o.a);
  for (const q of krakenMantleQuads(P)) { ctx.fillStyle = shade(0.35 + 0.95 * q.lam); tracePoly(ctx, q.pts); ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke(); }
  const e = kProj(P, 40, -4, krakenEye(P).z), r = 3.4 * P.S;
  ctx.fillStyle = '#d9a441'; ctx.beginPath(); ctx.arc(e[0], e[1], r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#120a0c'; ctx.beginPath(); ctx.ellipse(e[0], e[1], r * 0.8, r * 0.25, 0, 0, TAU); ctx.fill();
  for (const o of order) if (o.z >= 0) arm(o.a);
}

// Hologram of the kraken from a sonar snapshot, in 3D: only the scan cells in m.known are drawn, in the pose the
// monster had when the click hit it. Revealed mantle edges reveal the shaded mesh around them; revealed arm segments
// are wireframe tubes (cross-section rings) with suckers. Once fully scanned (m.done) its WEAK SPOTS show as crosshairs.
function drawKrakenModel(ctx, m, col, a, px, time = 0) {
  const K = CONFIG.kraken, P = krakenPose(m), body = SHAPES.krakenBody;
  // --- mantle
  const known = [];
  for (let j = 0; j < body.length; j++) if (m.known.has(`body:${j}`)) known.push(j);
  if (known.length) {
    ctx.save();
    if (known.length < body.length) { // only patches around the revealed edges
      ctx.beginPath();
      for (const j of known) {
        const A = body[j], B = body[(j + 1) % body.length], c = kProj(P, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, 0);
        const r = Math.max(7, Math.hypot(B[0] - A[0], B[1] - A[1]) * 0.9) * P.S;
        ctx.moveTo(c[0] + r, c[1]); ctx.arc(c[0], c[1], r, 0, TAU);
      }
      ctx.clip();
    }
    ctx.lineWidth = px;
    for (const q of krakenMantleQuads(P)) {
      ctx.fillStyle = col(a * (0.03 + 0.3 * q.lam)); tracePoly(ctx, q.pts); ctx.fill();
      ctx.strokeStyle = col(a * (0.12 + 0.3 * q.lam)); ctx.stroke();
    }
    const e = kProj(P, 40, -4, krakenEye(P).z);
    ctx.strokeStyle = col(a * 0.8); ctx.lineWidth = 1.4 * px; ctx.beginPath(); ctx.arc(e[0], e[1], 3.4 * P.S, 0, TAU); ctx.stroke();
    ctx.restore();
    ctx.lineWidth = 1.6 * px; ctx.strokeStyle = col(a);
    for (const j of known) {
      const A = kProj(P, ...body[j], 0), B = kProj(P, ...body[(j + 1) % body.length], 0);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    }
  }
  // --- arms: revealed segments as 3D wireframe tubes
  const tube = (i, pts, half) => {
    for (let k = 0; k < pts.length - 1; k++) {
      if (!m.known.has(`arm${i}:${k}`)) continue;
      const s = kSegQuad(pts, half, k);
      ctx.fillStyle = col(a * 0.14); tracePoly(ctx, s.q); ctx.fill();
      ctx.strokeStyle = col(a * 0.8); ctx.lineWidth = 1.2 * px;
      ctx.beginPath(); ctx.moveTo(...s.q[0]); ctx.lineTo(...s.q[1]); ctx.moveTo(...s.q[3]); ctx.lineTo(...s.q[2]); ctx.stroke();
      ctx.strokeStyle = col(a * 0.45); ctx.lineWidth = px; // a cross-section ring: the tube is round
      ctx.beginPath(); ctx.ellipse(s.A[0], s.A[1], Math.max(px, s.ha), Math.max(px, s.ha * 0.35), Math.atan2(s.ny, s.nx), 0, TAU); ctx.stroke();
      ctx.fillStyle = col(a * 0.6);
      ctx.beginPath(); ctx.arc((s.A[0] + s.B[0]) / 2 - s.nx * s.ha * 0.5, (s.A[1] + s.B[1]) / 2 - s.ny * s.ha * 0.5, Math.max(1.5 * px, s.ha * 0.22), 0, TAU); ctx.fill();
    }
  };
  for (let i = 0; i < K.arms; i++) {
    if (m.lash && m.lash[i]) continue;
    const loc = Kraken.armLocal(i, m.animT, m.spreadY || 1);
    tube(i, loc.pts.map(p => kProj(P, p[0], p[1], p[2] || 0)), loc.half.map(h => h * P.S));
  }
  if (m.lash) for (const i in m.lash) tube(i, m.lash[i].pts, m.lash[i].half); // a tentacle caught mid-lash
  // --- weak spots, once the image is complete
  if (m.done) {
    for (const ws of K.weakSpots) {
      const p = kWeakPos(P, ws), R = (7 + 3 * Math.sin(time * 5)) * px + 2.2 * P.S;
      ctx.strokeStyle = `rgba(255,233,160,${Math.min(1, a * 1.6).toFixed(3)})`; ctx.lineWidth = 2 * px;
      ctx.beginPath(); ctx.arc(p[0], p[1], R, 0, TAU); ctx.stroke();
      for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2 + time * 0.8;
        ctx.beginPath(); ctx.moveTo(p[0] + Math.cos(an) * R * 1.3, p[1] + Math.sin(an) * R * 1.3); ctx.lineTo(p[0] + Math.cos(an) * R * 2, p[1] + Math.sin(an) * R * 2); ctx.stroke(); }
      ctx.fillStyle = `rgba(255,233,160,${Math.min(1, a * 1.4).toFixed(3)})`; ctx.font = `bold ${11 * px}px system-ui, sans-serif`; ctx.textAlign = 'center';
      ctx.fillText(ws.name.toUpperCase(), p[0], p[1] - R * 2.3);
    }
  }
}

// The Kraken falls: a huge reward, and it never comes back.
function krakenSlain(game, k) {
  const K = CONFIG.kraken, w = game.whale;
  k.dead = true; game.kraken = null; game.krakenSlain = true;
  w.points += K.slayPoints; w.score += K.slayScore;
  w.energy = w.stats.maxEnergy; w.health = Math.min(w.stats.maxHealth, w.health + w.stats.maxHealth * 0.5);
  game.spawnGore(k.x, k.y, k.scale * 25, 'inedible');
  game.sonar.models = game.sonar.models.filter(m => m.owner !== k); game.sonar.echoes = game.sonar.echoes.filter(e => e.owner !== k);
  game.popup(k.x, k.y - k.scale * 20, 'THE KRAKEN IS DEAD', '#ffd166');
  game.say(`You slew the KRAKEN! +${K.slayPoints} upgrade points`, 8, '#ffd166');
  game.sfx.crash && game.sfx.crash();
}

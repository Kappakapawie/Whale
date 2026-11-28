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
    this.grabT = 0; this.dead = false;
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
    const pts = [[-2, baseY]], half = [];
    let x = -2, y = baseY;
    for (let k = 1; k <= N; k++) {
      const s = k / N;
      const ang = Math.PI + spread * (0.4 + s) + Math.sin(t * K.waveSpeed + a * 1.7 + s * 3.2) * K.waveAmp * s;
      x += Math.cos(ang) * len / N; y += Math.sin(ang) * len / N;
      pts.push([x, y * spreadY]);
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
  xf(pts) {
    const c = Math.cos(this.tiltEff || 0), s = Math.sin(this.tiltEff || 0), S = this.scale, sx = this.sx;
    return pts.map(([lx, ly]) => { const px = lx * sx * S, py = ly * S; return [this.x + px * c - py * s, this.y + px * s + py * c]; });
  }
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
      if (this.strikeCd > 0 || !w.alive || w.apex.has('abyss') || d > K.strikeRange * Math.max(1, w.size * 0.7) || d < K.length * 0.35) return;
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

  update(dt, game) {
    const K = CONFIG.kraken, w = game.whale;
    this.t += dt; this.grabT -= dt;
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

    // Arms grab whatever they touch: damage + drag toward the mantle.
    if (!w.alive || d > K.length * 1.2 + 300 * w.size || w.apex.has('abyss')) return; // a ruler of the Abyss is left alone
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

// Lit drawing (before the darkness overlay): a dark mass you will practically never see this deep.
function drawKrakenBody(ctx, k) {
  ctx.fillStyle = '#2a2026'; tracePoly(ctx, k.bodySolid.poly); ctx.fill();
  for (const s of k.armSolids) { tracePoly(ctx, s.poly); ctx.fill(); }
}

// Hologram of the kraken from a sonar snapshot: only the scan cells in m.known are drawn, in the pose the
// monster had when the click hit it. Revealed mantle edges reveal the shaded body around them; revealed arm
// segments are drawn as 3D tubes with suckers.
function drawKrakenModel(ctx, m, col, a, px) {
  const K = CONFIG.kraken, lw = px / m.scale;
  ctx.save();
  ctx.translate(m.x, m.y); ctx.rotate(m.tilt || 0); ctx.scale(m.scale * (m.sx ?? 1), m.scale); // the pose at the click (Kraken.xf)
  const body = SHAPES.krakenBody;

  // --- mantle: clip to patches around revealed edges
  const known = [];
  for (let j = 0; j < body.length; j++) if (m.known.has(`body:${j}`)) known.push(j);
  if (known.length) {
    ctx.save();
    if (known.length < body.length) {
      ctx.beginPath();
      for (const j of known) {
        const A = body[j], B = body[(j + 1) % body.length];
        const r = Math.max(7, Math.hypot(B[0] - A[0], B[1] - A[1]) * 0.9);
        ctx.moveTo((A[0] + B[0]) / 2 + r, (A[1] + B[1]) / 2);
        ctx.arc((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, r, 0, TAU);
      }
      ctx.clip();
    }
    const g = ctx.createLinearGradient(0, -13, 0, 13);
    g.addColorStop(0, col(a * 0.35)); g.addColorStop(1, col(a * 0.04));
    ctx.fillStyle = g; tracePoly(ctx, body); ctx.fill();
    ctx.lineWidth = lw; ctx.strokeStyle = col(a * 0.45);
    const { ribs } = shapeRibs('krakenBody');
    for (const r of ribs) {
      const half = (r[2] - r[1]) / 2;
      ctx.beginPath(); ctx.ellipse(r[0], r[1] + half, half * 0.3, half, 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    ctx.lineWidth = lw * 1.6; ctx.strokeStyle = col(a);
    for (const j of known) {
      const A = body[j], B = body[(j + 1) % body.length];
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    }
  }

  // --- arms: revealed segments as tubes
  ctx.lineCap = 'round';
  for (let i = 0; i < K.arms; i++) {
    if (m.lash && m.lash[i]) continue; // lashing tentacles: drawn in world coordinates below
    const { pts, half } = Kraken.armLocal(i, m.animT, m.spreadY || 1);
    for (let k = 0; k < pts.length - 1; k++) {
      if (!m.known.has(`arm${i}:${k}`)) continue;
      const A = pts[k], B = pts[k + 1], hw = (half[k] + half[k + 1]) / 2;
      ctx.strokeStyle = col(a * 0.25); ctx.lineWidth = hw * 2;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.strokeStyle = col(a * 0.8); ctx.lineWidth = lw * 1.4;
      ctx.beginPath(); ctx.moveTo(A[0], A[1] - hw * 0.6); ctx.lineTo(B[0], B[1] - hw * 0.6); ctx.stroke();
      ctx.fillStyle = col(a * 0.6); // suckers
      ctx.beginPath(); ctx.arc((A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + hw * 0.5, Math.max(lw * 1.5, hw * 0.25), 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
  if (m.lash) for (const i in m.lash) { // a tentacle caught mid-lash
    const { pts, half } = m.lash[i];
    ctx.lineCap = 'round';
    for (let k = 0; k < pts.length - 1; k++) {
      if (!m.known.has(`arm${i}:${k}`)) continue;
      const A = pts[k], B = pts[k + 1];
      ctx.strokeStyle = col(a * 0.3); ctx.lineWidth = (half[k] + half[k + 1]);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.strokeStyle = col(a * 0.85); ctx.lineWidth = px * 1.4;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    }
  }
}

// Balloon outposts (CONFIG.outpost): rare balloons that look almost like real hot-air balloons, anchored to the seabed
// by a long line, guarded by a few small divers in very heavy diving suits. The divers are edible, but they shoot
// harpoons at you; fight them for more than outpost.callSubAfter s and a submarine comes to help them. Beat them all and
// you can swim into the balloon and harvest its special energy - cosmic energy that pulses from the bottom to the top of
// the envelope. Both the balloon and the divers can be echo-locked (learned quickly: outpost.scans).

(function () { // shapes (local coordinates, upright; they never turn)
  const env = [];
  for (let i = 0; i <= 12; i++) { const f = -Math.PI + Math.PI * i / 12; env.push([120 * Math.cos(f), -30 + 130 * Math.sin(f)]); } // round top
  const right = [];
  for (let i = 1; i <= 6; i++) { const k = i / 6; right.push([28 + 92 * Math.pow(Math.cos(k * Math.PI / 2), 1.1), -30 + 125 * k]); } // taper to the mouth
  const left = right.map(([x, y]) => [-x, y]).reverse();
  SHAPES.balloon = [...env, ...right, [20, 128], [32, 130], [32, 165], [-32, 165], [-32, 130], [-20, 128], ...left];
  SHAPES.diver = [[0, -37], [9, -34], [13, -25], [11, -15], [17, -12], [17, 16], [13, 18], [13, 33], [-13, 33], [-13, 18],
                  [-17, 16], [-17, -12], [-11, -15], [-13, -25], [-9, -34]];
})();

class Balloon extends Creature {
  constructor(ax, ay, line) {
    const O = CONFIG.outpost;
    super('human', 'balloon', ax, ay - line, O.balloonScale);
    this.angle = 0; this.length = 330 * O.balloonScale; this.ax = ax; this.ay = ay; this.line = line;
    this.baseX = ax; this.baseY = ay - line; this.t = rand(0, 10); this.look = Math.floor(rand(0, O.look.variants));
    this.lineSolid = makeSolid('terrain', [], null);
    this.updatePoly();
  }
  bottom() { return [this.x, this.y + 165 * this.scale]; } // the basket, where the line is tied
  update(dt) {
    this.t += dt;
    const nx = this.baseX + Math.sin(this.t * 0.31) * 26, ny = this.baseY + Math.sin(this.t * 0.47) * 10; // tugs at its line
    this.vx = (nx - this.x) / Math.max(dt, 1e-3); this.vy = (ny - this.y) / Math.max(dt, 1e-3);
    this.x = nx; this.y = ny; this.angle = Math.sin(this.t * 0.31) * 0.04;
    this.updatePoly();
    const [bx, by] = this.bottom(), e = 4;
    this.lineSolid.poly = [[bx - e, by], [bx + e, by], [this.ax + e, this.ay], [this.ax - e, this.ay]];
    refreshSolid(this.lineSolid);
  }
}

class Diver extends Creature {
  constructor(o, i) {
    const O = CONFIG.outpost;
    super('human', 'diver', o.balloon.x, o.balloon.y, O.diverScale);
    this.angle = 0; this.length = 70 * O.diverScale; this.o = o; this.face = 1;
    this.orbitA = i / O.divers * TAU + rand(-0.3, 0.3); this.orbitR = rand(O.orbit[0], O.orbit[1]);
    this.x = o.balloon.x + Math.cos(this.orbitA) * this.orbitR; this.y = o.balloon.y + 120 + Math.sin(this.orbitA) * this.orbitR * 0.6;
    this.cool = rand(1, O.harpoonCooldown); this.t = rand(0, 10);
    this.updatePoly();
  }
  bodyRadius() { return this.length * 0.3; }
  update(dt, game) {
    const O = CONFIG.outpost, w = game.whale, b = this.o.balloon;
    this.t += dt; this.cool -= dt;
    const d = dist(this.x, this.y, w.x, w.y), aware = w.alive && d < (O.sense + O.sensePerSize * w.size);
    this.aware = aware;
    let tx, ty, speed = O.diverSpeed;
    if (aware) { // hold position near the balloon, back away from your jaws, face you and shoot
      this.face = w.x > this.x ? 1 : -1;
      const keep = O.keepAway * w.bodyScale();
      if (d < keep) { tx = this.x + (this.x - w.x); ty = this.y + (this.y - w.y); speed *= 1.3; }
      else { this.orbitA += dt * 0.15; tx = b.x + Math.cos(this.orbitA) * this.orbitR; ty = b.y + 120 + Math.sin(this.orbitA) * this.orbitR * 0.6; }
      const reach = O.fireRange * Math.sqrt(w.size);
      if (this.cool <= 0 && d < reach) {
        const lead = d / O.harpoonSpeed; // aims a little ahead of you
        const a = Math.atan2(w.y + (w.vy || 0) * lead * 0.6 - this.y, w.x + (w.vx || 0) * lead * 0.6 - this.x);
        const h = new Harpoon(this.x, this.y - 10, a + rand(-1, 1) * O.harpoonSpread, O.harpoonSpeed);
        h.damage = O.harpoonDamage; h.reason = 'Harpooned by a diver.'; h.from = this;
        game.harpoons.push(h);
        game.sfx.harpoon(clamp(1 - d / reach, 0.25, 0.8));
        this.cool = O.harpoonCooldown * rand(0.75, 1.25);
      }
    } else { // drift slowly around the balloon on their air hoses
      this.orbitA += dt * 0.08;
      tx = b.x + Math.cos(this.orbitA) * this.orbitR; ty = b.y + 120 + Math.sin(this.orbitA) * this.orbitR * 0.6;
      if (Math.abs(tx - this.x) > 5) this.face = tx > this.x ? 1 : -1;
    }
    const dx = tx - this.x, dy = ty - this.y, dl = Math.hypot(dx, dy) || 1, v = Math.min(speed, dl * 1.5);
    const k = Math.min(1, 1.5 * dt); // heavy suits: sluggish
    this.vx += (dx / dl * v - this.vx) * k; this.vy += (dy / dl * v - this.vy) * k;
    this.x += this.vx * dt; this.y += this.vy * dt + Math.sin(this.t * 1.3) * 3 * dt;
    const r = game.world.resolveCircle(this.x, this.y, this.bodyRadius());
    if (r.hit) { this.x = r.x; this.y = r.y; }
    this.angle = 0; this.updatePoly();
  }
}

// ------------------------------------------------------------------ the outposts around you
function manageOutposts(game, dt) {
  const O = CONFIG.outpost, w = game.whale, D = game.despawnRadius();
  game.outposts = (game.outposts || []).filter(o => dist(o.balloon.x, o.balloon.y, w.x, w.y) < D * 1.3);
  game.outpostCd = (game.outpostCd || O.firstAfter) - dt;
  if (game.outposts.length) { game.outpostCd = Math.max(game.outpostCd, O.cooldown); return; }
  if (game.outpostCd > 0 || game.cosmic) return;
  game.outpostCd = O.checkEvery;
  if (Math.random() > O.chance) return;
  const R = game.activeRadius(), half = game.cw / (2 * game.cam.z);
  for (let tries = 0; tries < 12; tries++) {
    const x = w.x + (Math.random() < 0.5 ? -1 : 1) * rand(half + 300, Math.max(half + 400, R * 0.9));
    if (Math.abs(x) < O.notNearStart) continue;
    // it is always anchored to the bottom - the VEIL: only over open ocean, where the Veil lies above the seabed, and the
    // anchor is a harvester rig drilling into the barrier for its energy (look.rig)
    const VY = CONFIG.neon.barrierY, H = O.look.rig;
    if (Math.min(game.world.floorAt(x - H.clear), game.world.floorAt(x), game.world.floorAt(x + H.clear)) < VY + 50) continue;
    const anchorY = VY - H.top, by = rand(O.minY, O.maxY), line = anchorY - by;
    if (game.world.blocked(x, by) || game.world.blocked(x, by - 160)) continue;
    const o = { balloon: new Balloon(x, anchorY, line), divers: [], fightT: 0, subCalled: false, state: 'guarded', harvestT: 0, t: 0 };
    for (let i = 0; i < O.divers; i++) o.divers.push(new Diver(o, i));
    game.outposts.push(o); game.outpostCd = O.cooldown;
    return;
  }
}

function updateOutposts(game, dt) {
  const O = CONFIG.outpost, w = game.whale;
  manageOutposts(game, dt);
  for (const o of game.outposts) {
    o.t += dt;
    o.balloon.update(dt);
    for (const d of o.divers) d.update(dt, game);
    // eating a diver: a heavy, crunchy snack
    for (const d of o.divers) {
      if (d.dead || !w.alive || !w.canReach(d.x, d.y, d.bodyRadius())) continue;
      d.dead = true; game.sfx.chomp(0.6); game.spawnGore(d.x, d.y, d.bodyRadius(), 'old');
      w.energy = Math.min(w.stats.maxEnergy, w.energy + O.diverEnergy); w.mass += O.diverMass; w.score += O.diverScore; w.eaten++;
      game.popup(d.x, d.y - 30, 'DIVER', '#ffd166');
      raiseWarAlert(game);
    }
    o.divers = o.divers.filter(d => !d.dead);
    if (o.state === 'guarded') {
      if (o.divers.some(d => d.aware)) o.fightT += dt; else o.fightT = Math.max(0, o.fightT - dt * 0.25);
      if (!o.subCalled && o.fightT > O.callSubAfter) { o.subCalled = true; callOutpostSub(game, o); }
      if (!o.divers.length) {
        o.state = 'open';
        game.say('The divers are gone. Bite the balloon\'s glowing weak point (its mouth) and hold on to drink its energy.', 5, '#d8b8ff');
      }
    }
    if (o.state !== 'spent') { // the balloon's WEAK POINT (its mouth): bite and hold it to drink its energy - it never hurts you
      const b = o.balloon, H = O.harvest, wp = balloonWeakPoint(b);
      const on = w.alive && w.canReach(wp[0], wp[1], H.weakReach * b.scale);
      o.absorbing = on;
      if (on) {
        raiseWarAlert(game);
        if (!o.harvestT) game.say('You bite into the balloon\'s weak point - hold on and drink its energy.', 3, '#d8b8ff');
        const k = dt / H.time;
        o.harvestT += dt;
        w.energy = Math.min(w.stats.maxEnergy, w.energy + w.stats.maxEnergy * k);
        w.health = Math.min(w.stats.maxHealth, w.health + w.stats.maxHealth * H.heal * k);
        if (Math.random() < dt * 30) (o.sparks = o.sparks || []).push({ x: b.x + rand(-60, 60) * b.scale, y: b.y + rand(-80, 80) * b.scale, t: 0 });
        if (o.harvestT >= H.time) {
          o.state = 'spent'; w.mystery = (w.mystery || 0) + H.mystery; w.mass += H.mass; w.score += H.score;
          game.popup(b.x, b.y - 180 * b.scale, `ENERGY ABSORBED  +${H.mystery} MYSTERY POINT`, '#d8b8ff');
          game.say(`You drank the balloon's energy: +${H.mystery} mystery point (for something yet to come), food and health restored.`, 5, '#d8b8ff');
          game.sfx.enemyPing && game.sfx.enemyPing(0.6);
          if (H.wanted > game.wanted) game.raiseWanted(H.wanted - game.wanted); // the humans want their balloon back
        }
      }
    }
    if (o.sparks) { for (const s of o.sparks) s.t += dt; o.sparks = o.sparks.filter(s => s.t < 0.9); }
  }
}

function callOutpostSub(game, o) {
  const C = CONFIG.subs, w = game.whale, half = game.cw / (2 * game.cam.z);
  for (const side of Math.random() < 0.5 ? [-1, 1] : [1, -1]) {
    const x = w.x + side * (half + 500), y = clamp(w.y, C.depthMin, game.world.floorAt(x) - 350);
    if (game.world.blocked(x, y)) continue;
    const s = new Submarine(x, y); s.helper = CONFIG.outpost.subHelpTime;
    game.subs.push(s);
    game.say('The divers called for help - a SUBMARINE is coming!', 5, '#ffb48a');
    return;
  }
}

function raiseWarAlert(game) { // you attacked a balloon outpost: warships hunt you from now on (warships.js)
  if (game.warAlert) return;
  game.warAlert = true;
  game.say('The outpost radioed for help - WARSHIPS are hunting you now. Mind the surface and their depth mines.', 6, '#ffb48a');
}
function balloonWeakPoint(b) { const H = CONFIG.outpost.harvest; return transformShape([H.weakAt], b.x, b.y, b.angle, b.scale)[0]; }
function outpostSolids(game) {
  const out = [];
  for (const o of game.outposts || []) { out.push(o.balloon.solid, o.balloon.lineSolid); for (const d of o.divers) out.push(d.solid); }
  return out;
}

// ------------------------------------------------------------------ drawing (lit world: before the darkness)
function balloonEnvelopePath(ctx, b) {
  const P = transformShape(SHAPES.balloon, b.x, b.y, b.angle, b.scale), n = 13 + 6 + 6; // envelope = top + both tapers
  ctx.beginPath();
  const pts = [...P.slice(0, 19), ...P.slice(P.length - 6)];
  pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  return n;
}
// ------------------------------------------------------------------ the cosmic, piped envelope (CONFIG.outpost.look)
const BALLOON_SPRITES = [];
function envHalfW(ly) { return ly < -30 ? 120 * Math.sqrt(Math.max(0, 1 - ((ly + 30) / 130) ** 2)) : 28 + 92 * Math.pow(Math.cos((ly + 30) / 125 * Math.PI / 2), 1.1); }
function envLocalPath(c) {
  const S = SHAPES.balloon, pts = [...S.slice(0, 19), ...S.slice(S.length - 6)];
  c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
}
// the machinery of one variant: pipes, cables, fittings, panels, tanks and lamps (balloon units)
function balloonTech(v) {
  const L = CONFIG.outpost.look, r = mulberry32(9137 + v * 7919), R = (a, b) => a + (b - a) * r();
  const pick = a => a[Math.floor(r() * a.length)];
  const pipes = [], fits = [], panels = [], tanks = [], lights = [];
  const ringYs = [];
  for (let i = 0; i < L.rings; i++) ringYs.push(-120 + (i + R(0.2, 0.8)) * 205 / L.rings);
  const ringPt = (y, x) => { const hw = envHalfW(y); return y + hw * 0.14 * Math.sqrt(Math.max(0, 1 - (x / hw) ** 2)); };
  const merU = [];
  for (let i = 0; i < L.meridians; i++) merU.push(-1 + 2 * (i + 0.5) / L.meridians + R(-0.06, 0.06));
  const merY0 = [];
  for (const u of merU) { // big pipes running crown -> mouth
    const pts = [];
    const y0 = r() < 0.5 ? -158 : R(-110, -20); merY0.push(y0);
    for (let y = y0; y <= 98; y += 6) pts.push([u * envHalfW(y) * 0.98, y]);
    pipes.push({ pts, w: R(5, 8), col: pick(L.pipe) });
  }
  for (const y of ringYs) { // latitude rings round the front
    const hw = envHalfW(y), pts = [];
    for (let k = 0; k <= 24; k++) { const x = -hw + 2 * hw * k / 24; pts.push([x, ringPt(y, x)]); }
    pipes.push({ pts, w: R(6, 9), col: pick(L.pipe) });
    merU.forEach((u, i) => { if (y < merY0[i]) return; const x = u * envHalfW(y) * 0.98; fits.push([x, ringPt(y, x), R(0, 1)]); }); // flanges where they cross
  }
  for (let i = 0; i < L.runs; i++) { // thin cables routed in right angles
    let x = R(-90, 90), y = R(-130, 90); const pts = [[x, y]];
    for (let k = 0, n = 3 + Math.floor(r() * 4); k < n; k++) {
      if (k % 2) y += R(-60, 60); else x += R(-70, 70);
      pts.push([x, y]);
    }
    pipes.push({ pts, w: R(1.6, 3), col: pick(L.cable), thin: true });
  }
  for (let i = 0; i < L.panels; i++) { const y = R(-120, 80), hw = envHalfW(y) * 0.8; panels.push([R(-hw, hw), y, R(14, 26), R(10, 18)]); }
  for (let i = 0; i < L.tanks; i++) { const y = R(-60, 60), hw = envHalfW(y) * 0.7; tanks.push([R(-hw, hw), y, R(8, 12), R(26, 40)]); }
  for (let i = 0; i < L.lights; i++) {
    const src = r() < 0.5 && panels.length ? panels[Math.floor(r() * panels.length)] : null;
    const y = src ? src[1] - src[3] / 2 + 3 : R(-140, 90), hw = envHalfW(y) * 0.9;
    lights.push({ x: src ? src[0] + src[2] / 2 - 4 : R(-hw, hw), y, c: pick(L.lightColors), ph: R(0, TAU), sp: R(0.6, 2.2) });
  }
  return { pipes, fits, panels, tanks, lights };
}
function strokePipe(c, P, L) {
  const tube = (pts) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); };
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = L.pipeDark; c.lineWidth = P.w + 2.4; tube(P.pts);
  c.strokeStyle = P.col; c.lineWidth = P.w; tube(P.pts);
  c.save(); c.translate(-P.w * 0.18, -P.w * 0.22); c.globalAlpha = P.thin ? 0.35 : 0.45;
  c.strokeStyle = L.pipeHi; c.lineWidth = Math.max(0.6, P.w * 0.28); tube(P.pts); c.restore();
  if (!P.thin) { // pipe joints every so often
    c.fillStyle = L.pipeDark;
    for (let i = 4; i < P.pts.length - 1; i += 7) { const [x, y] = P.pts[i], [x2, y2] = P.pts[i + 1], a = Math.atan2(y2 - y, x2 - x);
      c.save(); c.translate(x, y); c.rotate(a); c.fillRect(-1.5, -P.w * 0.75, 3, P.w * 1.5); c.restore(); }
  }
}
function balloonSprite(v) {
  if (BALLOON_SPRITES[v]) return BALLOON_SPRITES[v];
  const L = CONFIG.outpost.look, [bl, bt, bw, bh] = L.box, res = L.res;
  const cv = document.createElement('canvas'); cv.width = Math.ceil(bw * res); cv.height = Math.ceil(bh * res);
  const c = cv.getContext('2d'), r = mulberry32(4211 + v * 131), R = (a, b) => a + (b - a) * r();
  c.scale(res, res); c.translate(bl, bt);
  c.save(); envLocalPath(c); c.clip();
  // deep space, like the old cosmic realm
  const g = c.createLinearGradient(0, -170, 0, 100); g.addColorStop(0, L.sky[0]); g.addColorStop(1, L.sky[1]);
  c.fillStyle = g; c.fillRect(-bl, -bt, bw, bh);
  c.globalCompositeOperation = 'lighter';
  const COL = typeof COSMOS_COLORS !== 'undefined' ? COSMOS_COLORS : ['120,80,220', '60,120,230', '220,90,180'];
  for (let i = 0; i < L.nebula; i++) {
    const x = R(-90, 90), y = R(-130, 60), rad = R(50, 110), col = COL[Math.floor(r() * COL.length)];
    const ng = c.createRadialGradient(x, y, 0, x, y, rad);
    ng.addColorStop(0, `rgba(${col},${L.nebulaAlpha})`); ng.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = ng; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < L.stars; i++) { const a = R(0.25, 0.9), s = r() < 0.08 ? 1.4 : 0.7;
    c.fillStyle = `rgba(220,230,255,${a.toFixed(2)})`; c.fillRect(R(-125, 125), R(-165, 100), s, s); }
  { // a small spiral galaxy
    const gx = R(-60, 60), gy = R(-110, -30), rot = R(0, TAU), col = COL[Math.floor(r() * COL.length)];
    const core = c.createRadialGradient(gx, gy, 0, gx, gy, 10); core.addColorStop(0, 'rgba(255,240,255,0.7)'); core.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = core; c.fillRect(gx - 10, gy - 10, 20, 20);
    for (let arm = 0; arm < 2; arm++) for (let k = 0; k < 40; k++) {
      const f = k / 40, ang = rot + arm * Math.PI + f * 4.2, rr = 3 + f * 24;
      c.fillStyle = `rgba(${col},${(0.7 * (1 - f)).toFixed(2)})`;
      c.fillRect(gx + Math.cos(ang) * rr, gy + Math.sin(ang) * rr * 0.45, 1.2, 1.2);
    }
  }
  c.globalCompositeOperation = 'source-over';
  { // a ringed planet
    const px = R(-70, 70), py = R(-20, 60), pr = R(9, 15), col = COL[Math.floor(r() * COL.length)];
    const pg = c.createRadialGradient(px - pr * 0.4, py - pr * 0.4, 1, px, py, pr);
    pg.addColorStop(0, `rgba(${col},1)`); pg.addColorStop(1, 'rgba(8,4,20,1)');
    c.fillStyle = pg; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(230,220,255,0.55)'; c.lineWidth = 1.2;
    c.beginPath(); c.ellipse(px, py, pr * 1.9, pr * 0.45, -0.35, 0, TAU); c.stroke();
  }
  // a round sphere's shading over the window
  const sh = c.createRadialGradient(-40, -80, 10, 0, -20, 170);
  sh.addColorStop(0, 'rgba(255,255,255,0.08)'); sh.addColorStop(0.55, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.55)');
  c.fillStyle = sh; c.fillRect(-bl, -bt, bw, bh);
  // the machinery wrapped round it
  const T = balloonTech(v);
  for (const P of T.pipes) if (P.thin) strokePipe(c, P, L);
  for (const [x, y, w, h] of T.tanks) { // pressure tanks
    const tg = c.createLinearGradient(x - w, 0, x + w, 0); tg.addColorStop(0, '#1a1f27'); tg.addColorStop(0.35, '#6a7686'); tg.addColorStop(1, '#14181e');
    c.fillStyle = tg; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, w / 2); c.fill();
    c.strokeStyle = L.pipeDark; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = L.pipeDark; c.fillRect(x - w / 2, y - 2, w, 2.5);
  }
  for (const P of T.pipes) if (!P.thin) strokePipe(c, P, L);
  for (const [x, y, a] of T.fits) { // flanges, valves and bolts where pipes cross
    c.fillStyle = '#56606e'; c.strokeStyle = L.pipeDark; c.lineWidth = 1;
    c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = L.pipeDark; for (let k = 0; k < 4; k++) { const q = a * TAU + k * Math.PI / 2; c.fillRect(x + Math.cos(q) * 3.3 - 0.7, y + Math.sin(q) * 3.3 - 0.7, 1.4, 1.4); }
    if (a < 0.3) { c.strokeStyle = '#b04030'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x - 3, y - 3); c.lineTo(x + 3, y + 3); c.moveTo(x + 3, y - 3); c.lineTo(x - 3, y + 3); c.stroke(); } // a valve wheel
  }
  for (const [x, y, w, h] of T.panels) { // junction boxes with grilles
    c.fillStyle = '#262c35'; c.fillRect(x - w / 2, y - h / 2, w, h);
    c.strokeStyle = '#66727f'; c.lineWidth = 0.9; c.strokeRect(x - w / 2, y - h / 2, w, h);
    c.strokeStyle = '#11151a'; for (let yy = y - h / 2 + 3; yy < y + h / 2 - 1; yy += 2.6) { c.beginPath(); c.moveTo(x - w / 2 + 2, yy); c.lineTo(x + w / 6, yy); c.stroke(); }
    c.fillStyle = '#8a96a4'; for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.fillRect(x + dx * (w / 2 - 1.6) - 0.6, y + dy * (h / 2 - 1.6) - 0.6, 1.2, 1.2);
  }
  c.restore();
  c.strokeStyle = 'rgba(10,8,20,0.9)'; c.lineWidth = 2.2; envLocalPath(c); c.stroke();
  BALLOON_SPRITES[v] = cv; cv.tech = T;
  return cv;
}
// conduits from the envelope's mouth down to the basket (lit pass, balloon units)
function drawBalloonRig(ctx, v, t) {
  const L = CONFIG.outpost.look;
  for (const [x, w, col] of [[-26, 4, L.pipe[0]], [-10, 2.4, L.cable[0]], [10, 2.4, L.cable[1]], [26, 4, L.pipe[2]]]) {
    strokePipe(ctx, { pts: [[x * 1.1, 92], [x, 112], [x * 0.9, 130]], w, col, thin: w < 3 }, L);
  }
}
// the anchor line after the darkness: a faint cable with lamps and energy rising from the anchor on the seabed
function drawBalloonTether(ctx, game, b, t, px, spent) {
  const T = CONFIG.outpost.look.tether, [bx, by] = b.bottom(), cx = (bx + b.ax) / 2 + 30, cy = (by + b.ay) / 2;
  const z = game.cam.z, x0 = game.cam.x - 50, y0 = game.cam.y - 50, x1 = x0 + game.cw / z + 100, y1 = y0 + game.ch / z + 100; // cam = top-left
  if (Math.max(by, b.ay) < y0 || Math.min(by, b.ay) > y1 || Math.max(bx, b.ax, cx) < x0 || Math.min(bx, b.ax, cx) > x1) return;
  const at = f => { const u = 1 - f; return [u * u * bx + 2 * u * f * cx + f * f * b.ax, u * u * by + 2 * u * f * cy + f * f * b.ay]; };
  const len = Math.max(1, Math.hypot(b.ax - bx, b.ay - by)), k = spent ? 0.4 : 1;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(${T.color},${(T.alpha * k).toFixed(3)})`; ctx.lineWidth = Math.max(1.5 * px, 2);
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(cx, cy, b.ax, b.ay); ctx.stroke();
  const n = Math.floor(len / T.step);
  for (let i = 1; i <= n; i++) { // lamps along the cable
    const [x, y] = at(i / (n + 1)); if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const on = 0.5 + 0.5 * Math.sin(t * 2.4 - i * 0.7); if (on < 0.3) continue;
    ctx.fillStyle = `rgba(${T.lamp},${(0.9 * on * k).toFixed(3)})`; ctx.fillRect(x - 2 * px, y - 2 * px, 4 * px, 4 * px);
  }
  if (!spent) for (let d = (t * T.speed) % T.pulseGap; d < len; d += T.pulseGap) { // power rising from the seabed into the balloon
    const [x, y] = at(1 - d / len), pc = T.pulseColors[Math.floor((d - t * T.speed) / T.pulseGap + 1e4) % T.pulseColors.length];
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 14 * px);
    g.addColorStop(0, `rgba(${pc},0.85)`); g.addColorStop(1, `rgba(${pc},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - 14 * px, y - 14 * px, 28 * px, 28 * px);
  }
  ctx.restore();
  drawVeilHarvester(ctx, b, t, px, x0, x1, y0, y1, spent);
}
// the anchor: a harvester rig standing on the Veil, its drills piercing the barrier, pumping its energy up the tether
// (after the darkness and after the Veil, so it stands dark against the glowing membrane; look.rig)
function drawVeilHarvester(ctx, b, t, px, x0, x1, y0, y1, spent) {
  const R = CONFIG.outpost.look.rig, L = CONFIG.outpost.look, Y = CONFIG.neon.barrierY, ax = b.ax, s = R.scale;
  if (ax + R.feed + 50 < x0 || ax - R.feed - 50 > x1 || Y + 120 < y0 || Y - R.top - 200 > y1) return;
  const k = spent ? 0.25 : 1, flick = Math.floor(t * 14), C = R.colors, dark = R.dark, metal = R.metal;
  ctx.save();
  // drain threads: the barrier's light pulled up into the drills
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < R.threads; i++) {
    const h = hash(i, 17), sx = ax + (h - 0.5) * R.reach * 2, f = (t * (0.4 + h * 0.5) + h) % 1;
    const tx = ax + R.drills[i % R.drills.length] * s, ty = Y + 10 * s;
    ctx.strokeStyle = `rgba(${C[i % C.length]},${(0.35 * k * Math.sin(f * Math.PI)).toFixed(3)})`; ctx.lineWidth = 1.5 * px + 0.5;
    ctx.beginPath(); ctx.moveTo(sx, Y + 4); ctx.quadraticCurveTo((sx + tx) / 2, Y - 30 * s * f, tx, ty); ctx.stroke();
  }
  // glow where the drills pierce the membrane
  for (const dx of R.drills) {
    const x = ax + dx * s, gr = 60 * s * (0.8 + 0.2 * Math.sin(t * 5 + dx));
    const g = ctx.createRadialGradient(x, Y, 0, x, Y, gr);
    g.addColorStop(0, `rgba(255,255,255,${(0.7 * k).toFixed(3)})`); g.addColorStop(0.4, `rgba(${C[0]},${(0.4 * k).toFixed(3)})`); g.addColorStop(1, `rgba(${C[0]},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - gr, Y - gr, gr * 2, gr * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  // feeder pipes lying along the membrane on both sides, tapping it every so often
  for (const side of [-1, 1]) {
    const xa = ax + side * 90 * s, xb = ax + side * R.feed;
    ctx.strokeStyle = dark; ctx.lineWidth = 9 * s; ctx.beginPath(); ctx.moveTo(xa, Y - 80 * s); ctx.quadraticCurveTo(xa + side * 60 * s, Y - 10, xa + side * 120 * s, Y - 8); ctx.lineTo(xb, Y - 8); ctx.stroke();
    ctx.strokeStyle = metal; ctx.lineWidth = 1.2 * s; ctx.stroke();
    ctx.fillStyle = dark;
    for (let x = xa + side * 150 * s; side * (xb - x) > 0; x += side * R.tapEvery) { ctx.fillRect(x - 6 * s, Y - 14 * s, 12 * s, 20 * s); ctx.fillRect(x - 2 * s, Y, 4 * s, 14 * s); }
  }
  // the rig: drills, legs, a platform, a stack of collector coils up to the tether
  ctx.lineCap = 'round';
  for (const dx of R.drills) { // drills slanting into the barrier
    const x = ax + dx * s;
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(x - 9 * s, Y - 70 * s); ctx.lineTo(x + 9 * s, Y - 70 * s); ctx.lineTo(x + dx * 0.08 * s, Y + 28 * s); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = metal; ctx.lineWidth = 1.2 * s; ctx.stroke();
    ctx.strokeStyle = metal; ctx.lineWidth = 1 * s; for (let j = 1; j < 4; j++) { const yy = Y - 70 * s + j * 22 * s, ww = 9 * s * (1 - j / 4.2); ctx.beginPath(); ctx.moveTo(x - ww, yy); ctx.lineTo(x + ww, yy + 4 * s); ctx.stroke(); }
  }
  ctx.strokeStyle = dark; ctx.lineWidth = 7 * s; // splayed legs
  for (const dx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(ax + dx * 50 * s, Y - 90 * s); ctx.lineTo(ax + dx * 105 * s, Y - 2); ctx.stroke(); }
  ctx.fillStyle = dark; ctx.fillRect(ax - 80 * s, Y - 100 * s, 160 * s, 30 * s); // the platform
  ctx.strokeStyle = metal; ctx.lineWidth = 1.5 * s; ctx.strokeRect(ax - 80 * s, Y - 100 * s, 160 * s, 30 * s);
  for (let x = -70; x < 72; x += 9) { ctx.beginPath(); ctx.moveTo(ax + x * s, Y - 95 * s); ctx.lineTo(ax + x * s, Y - 75 * s); ctx.stroke(); }
  for (let j = 0; j < 4; j++) { // collector coils stacked up to the cable
    const yy = Y - 100 * s - (j + 1) * 12 * s, ww = (44 - j * 7) * s;
    ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(ax, yy, ww, 6 * s, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = metal; ctx.stroke();
  }
  ctx.fillStyle = dark; ctx.fillRect(ax - 8 * s, Y - R.top, 16 * s, R.top - 145 * s); // mast to the tether
  ctx.strokeStyle = '#3a4452'; ctx.lineWidth = 5 * s; // feed pipes from the drills into the coils
  for (const dx of R.drills) { ctx.beginPath(); ctx.moveTo(ax + dx * s, Y - 70 * s); ctx.quadraticCurveTo(ax + dx * 0.6 * s, Y - 120 * s, ax, Y - 130 * s); ctx.stroke(); }
  // light: coils charging, lamps, arcs between the drills and the membrane, a glitch now and then
  ctx.globalCompositeOperation = 'lighter';
  for (let j = 0; j < 4; j++) {
    const on = 0.5 + 0.5 * Math.sin(t * 6 - j * 1.2), yy = Y - 100 * s - (j + 1) * 12 * s, ww = (44 - j * 7) * s;
    ctx.strokeStyle = `rgba(${C[j % C.length]},${(0.8 * on * k).toFixed(3)})`; ctx.lineWidth = 2 * px + 1;
    ctx.beginPath(); ctx.ellipse(ax, yy, ww, 6 * s, 0, 0, Math.PI); ctx.stroke();
  }
  for (let i = 0; i < 6; i++) { const on = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.7); if (on < 0.4) continue;
    ctx.fillStyle = `rgba(${L.tether.lamp},${on.toFixed(3)})`; ctx.fillRect(ax + (-70 + i * 28) * s - 2 * px, Y - 104 * s - 2 * px, 4 * px, 4 * px); }
  for (const side of [-1, 1]) { // taps glowing, and light flowing along the feeders toward the rig
    const xa = ax + side * 90 * s, xb = ax + side * R.feed;
    for (let x = xa + side * 150 * s, i = 0; side * (xb - x) > 0; x += side * R.tapEvery, i++) {
      const on = (0.5 + 0.5 * Math.sin(t * 4 + i * 0.9)) * k;
      ctx.fillStyle = `rgba(${C[i % 2]},${(0.85 * on).toFixed(3)})`; ctx.fillRect(x - 3 * s, Y - 10 * s, 6 * s, 3 * s);
    }
    if (!spent) for (let d = (t * 220) % 140; d < R.feed - 120 * s; d += 140) {
      const x = xb - side * d; ctx.fillStyle = `rgba(${C[1]},0.7)`; ctx.fillRect(x - 5 * s, Y - 10 * s, 10 * s, 3 * s);
    }
  }
  if (!spent) for (const dx of R.drills) { // arcs
    const rr = mulberry32(flick * 31 + dx * 7 + 999);
    if (rr() > R.arcChance) continue;
    const x = ax + dx * s + dx * 0.08 * s, c = C[Math.floor(rr() * C.length)];
    ctx.strokeStyle = `rgba(${c},0.9)`; ctx.lineWidth = 1.5 * px + 0.8;
    ctx.beginPath(); let px0 = x, py0 = Y + 20 * s; ctx.moveTo(px0, py0);
    const ex = x + (rr() - 0.5) * 120 * s;
    for (let q = 1; q <= 5; q++) { const f = q / 5; ctx.lineTo(lerp(x, ex, f) + (rr() - 0.5) * 18 * s, lerp(py0, Y + 2, f) - (q < 5 ? rr() * 14 * s : 0)); }
    ctx.stroke();
  }
  if (!spent && flick % 9 === 0) { // the barrier's glitch bleeds into the machine
    const rr = mulberry32(flick);
    for (let i = 0; i < 3; i++) { ctx.fillStyle = `rgba(${C[i % C.length]},0.35)`;
      ctx.fillRect(ax + (rr() - 0.6) * 160 * s, Y - rr() * R.top, (40 + rr() * 90) * s, (2 + rr() * 4) * s); }
  }
  ctx.restore();
}
// lamps and twinkling stars, drawn after the darkness (world space)
function drawBalloonLights(ctx, b, t, px, k) {
  const L = CONFIG.outpost.look, spr = balloonSprite(b.look || 0), T = spr.tech, s = b.scale;
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle); ctx.scale(s, s);
  ctx.globalAlpha = k; ctx.drawImage(spr, -L.box[0], -L.box[1], L.box[2], L.box[3]); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < L.twinkle; i++) {
    const tw = 0.5 + 0.5 * Math.sin(t * (1.5 + hash(i, 5) * 2) + i * 2.1);
    const y = -150 + hash(i, 11) * 240, hw = envHalfW(y) * 0.92, x = (hash(i, 13) * 2 - 1) * hw;
    ctx.fillStyle = `rgba(230,235,255,${(0.8 * tw * k / 0.62).toFixed(3)})`; const z = 1.6 + tw;
    ctx.fillRect(x - z / 2, y - z / 2, z, z);
  }
  for (const l of T.lights) {
    const on = 0.5 + 0.5 * Math.sin(t * l.sp * TAU + l.ph); if (on < 0.25) continue;
    const a = Math.min(1, on * 1.2);
    const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, 9);
    g.addColorStop(0, `rgba(${l.c},${(0.6 * a).toFixed(3)})`); g.addColorStop(1, `rgba(${l.c},0)`);
    ctx.fillStyle = g; ctx.fillRect(l.x - 9, l.y - 9, 18, 18);
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; ctx.fillRect(l.x - 1.2, l.y - 1.2, 2.4, 2.4);
  }
  ctx.restore();
}
function drawOutposts(ctx, game, inView, t) {
  const O = CONFIG.outpost;
  for (const o of game.outposts || []) {
    const b = o.balloon, s = b.scale, [bx, by] = b.bottom();
    // the anchor line, sagging a little, and the anchor block on the seabed
    ctx.strokeStyle = '#0b0e13'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo((bx + b.ax) / 2 + 30, (by + b.ay) / 2, b.ax, b.ay); ctx.stroke();
    ctx.strokeStyle = '#3a4452'; ctx.lineWidth = 3; ctx.stroke();
    if (!inView(b.solid, 80)) { drawDiverBodies(ctx, o, inView, t); continue; }
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle); ctx.scale(s, s);
    // conduits from the mouth to the basket instead of ropes, and a tech box on the basket
    drawBalloonRig(ctx, b.look || 0, t);
    // wicker basket
    ctx.fillStyle = '#7a5a36'; ctx.fillRect(-32, 130, 64, 35);
    ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.2;
    for (let y = 136; y < 165; y += 6) { ctx.beginPath(); ctx.moveTo(-32, y); ctx.lineTo(32, y); ctx.stroke(); }
    for (let x = -26; x < 32; x += 8) { ctx.beginPath(); ctx.moveTo(x, 130); ctx.lineTo(x, 165); ctx.stroke(); }
    ctx.fillStyle = '#5a4026'; ctx.fillRect(-34, 128, 68, 5);
    ctx.fillStyle = '#2c333d'; ctx.fillRect(-20, 140, 40, 18); // the generator strapped to the basket
    ctx.strokeStyle = '#5a6676'; ctx.lineWidth = 1; ctx.strokeRect(-20, 140, 40, 18);
    for (let x = -16; x < 18; x += 5) { ctx.beginPath(); ctx.moveTo(x, 143); ctx.lineTo(x, 155); ctx.stroke(); }
    // the envelope: a window into deep space, wrapped in pipes and machinery (cached sprite)
    const spr = balloonSprite(b.look || 0), L = CONFIG.outpost.look;
    ctx.drawImage(spr, -L.box[0], -L.box[1], L.box[2], L.box[3]);
    ctx.restore();
    drawDiverBodies(ctx, o, inView, t);
  }
}
function drawDiverBodies(ctx, o, inView, t) {
  const b = o.balloon, [bx, by] = b.bottom();
  for (const d of o.divers) {
    // air hose up to the basket
    ctx.strokeStyle = 'rgba(30,30,28,0.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(d.x, d.y - 30 * d.scale); ctx.quadraticCurveTo((d.x + bx) / 2, Math.max(d.y, by) + 40, bx, by - 10); ctx.stroke();
    if (!inView(d.solid, 30)) continue;
    ctx.save(); ctx.translate(d.x, d.y); ctx.scale(d.scale * d.face, d.scale);
    ctx.fillStyle = '#6d6a5c'; // heavy canvas suit
    ctx.beginPath(); ctx.moveTo(-17, -12); ctx.lineTo(17, -12); ctx.lineTo(17, 16); ctx.lineTo(-17, 16); ctx.closePath(); ctx.fill();
    ctx.fillRect(-13, 16, 11, 15); ctx.fillRect(2, 16, 11, 15); // legs
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(-15, 29, 14, 5); ctx.fillRect(1, 29, 14, 5); // lead boots
    ctx.fillStyle = '#4b483e'; ctx.fillRect(-17, -2, 34, 4); // weight belt
    ctx.fillStyle = '#5e5b4f'; ctx.fillRect(16, -8, 10, 6); // arm holding the speargun
    ctx.fillStyle = '#2a2a2a'; ctx.fillRect(22, -9, 18, 3);
    ctx.fillStyle = '#b08a3e'; ctx.beginPath(); ctx.arc(0, -25, 13, 0, TAU); ctx.fill(); // brass helmet
    ctx.fillStyle = '#8a6a2c'; ctx.fillRect(-13, -14, 26, 4); // breastplate collar
    ctx.fillStyle = '#1d2a30'; ctx.beginPath(); ctx.arc(5, -25, 6, 0, TAU); ctx.fill(); // porthole
    ctx.strokeStyle = '#d4b060'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
}

// ------------------------------------------------------------------ the energy (light: after the darkness)
function drawOutpostEnergy(ctx, game, px) {
  const O = CONFIG.outpost, E = O.energy, t = game.time;
  for (const o of game.outposts || []) {
    drawBalloonTether(ctx, game, o.balloon, t, px, o.state === 'spent');
    drawBalloonLights(ctx, o.balloon, t, px, o.state === 'spent' ? O.look.spentGlow : O.look.glow);
    if (o.state === 'spent') continue;
    const b = o.balloon, s = b.scale;
    const left = 1 - Math.min(1, (o.harvestT || 0) / O.harvest.time);
    ctx.save(); balloonEnvelopePath(ctx, b); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const top = b.y - 165 * s, bot = b.y + 100 * s, H = bot - top;
    const halfW = ly => ly < -30 ? 120 * Math.sqrt(Math.max(0, 1 - ((ly + 30) / 130) ** 2)) : 28 + 92 * Math.pow(Math.cos((ly + 30) / 125 * Math.PI / 2), 1.1);
    ctx.fillStyle = `rgba(120,80,200,${(0.12 * left).toFixed(3)})`; ctx.fillRect(b.x - 130 * s, top, 260 * s, H); // a faint inner glow
    for (let k = 0; k < E.bands; k++) { // rings of energy rising from the mouth to the crown, curved like the envelope
      const f = ((t / E.period + k / E.bands) % 1), ly = 100 - f * 265, y = b.y + ly * s, a = E.alpha * left * Math.sin(f * Math.PI);
      const c = E.colors[k % E.colors.length], rx = Math.max(4, halfW(ly) * s * 0.96), ry = rx * 0.16;
      ctx.shadowColor = `rgba(${c},${a.toFixed(3)})`; ctx.shadowBlur = 18;
      ctx.strokeStyle = `rgba(${c},${a.toFixed(3)})`; ctx.lineWidth = 5 * s;
      ctx.beginPath(); ctx.ellipse(b.x, y, rx, ry, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(255,245,255,${(a * 0.8).toFixed(3)})`; ctx.lineWidth = 1.5 * s; ctx.stroke();
      const g = ctx.createLinearGradient(0, y, 0, y + 70 * s); // a soft wake below each ring
      g.addColorStop(0, `rgba(${c},${(a * 0.35).toFixed(3)})`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.shadowBlur = 0; ctx.fillStyle = g; ctx.fillRect(b.x - rx, y, rx * 2, 70 * s);
    }
    for (let i = 0; i < E.stars; i++) { // cosmic sparkles drifting up
      const h = hash(i, 7), f = (t * (0.08 + h * 0.06) + h) % 1;
      const x = b.x + (hash(i, 3) - 0.5) * 200 * s * Math.sin(f * Math.PI), y = bot - f * H;
      const tw = 0.5 + 0.5 * Math.sin(t * 4 + i);
      ctx.fillStyle = `rgba(240,225,255,${(0.6 * tw * left).toFixed(3)})`;
      ctx.fillRect(x, y, 2.2 * px, 2.2 * px);
    }
    ctx.restore();
    // a soft halo around it, so the glow reads in the dark - not a beacon
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(b.x, b.y - 30 * s, 20 * s, b.x, b.y - 30 * s, 220 * s);
    g.addColorStop(0, `rgba(170,120,255,${(E.halo * left * (0.75 + 0.25 * Math.sin(t * TAU / E.period))).toFixed(3)})`); g.addColorStop(1, 'rgba(170,120,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y - 30 * s, 220 * s, 0, TAU); ctx.fill();
    { // the weak point: a pulsing ring at the mouth of the envelope
      const wp = balloonWeakPoint(b), R = (14 + 4 * Math.sin(t * 4)) * s, al = left * (o.absorbing ? 1 : 0.7);
      ctx.strokeStyle = `rgba(235,215,255,${al.toFixed(3)})`; ctx.lineWidth = 2.5 * px;
      ctx.beginPath(); ctx.arc(wp[0], wp[1], R, 0, TAU); ctx.stroke();
      ctx.fillStyle = `rgba(200,150,255,${(0.35 * al).toFixed(3)})`; ctx.beginPath(); ctx.arc(wp[0], wp[1], R * 0.6, 0, TAU); ctx.fill();
    }
    if (o.sparks) { // harvesting: energy streams into you
      const w = game.whale;
      for (const sp of o.sparks) { const k = sp.t / 0.9;
        ctx.fillStyle = `rgba(220,190,255,${(0.9 * (1 - k)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(lerp(sp.x, w.x, k), lerp(sp.y, w.y, k), 3 * px, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }
}

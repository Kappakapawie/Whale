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
    this.baseX = ax; this.baseY = ay - line; this.t = rand(0, 10);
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
    const floor = game.world.floorAt(x);
    if (floor < O.floorMin) continue; // any seabed deep enough - the open ocean too
    let line = rand(O.line[0], O.line[1]), by = floor - line;
    if (by > O.maxY) { by = rand(O.minY, O.maxY); line = floor - by; } // deep water: it floats up high on a very long anchor line
    if (by < O.minY || game.world.blocked(x, by) || game.world.blocked(x, by - 160)) continue;
    const o = { balloon: new Balloon(x, floor, line), divers: [], fightT: 0, subCalled: false, state: 'guarded', harvestT: 0, t: 0 };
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
function drawOutposts(ctx, game, inView, t) {
  const O = CONFIG.outpost;
  for (const o of game.outposts || []) {
    const b = o.balloon, s = b.scale, [bx, by] = b.bottom();
    // the anchor line, sagging a little, and the anchor block on the seabed
    ctx.strokeStyle = '#3a3530'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo((bx + b.ax) / 2 + 30, (by + b.ay) / 2, b.ax, b.ay); ctx.stroke();
    ctx.fillStyle = '#4a4540'; ctx.fillRect(b.ax - 26, b.ay - 18, 52, 22);
    if (!inView(b.solid, 80)) { drawDiverBodies(ctx, o, inView, t); continue; }
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle); ctx.scale(s, s);
    // ropes from the mouth to the basket
    ctx.strokeStyle = '#6b5a44'; ctx.lineWidth = 1.5;
    for (const x of [-28, -10, 10, 28]) { ctx.beginPath(); ctx.moveTo(x, 95); ctx.lineTo(x * 0.9, 130); ctx.stroke(); }
    // wicker basket
    ctx.fillStyle = '#7a5a36'; ctx.fillRect(-32, 130, 64, 35);
    ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.2;
    for (let y = 136; y < 165; y += 6) { ctx.beginPath(); ctx.moveTo(-32, y); ctx.lineTo(32, y); ctx.stroke(); }
    for (let x = -26; x < 32; x += 8) { ctx.beginPath(); ctx.moveTo(x, 130); ctx.lineTo(x, 165); ctx.stroke(); }
    ctx.fillStyle = '#5a4026'; ctx.fillRect(-34, 128, 68, 5);
    // the envelope: vertical gores in two colours, shaded like a sphere
    ctx.restore();
    ctx.save(); balloonEnvelopePath(ctx, b); ctx.clip();
    ctx.translate(b.x, b.y); ctx.rotate(b.angle); ctx.scale(s, s);
    const gores = 10, cols = O.colors;
    for (let i = 0; i < gores; i++) {
      const a0 = -Math.PI / 2 + Math.PI * i / gores, a1 = -Math.PI / 2 + Math.PI * (i + 1) / gores;
      const x0 = Math.sin(a0) * 124, x1 = Math.sin(a1) * 124;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath(); ctx.moveTo(0, -165); ctx.quadraticCurveTo(x0 * 1.25, -40, x0 * 0.23, 100); ctx.lineTo(x1 * 0.23, 100); ctx.quadraticCurveTo(x1 * 1.25, -40, 0, -165); ctx.fill();
    }
    const g = ctx.createRadialGradient(-40, -80, 10, 0, -20, 170);
    g.addColorStop(0, 'rgba(255,255,255,0.28)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g; ctx.fillRect(-130, -170, 260, 280);
    ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(40,25,20,0.55)'; ctx.lineWidth = 1.5; balloonEnvelopePath(ctx, b); ctx.stroke(); ctx.restore();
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

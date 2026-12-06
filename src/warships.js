// Warships (CONFIG.warship): once you have attacked your first balloon outpost (game.warAlert), grey navy warships come
// after you - bigger than the whalers. They sail to where they think you are, drop DEPTH MINES that sink and explode
// when you come close, and fire CANNON shells (ballistic, like the whalers' lobs but harder hitting) at you whenever
// you are at the surface.

SHAPES.warship = [[150, -6], [128, 22], [-120, 22], [-145, 4], [-140, -10], [-60, -12], [-50, -40], [20, -40], [30, -62],
                  [42, -62], [48, -40], [70, -40], [80, -12], [150, -12]];

class Warship {
  constructor(x) {
    this.x = x; this.y = 0; this.dir = Math.random() < 0.5 ? -1 : 1; this.bob = rand(0, 10); this.dead = false;
    const C = CONFIG.warship;
    this.cannonT = rand(1, C.cannonCooldown); this.mineT = rand(1, C.mineCooldown); this.rethinkT = 0; this.tx = x;
    this.solid = makeSolid('human', [], this);
    this.update(0, null);
  }
  update(dt, game) {
    const C = CONFIG.warship;
    this.bob += dt; this.y = 6 + waveY(this.x, game ? game.time : this.bob) * 0.9 + Math.sin(this.bob * 1.1) * 0.8; // rides the waves
    if (game) {
      const w = game.whale;
      this.rethinkT -= dt;
      if (this.rethinkT <= 0) { // they know roughly where you are (the outposts radioed you in)
        this.rethinkT = rand(C.rethink[0], C.rethink[1]);
        this.tx = w.x + w.vx * C.lead + rand(-1, 1) * C.trackError * w.size;
      }
      const dx = this.tx - this.x;
      if (Math.abs(dx) > 10) this.dir = dx > 0 ? 1 : -1;
      this.x += clamp(dx, -C.speed * dt, C.speed * dt);
      if (w.alive) {
        // depth mines: dropped when roughly above you
        this.mineT -= dt;
        if (this.mineT <= 0 && Math.abs(w.x - this.x) < C.mineRange * w.size && w.y > 0) {
          this.mineT = C.mineCooldown * rand(0.8, 1.2);
          (game.depthMines || (game.depthMines = [])).push(new DepthMine(this.x + rand(-40, 40), this.y + 20));
          game.sfx.harpoon(0.4);
        }
        // cannons: shells at a whale at the surface
        this.cannonT -= dt;
        const reach = C.cannonRange * Math.sqrt(w.size);
        if (this.cannonT <= 0 && w.y < C.surfaceShotDepth * w.size && Math.abs(w.x - this.x) < reach) {
          const sx = this.x + this.dir * 40, sy = this.y - 60, v = C.shellSpeed, g = Harpoon.gravity;
          let tx = w.x, ty = Math.max(w.y, 0), ang = null;
          for (let it = 0; it < 2; it++) {
            ang = ballisticAngle(tx - sx, ty - sy, v, g);
            if (ang === null) break;
            const t = Math.abs(tx - sx) / Math.max(1, Math.abs(Math.cos(ang)) * v);
            tx = w.x + w.vx * t; ty = Math.max(0, w.y + w.vy * t);
          }
          if (ang !== null) {
            const h = new Harpoon(sx, sy, ang + rand(-1, 1) * C.cannonSpread, v);
            h.life = C.shellLife; h.lob = true; h.trail = []; h.shell = true;
            h.damage = C.cannonDamage; h.reason = 'Shelled by a warship.';
            game.harpoons.push(h);
            game.sfx.crash && game.sfx.crash();
            this.cannonT = C.cannonCooldown * rand(0.8, 1.2);
          }
        }
      }
    }
    this.poly = transformShape(SHAPES.warship, this.x, this.y, this.dir > 0 ? 0 : Math.PI, CONFIG.warship.scale);
    this.solid.poly = this.poly; refreshSolid(this.solid);
  }
}

// A depth mine: sinks slowly and blows up when you come within its trigger radius (or when it runs out / hits bottom).
class DepthMine {
  constructor(x, y) {
    this.x = x; this.y = y; this.t = 0; this.dead = false; this.ph = rand(0, TAU);
    this.solid = makeSolid('hazard', [], this);
    this.updatePoly();
  }
  updatePoly() {
    const r = CONFIG.warship.mineSize, P = [];
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, rr = i % 2 ? r : r * 1.35; P.push([this.x + Math.cos(a) * rr, this.y + Math.sin(a) * rr]); }
    this.solid.poly = P; refreshSolid(this.solid);
  }
  update(dt, game) {
    const C = CONFIG.warship, w = game.whale;
    this.t += dt;
    this.y += C.mineSink * dt; this.x += Math.sin(this.t * 0.7 + this.ph) * 6 * dt;
    this.updatePoly();
    const near = w.alive && dist(this.x, this.y, w.x, w.y) < C.mineTrigger * w.bodyScale() + 60 * w.bodyScale();
    if (near || this.t > C.mineLife || game.world.blocked(this.x, this.y + C.mineSize)) this.explode(game, near);
  }
  explode(game, near) {
    const C = CONFIG.warship, w = game.whale;
    this.dead = true;
    (game.blasts || (game.blasts = [])).push({ x: this.x, y: this.y, t: game.time, r: C.blastRadius * w.bodyScale() });
    const d = dist(this.x, this.y, w.x, w.y), R = C.blastRadius * w.bodyScale();
    if (w.alive && d < R) {
      const k = 1 - d / R;
      w.damage(C.mineDamage * (0.5 + 0.5 * k), 'Blown apart by a depth mine.', game);
      const a = Math.atan2(w.y - this.y, w.x - this.x), v = C.blastPush * k * Math.sqrt(w.size);
      w.vx += Math.cos(a) * v; w.vy += Math.sin(a) * v;
      game.flash = Math.max(game.flash || 0, 0.5); addShake(game, 1.2);
    }
    game.sfx.crash && game.sfx.crash();
  }
}

function updateWarships(game, dt) {
  const C = CONFIG.warship, w = game.whale;
  game.warships = game.warships || [];
  if (game.warAlert && !game.cosmic) {
    game.warships = game.warships.filter(s => Math.abs(s.x - w.x) < game.despawnRadius() * 1.6);
    while (game.warships.length < C.count) {
      const side = Math.random() < 0.5 ? -1 : 1;
      game.warships.push(new Warship(w.x + side * rand(C.spawnDist[0], C.spawnDist[1]) * Math.max(1, w.size * 0.7)));
    }
  }
  for (const s of game.warships) s.update(dt, game);
  for (const m of game.depthMines || []) m.update(dt, game);
  if (game.depthMines) game.depthMines = game.depthMines.filter(m => !m.dead);
  if (game.blasts) game.blasts = game.blasts.filter(b => game.time - b.t < C.blastTime);
}
function warshipSolids(game) { return [...(game.warships || []).map(s => s.solid), ...(game.depthMines || []).map(m => m.solid)]; }

// lit world drawing (before the darkness)
function drawWarships(ctx, game) {
  const S = CONFIG.warship.scale;
  for (const s of game.warships || []) {
    ctx.fillStyle = '#4a5560'; tracePoly(ctx, s.poly); ctx.fill();
    ctx.save(); ctx.translate(s.x, s.y); ctx.scale(s.dir * S, S);
    ctx.fillStyle = '#5d6a76'; ctx.fillRect(-50, -40, 70, 28); // superstructure
    ctx.fillStyle = '#39424b'; ctx.fillRect(25, -75, 10, 35);   // mast
    ctx.strokeStyle = '#2b3138'; ctx.lineWidth = 5;
    for (const gx of [95, -95]) { // gun turrets
      ctx.fillStyle = '#3b444d'; ctx.beginPath(); ctx.arc(gx, -14, 12, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.moveTo(gx, -18); ctx.lineTo(gx + Math.sign(gx) * 34, -28); ctx.stroke();
    }
    ctx.fillStyle = '#c9d2da'; for (let i = 0; i < 4; i++) ctx.fillRect(-40 + i * 16, -32, 7, 6); // windows
    ctx.restore();
  }
  for (const m of game.depthMines || []) {
    ctx.fillStyle = '#2b2f33'; tracePoly(ctx, m.solid.poly); ctx.fill();
    ctx.fillStyle = '#4b5258'; ctx.beginPath(); ctx.arc(m.x, m.y, CONFIG.warship.mineSize * 0.8, 0, TAU); ctx.fill();
  }
}
// after the darkness: blinking mine lights and explosions (bright: you see them anywhere)
function drawWarLights(ctx, game, px) {
  const C = CONFIG.warship, t = game.time;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const m of game.depthMines || []) {
    if (Math.sin(t * 6 + m.ph) < 0.3) continue;
    const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 16 * px + 10);
    g.addColorStop(0, 'rgba(255,60,40,0.85)'); g.addColorStop(1, 'rgba(255,60,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, 16 * px + 10, 0, TAU); ctx.fill();
  }
  for (const b of game.blasts || []) {
    const k = (t - b.t) / C.blastTime, R = b.r * (0.3 + 0.9 * k);
    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, R);
    g.addColorStop(0, `rgba(255,240,200,${(0.9 * (1 - k)).toFixed(3)})`); g.addColorStop(0.4, `rgba(255,150,60,${(0.6 * (1 - k)).toFixed(3)})`); g.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

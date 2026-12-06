// Ocean life that is NOT part of the food chain: ambient fauna (blue whales, dolphins, glowing deep-sea
// animals, crabs...), human swimmers at the coasts (edible - but raises your WANTED level), and seabed
// decorations (kelp, corals, sponges, sea pens, whale falls). Glowing things are drawn after the darkness
// overlay, so they can be seen in the deep without sonar (they emit their own light).

Object.assign(SHAPES, {
  baleen: [[50, 0], [46, -6], [30, -10], [0, -11], [-25, -8], [-38, -4], [-46, -2], [-52, -12], [-48, 0], [-52, 12],
           [-46, 2], [-38, 4], [-10, 9], [20, 10], [40, 7]],
  dolphin: [[50, 1], [38, -3], [30, -8], [10, -12], [2, -22], [-6, -11], [-30, -7], [-42, -2], [-50, -10], [-46, 0],
            [-50, 10], [-42, 2], [-20, 8], [20, 10], [40, 5]],
  turtle: [[50, 0], [42, -4], [30, -5], [22, -16], [-10, -20], [-35, -12], [-50, -2], [-40, 2], [-20, 8], [-30, 20],
           [-12, 12], [10, 12], [28, 24], [22, 8], [38, 4]],
  seal: [[50, 0], [44, -6], [30, -10], [0, -13], [-30, -9], [-45, -4], [-52, -10], [-48, 0], [-52, 10], [-45, 4],
         [-20, 10], [10, 12], [35, 8]],
  jelly: [[30, 0], [26, -14], [14, -22], [0, -24], [-6, -18], [-10, -12], [-50, -10], [-12, -6], [-50, -2], [-12, 0],
          [-50, 6], [-12, 6], [-10, 12], [-6, 18], [0, 24], [14, 22], [26, 14]],
  angler: [[50, 6], [40, -10], [20, -22], [-5, -24], [-25, -16], [-35, -6], [-50, -16], [-46, 2], [-50, 18], [-35, 10],
           [-10, 18], [20, 20], [40, 16], [48, 12]],
  sunfish: [[50, 0], [44, -16], [30, -30], [-8, -34], [-22, -75], [-32, -32], [-44, -14], [-46, 0], [-44, 14], [-32, 32], [-22, 75],
            [-8, 34], [30, 30], [44, 16]],
  crab: [[40, 0], [50, -10], [42, -14], [30, -6], [20, -14], [-20, -14], [-30, -6], [-42, -14], [-50, -10], [-40, 0],
         [-30, 8], [-36, 14], [-20, 8], [20, 8], [36, 14], [30, 8]],
  // mythical creatures (and the Star Serpent): long and thin, frilled, horned
  serpent: [[50, 0], [46, -5], [38, -6], [30, -3], [20, -5], [10, -3], [0, -5], [-10, -3], [-20, -5], [-30, -3], [-40, -4],
            [-50, -8], [-46, 0], [-50, 4], [-40, 3], [-30, 3], [-20, 4], [-10, 3], [0, 4], [10, 3], [20, 4], [30, 3], [38, 5], [46, 4]],
  leviathan: [[48, -4], [44, -10], [34, -14], [30, -22], [24, -15], [10, -18], [4, -28], [-4, -18], [-20, -16], [-24, -24],
              [-30, -14], [-42, -8], [-50, -18], [-46, 0], [-50, 16], [-40, 6], [-20, 12], [0, 14], [18, 16], [48, 24], [58, 24],
              [62, 20], [42, 8]], // the dropped jaw: mouth corner at [42, 8]
  dragon: [[50, 2], [42, -6], [30, -8], [22, -14], [12, -10], [-10, -9], [-18, -18], [-24, -8], [-40, -5], [-50, -14],
           [-46, 0], [-50, 10], [-38, 4], [-10, 8], [0, 16], [8, 8], [30, 7], [44, 5]],
  swimmer: [[50, 0], [46, -5], [40, -6], [36, -3], [30, -3], [10, -4], [-20, -3], [-50, -2], [-50, 2], [-20, 4],
            [10, 5], [30, 4], [36, 4], [40, 6], [46, 5]],
});

// ---------------------------------------------------------------- ambient fauna
class Fauna extends Creature {
  constructor(def, x, y, leader = null) {
    const len = def.length * rand(0.85, 1.15);
    super('prey', def.shape, x, y, len / 100);
    this.def = def; this.length = len; this.leader = leader;
    this.ox = rand(-1, 1) * Math.max(60, len * 1.5); this.oy = rand(-1, 1) * Math.max(30, len * 0.6);
    this.wx = x; this.wy = y; this.wt = 0; this.phase = rand(0, TAU); this.pauseT = 0; this.dir = Math.random() < 0.5 ? -1 : 1;
  }
  bodyRadius() { return Math.min(this.length * 0.12, 60); }

  update(dt, game) {
    const d = this.def, w = game.whale, t = game.time;
    if (this.talker) { talkerUpdate(this, dt, game); return; } // the friendly dolphin in the talk test (talk.js)
    if (d.reef) { reefFishUpdate(this, dt, game); return; } // coral reef fish (life.js)
    if (d.radioactive && this.site) { radFishUpdate(this, dt, game); return; } // radioactive fish around a dump site
    if (d.lure && anglerUpdate(this, dt, game)) return;     // anglerfish: luring / striking (life.js)
    if (d.venom && !d.radioactive && stonefishHide(this, dt, game)) return; // stonefish slip into kelp to hide
    if (d.bottom) { // crawl along the seabed, stop and go
      this.pauseT -= dt;
      if (this.pauseT <= 0) { this.pauseT = rand(1, 4); if (Math.random() < 0.3) this.dir *= -1; this.crawl = Math.random() < 0.6; }
      const food = d.scavenger ? game.nearestCarcass(this.x, this.y, 500) : null;
      if (food && food.landed) { // crabs crawl to carcasses on the seabed and pick at them
        this.dir = food.x > this.x ? 1 : -1; this.crawl = Math.abs(food.x - this.x) > 15;
        if (!this.crawl) food.meat -= CONFIG.carcass.scavengeRate * 0.4 * dt;
      }
      if (this.crawl) this.x += this.dir * d.speed * dt;
      const f = game.world.floorAt(this.x);
      this.y = f - this.bodyRadius() * 0.6;
      this.angle = Math.atan2(game.world.floorAt(this.x + 10) - game.world.floorAt(this.x - 10), 20);
      this.updatePoly();
      return;
    }
    const dd = dist(this.x, this.y, w.x, w.y);
    if (d.breathes && this.breathe(dt, game)) return; // whales: up for air now and then
    if (d.basks && this.bask(dt, game)) return;       // sunfish: lying on its side near the surface
    if (d.shy && w.alive && dd < 200 + 160 * w.size) {
      this.steer(this.x + (this.x - w.x), this.y + (this.y - w.y), d.speed * 1.8, dt, 3);
    } else if (this.luredBy && followLure(this, dt, d.speed * 1.5)) {
      // drawn toward an anglerfish's light
    } else if (this.leader && !this.leader.dead) {
      this.steer(this.leader.x + this.ox, this.leader.y + this.oy, d.speed * 1.3, dt, 2);
    } else {
      this.wt -= dt;
      if (this.wt <= 0 || dist(this.x, this.y, this.wx, this.wy) < 40) {
        this.wx = this.x + rand(-800, 800) * Math.max(1, this.length / 150);
        const floor = game.world.floorAt(this.wx);
        this.wy = clamp(rand(d.depthMin, d.depthMax), 10, floor - 150 - this.bodyRadius());
        this.wt = rand(6, 14);
      }
      this.steer(this.wx, this.wy + (d.drift ? Math.sin(t * 0.8 + this.phase) * 30 : 0), d.speed, dt, d.drift ? 0.6 : 1.2);
    }
    if ((this.shapeName === 'squid' || this.shapeName === 'octopus') && !d.drift) jetPulse(this, dt, CONFIG.moves.jet); // squids/octopuses: bursts
    if (this.y < d.depthMin) this.vy += 30 * dt;
    if (this.y > d.depthMax) this.vy -= 30 * dt;
    this.avoidTerrain(dt, game, clamp(100 + this.length * 0.3, 100, 400));
    this.integrate(dt, game, this.bodyRadius());
    if (!d.breathes && !d.basks) this.keepDepth(d.depthMin, d.depthMax); // (breathing whales and basking sunfish come up on purpose)
    if (d.drift) { this.angle = -Math.PI / 2 + Math.sin(t * 1.3 + this.phase) * 0.15; this.updatePoly(); } // jellies: bell up
  }
}

// Air-breathing giants (def.breathes): when their air runs out they swim to the surface, blow a few times and dive.
Fauna.prototype.breathe = function (dt, game) {
  const d = this.def;
  if (this.air === undefined) this.air = rand(d.breathes[0], d.breathes[1]) * Math.random();
  this.air -= dt;
  if (this.diveY && this.air > 0 && !this.atAir) { // after the blows: a long, steep dive into the deep
    if (this.y < this.diveY - 30 && this.y < game.world.floorAt(this.x) - 150) {
      this.steer(this.x + Math.cos(this.angle) * 160, this.diveY, d.speed * 1.15, dt, 0.7);
      this.avoidTerrain(dt, game, 120); this.integrate(dt, game, this.bodyRadius());
      return true;
    }
    this.diveY = 0; this.wt = 0;
  }
  if (this.air > 0 && !this.atAir) return false;
  if (this.y > 25) { // swimming up
    this.steer(this.x + Math.cos(this.angle) * 400, 10, d.speed * 1.2, dt, 0.8);
    this.avoidTerrain(dt, game, 120); this.integrate(dt, game, this.bodyRadius());
    return true;
  }
  if (!this.atAir) { this.atAir = rand(5, 9); this.blowT = 0; }
  this.atAir -= dt; this.blowT -= dt;
  this.steer(this.x + Math.cos(this.angle) * 300, 14, d.speed * 0.5, dt, 1); // cruise along the surface
  this.integrate(dt, game, this.bodyRadius());
  if (this.blowT <= 0) { // the blow: a column of spray
    this.blowT = rand(2, 3.5);
    const [b] = transformShape([[34, -10]], this.x, this.y, this.angle, this.scale);
    for (let i = 0; i < 30; i++) game.particles.push({ x: b[0], y: Math.min(b[1], 0), vx: rand(-40, 40), vy: rand(-320, -160),
      life: rand(0.7, 1.4), max: 1.4, size: rand(2, 4.5) });
  }
  if (this.atAir <= 0) { // dive again - deep down this time
    this.atAir = 0; this.air = rand(d.breathes[0], d.breathes[1]); this.wt = 0;
    this.diveY = Math.min(d.depthMax, game.world.floorAt(this.x) - 200) * rand(0.6, 0.95);
  }
  return this.atAir > 0;
};

// The sunfish basks: it rises near the surface and lies on its side for a while, barely moving.
Fauna.prototype.bask = function (dt, game) {
  const d = this.def;
  this.baskT = (this.baskT || 0) - dt;
  if (this.baskT <= -rand(20, 40) && Math.random() < d.basks * dt) this.baskT = rand(15, 30); // start basking
  if (this.baskT <= 0) { if (this.v3) this.v3.roll = lerp(this.v3.roll, 0, Math.min(1, dt)); return false; }
  this.steer(this.x + Math.cos(this.angle) * 40, d.depthMin + 10, d.speed * 0.6, dt, 0.5);
  this.integrate(dt, game, this.bodyRadius());
  if (this.v3) this.v3.roll = lerp(this.v3.roll, 1.3, Math.min(1, dt * 0.5)); // tipped over on its side
  return true;
};

// ---------------------------------------------------------------- dead fish
// A carcass of a food-chain species: belly up, slowly sinking, then lying on the seabed until eaten or rotted.
const FLIPPED_SHAPES = {};
class Carcass extends Creature {
  constructor(sp, x, y) {
    super('prey', sp.shape, x, y, sp.length / 100 * rand(0.9, 1.1));
    this.sp = sp; this.length = this.scale * 100; this.radius = this.length * 0.3;
    this.meat = 1; this.age = 0; this.landed = false; this.vx = rand(-4, 4);
    this.angle = rand(-0.4, 0.4) + (Math.random() < 0.5 ? 0 : Math.PI);
    this.updatePoly();
  }
  updatePoly() { // belly up: mirror the shape vertically
    const n = this.shapeName;
    if (!FLIPPED_SHAPES[n]) FLIPPED_SHAPES[n] = SHAPES[n].map(p => [p[0], -p[1]]);
    this.poly = transformShape(FLIPPED_SHAPES[n], this.x, this.y, this.angle, this.scale);
    this.solid.poly = this.poly; refreshSolid(this.solid);
  }
  update(dt, game) {
    const C = CONFIG.carcass;
    this.age += dt;
    const floor = game.world.floorAt(this.x) - Math.max(4, this.length * 0.08);
    if (this.y < floor) { this.y += C.sinkSpeed * dt; this.x += this.vx * dt; this.angle += Math.sin(this.age * 0.5) * 0.05 * dt; }
    else { this.y = floor; this.landed = true; }
    if (this.meat <= 0 || this.age > C.life) this.dead = true;
    this.updatePoly();
  }
}

// ---------------------------------------------------------------- human swimmers (coasts only)
class Swimmer extends Creature {
  constructor(x, y, coastX, halfW) {
    const c = CONFIG.swimmers;
    super('human', 'swimmer', x, y, c.length / 100);
    this.length = c.length; this.coastX = coastX; this.halfW = halfW; this.radius = c.length * 0.3;
    this.dir = Math.random() < 0.5 ? -1 : 1; this.t = rand(0, 10); this.baseY = y;
  }
  update(dt, game) {
    const c = CONFIG.swimmers, w = game.whale;
    this.t += dt;
    const near = w.alive && dist(this.x, this.y, w.x, w.y) < 250 + 200 * w.size;
    if (near) this.dir = this.x > w.x ? 1 : -1; // swim away from the whale, as fast as they can
    else if (Math.abs(this.x - this.coastX) > this.halfW * 0.7) this.dir = this.x > this.coastX ? -1 : 1;
    else if (Math.random() < dt * 0.05) this.dir *= -1;
    this.vx = this.dir * (near ? c.fleeSpeed : c.speed); this.vy = 0;
    this.x += this.vx * dt; this.y = this.baseY + Math.sin(this.t * 2) * 2;
    this.angle = this.dir > 0 ? 0 : Math.PI;
    this.updatePoly();
  }
}

// ---------------------------------------------------------------- coasts
// Coasts are the beach segments of the world (World.coastNear / beachesIn).

// Land on the horizon above a coast: beach, dunes, palms and parasols.
function drawCoastLand(ctx, x0, x1, t, world, game) {
  for (const b of world.beachesIn(x0 - 400, x1 + 400)) {
    const L = b.cx - b.half + 150, R = b.cx + b.half - 150;
    if (R < x0 || L > x1) continue;
    ctx.fillStyle = '#7a9a6a';
    ctx.beginPath(); ctx.moveTo(L, 0);
    for (let x = L; x <= R; x += 80) ctx.lineTo(x, -40 - 70 * Math.sin((x - L) / (R - L) * Math.PI) - 18 * Math.sin(x / 130));
    ctx.lineTo(R, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8d6a0'; ctx.fillRect(L, -16, R - L, 16); // beach
    for (let x = L + 150; x < R - 100; x += 420) { // palms + parasols
      const h = hash(x, 5);
      if (h < 0.5) {
        ctx.strokeStyle = '#6b5236'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(x, -16); ctx.quadraticCurveTo(x + 15, -70, x + 8, -120); ctx.stroke();
        ctx.strokeStyle = '#4f7a3a'; ctx.lineWidth = 5;
        for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.6 + Math.sin(t + i) * 0.05;
          ctx.beginPath(); ctx.moveTo(x + 8, -120); ctx.quadraticCurveTo(x + 8 + Math.cos(a) * 30, -120 + Math.sin(a) * 10, x + 8 + Math.cos(a) * 55, -120 + Math.sin(a) * 35 + 25); ctx.stroke(); }
      } else {
        ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, -16); ctx.lineTo(x, -55); ctx.stroke();
        ctx.fillStyle = h > 0.75 ? '#e86a4a' : '#4a8ae8';
        ctx.beginPath(); ctx.moveTo(x - 30, -48); ctx.quadraticCurveTo(x, -72, x + 30, -48); ctx.closePath(); ctx.fill();
      }
    }
    if (game) for (const p of beachPeople(game, b)) drawBeachPerson(ctx, game, p, t);
  }
}

// ---------------------------------------------------------------- beach ball (CONFIG.beachBall)
// The people standing on a beach's sand (fixed per beach; gone while you are wanted).
function beachPeople(game, b) {
  if (game.wanted >= CONFIG.swimmers.hideAtWanted) return [];
  const B = CONFIG.beachBall, L = b.cx - b.half + 250, R = b.cx + b.half - 250;
  const n = B.people[0] + Math.floor(hash(b.cx, 11) * (B.people[1] - B.people[0] + 1)), out = [];
  for (let i = 0; i < n; i++) {
    const x = L + (R - L) * (i + 0.5 + (hash(b.cx, 20 + i) - 0.5) * 0.6) / n;
    out.push({ x, y: -40, radius: 24, id: `${Math.round(b.cx)}:${i}`, col: ['#e8743c', '#3c8fe8', '#e8d23c', '#d14f9a', '#4fbf7a'][Math.floor(hash(b.cx, 40 + i) * 5)],
               skin: ['#f1c9a0', '#c98e62', '#8a5a3a', '#e8b48a'][Math.floor(hash(b.cx, 60 + i) * 4)] });
  }
  return out;
}
function drawBeachPerson(ctx, game, p, t) {
  const ball = game.beachBall, holds = ball && ball.heldBy === p.id;
  const watching = ball && !ball.heldBy && ball.y < -20 && ball.vy > 0 && Math.abs(ball.x - p.x) < 300;
  const x = p.x, foot = -16, k = hash(p.x, 3);
  ctx.save(); ctx.lineCap = 'round';
  ctx.strokeStyle = p.skin; ctx.lineWidth = 4; // legs
  ctx.beginPath(); ctx.moveTo(x - 4, foot); ctx.lineTo(x - 3, foot - 16); ctx.moveTo(x + 4, foot); ctx.lineTo(x + 3, foot - 16); ctx.stroke();
  ctx.fillStyle = p.col; ctx.fillRect(x - 6, foot - 34, 12, 19); // body (swimsuit)
  // arms: up while catching / holding the ball, otherwise a slow idle wave now and then
  const wave = Math.max(0, Math.sin(t * 0.7 + k * 20)) > 0.9 ? Math.sin(t * 9) * 0.5 : 0;
  const up = holds || watching;
  ctx.strokeStyle = p.skin; ctx.lineWidth = 3.5; ctx.beginPath();
  if (up) { ctx.moveTo(x - 6, foot - 31); ctx.lineTo(x - 9, foot - 50); ctx.moveTo(x + 6, foot - 31); ctx.lineTo(x + 9, foot - 50); }
  else { ctx.moveTo(x - 6, foot - 31); ctx.lineTo(x - 10, foot - 18); ctx.moveTo(x + 6, foot - 31); ctx.lineTo(x + 12 + wave * 6, foot - 44 + (wave ? 0 : 26)); }
  ctx.stroke();
  ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(x, foot - 41, 6, 0, TAU); ctx.fill(); // head
  ctx.restore();
}
// A ball floats off a beach now and then. Bump it into the air (in the direction you look) to the people on the sand.
function updateBeachBall(game, dt) {
  const B = CONFIG.beachBall, w = game.whale, ball = game.beachBall;
  if (game.cosmic) { game.beachBall = null; return; }
  if (!ball) return;
  if (Math.abs(ball.x - w.x) > game.despawnRadius() || !game.world.beachesIn(ball.x - 3000, ball.x + 3000).length) { game.beachBall = null; return; }
  ball.bumpT -= dt;
  if (ball.heldBy) { // a beachgoer holds it up, then throws it back into the sea
    ball.holdT -= dt;
    if (ball.holdT <= 0) {
      const dir = w.x > ball.x ? 1 : -1, sp = rand(B.throwBack[0], B.throwBack[1]);
      ball.heldBy = null; ball.vx = dir * sp * 0.7; ball.vy = -sp * 0.7; ball.peak = 0; ball.thrown = true;
    }
    return;
  }
  const surf = waveY(ball.x, game.time);
  if (ball.y < surf - 1) { // in the air
    ball.vy += B.gravity * dt; ball.vx *= Math.exp(-B.airDrag * dt);
    ball.peak = Math.min(ball.peak, ball.y);
    // a beachgoer catches it when it comes down close to them
    if (!ball.thrown && ball.vy > 0 && ball.y > -110 && ball.y < -15 && -ball.peak >= B.catchMinHeight) {
      for (const b of game.world.beachesIn(ball.x - 400, ball.x + 400)) for (const p of beachPeople(game, b)) {
        if (Math.abs(ball.x - p.x) > B.catchReach) continue;
        ball.heldBy = p.id; ball.x = p.x; ball.y = p.y - 34; ball.vx = 0; ball.vy = 0; ball.holdT = B.holdTime;
        game.speak(p, pick(B.cheers));
        if (!ball.paid) {
          ball.paid = true; w.mystery = (w.mystery || 0) + B.mystery;
          game.say(`The beachgoers caught your pass! +${B.mystery} mystery point ◆`, 4, '#d8b8ff');
          game.think(pick(B.thanks), 1.5);
        }
        return;
      }
    }
  } else { // floating: buoyancy holds it at the wavy surface, the water slows it
    if (ball.vy > 250) for (let i = 0; i < 6; i++) game.particles.push({ x: ball.x, y: surf, vx: rand(-80, 80), vy: rand(-220, -90), life: 0.6, max: 0.6, size: rand(1.5, 3) });
    if (ball.vy > 0) ball.thrown = false; // back in the water: playable again
    const target = surf - B.radius * 0.35 + Math.sin(game.time * 2 + ball.ph) * B.bob;
    ball.vy += ((target - ball.y) * B.buoyancy - ball.vy * B.waterDrag) * dt; // a springy float
    ball.vx *= Math.exp(-B.waterDrag * dt);
    ball.peak = 0;
  }
  // the whale bumps it in the direction it is looking
  if (w.alive && ball.bumpT <= 0) {
    const [ax, ay, bx, by] = whaleAxis(w), [cx, cy] = closestOnSeg(ball.x, ball.y, ax, ay, bx, by);
    if (dist(ball.x, ball.y, cx, cy) < B.radius + 28 * w.bodyScale()) {
      const sp = B.bumpSpeed * Math.pow(w.size, B.bumpSizeExp) + B.bumpPerSpeed * Math.hypot(w.vx, w.vy);
      ball.vx = Math.cos(w.angle) * sp; ball.vy = Math.min(Math.sin(w.angle) * sp, -sp * B.minUp);
      ball.bumpT = B.bumpCooldown; ball.thrown = false; ball.y = Math.min(ball.y, surf - 2);
      game.sfx.tone(520, 380, 0.12, 0.05, 'sine'); // a soft rubbery boing
    }
  }
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  ball.spin += ball.vx * dt / B.radius;
}
function spawnBeachBall(game, cx, half, minD) {
  const B = CONFIG.beachBall, w = game.whale;
  if (game.beachBall || Math.random() > B.spawnChance) return;
  const x = cx + rand(-0.6, 0.6) * half;
  if (Math.abs(x - w.x) < minD) return;
  game.beachBall = { x, y: 0, vx: 0, vy: 0, spin: 0, ph: rand(0, TAU), bumpT: 0, peak: 0, heldBy: null, paid: false };
}
function drawBeachBall(ctx, game) {
  const B = CONFIG.beachBall, b = game.beachBall;
  if (!b) return;
  const r = B.radius, n = B.colors.length;
  ctx.save(); ctx.translate(b.x, b.y);
  for (let i = 0; i < n; i++) { // coloured panels, spinning as it rolls and flies
    ctx.fillStyle = B.colors[i]; ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, b.spin + i * TAU / n, b.spin + (i + 1) * TAU / n); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r); // round shading
  g.addColorStop(0, 'rgba(255,255,255,0.45)'); g.addColorStop(0.6, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- seabed decorations
// Built per chunk from the seeded rng, so they are the same every time a chunk is rebuilt.
function buildDecor(world, x0, cw, rng) {
  const D = CONFIG.decor, out = [], nc = D.clusters[0] + Math.floor(rng() * (D.clusters[1] - D.clusters[0] + 1));
  // decorations grow in natural clusters of one kind (clusterLayout): big ones in the middle, smaller toward the edges
  for (let c = 0; c < nc; c++) {
    const cx = x0 + rng() * cw, cy = world.floorAt(cx) + 4, r = rng();
    let type;
    if (cy < 450) type = r < 0.35 ? 'kelp' : r < 0.6 ? 'reef' : r < 0.8 ? 'anemone' : r < 0.9 ? 'seafan' : 'seastar';
    else if (cy < 2500) type = r < 0.3 ? 'sponge' : r < 0.55 ? 'seafan' : r < 0.75 ? 'lophelia' : r < 0.9 ? 'seastar' : 'cucumber';
    else type = r < 0.3 ? 'seapen' : r < 0.5 ? 'tubeworms' : r < 0.7 ? 'glassponge' : r < 0.85 ? 'cucumber' : r < 0.97 ? 'seastar' : 'whalefall';
    const big = rng(), lay = clusterLayout(rng);
    for (const p of lay) {
    const k = p.k;
    const hb = { kelp: D.kelpH[0] + big * (D.kelpH[1] - D.kelpH[0]), reef: 40 + big * 60, anemone: 14 + big * 10, seafan: 50 + big * 60, seastar: 8,
                sponge: 30 + big * 40, lophelia: 40 + big * 50, cucumber: 8, seapen: 40 + big * 40, tubeworms: 30 + big * 40,
                glassponge: 60 + big * 60, whalefall: 120 }[type];
    const wid = { kelp: 0.08, whalefall: 4 }[type] || 0.6, x = cx + p.off * hb * wid * 1.4 * (type === 'kelp' ? 4 : 1), y = world.floorAt(x) + 4;
    if (type === 'whalefall' && p.off !== lay[0].off) continue; // a whale fall stands alone
    const h = hb * (type === 'seastar' || type === 'cucumber' || type === 'whalefall' ? 1 : k) * (type === 'kelp' ? Math.min(1, (y - 25) / 480) : 1);
    if (type !== 'seastar' && type !== 'cucumber' && h > y - 30) continue; // never poke out of the water
    const d = { type, x, y, h, k, seed: rng() * 1000, w: h * wid };
    // a detailed outline so sonar draws its branches, blades and ribs (life.js; tiny things are skipped)
    d.solids = ['seastar', 'cucumber'].includes(type) ? [] : decorSolids(d, rng);
    out.push(d);
    }
  }
  buildShallowLife(world, x0, cw, rng, out); // coral reefs (with reef fish) and seagrass meadows
  buildToxicZone(world, x0, cw, rng, out);   // rare radioactive dump sites (barrels leaking glowing liquid)
  buildMines(world, x0, cw, rng, out);       // rare sea minefields
  return out;
}

function drawDecor(ctx, list, x0, x1, t, game) {
  for (const d of list) {
    if (d.x + d.w + 60 < x0 || d.x - d.w - 60 > x1) continue;
    const { x, y, h, seed } = d;
    switch (d.type) {
      case 'kelp': {
        // leans with the water the whale pushes (CONFIG.flow), eased so it settles back slowly like it floats
        const F = CONFIG.flow, [fx, fy] = game ? whaleFlowAt(game, x, y - h * 0.6) : [0, 0];
        d.lx = lerp(d.lx || 0, clamp(fx * F.decorLean, -F.decorMax, F.decorMax), 0.04);
        d.ly = lerp(d.ly || 0, clamp(fy * F.decorLean, -F.decorMax, F.decorMax) * 0.5, 0.04);
        const kx = k => x + Math.sin(t * 0.8 + seed + k * 0.5) * k * 2.5 + d.lx * (k / 10) * (k / 10), ky = k => y - h * k / 10 + d.ly * (k / 10) * (k / 10);
        const ks = 0.5 + 0.5 * (d.k || 1); ctx.strokeStyle = '#8a7a26'; ctx.lineWidth = 4 * ks; ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 1; k <= 10; k++) ctx.lineTo(kx(k), ky(k));
        ctx.stroke();
        ctx.fillStyle = '#b8a238';
        for (let k = 2; k <= 9; k += 2) { const lx = kx(k), ly = ky(k);
          ctx.beginPath(); ctx.ellipse(lx + 8 * ks, ly, 10 * ks, 3.5 * ks, 0.5, 0, TAU); ctx.fill(); }
        break; }
      case 'coral': drawCoral(ctx, d, t); break;
      case 'barrel': drawBarrel(ctx, d); break;
      case 'mine': drawMine(ctx, d, t); break;
      case 'seagrass': drawSeagrass(ctx, d, t); break;
      case 'reef': case 'lophelia': {
        const col = d.type === 'lophelia' ? '#d8d2c4' : ['#e08a6a', '#d0a040', '#a070c0'][Math.floor(d.seed) % 3];
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = 'round';
        for (const b of d.branches) {
          ctx.lineWidth = 3; ctx.beginPath(); b.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
          const e = b[b.length - 1]; ctx.beginPath(); ctx.arc(e[0], e[1], 2.6, 0, TAU); ctx.fill();
        }
        break; }
      case 'seafan': {
        const col = d.type === 'lophelia' ? '#d8d2c4' : d.type === 'seafan' ? '#c07ab0' : ['#e08a6a', '#d0a040', '#a070c0'][Math.floor(seed) % 3];
        ctx.strokeStyle = col; ctx.lineWidth = d.type === 'seafan' ? 1.5 : 3;
        const branches = d.type === 'seafan' ? 9 : 6;
        for (let i = 0; i < branches; i++) {
          const a = -Math.PI / 2 + (i / (branches - 1) - 0.5) * 1.6, len = h * (0.6 + 0.4 * hash(seed, i));
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
          if (d.type !== 'seafan') { ctx.beginPath(); ctx.arc(x + Math.cos(a) * len, y + Math.sin(a) * len, 3, 0, TAU); ctx.fillStyle = col; ctx.fill(); }
        }
        break; }
      case 'anemone': {
        ctx.fillStyle = '#d88a9a'; ctx.beginPath(); ctx.ellipse(x, y - 4, 8, 6, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#f0b0c0'; ctx.lineWidth = 1.5;
        for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + (i - 3.5) * 0.25 + Math.sin(t * 2 + i + seed) * 0.15;
          ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + Math.cos(a) * h, y - 8 + Math.sin(a) * h); ctx.stroke(); }
        break; }
      case 'seastar': {
        ctx.fillStyle = '#d08040'; ctx.beginPath();
        for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + seed, r = i % 2 ? 3 : 9; ctx.lineTo(x + Math.cos(a) * r, y - 3 + Math.sin(a) * r * 0.4); }
        ctx.closePath(); ctx.fill(); break; }
      case 'cucumber': ctx.fillStyle = '#8a6a8a'; ctx.beginPath(); ctx.ellipse(x, y - 4, 12, 4, 0, 0, TAU); ctx.fill(); break;
      case 'sponge': case 'glassponge': {
        ctx.fillStyle = d.type === 'sponge' ? '#c8a040' : '#dfe6ea'; ctx.globalAlpha = d.type === 'sponge' ? 1 : 0.8;
        ctx.beginPath(); ctx.moveTo(x - d.w * 0.4, y); ctx.lineTo(x - d.w * 0.6, y - h); ctx.lineTo(x + d.w * 0.6, y - h); ctx.lineTo(x + d.w * 0.4, y);
        ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; break; }
      case 'seapen': {
        ctx.strokeStyle = '#b8a0d0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.stroke();
        ctx.fillStyle = '#c8b0e0'; ctx.beginPath(); ctx.ellipse(x, y - h * 0.7, 6, h * 0.3, 0, 0, TAU); ctx.fill(); break; }
      case 'tubeworms': {
        for (let i = 0; i < 7; i++) { const tx = x + (i - 3) * 5, th = h * (0.5 + 0.5 * hash(seed, i));
          ctx.strokeStyle = '#e6e2d8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(tx, y); ctx.lineTo(tx, y - th); ctx.stroke();
          ctx.fillStyle = '#e8a0a0'; ctx.beginPath(); ctx.arc(tx, y - th, 3, 0, TAU); ctx.fill(); }
        break; }
      case 'whalefall': { // the skeleton of a dead whale: spine + ribs
        ctx.strokeStyle = '#e8e0cc'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(x - d.w, y - 10); ctx.lineTo(x + d.w, y - 14); ctx.stroke();
        for (let i = 0; i < 14; i++) { const rx = x - d.w * 0.8 + i * d.w * 0.12;
          ctx.beginPath(); ctx.moveTo(rx, y - 12); ctx.quadraticCurveTo(rx + 12, y - 50, rx + 4, y - 70 + i * 2); ctx.stroke(); }
        ctx.fillStyle = '#e8e0cc'; ctx.beginPath(); ctx.ellipse(x + d.w + 30, y - 18, 40, 16, 0, 0, TAU); ctx.fill();
        break; }
    }
  }
}

// ---------------------------------------------------------------- glow pass (after the darkness overlay)
function glowDot(ctx, x, y, r, c, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`);
  g.addColorStop(0.35, `rgba(${c[0]},${c[1]},${c[2]},${(a * 0.4).toFixed(3)})`);
  g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

function drawGlows(ctx, game, x0, x1, y0, y1, px) {
  const t = game.time;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const f of game.fauna) {
    const G = f.def.glow;
    if (!G || f.x < x0 - 200 || f.x > x1 + 200 || f.y < y0 - 200 || f.y > y1 + 200) continue;
    const dark = 1 - lightAt(f.y);
    if (dark < 0.5) continue;
    const pulse = 0.55 + 0.45 * Math.sin(t * (G.speed || 2) + f.phase);
    const pts = CONFIG.models3d.enabled ? project3d(f, G.pts, t) : transformShape(G.pts, f.x, f.y, f.angle, f.scale);
    // soft halo (at least 12 screen px) + bright core, so glows read at every zoom level
    const r = Math.max(G.r * Math.max(0.6, f.scale) * 2.5, 12 * px);
    for (const p of pts) {
      glowDot(ctx, p[0], p[1], r, G.c, pulse * dark * 0.7);
      glowDot(ctx, p[0], p[1], Math.max(r * 0.2, 2.5 * px), [230, 250, 255], pulse * dark);
    }
  }
  const GL = CONFIG.glimmerGlow;
  for (const p of game.prey) { // glowing food-chain species (the abyss glimmer chain after the giant squid)
    const G = p.sp.glow;
    if (!G) continue;
    if (p.glowRoll === undefined) p.glowRoll = Math.random();
    if (p.glowRoll > (G.share ?? GL.share)) continue; // only some of them glow, so the abyss isn't cluttered
    if (!G || p.x < x0 - 300 || p.x > x1 + 300 || p.y < y0 - 300 || p.y > y1 + 300) continue;
    const pulse = 0.6 + 0.4 * Math.sin(t * (G.speed || 2) + p.x * 0.01);
    const r = Math.max(G.r * Math.max(0.6, p.scale) * 2.5, 12 * px);
    for (const q of (CONFIG.models3d.enabled ? project3d(p, G.pts, t) : transformShape(G.pts, p.x, p.y, p.angle, p.scale))) {
      glowDot(ctx, q[0], q[1], r, G.c, pulse * 0.6 * GL.alpha);
      glowDot(ctx, q[0], q[1], Math.max(r * 0.2, 2.5 * px), [240, 250, 255], pulse * 0.9 * GL.alpha);
    }
  }
  for (const d of game.world.decor) {
    if (d.type !== 'seapen' || d.x < x0 - 100 || d.x > x1 + 100 || d.y < y0 - 100 || d.y > y1 + 100) continue;
    const pulse = 0.4 + 0.6 * Math.max(0, Math.sin(t * 1.5 + d.seed));
    glowDot(ctx, d.x, d.y - d.h * 0.7, Math.max(30, 16 * px), [170, 120, 255], pulse * 0.6);
    glowDot(ctx, d.x, d.y - d.h * 0.7, Math.max(6, 3 * px), [235, 220, 255], pulse * 0.8);
  }
  ctx.restore();
}

function drawFaunaBodies(ctx, game, inView) {
  for (const f of game.fauna) {
    if (f.def.reef || !inView(f.solid, 40)) continue; // reef fish are drawn behind the coral (drawReefFish)
    if (CONFIG.models3d.enabled && drawCreature3D(ctx, f, game.time, { color: f.def.color, alpha: f.def.drift ? 0.6 : 1 })) continue;
    ctx.fillStyle = f.def.color; ctx.globalAlpha = f.def.drift ? 0.6 : 1;
    tracePoly(ctx, f.poly); ctx.fill(); ctx.globalAlpha = 1;
    if (f.def.lure) { // anglerfish lure stalk
      const [a, b] = transformShape([[20, -22], [62, -42]], f.x, f.y, f.angle, f.scale);
      ctx.strokeStyle = f.def.color; ctx.lineWidth = Math.max(1, f.scale * 1.5);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(a[0], b[1], b[0], b[1]); ctx.stroke();
    }
  }
  for (const c of game.carcasses) {
    if (!inView(c.solid, 40)) continue;
    if (CONFIG.models3d.enabled && drawCreature3D(ctx, c, game.time, { color: '#8e8a7e', alpha: 0.35 + 0.5 * Math.max(0, c.meat), bellyUp: true })) continue;
    ctx.globalAlpha = 0.35 + 0.5 * Math.max(0, c.meat); ctx.fillStyle = '#8e8a7e';
    tracePoly(ctx, c.poly); ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const s of game.swimmers) {
    if (!inView(s.solid, 40)) continue;
    ctx.fillStyle = '#e0b090'; tracePoly(ctx, s.poly); ctx.fill();
    const [hd] = transformShape([[44, 0]], s.x, s.y, s.angle, s.scale);
    ctx.fillStyle = '#5a3a2a'; ctx.beginPath(); ctx.arc(hd[0], hd[1] - 1, 3.5 * s.scale, 0, TAU); ctx.fill(); // hair
    const stroke = Math.sin(s.t * 6) * 0.9; // arm stroke
    const [sh] = transformShape([[30, -3]], s.x, s.y, s.angle, s.scale);
    ctx.strokeStyle = '#e0b090'; ctx.lineWidth = 2.5 * s.scale;
    ctx.beginPath(); ctx.moveTo(sh[0], sh[1]); ctx.lineTo(sh[0] + Math.cos(stroke) * 18 * s.scale * (s.dir), sh[1] - Math.sin(stroke) * 18 * s.scale); ctx.stroke();
  }
}

// THE VEIL and THE WHITE (CONFIG.neon). A glowing barrier lies across the open ocean at the bottom of the world
// (barrierY). Ocean life never goes below it. You can swim down to it, but it throws you back until you have beaten
// the Star Serpent (CONFIG.neon.unlockBy). Then you pass through into the White: a bright white sea with the WHOLE
// food chain again (sardine .. giant squid) as neon, cyberpunk-coloured clones sized for a full-grown whale.
// The White is its own World (World opts.neon: a flat white floor at floorY, no decor). While you are there,
// game.neon is true and `game.cosmic` (a getter - the old realm guards) switches off all ocean life, ships, air and
// pressure; whale.cosmic marks the neon realm for the food chain (Whale.inRealm).

// ---- the neon chain: clones of the ocean chain, appended to CONFIG.species (ids 'neo_<id>')
(function buildNeonChain() {
  const N = CONFIG.neon, list = CONFIG.species, end = list.findIndex(s => s.id === 'giant');
  const top = N.barrierY + N.realmPad, bot = N.floorY - N.realmPad;
  const map = y => top + clamp(y / 18000, 0, 1) * (bot - top); // the ocean's depth bands squeezed into the White
  const clones = list.slice(0, end + 1).map((sp, i) => {
    const c = JSON.parse(JSON.stringify(sp)); // species are pure data
    c.id = 'neo_' + sp.id; c.name = `${N.prefixes[i % N.prefixes.length]} ${sp.name}`; c.neon = true;
    c.color = N.palette[i % N.palette.length]; delete c.glow;
    c.minSize = CONFIG.growth.maxSize; // full worth for a full-grown whale (Whale.nutrition)
    c.length = Math.round(sp.length * N.lengthMult); c.mass = sp.mass * N.massMult;
    c.ep = Math.round(sp.ep * N.epMult); c.energy = sp.energy * N.energyMult;
    c.depthMin = map(sp.depthMin); c.depthMax = Math.max(c.depthMin + 400, map(sp.depthMax));
    if (c.speed) c.speed *= N.speedMult;
    if (c.fleeSpeed) c.fleeSpeed *= N.speedMult;
    if (c.attack) { c.attack.chaseSpeed *= N.speedMult; c.attack.damage *= N.damageMult; }
    if (c.hp) c.hp *= N.hpMult;
    return c;
  });
  // everything in the ocean lives above the Veil
  const cap = N.barrierY - N.keepAbove;
  for (const sp of [...list, ...CONFIG.fauna, ...CONFIG.hunters.list]) {
    if (sp.depthMax > cap) sp.depthMax = cap;
    if (sp.depthMin > cap - 300) sp.depthMin = cap - 300;
  }
  list.push(...clones);
})();

// Echoes and holograms add light in the dark ocean; on the white they are multiplied in, so they read as colour.
function echoBlend(game) { return game.neon ? 'multiply' : 'lighter'; }

function veilOpen(game) { return game.veilForced || game.finalsBeaten.has(CONFIG.neon.unlockBy); }

function veilUnlocked(game) {
  game.think('It is over... but something flickers far below me.');
  game.say('The Star Serpent is gone. Far below, at the bottom of the abyss, the Veil flickers open...', 8, '#ff7ad9');
  game.popup(game.whale.x, game.whale.y - 140 * game.whale.bodyScale(), 'THE VEIL IS OPEN', '#ff7ad9');
}

function updateVeil(game, dt) {
  const N = CONFIG.neon, w = game.whale, Y = N.barrierY, r = 60 * w.bodyScale();
  game.veilTouchT = Math.max(0, (game.veilTouchT || 0) - dt);
  const hold = (o, below) => { // nothing crosses the Veil on its own
    if (!o) return;
    if (!below && o.y > Y - N.keepAbove) { o.y = Y - N.keepAbove; if (o.vy > 0) o.vy = 0; }
    if (below && o.y < Y + N.keepAbove) { o.y = Y + N.keepAbove; if (o.vy < 0) o.vy = 0; }
  };
  for (const o of game.prey) hold(o, game.neon);
  if (!game.neon) { for (const o of game.fauna) hold(o); for (const o of game.subs) hold(o); for (const o of game.carcasses) hold(o); hold(game.kraken); }
  if (!w.alive) return;

  if (!game.neon) {
    if (w.y + r <= Y) return;
    if (!veilOpen(game)) { // sealed: it throws you back
      w.y = Y - r; w.vy = Math.min(-N.bounce, -Math.abs(w.vy) * 0.6);
      game.veilHit = { x: w.x, t: game.time };
      if (game.veilTouchT <= 0) {
        game.veilTouchT = N.touchCooldown;
        game.say('The Veil throws you back. Something in the abyss still has to fall first... (beat the Star Serpent)', 5, '#ff7ad9');
        game.sfx.crash && game.sfx.crash(); addShake(game, 0.6);
      }
    } else if (w.y > Y) enterNeon(game);
  } else if (w.y - r < Y) { // the Veil above you, seen from the White
    const ocean = game.oceanWorld, open = ocean && ocean.floorAt(w.x) > Y + 400;
    if (open && w.y < Y) leaveNeon(game);
    else if (!open) {
      w.y = Y + r; if (w.vy < 0) w.vy = N.bounce * 0.4;
      if (game.veilTouchT <= 0) { game.veilTouchT = N.touchCooldown; game.say('Solid rock lies above the Veil here.', 3, '#ff7ad9'); }
    }
  }
}

// drop everything that belongs to the realm you leave
function clearRealm(game) {
  if (game.grab && game.grab.prey) game.grab.prey.dead = true;
  game.grab = null; game.fight = null;
  for (const k of ['prey', 'groups', 'pods', 'orcas', 'ships', 'harpoons', 'subs', 'torpedoes', 'fauna', 'outposts', 'warships',
                   'depthMines', 'blasts', 'swimmers', 'carcasses', 'kelp', 'enemyPings', 'deepCalls', 'particles']) game[k] = [];
  game.kraken = null; game.reefFish = null; game.gobble = null;
  game.gore = { blobs: [], chunks: [] };
  game.locks.clear(); game.acquired.clear();
  game.sonar.echoes = []; game.sonar.models = []; game.sonar.pings = [];
  game.noMealT = 0; game.noTopT = 0;
}
// quests about the other realm's food chain (and tier counts, which are per chain) are dropped; new ones follow
function realmQuests(game) {
  const w = game.whale;
  game.quests.list = game.quests.list.filter(q => q.type !== 'eatTier' && !(game.neon && (q.type === 'dive' || q.type === 'breach')) && !(q.sp && !w.inRealm(q.sp)));
  game.quests.spawnT = 0;
}

function enterNeon(game) {
  const N = CONFIG.neon, w = game.whale;
  clearRealm(game);
  game.oceanWorld = game.world;
  game.world = new World((game.world.seed ^ 0x6E30) >>> 0, () => game.progress(), { neon: true, x: w.x });
  game.neon = true; w.cosmic = true;
  const first = !game.realmSpecies().some(sp => w.diet.has(sp.id));
  if (first) for (const id of CONFIG.diet.start) w.diet.add('neo_' + id);
  w.y = Math.max(w.y, N.barrierY + N.passDepth); w.vy = Math.max(w.vy, 40);
  w.oxygen = w.stats.maxOxygen; w.overDepth = false;
  game.world.ensureAround(w.x, game.despawnRadius());
  game.managePopulation(); realmQuests(game);
  game.veilFlash = game.time;
  game.sfx.whaleCall && game.sfx.whaleCall();
  game.say(first ? 'You pass through the Veil into the White. The whole food chain lives here again - in neon. Start small.'
                 : 'You pass through the Veil into the White.', 7, '#ff7ad9');
}

function leaveNeon(game) {
  const N = CONFIG.neon, w = game.whale;
  clearRealm(game);
  game.world = game.oceanWorld; game.oceanWorld = null;
  game.neon = false; w.cosmic = false;
  w.y = N.barrierY - N.passDepth; w.vy = Math.min(w.vy, -40);
  game.world.ensureAround(w.x, game.despawnRadius());
  game.managePopulation(); realmQuests(game);
  game.veilFlash = game.time;
  game.say('You rise back through the Veil into the dark ocean.', 4, '#bfe3ff');
}

// Testing: save 5, the Veil open, and you right above it in the open ocean.
function veilTest(game) {
  game.loadStage(CONFIG.debug.stages.length);
  game.veilForced = true;
  const w = game.whale, Y = CONFIG.neon.barrierY;
  let x = w.x;
  for (let k = 1; k < 400 && !(game.world.floorAt(x) > Y + 2000); k++) x = w.x + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1500;
  w.x = x; w.y = Y - 700; w.vx = 0; w.vy = 0; w.updatePoly();
  game.world.ensureAround(w.x, game.despawnRadius());
  game.prey = []; game.groups = []; game.managePopulation();
  game.updateCamera(1, true);
  game.state = 'playing';
  game.say('Test: the Veil is open below you. Dive through it.', 5, '#ff7ad9');
}

// ---- drawing
const NEON_RGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// The White's background (world coords): the dark ocean above the Veil, white below, a faint cyber grid and glitches.
function drawNeonBack(ctx, game, x0, y0, x1, y1, px, t) {
  const N = CONFIG.neon, Y = N.barrierY;
  if (y0 < Y) { ctx.fillStyle = '#03030a'; ctx.fillRect(x0, y0, x1 - x0, Y - y0); }
  const top = Math.max(y0, Y);
  if (top >= y1) return;
  const g = ctx.createLinearGradient(0, Y, 0, N.floorY);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#f5f3ff'); g.addColorStop(1, '#e8eeff');
  ctx.fillStyle = g; ctx.fillRect(x0, top, x1 - x0, y1 - top);
  const G = N.grid; ctx.lineWidth = Math.max(px, 1.2);
  ctx.strokeStyle = 'rgba(255,43,214,0.10)'; ctx.beginPath();
  for (let x = Math.floor(x0 / G) * G; x <= x1; x += G) { ctx.moveTo(x, top); ctx.lineTo(x, y1); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,200,255,0.12)'; ctx.beginPath();
  for (let y = Math.ceil(top / G) * G; y <= y1; y += G) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke();
  // data motes: small neon squares that blink on the grid
  const cs = G / 2;
  for (let gx = Math.floor(x0 / cs); gx <= Math.ceil(x1 / cs); gx++) for (let gy = Math.floor(top / cs); gy <= Math.ceil(y1 / cs); gy++) {
    const h = hash(gx * 5 + 2, gy * 3 - 1); if (h > 0.12) continue;
    const on = Math.sin(t * (1 + h * 9) + h * 80); if (on < 0.2) continue;
    const c = NEON_RGB(N.palette[Math.floor(h * 97) % N.palette.length]);
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${(0.35 * on).toFixed(3)})`;
    const s = (3 + h * 30) * px; ctx.fillRect(gx * cs + hash(gy, gx) * cs, gy * cs + hash(gx, gy) * cs, s, s);
  }
  // glitch bars: thin streaks of colour that flicker across the view
  const step = Math.floor(t * 4);
  for (let k = 0; k < 4; k++) {
    const h = hash(k * 13 + 1, step); if (h < 0.6) continue;
    const c = NEON_RGB(N.palette[(k * 3 + step) % N.palette.length]), yy = top + hash(k, step + 7) * (y1 - top);
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},0.18)`; ctx.fillRect(x0, yy, x1 - x0, (2 + h * 6) * px);
  }
}

// Neon edges on the white floor and rocks, and a soft glow around every neon creature (before the fog).
function drawNeonHalos(ctx, game, inView, px) {
  const N = CONFIG.neon;
  ctx.save(); ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,43,214,0.85)'; ctx.lineWidth = 3 * px; ctx.shadowColor = '#ff2bd6'; ctx.shadowBlur = 10;
  for (const s of game.world.solids) { if (!inView(s)) continue; tracePoly(ctx, s.poly); ctx.stroke(); }
  ctx.shadowBlur = 0;
  for (const p of game.prey) {
    if (!p.sp.neon || !inView(p.solid, p.length)) continue;
    const c = NEON_RGB(p.sp.color), R = p.length * 0.75 + 20 * px;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
    g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${N.halo})`); g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// The White's "darkness": a white-out fog - clear around you, milky white further out. Sonar still finds things in it.
function drawWhiteout(ctx, game, x0, y0, VW, VH) {
  const N = CONFIG.neon, w = game.whale, R = N.sight * w.size, top = Math.max(y0, N.barrierY);
  if (top >= y0 + VH) return;
  const g = ctx.createRadialGradient(w.x, w.y, R * N.fogFrom, w.x, w.y, R);
  g.addColorStop(0, 'rgba(252,252,255,0)'); g.addColorStop(1, `rgba(252,252,255,${N.fogAlpha})`);
  ctx.fillStyle = g; ctx.fillRect(x0, top, VW, y0 + VH - top);
}

// The Veil itself (after the darkness, so you see it from far above): a glitching neon membrane with a white light
// beneath it. Sealed it pulses magenta-red and ripples where you hit it; open it burns white and gold.
function drawVeil(ctx, game, x0, x1, y0, y1, px, t) {
  const N = CONFIG.neon, Y = N.barrierY;
  if (Y < y0 - 600 || Y > y1 + 900) return;
  const open = veilOpen(game), ocean = game.neon ? game.oceanWorld : game.world;
  const yAt = x => Y + Math.sin(x * 0.004 + t * 1.3) * 6 + Math.sin(x * 0.013 - t * 2.1) * 3;
  // runs of x where open ocean lies above the Veil (in the ocean it only exists there; from below it is everywhere)
  const step = 40, runs = []; let run = null;
  for (let x = Math.floor(x0 / step) * step - step; x <= x1 + step; x += step) {
    const ok = game.neon || ocean.floorAt(x) > Y + 50;
    if (ok) { if (!run) runs.push(run = [x, x]); run[1] = x; } else run = null;
  }
  if (!runs.length) return;
  const line = (a, b, dy) => { ctx.beginPath(); for (let x = a; x <= b; x += step / 2) { const y = yAt(x) + dy; x === a ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); };
  const pulse = 0.6 + 0.4 * Math.sin(t * (open ? 1.2 : 2.6));
  ctx.save();
  if (!game.neon) {
    for (const [a, b] of runs) { // the white light of the other side, below the line
      const g = ctx.createLinearGradient(0, Y, 0, Y + 1400);
      g.addColorStop(0, open ? 'rgba(255,255,255,0.97)' : 'rgba(246,238,255,0.94)'); g.addColorStop(1, 'rgba(232,236,255,1)');
      ctx.fillStyle = g; ctx.fillRect(a, Y, b - a, Math.max(0, y1 - Y) + 10);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const [a, b] of runs) { // a glow rising into the dark
      const H = 520 + 120 * pulse, g = ctx.createLinearGradient(0, Y - H, 0, Y);
      g.addColorStop(0, 'rgba(180,60,255,0)'); g.addColorStop(0.7, open ? 'rgba(255,220,250,0.16)' : 'rgba(200,40,255,0.14)');
      g.addColorStop(1, open ? 'rgba(255,255,255,0.5)' : 'rgba(255,60,200,0.42)');
      ctx.fillStyle = g; ctx.fillRect(a, Y - H, b - a, H);
      // scanlines: thin vertical light threads of varying height above the membrane
      for (let x = Math.ceil(a / 60) * 60; x <= b; x += 60) {
        const h = hash(x / 60, 3), hh = (60 + h * 260) * (0.5 + 0.5 * Math.sin(t * (0.8 + h * 2) + h * 40));
        ctx.fillStyle = h < 0.5 ? 'rgba(0,229,255,0.22)' : 'rgba(255,43,214,0.22)';
        ctx.fillRect(x, yAt(x) - hh, 2 * px + 1, hh);
      }
    }
  }
  const jit = Math.floor(t * 12) % 7 === 0 ? 6 : 0; // now and then the colours tear apart (a glitch)
  ctx.lineJoin = 'round';
  for (const [a, b] of runs) {
    ctx.globalCompositeOperation = game.neon ? 'source-over' : 'lighter';
    ctx.lineWidth = 4 * px + 2;
    ctx.strokeStyle = game.neon ? 'rgba(255,43,214,0.8)' : `rgba(255,43,214,${(0.75 * pulse).toFixed(3)})`; line(a, b, -5 * px - 2 - jit);
    ctx.strokeStyle = game.neon ? 'rgba(0,200,255,0.8)' : `rgba(0,229,255,${(0.75 * pulse).toFixed(3)})`; line(a, b, 5 * px + 2 + jit);
    ctx.lineWidth = 3 * px + 1.5;
    ctx.strokeStyle = game.neon ? '#1a0b2e' : open ? 'rgba(255,250,235,1)' : 'rgba(255,235,250,0.95)'; line(a, b, 0);
  }
  // sealed: a hexagon ripple where you hit it
  const hit = game.veilHit;
  if (!open && hit && game.time - hit.t < 1.4 && !game.neon) {
    const k = (game.time - hit.t) / 1.4;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 3 * px + 1;
    for (let ring = 0; ring < 3; ring++) {
      const R = (80 + ring * 90) * (0.3 + k) * game.whale.size;
      ctx.strokeStyle = `rgba(255,${60 + ring * 40},${200 - ring * 30},${(0.8 * (1 - k)).toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) { const ang = i / 6 * TAU, xx = hit.x + Math.cos(ang) * R, yy = Y + Math.sin(ang) * R * 0.35; i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); }
      ctx.stroke();
    }
  }
  // the moment you pass: a white flash
  if (game.veilFlash && game.time - game.veilFlash < 1.2) {
    const k = 1 - (game.time - game.veilFlash) / 1.2;
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(255,255,255,${(0.85 * k).toFixed(3)})`;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  ctx.restore();
}

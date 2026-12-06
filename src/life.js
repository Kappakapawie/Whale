// Ocean life systems:
//   - grabbing: bigger prey is seized and held across the jaw, bitten, thrashes, breaks loose and fights back
//   - how animals move (CONFIG.moves): flash-turning schools, jetting squid (with ink), bursting tuna, gliding mantas...
//   - glowing algae (from ~1000 m), drifting seagrass (near the surface)
//   - coral reefs full of reef fish, seagrass meadows, detailed sonar outlines for plants and corals
//   - anglerfish that light up the water with their lure, draw smaller animals in and strike
// Numbers live in CONFIG.grab / moves / algae / drift / reefs / angler / decor.

// ================================================================ grabbing
// What eating this prey takes, decided by SIZE: { mode: 'instant' | 'grab' | 'boot', bites, ratio, strength, struggle }.
function grabNeed(game, p) {
  const w = game.whale, sp = p.sp, G = CONFIG.grab;
  const ratio = p.length / (190 * w.bodyScale());
  const struggle = w.struggleFor(sp); // null when it's in your diet (its tier gap still costs health per bite)
  const gap = struggle ? struggle.gap : 0;
  const strength = Math.min(G.maxStrength, G.ratioStrength * Math.pow(ratio, 1.5) + gap * G.strengthPerTier);
  const mode = !sp.final && ratio >= G.bootRatio ? 'boot' : ratio <= G.instantRatio && !sp.hp ? 'instant' : 'grab';
  const bites = mode === 'instant' ? 1 : Math.max(G.minBites, Math.ceil(G.bitesPerBody * Math.pow(ratio, G.bitesExp)));
  return { mode, bites, ratio, strength, struggle };
}

// How much it takes to kill: its own hp plus `bites` base bites, x grab.hpMult (fights in your jaws are long - Crushing
// Bite chains are what shortens them).
function preyMaxHp(sp, need) { return ((sp.hp || 0) + need.bites * CONFIG.whale.bite) * CONFIG.grab.hpMult; }

// Clearly bigger than you (boot mode): its hide is too tough - the WEAK SPOT is the only place a bite hurts it. Bite
// there (just about on it is enough) and you wound it and slip off unharmed; bite anywhere else and it does nothing to
// it and throws you off, hurting you (more the bigger it is). Echo Intention shows the weak spot as a crosshair.
function bootOff(game, p, need) {
  const w = game.whale, sp = p.sp, G = CONFIG.grab, P = CONFIG.perfection;
  if (p.maxHp === undefined) { p.maxHp = preyMaxHp(sp, need); p.hp = p.maxHp; }
  p.regrabT = G.regrabTime; p.fleeT = Math.max(p.fleeT, 1);
  game.sfx.chomp(0.8); game.localEcho(p);
  if (weakHit(game, p)) { // weak-spot bites chain like Crushing Bites: hit it again within weakChainTime for 2x, 3x, 4x
    p.weakChain = game.time - (p.weakAt || -99) < G.weakChainTime ? (p.weakChain || 0) + 1 : 1; p.weakAt = game.time;
    const m = chainMult(p.weakChain);
    p.hp -= w.stats.bite * P.weakMult * m;
    game.popup(p.x, p.y - p.radius - 36, `WEAK SPOT!${m > 1 ? ` x${m}` : ''}`, '#ffe9a0');
    game.spawnGore(p.x, p.y, p.radius * 0.4, game.echoClass(p.solid), 0, 0, true);
    if (p.hp <= 0) { game.finishPrey(p, !!need.struggle, need.strength); return; }
    const a = Math.atan2(w.y - p.y, w.x - p.x), v = G.bootSpeed * Math.sqrt(w.size) * P.weakPush; // you slip off, unharmed
    w.vx = Math.cos(a) * v; w.vy = Math.sin(a) * v;
    return;
  }
  p.weakChain = 0; // a bite off the weak spot breaks the chain
  throwOff(game, p.x, p.y, clamp(G.bootPerRatio * (need.ratio - 0.8), G.bootMin, G.bootMax), need.ratio,
           `Thrown off by a ${sp.name.toLowerCase()} far bigger than you.`);
  game.popup(p.x, p.y - p.radius - 20, 'TOO TOUGH - BITE ITS WEAK SPOT', '#ffd166');
  if (!game.weakHint) { game.weakHint = true;
    game.say(`The ${sp.name} is far too big to hurt - only a bite on its weak spot (the middle of its flank) wounds it.`, 6, '#ffe9a0'); }
}
// knocked away from (x, y), losing `frac` of max health
function throwOff(game, x, y, frac, ratio, reason) {
  const w = game.whale, G = CONFIG.grab, a = Math.atan2(w.y - y, w.x - x), v = G.bootSpeed * Math.sqrt(w.size) * (0.8 + 0.3 * Math.min(3, ratio));
  w.vx = Math.cos(a) * v; w.vy = Math.sin(a) * v;
  w.damage(frac * w.stats.maxHealth, reason, game, true);
  game.flash = Math.max(game.flash, 0.4 + frac); game.sfx.hurt();
  addShake(game, Math.min(1.5, 0.4 + frac * 2));
  game.popup(w.head.x, w.head.y - 40 * w.size, `-${Math.round(frac * w.stats.maxHealth)} health`, '#ffb0b0');
}
// Biting a mythical creature: it nearly kills you.
function checkMythicBite(game, dt) {
  const w = game.whale;
  game.mythicBiteT = (game.mythicBiteT || 0) - dt;
  if (!w.alive || game.mythicBiteT > 0) return;
  for (const f of game.fauna) {
    if (!f.def.mythic) continue;
    if (!pointInPoly(w.head.x, w.head.y, f.poly) && !w.canReach(f.x, f.y, f.bodyRadius())) continue;
    game.mythicBiteT = 4;
    const weak = weakHit(game, f);
    throwOff(game, f.x, f.y, weak ? CONFIG.perfection.weakMythic : CONFIG.grab.mythicBoot, 4, `You bit the ${f.def.name}. It nearly ended you.`);
    game.say(weak ? `You bit the ${f.def.name} right in its weak point - it still hurts, but you live.` : `You bit the ${f.def.name} - it nearly ends you.`, 4, '#d8c8ff');
    return;
  }
}

// Seize prey that touches your mouth (called from Game.updateEating). Returns true if it was grabbed.
function startGrab(game, p, need) {
  const w = game.whale, sp = p.sp;
  if (p.maxHp === undefined) { // wounds stay: a prey that broke loose keeps its lost hp
    p.maxHp = preyMaxHp(sp, need);
    p.hp = p.maxHp;
  }
  p.held = true; p.fleeT = 0; p.lungeT = 0; // (a Goblin Shark seized mid-lunge stops lunging)
  const G = CONFIG.grab;
  game.grab = { prey: p, t: 0, escape: 0, biteT: 0, jerkT: 0.1, atkT: sp.attack ? sp.attack.cooldown : 0, chain: 0,
                openings: need.strength >= G.openingMinStrength, openT: 0,
                missT: 0, prevPress: game.input.beamHeld,
                ratio: need.ratio, strength: need.strength, struggle: need.struggle, side: Math.random() < 0.5 ? 1 : -1,
                weak: weakHit(game, p) }; // seized by the weak point (Echo Perfection): every bite does more
  if (game.grab.weak) game.popup(p.x, p.y - p.radius - 36, 'WEAK POINT!', '#ffe9a0');
  const label = need.ratio > 0.85 ? 'a real struggle' : need.strength > 1 ? 'it fights back' : need.struggle ? need.struggle.label : 'grabbed';
  game.fight = { prey: p, t: 1, label };
  if (need.struggle && !p.announced) { game.say(`You seize a ${sp.name} — a ${need.struggle.label}!`, 2.5, '#ffd166'); p.announced = true; }
  game.sfx.chomp(biteLoudness(need.strength));
  return true;
}

// how hard a bite on prey of this strength feels: 0 for easy prey (soft gulp, no shake) .. 1 for the strongest
function biteLoudness(strength) { const E = CONFIG.grab.easyStrength; return clamp((strength - E) / (CONFIG.grab.maxStrength - E), 0, 1); }
function addShake(game, k) { if (k > 0) game.shake = Math.max(game.shake || 0, CONFIG.grab.shake * k); }

function releaseGrab(game) {
  const g = game.grab;
  if (g && g.prey) g.prey.held = false;
  game.grab = null;
}

// Held prey: pinned across the jaw, thrashing; you bite it until it dies - or it breaks loose.
function updateGrab(game, dt) {
  const g = game.grab;
  if (!g) return;
  const w = game.whale, p = g.prey, G = CONFIG.grab, sp = p.sp;
  if (p.dead || !w.alive || game.state !== 'playing') { releaseGrab(game); return; }
  g.t += dt;
  // pin it across the front of the jaw, wriggling
  const mx = w.mouthSeg[0], my = w.mouthSeg[1];
  const wig = Math.sin(g.t * (10 + 6 * g.strength)) * (0.35 + 0.25 * g.strength);
  p.x = lerp(p.x, mx, Math.min(1, dt * 14)); p.y = lerp(p.y, my, Math.min(1, dt * 14));
  p.angle = wrapAngle(w.angle + g.side * Math.PI / 2 + wig);
  p.vx = w.vx + Math.cos(p.angle) * 40 * g.strength; p.vy = w.vy + Math.sin(p.angle) * 40 * g.strength; // (drives its swim animation)
  p.updatePoly();
  // openings: now and then it tires for a moment - a power bite (Space / click) lands then
  const press = game.input.beamHeld && !g.prevPress; g.prevPress = game.input.beamHeld;
  g.missT -= dt;
  if (g.openings) {
    if (g.openT > 0) { g.openT -= dt; if (g.openT <= 0) resetChain(game, g, 'MISSED THE OPENING - CHAIN BROKEN'); } // openings come from your bites (stats.biteDown chance, see biteGrabbed)
    if (press && g.missT <= 0) {
      if (g.openT > 0) { const k = g.openT / G.openingTime; g.openT = 0; if (powerBite(game, g, k <= G.sweetSpot)) return; }
      else { g.escape += G.missPenalty; g.missT = 0.6; resetChain(game, g); game.popup(p.x, p.y - p.radius - 10, 'MISSED', '#ffb0b0'); }
    }
  }
  // it thrashes: yanks you around and slows you down (not while it is tired)
  g.jerkT -= dt;
  if (g.jerkT <= 0 && g.openT <= 0) {
    g.jerkT = G.jerkEvery * rand(0.18, 0.5) / (0.6 + g.strength * 0.4);
    const a = rand(0, TAU), j = G.jerk * g.strength * Math.sqrt(w.size);
    w.vx += Math.cos(a) * j; w.vy += Math.sin(a) * j;
    addShake(game, biteLoudness(g.strength) * 0.6);
  }
  const k = Math.exp(-G.drag * Math.min(1.5, g.ratio) * dt);
  w.vx *= k; w.vy *= k;
  // prey that has an attack keeps biting while you hold it
  if (sp.attack) {
    g.atkT -= dt;
    if (g.atkT <= 0) {
      g.atkT = sp.attack.cooldown * G.heldAttackEvery;
      w.damage(sp.attack.damage * 0.6, `Killed by a ${sp.name.toLowerCase()} in your jaws.`, game);
    }
  }
  // it fights to get loose
  if (g.openT <= 0) g.escape += dt * G.escapeRate * g.strength * rand(0.4, 1.6) * (p.exhausted ? 0.6 : 1);
  // your bites (Shift: shake it - faster bites, burns energy)
  const thrash = game.input.sprint && w.energy > w.stats.maxEnergy * 0.1;
  if (thrash) w.energy -= G.thrashEnergy * w.size * dt;
  g.biteT -= dt;
  if (g.biteT <= 0) {
    g.biteT = thrash ? G.thrashInterval : G.biteInterval;
    if (biteGrabbed(game, g)) return; // it died
  }
  w.jawOpen = 1; // the jaw gapes while you hold something
  game.fight = { prey: p, t: 1, label: game.fight ? game.fight.label : 'grabbed', grip: 1 - clamp(g.escape, 0, 1), open: g.openT > 0 };
  if (g.escape >= 1) breakFree(game, g);
}

// Crushing Bite chain: perfect power bites IN A ROW multiply every bite on the prey in your jaws - 2 in a row = 2x, 3 =
// 3x, 4 (the cap, grab.chainMax) = 4x. A miss, an early bite or letting an opening pass resets it. (Weak-spot bites on
// huge prey chain the same way - see bootOff.)
function chainMult(chain) { return chain >= 2 ? Math.min(CONFIG.grab.chainMax, chain) : 1; }
function resetChain(game, g, why) {
  if (g.chain >= 2) game.popup(g.prey.x, g.prey.y - g.prey.radius - 44, why || 'CHAIN BROKEN', '#e0b090');
  g.chain = 0;
}
// A power bite in an opening: big damage, and it loses its grip on escaping.
// perfect: pressed while the shrinking ring was inside the sweet spot (full power, the chain grows); else an early,
// weaker bite that breaks the chain.
function powerBite(game, g, perfect) {
  const w = game.whale, p = g.prey, G = CONFIG.grab;
  if (perfect) g.chain = (g.chain || 0) + 1; else resetChain(game, g, 'TOO EARLY - CHAIN BROKEN');
  const m = chainMult(g.chain);
  const dmg = w.stats.bite * m * (G.powerBite - 1) * (perfect ? 1 : G.earlyMult);
  p.hp -= dmg; g.escape = perfect ? 0 : g.escape * 0.5;
  game.popup(p.x, p.y - p.radius - 24, `${perfect ? 'PERFECT BITE' : 'TOO EARLY'} -${Math.round(dmg)}${m > 1 ? `  x${m} BITES` : ''}`, perfect ? '#ffd166' : '#e0c890');
  game.spawnGore(p.x, p.y, p.radius * 0.8, game.echoClass(p.solid), w.vx * 0.4, w.vy * 0.4, true);
  if (perfect) w.crunchT = 0; // Crushing Bite: the jaw gapes wide and slams shut (drawWhaleModel)
  addShake(game, 1);
  return biteGrabbed(game, g); // plus a normal bite
}

// One bite on the held prey. Returns true when it is dead (eaten, or a predator killed).
function biteGrabbed(game, g) {
  const w = game.whale, p = g.prey, sp = p.sp, G = CONFIG.grab;
  const m = chainMult(g.chain), bite = w.stats.bite * m * (g.weak ? CONFIG.perfection.weakMult : 1);
  p.hp -= bite;
  g.escape = Math.max(0, g.escape - G.biteKnock);
  // your teeth find a hold: bite down hard now - but only when it would make a difference (never in the last few bites)
  const left = Math.ceil(Math.max(0, p.hp) / Math.max(1e-6, bite));
  if (g.openings && g.openT <= 0 && left > G.skipOpeningBites && Math.random() < w.stats.biteDown) g.openT = G.openingTime;
  const k = biteLoudness(g.strength);
  g.bites = (g.bites || 0) + 1;
  if (g.bites % G.feedbackEvery === 1 || G.feedbackEvery <= 1) { game.sfx.chomp(0.3 + 0.7 * k); addShake(game, k); } // the thump + shake at half the bite rate
  game.popup(p.x, p.y - p.radius, `-${Math.round(bite)}`, m > 1 ? '#ffd166' : '#ffe9a0');
  game.spawnGore(p.x + rand(-1, 1) * p.radius * 0.3, p.y + rand(-1, 1) * p.radius * 0.3, p.radius * G.bloodPerBite,
                 game.echoClass(p.solid), w.vx * 0.5 + rand(-30, 30), w.vy * 0.5 + rand(-30, 30), true);
  if (g.ratio > G.biteHurtFrom) { // big prey fights back hard: every bite costs you health too
    const hurt = G.biteHurt * g.ratio * w.stats.maxHealth * w.stats.damageTaken;
    w.damage(hurt, `Torn up fighting a ${sp.name.toLowerCase()}.`, game, true);
  }
  if (g.struggle) {
    const hurt = g.struggle.damage * w.stats.maxHealth * w.stats.damageTaken;
    w.damage(hurt, `Died fighting a ${sp.name.toLowerCase()}.`, game, true);
    game.flash = Math.max(game.flash, 0.5); game.sfx.hurt();
    game.popup(w.head.x, w.head.y - 40 * w.size, `-${Math.round(hurt)} health`, '#ffb0b0');
  }
  if (p.hp > 0 || !w.alive) { if (p.hp > 0) game.localEcho(p); return !w.alive; }
  releaseGrab(game);
  game.finishPrey(p, !!g.struggle, g.strength);
  return true;
}

function breakFree(game, g) {
  const w = game.whale, p = g.prey, sp = p.sp, G = CONFIG.grab;
  releaseGrab(game);
  p.regrabT = G.regrabTime; p.fleeT = 2.5; p.planT = 0;
  p.stamina = Math.max(p.stamina, 0.7); p.exhausted = false;
  const a = w.angle + g.side * Math.PI / 2 + rand(-0.5, 0.5), v = (sp.fleeSpeed || 60) * G.breakSpeed;
  p.vx = w.vx + Math.cos(a) * v; p.vy = w.vy + Math.sin(a) * v; p.angle = a; p.updatePoly();
  game.spawnGore(p.x, p.y, p.radius * 0.6, game.echoClass(p.solid), p.vx * 0.2, p.vy * 0.2, true);
  game.localEcho(p);
  game.popup(p.x, p.y - p.radius - 20, 'BROKE FREE!', '#ffd166');
  addShake(game, 0.4 + 0.6 * biteLoudness(g.strength));
  if (g.strength >= G.fightBackAt) { // a strong animal lashes out as it tears loose
    w.damage(G.breakDamage * g.strength * w.stats.maxHealth, `Mauled by a ${sp.name.toLowerCase()} tearing loose.`, game);
    game.popup(w.head.x, w.head.y - 50 * w.size, 'IT LASHES OUT', '#ffb0b0');
  }
  game.fight = { prey: p, t: 2.5, label: 'broke free' };
}

// ================================================================ trailing tentacles (giant squid)
// The path the animal swam is recorded behind it; its two long tentacles lie along that path (spread a little to
// each side, waving), so they follow every turn it made. They are sonar solids owned by the animal.
function updateTrailTentacles(p, t) {
  const T = p.sp.trailTentacles, L = p.length * T.length;
  const c = Math.cos(p.angle), s = Math.sin(p.angle);
  const bx = p.x - c * p.length * 0.42, by = p.y - s * p.length * 0.42; // the rear of the body
  const path = p.trailPath || (p.trailPath = []);
  if (!path.length || dist(path[0][0], path[0][1], bx, by) > T.spacing) path.unshift([bx, by]);
  else { path[0][0] = bx; path[0][1] = by; }
  // walk back along the path for L units (straight on behind if the path is short)
  const pts = [[bx, by]]; let left = L, i = 1;
  while (left > 0) {
    const a = pts[pts.length - 1];
    let nx, ny;
    if (i < path.length) { nx = path[i][0]; ny = path[i][1]; i++; }
    else { const b = pts.length > 1 ? pts[pts.length - 2] : [bx + c, by + s]; const dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy) || 1;
           nx = a[0] + dx / l * T.spacing; ny = a[1] + dy / l * T.spacing + 2; }
    const d = dist(a[0], a[1], nx, ny);
    if (d < 0.01) continue;
    if (d > left) { const k = left / d; nx = a[0] + (nx - a[0]) * k; ny = a[1] + (ny - a[1]) * k; }
    pts.push([nx, ny]); left -= Math.min(d, left);
  }
  if (path.length > i + 4) path.length = i + 4;
  // the tentacles: offset to each side of the path, waving, slightly apart
  const n = pts.length, ten = [];
  for (let k = 0; k < T.count; k++) {
    const side = k % 2 ? 1 : -1, line = [];
    for (let j = 0; j < n; j++) {
      const a = pts[Math.max(0, j - 1)], b = pts[Math.min(n - 1, j + 1)];
      let ox = -(b[1] - a[1]), oy = b[0] - a[0]; const l = Math.hypot(ox, oy) || 1; ox /= l; oy /= l;
      const u = j / Math.max(1, n - 1);
      const off = p.length * (T.spread * Math.min(1, u * 4) * side + T.wave * u * Math.sin(t * 2.2 + u * 9 + k * 1.7));
      line.push([pts[j][0] + ox * off, pts[j][1] + oy * off]);
    }
    ten.push(line);
  }
  p.tentacles = ten;
  const w = p.length * T.width;
  if (!p.trailSolids) p.trailSolids = ten.map(() => makeSolid(p.solid.kind, [], p));
  ten.forEach((line, k) => { const sd = p.trailSolids[k]; sd.kind = p.solid.kind; sd.poly = stripPoly(line, w, w * 0.5); refreshSolid(sd); });
}
function drawTrailTentacles(ctx, p, t) {
  const T = p.sp.trailTentacles, w = p.length * T.width;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const line of p.tentacles) {
    const n = line.length;
    for (let j = 1; j < n; j++) { // tapering
      ctx.strokeStyle = shadeHex(p.sp.color, 0.95 - 0.3 * j / n);
      ctx.lineWidth = w * (1 - 0.55 * j / n);
      ctx.beginPath(); ctx.moveTo(line[j - 1][0], line[j - 1][1]); ctx.lineTo(line[j][0], line[j][1]); ctx.stroke();
    }
    // the club at the end, with suckers
    const e = line[n - 1], f = line[Math.max(0, n - 4)], a = Math.atan2(e[1] - f[1], e[0] - f[0]);
    ctx.fillStyle = shadeHex(p.sp.color, 0.7);
    ctx.beginPath(); ctx.ellipse(e[0], e[1], p.length * T.club, p.length * T.club * 0.4, a, 0, TAU); ctx.fill();
    ctx.fillStyle = shadeHex(p.sp.color, 1.05);
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(e[0] + Math.cos(a) * k * p.length * T.club * 0.35, e[1] + Math.sin(a) * k * p.length * T.club * 0.35, p.length * 0.006, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

// ================================================================ how animals move
function setupMove(p) {
  const M = p.sp.move && CONFIG.moves[p.sp.move];
  p.move = M || null;
  if (!M) return;
  p.turnK = M.turnK; p.turnMult = M.turnMult || 1;
  p.jetT = rand(0, 1.5); p.zigT = 0; p.zigA = 0; p.burstT = 0; p.inkT = 0; p.lungeT = 0;
  p.evadeT = rand(0, 1); p.strikeT = rand(0.5, 1.5); p.windT = 0;
}

// Fleeing steering: darters flash-turn, the rest swim straight away.
function preyFleeSteer(p, w, speed, dt) {
  const M = p.move, away = Math.atan2(p.y - w.y, p.x - w.x);
  if (p.sp.move === 'darter') {
    p.zigT -= dt;
    if (p.zigT <= 0) { p.zigT = rand(M.zig[0], M.zig[1]); p.zigA = rand(-1, 1) * M.zigAngle; p.planT = 0; }
    const a = away + p.zigA;
    p.steer(p.x + Math.cos(a) * 300, p.y + Math.sin(a) * 300, speed, dt, M.fleeTurn);
    return;
  }
  p.steer(p.x + (p.x - w.x), p.y + (p.y - w.y), speed, dt, 3);
}

// Burst-and-glide swimming (squids, octopuses - prey with move 'jet' and ambient ones by shape): the velocity is set
// outright to the direction it wants (its steering plan) x a pulse that peaks at each jet and decays (glide), sized so
// the AVERAGE speed is the plan speed. Between jets it only turns slowly (glideTurn).
function jetPulse(c, dt, M, periodMult = 1) {
  c.pulseAge = (c.pulseAge === undefined ? (c.pulseLen = undefined, 0) : c.pulseAge + dt);
  if (c.pulseLen === undefined || c.pulseAge >= c.pulseLen) { c.pulseAge = 0; c.pulseLen = rand(M.period[0], M.period[1]) * periodMult; c.pulseDir = undefined; }
  const pvx = c.planVx ?? c.vx, pvy = c.planVy ?? c.vy, want = Math.hypot(pvx, pvy);
  if (want < 1) return;
  const g = M.glide, P = c.pulseLen, peak = g * P / (1 - Math.exp(-g * P));
  if (c.pulseAge === 0) { c.pulseBoostNow = c.pulseBoost || 1; c.pulseBoost = 0; } // a startle makes this jet extra hard
  const s = want * peak * (c.pulseBoostNow || 1) * Math.exp(-g * c.pulseAge);
  const aim = Math.atan2(pvy, pvx);
  if (c.pulseDir === undefined) c.pulseDir = aim;
  else c.pulseDir += clamp(angleDiff(c.pulseDir, aim), -M.glideTurn * dt, M.glideTurn * dt);
  c.vx = Math.cos(c.pulseDir) * s; c.vy = Math.sin(c.pulseDir) * s;
}

// Extra motion on top of the steering: jets, bursts, lunges, the oarfish's vertical hover.
function preyMoveExtras(p, dt, game, fleeing, attacking, startled) {
  const M = p.move, sp = p.sp;
  if (!M) return;
  const hx = Math.cos(p.angle), hy = Math.sin(p.angle);
  switch (sp.move) {
    case 'jet': { // squids and octopuses: a burst of speed, then a glide - never an even cruise; startled = jet off and squirt ink
      p.inkT -= dt;
      if (startled && p.inkT <= 0) {
        p.inkT = M.inkCooldown; game.spawnInk(p.x, p.y, Math.max(14, p.length * M.inkSize * 0.5), game.echoClass(p.solid), p.vx, p.vy);
        p.pulseAge = undefined; p.pulseBoost = M.startle; // an extra-hard jet right away
      }
      jetPulse(p, dt, M, fleeing ? 0.6 : 1);
      break; }
    case 'bigsquid': { // the big squids: bursts + glides, and they turn on a dime to evade you or to strike
      const w = game.whale, d = dist(p.x, p.y, w.x, w.y), body = 190 * w.bodyScale();
      p.jetT -= dt; p.inkT -= dt; p.evadeT -= dt; p.strikeT -= dt;
      const shoot = (a, v, plan, hold) => { // set the velocity outright (no momentum to fight: a turn on a dime)
        p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v;
        p.planVx = Math.cos(a) * plan; p.planVy = Math.sin(a) * plan; p.planT = hold; p.planTurn = 1.5;
      };
      if (startled && p.inkT <= 0) {
        p.inkT = M.inkCooldown; game.spawnInk(p.x, p.y, Math.max(14, p.length * M.inkSize * 0.5), game.echoClass(p.solid), p.vx, p.vy);
      }
      if (attacking) {
        if (p.windT > 0) { // bracing: it draws back, then shoots straight at where you are NOW
          p.windT -= dt; const k = Math.exp(-6 * dt); p.vx *= k; p.vy *= k;
          if (p.windT <= 0) shoot(Math.atan2(w.y - p.y, w.x - p.x), sp.attack.chaseSpeed * M.strikeSpeed, sp.attack.chaseSpeed, M.strikeTime);
          break;
        }
        if (p.strikeT <= 0 && d < M.strikeRange * body + p.length * 0.5) {
          p.windT = M.strikeWind; p.strikeT = M.strikeWind + M.strikeTime + rand(M.strikeCooldown[0], M.strikeCooldown[1]);
          break;
        }
      } else if (fleeing && p.evadeT <= 0 && d < M.evadeRange * body + p.length * 0.6) {
        // you're close: a sharp juke sideways, away from the way you are heading
        const away = Math.atan2(p.y - w.y, p.x - w.x), cross = w.vx * (p.y - w.y) - w.vy * (p.x - w.x);
        const side = Math.abs(cross) > 1 ? Math.sign(cross) : (Math.random() < 0.5 ? -1 : 1);
        shoot(away + side * M.evadeAngle * rand(0.7, 1), sp.fleeSpeed * M.evadeBurst, sp.fleeSpeed, 0.5);
        p.evadeT = rand(M.evadeCooldown[0], M.evadeCooldown[1]); p.jetT = rand(M.period[0], M.period[1]) * 0.5;
        break;
      }
      if (p.jetT <= 0) { // a burst along where it wants to go
        p.jetT = rand(M.period[0], M.period[1]) * (fleeing || attacking ? 0.6 : 1);
        const dx = p.planVx ?? p.vx, dy = p.planVy ?? p.vy;
        const base = fleeing ? sp.fleeSpeed * M.fleeBurst : attacking ? (Math.hypot(dx, dy) || sp.speed) * M.burst : sp.speed * M.burst; // attacking: bursts at its chase speed
        shoot(Math.atan2(dy, dx), base, Math.hypot(dx, dy) || sp.speed, 0.3);
      } else { const k = Math.exp(-M.glide * dt); p.vx *= k; p.vy *= k; } // the glide between bursts
      break; }
    case 'sword': // swordfish: zigzags even while cruising, and when fleeing it swerves constantly
      if (!fleeing) {
        p.zigT -= dt;
        if (p.zigT <= 0) {
          p.zigT = rand(M.cruiseZig[0], M.cruiseZig[1]);
          const a = p.angle + rand(-M.cruiseAngle, M.cruiseAngle), v = sp.speed * 0.6;
          p.vx += Math.cos(a) * v; p.vy += Math.sin(a) * v; p.planT = 0;
        }
        break;
      }
      // falls through: fleeing works like a burst, only much more often and sharper
    case 'burst': // fleeing tuna/swordfish: sudden sprints with sharp swerves
      if (!fleeing) break;
      p.burstT -= dt;
      if (p.burstT <= 0) {
        p.burstT = rand(M.every[0], M.every[1]);
        const a = p.angle + rand(-M.swerve, M.swerve), v = sp.fleeSpeed * (M.impulse - 1);
        p.vx += Math.cos(a) * v; p.vy += Math.sin(a) * v; p.planT = 0;
      }
      break;
    case 'stalk': { // slow S-curves while cruising; a lunge when it closes in
      if (!fleeing && !attacking) {
        const s = Math.sin(game.time * M.weaveSpeed + p.phase) * M.weave * sp.speed;
        p.vx += -hy * s * dt; p.vy += hx * s * dt;
      }
      p.lungeT -= dt;
      const w = game.whale;
      if (attacking && p.lungeT <= 0 && dist(p.x, p.y, w.x, w.y) < M.lungeRange + p.length * 0.5) {
        p.lungeT = 3; const a = Math.atan2(w.y - p.y, w.x - p.x), v = sp.attack.chaseSpeed * (M.impulse - 1);
        p.vx += Math.cos(a) * v; p.vy += Math.sin(a) * v;
      }
      break; }
  }
}

// After integrate: the oarfish hangs vertically, head up, while it rests.
function preyPostMove(p, dt) {
  if (p.sp.move === 'oarfish' && p.mode === 'rest' && p.fleeT <= 0 && !p.group) {
    p.angle = wrapAngle(p.angle + angleDiff(p.angle, -Math.PI / 2 + 0.08) * Math.min(1, dt * 0.8));
    p.updatePoly();
  }
}

// ================================================================ lured by an anglerfish
function lureActive(a) { return a && !a.dead && a.digestT <= 0 && a.lurePt; }
// steer a creature toward the angler's lure; returns true while it is being lured
function followLure(c, dt, speed) {
  const a = c.luredBy;
  if (!lureActive(a) || dist(c.x, c.y, a.lurePt[0], a.lurePt[1]) > CONFIG.angler.lureRange * 1.6) { c.luredBy = null; return false; }
  const j = Math.sin((c.phase || 0) + a.t * 2) * 20;
  c.steer(a.lurePt[0] + j, a.lurePt[1] + j * 0.5, speed * CONFIG.angler.lureSpeed, dt, 1.6);
  return true;
}

// The anglerfish: hovers with its light, draws small animals in, strikes. Returns true if it handled movement.
function anglerUpdate(f, dt, game) {
  const A = CONFIG.angler;
  f.t = (f.t || 0) + dt; f.digestT = (f.digestT || 0) - dt; f.checkT = (f.checkT || 0) - dt;
  f.lurePt = transformShape([[62, -42]], f.x, f.y, f.angle, f.scale)[0];
  const mouth = transformShape([[50, 6]], f.x, f.y, f.angle, f.scale)[0];
  if (f.strike) { // the lunge
    const s = f.strike, tg = s.target;
    s.t -= dt;
    if (!tg || tg.dead || tg.held || s.t <= 0) f.strike = null;
    else {
      const a = Math.atan2(tg.y - mouth[1], tg.x - mouth[0]);
      f.vx = Math.cos(a) * A.strikeSpeed; f.vy = Math.sin(a) * A.strikeSpeed;
      if (dist(mouth[0], mouth[1], tg.x, tg.y) < (tg.radius || tg.length * 0.3) + 14 * f.scale) {
        tg.dead = true; tg.luredBy = null; f.strike = null; f.digestT = A.digest;
        game.spawnGore(tg.x, tg.y, Math.max(6, (tg.length || 10) * 0.25), 'inedible', f.vx * 0.2, f.vy * 0.2, true);
      }
    }
    f.integrate(dt, game, f.bodyRadius());
    return true;
  }
  if (f.checkT <= 0 && f.digestT <= 0) { // who can see the light?
    f.checkT = A.checkEvery;
    const maxLen = f.length * A.preyRatio, R = A.lureRange, L = f.lurePt;
    const near = c => !c.dead && !c.luredBy && c.length < maxLen && dist(c.x, c.y, L[0], L[1]) < R;
    for (const c of game.fauna) if (c !== f && !c.def.lure && !c.def.mythic && !c.def.bottom && !c.def.reef && near(c)) c.luredBy = f;
    for (const c of game.prey) if (!c.held && !c.sp.final && !c.sp.hunter && near(c)) c.luredBy = f;
  }
  if (f.digestT <= 0) { // anything lured close enough to the mouth gets struck
    const close = c => c.luredBy === f && !c.dead && dist(c.x, c.y, mouth[0], mouth[1]) < A.strikeRange + f.length * 0.2;
    const tg = game.fauna.find(close) || game.prey.find(close);
    if (tg) { f.strike = { target: tg, t: A.strikeTime }; return true; }
  }
  const luring = game.fauna.some(c => c.luredBy === f) || game.prey.some(c => c.luredBy === f);
  if (!luring) return false; // nothing coming: swim around
  f.steer(f.x + Math.cos(f.angle) * 20, f.y + Math.sin(game.time * 0.6 + f.phase) * 10, f.def.speed * 0.15, dt, 0.8); // hold still
  f.integrate(dt, game, f.bodyRadius());
  return true;
}

// Light sources that cut through the darkness (anglerfish lures). [{x, y, r, a}]
// Creatures inside a light's reach are drawn again over the darkness, tinted by the light and fading with distance.
function drawLitCreatures(ctx, game, lights) {
  const t = game.time, list = [...game.fauna, ...game.prey];
  for (const c of list) {
    if (c.dead) continue;
    let best = 0;
    for (const L of lights) { const d = dist(c.x, c.y, L.x, L.y); if (d < L.r) best = Math.max(best, (1 - d / L.r) * L.a); }
    if (best < 0.05) continue;
    const col = mixHex(c.def ? c.def.color : c.sp.color, '#c8ffe4', 0.35);
    if (!(CONFIG.models3d.enabled && drawCreature3D(ctx, c, t, { color: col, alpha: Math.min(1, best * 1.4) }))) {
      ctx.globalAlpha = Math.min(1, best * 1.4); ctx.fillStyle = col; tracePoly(ctx, c.poly); ctx.fill(); ctx.globalAlpha = 1;
    }
  }
}

function collectLights(game, x0, x1, y0, y1) {
  const out = [], A = CONFIG.angler;
  if (game.cosmic) return out;
  for (const f of game.fauna) {
    if (!f.def.lure || !f.lurePt) continue;
    const [lx, ly] = f.v3 && CONFIG.models3d.enabled ? project3d(f, f.def.glow.pts, game.time)[0] : f.lurePt;
    const r = A.lightRadius * Math.max(0.8, f.scale / 0.7);
    if (lx < x0 - r || lx > x1 + r || ly < y0 - r || ly > y1 + r) continue;
    const pulse = 0.8 + 0.2 * Math.sin(game.time * f.def.glow.speed + f.phase);
    out.push({ x: lx, y: ly, r: r * (f.digestT > 0 ? 0.7 : 1), a: pulse * (f.digestT > 0 ? 0.6 : 1), color: A.color });
  }
  const ds = game.deepSun; // the deep sun is a real (dim) light
  if (ds && ds.k > 0.01) out.push({ x: ds.x, y: ds.y, r: CONFIG.deepSun.lightRadius, a: CONFIG.deepSun.light * ds.k * (0.85 + 0.15 * Math.sin(game.time * 0.9)), color: CONFIG.deepSun.color });
  const w = game.whale, T = CONFIG.toxic; // a whale that ate enough radioactive fish glows a little
  if (radGlowing(w)) { // the more radioactive fish, the wider the glow
    const k = radGlowK(w);
    const [nx, ny] = whaleNose(w);
    out.push({ x: nx, y: ny, r: T.glowRadius * w.bodyScale() * k, a: 0.75 + 0.15 * Math.sin(game.time * 2.2), whale: true, color: T.glowColor });
  }
  return out;
}

// the tip of the whale's snout: the end of its jaw segment furthest from the body centre
function whaleNose(w) {
  const m = w.mouthSeg; if (!m) return [w.x, w.y];
  return Math.hypot(m[0] - w.x, m[1] - w.y) > Math.hypot(m[2] - w.x, m[3] - w.y) ? [m[0], m[1]] : [m[2], m[3]];
}
function radGlowing(w) { return w.alive && (w.radEaten || 0) >= CONFIG.toxic.glowAfter && w.radGlowT > 0; }
function radGlowK(w) { const T = CONFIG.toxic; return Math.min(T.glowMax, 1 + ((w.radEaten || 0) - T.glowAfter) * T.glowPerFish); }
function drawRadGlow(ctx, game, px) { // neon green aura + outline, drawn after the darkness
  const w = game.whale, T = CONFIG.toxic;
  if (!radGlowing(w)) return;
  const k = radGlowK(w), c = T.glowColor, R = T.glowRadius * w.bodyScale() * k, pulse = 0.8 + 0.2 * Math.sin(game.time * 2.2);
  const [nx, ny] = whaleNose(w); // it glows from the nose
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, R);
  g.addColorStop(0, `rgba(${c},${(0.6 * pulse).toFixed(3)})`); g.addColorStop(0.25, `rgba(${c},${(0.3 * pulse).toFixed(3)})`); g.addColorStop(1, `rgba(${c},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(nx, ny, R, 0, TAU); ctx.fill();
  ctx.shadowColor = `rgba(${c},0.9)`; ctx.shadowBlur = 16; ctx.strokeStyle = `rgba(${c},${(0.85 * pulse).toFixed(3)})`;
  drawWhaleModel(ctx, w, 'outline', px);
  ctx.restore();
}

// ================================================================ glowing algae (deep) + drifting seagrass (shallow)
// Both live in the camera view only (a field of specks around you), not in the world: they are pure atmosphere,
// but they react to you - pushed aside as you swim through them.
function viewRect(game) {
  const z = game.cam.z;
  return { x0: game.cam.x, y0: game.cam.y, x1: game.cam.x + game.cw / z, y1: game.cam.y + game.ch / z };
}
function whaleAxis(w) { // the whale's body as a segment (tail -> head)
  const z = w.bodyScale(), c = Math.cos(w.angle), s = Math.sin(w.angle);
  return [w.x - c * 85 * z, w.y - s * 85 * z, w.x + c * 88 * z, w.y + s * 88 * z];
}
function pushAway(o, w, ax, R, strength, dt) {
  const c = closestOnSeg(o.x, o.y, ax[0], ax[1], ax[2], ax[3]), dx = o.x - c[0], dy = o.y - c[1], d = Math.hypot(dx, dy);
  if (d >= R || d < 0.01) return 0;
  const f = 1 - d / R;
  o.vx += dx / d * f * strength * dt; o.vy += dy / d * f * strength * dt;
  return f;
}

// A haze of glowing plankton filling the view (CONFIG.algae). Each speck has a home spot; anything swimming through
// (you, fish, orcas, subs) parts the haze and the specks drift slowly back, leaving a wake. The field wraps around the
// camera so it always surrounds you.
function updateAlgae(game, dt) {
  const A = CONFIG.algae, w = game.whale, V = viewRect(game), mpu = CONFIG.metersPerUnit;
  if (game.cosmic) { game.algae = []; return; }
  const list = game.algae || (game.algae = []);
  const midM = (V.y0 + V.y1) / 2 * mpu, Lv = A.levels; // density by depth: piecewise between the levels
  let want = Lv[Lv.length - 1][1];
  for (let i = 1; i < Lv.length; i++) if (midM < Lv[i][0]) { want = lerp(Lv[i - 1][1], Lv[i][1], clamp((midM - Lv[i - 1][0]) / (Lv[i][0] - Lv[i - 1][0]), 0, 1)); break; }
  want = V.y1 * mpu < A.startM ? 0 : Math.round(want * A.countMult); // countMult: dense enough to show the imprints
  const mX = (V.x1 - V.x0) * 0.12, mY = (V.y1 - V.y0) * 0.12;
  const bx0 = V.x0 - mX, by0 = V.y0 - mY, bw = V.x1 - V.x0 + 2 * mX, bh = V.y1 - V.y0 + 2 * mY;
  while (list.length > want) list.pop();
  while (list.length < want) {
    const x = bx0 + Math.random() * bw, y = by0 + Math.random() * bh;
    list.push({ x, y, hx: x, hy: y, vx: 0, vy: 0, ph: rand(0, TAU), flash: 0, age: 0, s: rand(0.6, 1.5) });
  }
  // what parts the haze: the whale's body, and every creature on screen that is moving
  const src = [];
  const movers = [...game.prey, ...game.fauna, ...game.orcas, ...game.subs, ...(game.reefFish || []), ...(game.kraken ? [game.kraken] : []),
                  ...(game.deepSun ? [game.deepSun] : []), ...(game.gobble ? [game.gobble] : [])];
  const imp = []; // a NEGATIVE IMPRINT: every creature, moving or still, keeps a body-shaped hole in the haze
  for (const c of movers) {
    if (!c || typeof c !== 'object' || c.dead || !(c.x >= bx0 && c.x <= bx0 + bw && c.y >= by0 && c.y <= by0 + bh)) continue;
    const len = c.length || (c.radius ? c.radius * 2 : 0) || 100 * (c.scale || 1);
    if (c !== game.deepSun) { // (the deep sun is a light, not a body)
      const e = c.shapeName && SHAPES[c.shapeName] ? eyeLocal(c.shapeName) : null;
      const ha = len / 2 * A.imprintPad + A.imprintMin;
      const hb = (e && e.l ? len * e.h / e.l / 2 : len * 0.16) * A.imprintPad + A.imprintMin;
      const an = c.angle || c.a || 0;
      if (isFinite(ha) && isFinite(hb) && ha > 0 && hb > 0 && isFinite(an)) imp.push({ x: c.x, y: c.y, c: Math.cos(an), s: Math.sin(an), ha, hb, r: Math.max(ha, hb) });
    }
    const sp = Math.hypot(c.vx || 0, c.vy || 0);
    if (sp < 3) continue;
    const wk = (c.sp && c.sp.algaeWake) || 1; // the goblin shark leaves a bigger wake: the way to see it without sonar
    src.push({ x: c.x, y: c.y, r: Math.max(A.fishMinRadius, len * A.fishRadius) * wk, f: (A.fishPush * sp + 30) * wk });
  }
  const sp = Math.hypot(w.vx, w.vy), ax = whaleAxis(w), R = A.pushRadius * 190 * w.bodyScale();
  const wf = A.push * sp + 30, drag = Math.exp(-A.drag * dt), K = A.springBack, t = game.time;
  const ax0 = Math.min(ax[0], ax[2]) - R, ax1 = Math.max(ax[0], ax[2]) + R, ay0 = Math.min(ax[1], ax[3]) - R, ay1 = Math.max(ax[1], ax[3]) + R;
  // the camera zoomed (the box changed size): stretch the haze with it, else its edges would be left empty
  const pb = game.algaeBox; game.algaeBox = { x: bx0, y: by0, w: bw, h: bh };
  if (pb && (Math.abs(pb.w - bw) > 0.5 || Math.abs(pb.h - bh) > 0.5)) {
    const kx = bw / pb.w, ky = bh / pb.h, cx0 = pb.x + pb.w / 2, cy0 = pb.y + pb.h / 2, cx1 = bx0 + bw / 2, cy1 = by0 + bh / 2;
    for (const a of list) {
      a.hx = cx1 + (a.hx - cx0) * kx; a.x = cx1 + (a.x - cx0) * kx;
      a.hy = cy1 + (a.hy - cy0) * ky; a.y = cy1 + (a.y - cy0) * ky;
    }
  }
  for (const a of list) {
    a.age += dt;
    // wrap around the camera (home and speck move together), so the haze always surrounds you
    // a speck that wraps moves its HOME exactly one box over (so the density stays perfectly even, however you move)
    // but sits at that home with no push or speed: it never brings its wake (your trail) along to the other side
    const ox = a.hx < bx0 ? 1 : a.hx > bx0 + bw ? -1 : 0, oy = a.hy < by0 ? 1 : a.hy > by0 + bh ? -1 : 0;
    if (ox || oy) {
      if (a.hx < bx0 - bw || a.hx > bx0 + 2 * bw || a.hy < by0 - bh || a.hy > by0 + 2 * bh) { // a jump (respawn, unstuck, boot): spread anywhere
        a.hx = bx0 + Math.random() * bw; a.hy = by0 + Math.random() * bh; a.age = 0;
      } else { a.hx += ox * bw; a.hy += oy * bh; }
      a.x = a.hx; a.y = a.hy; a.vx = a.vy = 0; a.flash = 0;
    }
    let pushed = 0;
    if (w.alive && a.x > ax0 && a.x < ax1 && a.y > ay0 && a.y < ay1) pushed = pushAway(a, w, ax, R, wf, dt);
    for (const c of src) {
      const dx = a.x - c.x, dy = a.y - c.y;
      if (dx > c.r || dx < -c.r || dy > c.r || dy < -c.r) continue;
      const d = Math.hypot(dx, dy);
      if (d >= c.r || d < 0.01) continue;
      const f = 1 - d / c.r; a.vx += dx / d * f * c.f * dt; a.vy += dy / d * f * c.f * dt; pushed = Math.max(pushed, f);
    }
    if (pushed > 0 && A.flash > 0) a.flash = Math.min(1, a.flash + pushed * dt * 5); // (off: CONFIG.algae.flash 0)
    // drift slowly back home (the wake closes again)
    a.vx = a.vx * drag + (a.hx - a.x) * K * dt; a.vy = a.vy * drag + (a.hy - a.y) * K * dt;
    a.hx += Math.sin(t * 0.2 + a.ph) * 2 * dt; a.hy += Math.cos(t * 0.17 + a.ph * 1.3) * 1.5 * dt;
    a.x += a.vx * dt; a.y += a.vy * dt;
    for (const m of imp) { // push the speck out of any body it sits in, onto the edge of that body's ellipse
      const dx = a.x - m.x, dy = a.y - m.y;
      if (dx > m.r || dx < -m.r || dy > m.r || dy < -m.r) continue;
      const u = (dx * m.c + dy * m.s) / m.ha, v = (-dx * m.s + dy * m.c) / m.hb, q = u * u + v * v;
      if (q >= 1) continue;
      const k = q > 1e-6 ? 1 / Math.sqrt(q) : 1, uu = q > 1e-6 ? u * k : 1, vv = q > 1e-6 ? v * k : 0;
      const nx = (uu * m.ha) * m.c - (vv * m.hb) * m.s, ny = (uu * m.ha) * m.s + (vv * m.hb) * m.c;
      a.x += (m.x + nx - a.x) * Math.min(1, dt * A.imprintSnap); a.y += (m.y + ny - a.y) * Math.min(1, dt * A.imprintSnap);
      a.vx *= 0.5; a.vy *= 0.5;
    }
    a.flash = Math.max(0, a.flash - A.flashDecay * dt);
  }
}

function drawAlgae(ctx, game, px) {
  const A = CONFIG.algae, list = game.algae;
  if (!list || !list.length) return;
  const mpu = CONFIG.metersPerUnit, t = game.time, NB = 8;
  // batched: specks are sorted into a few alpha buckets per colour and each bucket is filled as one path
  const buckets = [[], []]; for (let i = 0; i < NB; i++) { buckets[0].push([]); buckets[1].push([]); }
  const glows = [];
  for (const a of list) {
    const dM = a.y * mpu, gate = clamp((dM - A.startM) / 300, 0, 1) * Math.min(1, a.age);
    if (gate <= 0) continue;
    const deep = clamp((dM - A.startM) / (A.fullM - A.startM), 0, 1);
    const tw = 0.65 + 0.35 * Math.sin(t * 1.3 + a.ph * 3);
    const al = Math.min(1, gate * (A.baseAlpha * lerp(0.5, 1, deep) * tw + a.flash * A.flash));
    if (al < 0.015) continue;
    buckets[a.flash > 0.1 ? 1 : 0][Math.min(NB - 1, Math.floor(al * NB))].push(a);
    if (A.flash > 0 && a.flash > 0.45 && glows.length < 60) glows.push([a, al]);
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let c = 0; c < 2; c++) {
    const col = c ? A.flashColor : A.glow;
    for (let i = 0; i < NB; i++) {
      const B = buckets[c][i];
      if (!B.length) continue;
      const al = (i + 0.5) / NB;
      if (A.bloom > 0) {
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(al * A.bloomAlpha).toFixed(3)})`; // soft bloom: the haze
      ctx.beginPath();
      for (const a of B) { const r = A.size * A.bloom * a.s * (1 + a.flash) * px / 2; ctx.moveTo(a.x + r, a.y); ctx.arc(a.x, a.y, r, 0, TAU); }
      ctx.fill();
      }
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${al.toFixed(3)})`;
      ctx.beginPath();
      for (const a of B) { const s = A.size * a.s * (1 + a.flash) * px; ctx.rect(a.x - s / 2, a.y - s / 2, s, s); }
      ctx.fill();
    }
  }
  for (const [a, al] of glows) glowDot(ctx, a.x, a.y, Math.max(6 * px, A.size * a.s * 5 * px), A.flashColor, al * 0.25);
  ctx.restore();
}

function updateDrift(game, dt) {
  const C = CONFIG.drift, w = game.whale, V = viewRect(game);
  if (game.cosmic) { game.drift = []; return; }
  const list = game.drift || (game.drift = []);
  const shallow = clamp(1 - Math.max(0, V.y0) / C.maxDepth, 0, 1);
  const want = V.y0 > C.maxDepth ? 0 : Math.round(C.perScreen * shallow * (V.x1 - V.x0) / Math.max(1, game.cw / game.cam.z) * game.cam.z * Math.min(1.4, 1 / game.cam.z));
  const mX = (V.x1 - V.x0) * 0.2;
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i];
    if (d.x < V.x0 - mX || d.x > V.x1 + mX || d.y > C.maxDepth + 200 || d.y < V.y0 - 400 || d.y > V.y1 + 400) list.splice(i, 1);
  }
  while (list.length > want) list.pop();
  for (let n = 0; list.length < want && n < 10; n++) {
    const y = rand(Math.max(8, V.y0), Math.min(C.maxDepth, V.y1));
    if (y >= game.world.floorAt(V.x0) - 30) break;
    const blades = [];
    for (let k = randInt(C.leaves[0], C.leaves[1]); k > 0; k--) blades.push({ len: rand(C.leafLen[0], C.leafLen[1]), a: rand(-0.5, 0.5), w: rand(C.leafWidth[0], C.leafWidth[1]), ph: rand(0, TAU) });
    list.push({ x: rand(V.x0, V.x1), y, vx: 0, vy: 0, rot: rand(0, TAU), spin: rand(-0.15, 0.15), age: 0, blades, ph: rand(0, TAU),
                col: CONFIG.kelp.colors[randInt(0, CONFIG.kelp.colors.length - 1)] });
  }
  const sp = Math.hypot(w.vx, w.vy), ax = whaleAxis(w), R = 0.7 * 190 * w.bodyScale(), drag = Math.exp(-1.2 * dt);
  const cur = C.current * Math.sin(game.time * 0.03);
  for (const d of list) {
    d.age += dt;
    if (w.alive) { const f = pushAway(d, w, ax, R, C.push * (sp / 60) + 30, dt); if (f > 0) d.spin += (Math.random() - 0.5) * f * 6 * dt * (1 + sp / 60); }
    d.vx = d.vx * drag + (cur - d.vx) * 0.2 * dt; d.vy = d.vy * drag + (Math.sin(game.time * 0.4 + d.ph) * 4 - d.vy) * 0.3 * dt;
    d.x += d.vx * dt; d.y = Math.max(6, d.y + d.vy * dt); d.rot += d.spin * dt; d.spin *= Math.exp(-0.5 * dt);
  }
}

function drawDrift(ctx, game, px) { // torn-off kelp leaves: long flat blades that ripple as they tumble
  const list = game.drift;
  if (!list || !list.length) return;
  const t = game.time, N = 10;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const d of list) {
    ctx.globalAlpha = Math.min(1, d.age) * 0.92;
    for (const b of d.blades) {
      const a = d.rot + b.a, ux = Math.cos(a), uy = Math.sin(a), P = [];
      for (let i = 0; i <= N; i++) { const f = i / N, o = Math.sin(t * 1.3 - f * 5 + d.ph + b.ph) * b.len * 0.09 * (0.3 + f);
        P.push([d.x + ux * f * b.len - uy * o, d.y + uy * f * b.len + ux * o]); }
      drawLeaf(ctx, P, b.w, d.col, t, d.ph + b.ph, f => Math.pow(Math.sin(Math.PI * (0.05 + f * 0.9)), 0.6), px);
    }
  }
  ctx.restore();
}

// ================================================================ detailed sonar outlines for plants and corals
// A thin polygon around a polyline (both sides), so sonar draws a branch/blade/rib as two close edges.
function stripPoly(pts, w0, w1 = w0) {
  const L = [], R = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const w = lerp(w0, w1, i / Math.max(1, n - 1)) / 2;
    L.push([pts[i][0] + nx * w, pts[i][1] + ny * w]); R.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  return L.concat(R.reverse());
}
function blobPts(cx, cy, rx, ry, n, rng, jag = 0.25, upper = false) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = upper ? Math.PI + i / (n - 1) * Math.PI : i / n * TAU, r = 1 + (rng() - 0.5) * 2 * jag;
    out.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  return out;
}
function branchLine(x, y, a, len, segs, rng, curl = 0.25) {
  const pts = [[x, y]];
  for (let k = 1; k <= segs; k++) { a += (rng() - 0.5) * curl; x += Math.cos(a) * len / segs; y += Math.sin(a) * len / segs; pts.push([x, y]); }
  return pts;
}

// Build the sonar solids (and the shape data the drawing uses) for a decoration. kind 'flora' echoes in its own colour.
function decorSolids(d, rng) {
  const { x, y, h, w } = d, polys = [];
  switch (d.type) {
    case 'kelp': {
      const stalk = []; for (let k = 0; k <= 8; k++) stalk.push([x + Math.sin(d.seed + k * 0.5) * k * 2.5, y - h * k / 8]);
      polys.push(stripPoly(stalk, 5, 2.5));
      for (let k = 2; k <= 7; k++) { const p = stalk[k], s = k % 2 ? 1 : -1; polys.push(blobPts(p[0] + 10 * s, p[1], 12, 4, 6, rng, 0.1)); }
      break; }
    case 'reef': case 'lophelia': {
      d.branches = [];
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i / 5 - 0.5) * 1.6, len = h * (0.6 + 0.4 * rng());
        const b = branchLine(x, y, a, len, 4, rng, 0.35); d.branches.push(b); polys.push(stripPoly(b, 4, 2));
        const m = b[2], fork = branchLine(m[0], m[1], a + (rng() < 0.5 ? -0.6 : 0.6), len * 0.45, 3, rng, 0.3);
        d.branches.push(fork); polys.push(stripPoly(fork, 2.5, 1.5));
      }
      break; }
    case 'seafan': {
      const fan = [[x, y]];
      for (let i = 0; i <= 14; i++) { const a = -Math.PI / 2 - 0.8 + i / 14 * 1.6, r = h * (0.78 + 0.22 * rng()); fan.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
      polys.push(fan);
      break; }
    case 'anemone':
      polys.push(blobPts(x, y - 4, 8, 6, 8, rng, 0.15));
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * 0.3; polys.push(stripPoly([[x, y - 8], [x + Math.cos(a) * h, y - 8 + Math.sin(a) * h]], 2, 1)); }
      break;
    case 'sponge': case 'glassponge': {
      const L = [], R = [], n = 7;
      for (let k = 0; k <= n; k++) { const f = k / n, bw = w * lerp(0.4, 0.6, f) * (1 + (rng() - 0.5) * (d.type === 'sponge' ? 0.35 : 0.12));
        L.push([x - bw, y - h * f]); R.push([x + bw, y - h * f]); }
      polys.push(L.concat(R.reverse()));
      if (d.type === 'glassponge') for (let k = 1; k < 4; k++) { const f = k / 4, bw = w * lerp(0.4, 0.6, f); polys.push(stripPoly([[x - bw, y - h * f], [x + bw, y - h * f]], 2)); }
      else polys.push(blobPts(x, y - h, w * 0.6, 5, 8, rng, 0.1)); // the open rim
      break; }
    case 'seapen': {
      polys.push(stripPoly([[x, y], [x, y - h]], 3, 2));
      const F = []; for (let k = 0; k <= 8; k++) { const f = k / 8, yy = y - h * (0.35 + 0.6 * f); F.push([x - (k % 2 ? 9 : 5) * Math.sin(f * Math.PI), yy]); }
      for (let k = 8; k >= 0; k--) { const f = k / 8, yy = y - h * (0.35 + 0.6 * f); F.push([x + (k % 2 ? 9 : 5) * Math.sin(f * Math.PI), yy]); }
      polys.push(F);
      break; }
    case 'tubeworms':
      for (let i = 0; i < 7; i++) { const tx = x + (i - 3) * 5, th = h * (0.5 + 0.5 * hash(d.seed, i)); polys.push(stripPoly([[tx, y], [tx + (rng() - 0.5) * 4, y - th]], 3.4, 3)); }
      break;
    case 'whalefall': {
      polys.push(stripPoly([[x - w, y - 10], [x, y - 13], [x + w, y - 14]], 6, 4)); // spine
      for (let i = 0; i < 14; i++) { const rx = x - w * 0.8 + i * w * 0.12; polys.push(stripPoly([[rx, y - 12], [rx + 9, y - 40], [rx + 4, y - 70 + i * 2]], 4, 2)); }
      polys.push(blobPts(x + w + 30, y - 18, 40, 16, 12, rng, 0.12)); // skull
      break; }
    case 'seagrass':
      d.blades = [];
      for (let i = 0; i < d.n; i++) {
        const bx = x + (rng() - 0.5) * w * 2, by = d.floorAt(bx) + 3, bh = h * (0.5 + 0.6 * rng()), lean = (rng() - 0.5) * 0.5;
        const pts = [[bx, by], [bx + lean * bh * 0.4, by - bh * 0.5], [bx + lean * bh, by - bh]];
        d.blades.push({ pts, ph: rng() * TAU, wdt: 2 + rng() * 1.5 });
        if (i % 2 === 0) polys.push(stripPoly(pts, 3, 1.2)); // every other blade echoes (keeps sonar cheap)
      }
      break;
    case 'coral': coralSolids(d, rng, polys); break;
  }
  return polys.map(p => makeSolid('flora', p, null));
}

// Coral reef pieces: brain (bumpy dome), staghorn (branching), table (a plate on a stalk), pillar (columns),
// tube coral (a cluster of open tubes), fan (a lacy fan), sponge (barrel).
const CORAL_COLORS = ['#ff6f61', '#ff9f43', '#f8d14a', '#c56cf0', '#ff7eb6', '#4bcffa', '#7bed9f', '#e15f41', '#fd79a8', '#a29bfe'];
function coralSolids(d, rng, polys) {
  const { x, y, h, w } = d;
  switch (d.kind) {
    case 'brain': d.pts = blobPts(x, y, w, h, 16, rng, 0.08, true); d.pts.push([x + w, y], [x - w, y]); polys.push(d.pts); break;
    case 'staghorn': case 'fan':
      d.branches = [];
      for (let i = 0; i < (d.kind === 'fan' ? 9 : 7); i++) {
        const a = -Math.PI / 2 + (i / (d.kind === 'fan' ? 8 : 6) - 0.5) * (d.kind === 'fan' ? 1.7 : 2.0), b = branchLine(x, y, a, h * (0.55 + 0.45 * rng()), 4, rng, 0.4);
        d.branches.push(b); polys.push(stripPoly(b, d.kind === 'fan' ? 2.5 : 5, d.kind === 'fan' ? 1.2 : 3));
        if (d.kind === 'staghorn' && rng() < 0.7) { const m = b[2], f = branchLine(m[0], m[1], a + (rng() < 0.5 ? -0.7 : 0.7), h * 0.35, 2, rng, 0.3); d.branches.push(f); polys.push(stripPoly(f, 3.5, 2)); }
      }
      break;
    case 'table': {
      const top = y - h; d.pts = [[x - 4, y], [x - 4, top + 4], [x - w, top + 2], [x - w * 0.9, top - 4], [x + w * 0.9, top - 4], [x + w, top + 2], [x + 4, top + 4], [x + 4, y]];
      polys.push(d.pts); break; }
    case 'pillar':
      d.cols = [];
      for (let i = 0; i < 4; i++) { const cx = x + (i - 1.5) * w * 0.45, ch = h * (0.5 + 0.5 * rng()); d.cols.push([cx, ch]);
        polys.push([[cx - w * 0.18, y], [cx - w * 0.15, y - ch], [cx, y - ch - w * 0.12], [cx + w * 0.15, y - ch], [cx + w * 0.18, y]]); }
      break;
    case 'tube':
      d.cols = [];
      for (let i = 0; i < 6; i++) { const cx = x + (i - 2.5) * w * 0.3, ch = h * (0.45 + 0.55 * rng()), a = (i - 2.5) * 0.12; d.cols.push([cx, ch, a]);
        polys.push(stripPoly([[cx, y], [cx + Math.sin(a) * ch, y - ch]], 7, 8)); }
      break;
    case 'barrel': {
      const L = [], R = [];
      for (let k = 0; k <= 6; k++) { const f = k / 6, bw = w * (0.55 + 0.25 * Math.sin(f * Math.PI)); L.push([x - bw, y - h * f]); R.push([x + bw, y - h * f]); }
      d.pts = L.concat(R.reverse()); polys.push(d.pts); break; }
  }
}

// Seagrass meadows and coral reefs for a chunk (called from buildDecor). Reefs are returned in out.reefs.
function buildShallowLife(world, x0, cw, rng, out) {
  const D = CONFIG.decor, RF = CONFIG.reefs;
  out.reefs = [];
  const cx = x0 + cw * (0.2 + 0.6 * rng()), floor = world.floorAt(cx);
  if (floor < RF.maxFloor && floor > 120 && rng() < RF.chance) {
    const width = RF.width[0] + rng() * (RF.width[1] - RF.width[0]), reef = { id: Math.round(cx), x: cx, y: floor, w: width, h: 0 };
    const kinds = ['brain', 'staghorn', 'table', 'pillar', 'tube', 'fan', 'barrel', 'staghorn', 'brain'];
    // the reef is a few natural clusters (clusterLayout): big corals in the middle of each, smaller toward its edges
    const places = [], nc = RF.clusters[0] + Math.floor(rng() * (RF.clusters[1] - RF.clusters[0] + 1));
    for (let c = 0; c < nc; c++) { const ccx = cx + (nc > 1 ? (c / (nc - 1) - 0.5) * width * 0.75 : 0) + (rng() - 0.5) * width * 0.15, big = RF.bigSize[0] + rng() * (RF.bigSize[1] - RF.bigSize[0]);
      for (const p of clusterLayout(rng)) places.push([ccx + p.off * RF.spacing * big, big * p.k]); }
    for (const [px0, size] of places) {
      const px = px0, py = world.floorAt(px) + 3, kind = kinds[Math.floor(rng() * kinds.length)];
      const dims = { brain: [26, 18], staghorn: [50, 30], table: [45, 34], pillar: [60, 30], tube: [36, 22], fan: [60, 30], barrel: [40, 18] }[kind];
      let ch = dims[0] * size, cwid = dims[1] * size;
      if (ch > py - 40) continue; // never poke out of the water
      const d = { type: 'coral', kind, x: px, y: py, h: ch, w: cwid, seed: rng() * 1000, col: CORAL_COLORS[Math.floor(rng() * CORAL_COLORS.length)],
                  col2: CORAL_COLORS[Math.floor(rng() * CORAL_COLORS.length)] };
      d.solids = decorSolids(d, rng);
      reef.h = Math.max(reef.h, ch);
      out.push(d);
    }
    out.reefs.push(reef);
  }
  // seagrass meadows on shallow sand
  const gx = x0 + cw * rng(), gf = world.floorAt(gx);
  if (gf < 700 && gf > 60 && rng() < D.seagrassChance) {
    const d = { type: 'seagrass', x: gx, y: gf + 3, h: Math.min(60, gf - 30) * (0.6 + 0.4 * rng()), w: 120 + rng() * 220, seed: rng() * 1000,
                n: D.seagrassBlades[0] + Math.floor(rng() * (D.seagrassBlades[1] - D.seagrassBlades[0])), floorAt: bx => world.floorAt(bx) };
    if (d.h > 12) { d.solids = decorSolids(d, rng); delete d.floorAt; out.push(d); }
  }
}

// Coral pieces and seagrass (drawn with the other decorations; lit world drawing).
function drawCoral(ctx, d, t) {
  const { x, y, h, w } = d;
  ctx.fillStyle = d.col; ctx.strokeStyle = d.col;
  switch (d.kind) {
    case 'brain': case 'table': case 'barrel':
      tracePoly(ctx, d.pts); ctx.fill();
      ctx.strokeStyle = shadeHex(d.col, 0.7); ctx.lineWidth = 1.5; // grooves / rim
      if (d.kind === 'brain') for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.ellipse(x, y, w * k / 4.2, h * k / 4.2, 0, Math.PI, TAU); ctx.stroke(); }
      if (d.kind === 'barrel') { ctx.fillStyle = shadeHex(d.col, 0.45); ctx.beginPath(); ctx.ellipse(x, y - h, w * 0.6, 4, 0, 0, TAU); ctx.fill(); }
      break;
    case 'staghorn': case 'fan':
      ctx.lineCap = 'round';
      for (const b of d.branches) {
        ctx.lineWidth = d.kind === 'fan' ? 1.8 : 4; ctx.beginPath();
        b.forEach((p, i) => { const sw = d.kind === 'fan' ? Math.sin(t * 0.9 + d.seed + i) * i * 0.6 : 0; i ? ctx.lineTo(p[0] + sw, p[1]) : ctx.moveTo(p[0], p[1]); });
        ctx.stroke();
        if (d.kind === 'staghorn') { const e = b[b.length - 1]; ctx.fillStyle = d.col2; ctx.beginPath(); ctx.arc(e[0], e[1], 2.6, 0, TAU); ctx.fill(); }
      }
      break;
    case 'pillar':
      for (const [cx, ch] of d.cols) { ctx.beginPath(); ctx.moveTo(cx - w * 0.18, y); ctx.lineTo(cx - w * 0.15, y - ch); ctx.lineTo(cx, y - ch - w * 0.12); ctx.lineTo(cx + w * 0.15, y - ch); ctx.lineTo(cx + w * 0.18, y); ctx.fill(); }
      break;
    case 'tube':
      for (const [cx, ch, a] of d.cols) {
        const tx = cx + Math.sin(a) * ch, ty = y - ch;
        ctx.lineWidth = 7; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.fillStyle = d.col2; // the polyps at the mouth wave
        for (let k = 0; k < 5; k++) { const pa = -Math.PI / 2 + (k - 2) * 0.45 + Math.sin(t * 2 + d.seed + k) * 0.2;
          ctx.beginPath(); ctx.arc(tx + Math.cos(pa) * 6, ty + Math.sin(pa) * 6, 1.6, 0, TAU); ctx.fill(); }
      }
      break;
  }
}
function drawSeagrass(ctx, d, t) {
  ctx.strokeStyle = '#4f8a3a'; ctx.lineCap = 'round';
  for (const b of d.blades) {
    const [a, m, e] = b.pts, sw = Math.sin(t * 1.1 + b.ph + a[0] * 0.01) * (e[1] - a[1]) * -0.18;
    ctx.lineWidth = b.wdt; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(m[0] + sw * 0.4, m[1], e[0] + sw, e[1]); ctx.stroke();
  }
}
function shadeHex(h, k) { const c = hexRgb(h); return `rgb(${(c[0] * k) | 0},${(c[1] * k) | 0},${(c[2] * k) | 0})`; }

// ================================================================ reef fish
// Kept per reef: when a reef is near and out of sight its fish are spawned around it; they dart about and hide.
function manageReefFish(game, minD) {
  const w = game.whale, RF = CONFIG.reefs, R = game.activeRadius();
  const defs = CONFIG.fauna.filter(d => d.reef);
  for (const reef of game.world.reefs || []) {
    if (Math.abs(reef.x - w.x) > R) continue;
    if (game.reefFish && game.reefFish.has(reef.id)) continue;
    if (dist(reef.x, reef.y, w.x, w.y) < minD * 0.6 && game.reefSeen) continue; // fill reefs out of sight (except at the start)
    if (!game.reefFish) game.reefFish = new Set();
    game.reefFish.add(reef.id);
    const n = RF.fish[0] + randInt(0, RF.fish[1] - RF.fish[0]);
    for (let i = 0; i < n; i++) {
      const def = defs[i % defs.length === 0 ? 0 : randInt(0, defs.length - 1)];
      const fx = reef.x + rand(-0.45, 0.45) * reef.w, fy = game.world.floorAt(fx) - rand(20, reef.h + 60);
      const f = new Fauna(def, fx, fy); f.reef = reef; f.dartT = 0;
      game.fauna.push(f);
    }
  }
  game.reefSeen = true;
  // forget reefs that are gone (their fish despawn with distance)
  if (game.reefFish) for (const id of game.reefFish) if (Math.abs(id - w.x) > game.despawnRadius() + 400) game.reefFish.delete(id);
}

function reefFishUpdate(f, dt, game) {
  const R = f.reef, w = game.whale, C = CONFIG.reefs, d = f.def;
  f.turnK = 11; f.dartT -= dt;
  const near = w.alive && dist(f.x, f.y, w.x, w.y) < C.hide + C.hidePerSize * w.size + 190 * w.bodyScale() * 0.5;
  if (near) { // dive into the coral
    if (!f.hiding) { f.hiding = true; f.wx = clamp(f.x + rand(-40, 40), R.x - R.w / 2, R.x + R.w / 2); f.wy = game.world.floorAt(f.wx) - 6 - f.bodyRadius(); f.planT = 0; }
    f.steer(f.wx, f.wy, d.speed * 2.4, dt, 7);
  } else {
    f.hiding = false;
    if (f.dartT <= 0 || dist(f.x, f.y, f.wx, f.wy) < 8) {
      f.dartT = rand(0.4, 2.4);
      f.wx = R.x + rand(-0.48, 0.48) * R.w;
      f.wy = game.world.floorAt(f.wx) - rand(14, R.h + 70);
      f.planT = 0; f.dartSpeed = d.speed * rand(0.5, 1.5);
    }
    f.steer(f.wx, f.wy, f.dartSpeed || d.speed, dt, 4.5);
  }
  f.integrate(dt, game, f.bodyRadius() * 0.6);
}

function drawReefFish(ctx, game, inView) {
  for (const f of game.fauna) {
    if (!f.def.reef || !inView(f.solid, 20)) continue;
    if (CONFIG.models3d.enabled && drawCreature3D(ctx, f, game.time, { color: f.def.color, stripes: f.def.stripes })) continue;
    ctx.fillStyle = f.def.color; tracePoly(ctx, f.poly); ctx.fill();
  }
}

// ================================================================ radioactive dump sites
// Rare clusters of barrels on the seabed (CONFIG.toxic). Leaking barrels let out blobs of glowing green liquid that
// rise and drift away as trails; touching them poisons you. The barrels are sonar solids (kind 'hazard').
function buildToxicZone(world, x0, cw, rng, out) {
  const T = CONFIG.toxic;
  out.toxic = [];
  if (world.cosmic || Math.abs(x0) < T.minDistFromStart || rng() >= T.chance) return;
  const cx = x0 + cw * (0.25 + 0.5 * rng()), zone = { id: Math.round(cx), x: cx, barrels: [] };
  const n = T.barrels[0] + Math.floor(rng() * (T.barrels[1] - T.barrels[0] + 1));
  for (let i = 0; i < n; i++) {
    const bx = cx + (rng() - 0.5) * 260, fy = world.floorAt(bx), tipped = rng() < 0.45;
    const d = { type: 'barrel', x: bx, y: fy, h: tipped ? 24 : 36, w: tipped ? 36 : 24, tipped, a: (rng() - 0.5) * (tipped ? 0.3 : 0.25),
                seed: rng() * 1000, leak: rng() < T.leakChance, rust: rng() };
    const c = Math.cos(d.a), s = Math.sin(d.a), hw = d.w / 2, hh = d.h, cy = fy - hh / 2 + 2;
    d.cx = bx; d.cy = cy;
    d.solids = [makeSolid('hazard', [[-hw, -hh / 2], [hw, -hh / 2], [hw, hh / 2], [-hw, hh / 2]].map(([px, py]) => [bx + px * c - py * s, cy + px * s + py * c]))];
    out.push(d); zone.barrels.push(d);
  }
  out.toxic.push(zone);
}

// A radioactive waste drum: yellow steel with cylinder shading, rolling hoops, a lid with a bung, the black
// radiation trefoil, rust and dents - and, on leaking drums, glowing green ooze running down from the lid.
// Upright drums show the lid on top; tipped ones lie on their side and show the lid face at one end.
function drawTrefoil(ctx, R) { // the radiation symbol: centre dot + three 60-degree blades (one pointing down)
  ctx.fillStyle = '#141208';
  ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, TAU); ctx.fill();
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + k * TAU / 3;
    ctx.beginPath(); ctx.arc(0, 0, R, a - Math.PI / 6, a + Math.PI / 6); ctx.arc(0, 0, R * 0.3, a + Math.PI / 6, a - Math.PI / 6, true); ctx.closePath(); ctx.fill();
  }
}
function drawBarrel(ctx, d) {
  const T = CONFIG.toxic, oc = T.color, ooze = `rgb(${oc[0] * 0.7 | 0},${oc[1] * 0.85 | 0},${oc[2] * 0.5 | 0})`;
  ctx.save(); ctx.translate(d.cx, d.cy); ctx.rotate(d.a);
  const hw = d.w / 2, hh = d.h / 2, old = d.rust; // old: 0 fresh .. 1 badly rusted
  const yel = old > 0.6 ? ['#5a3f0a', '#b88a12', '#e0b23a', '#9a6e10', '#463005'] : ['#6e5207', '#e2b210', '#ffe066', '#c3940c', '#4e3a05'];
  const len = d.tipped ? d.w : d.h, rad = d.tipped ? hh : hw; // along the drum's axis / across it
  if (d.tipped) ctx.rotate(Math.PI / 2 * (d.seed % 2 < 1 ? 1 : -1)); // lying down: draw it upright in its own frame
  const end = rad * 0.3; // how round the end caps look (perspective)
  // body with cylinder shading
  const g = ctx.createLinearGradient(-rad, 0, rad, 0);
  g.addColorStop(0, yel[4]); g.addColorStop(0.22, yel[1]); g.addColorStop(0.38, yel[2]); g.addColorStop(0.7, yel[3]); g.addColorStop(1, yel[4]);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-rad, -len / 2); ctx.lineTo(-rad, len / 2); ctx.ellipse(0, len / 2, rad, end, 0, Math.PI, 0, true);
  ctx.lineTo(rad, -len / 2); ctx.closePath(); ctx.fill();
  // rolling hoops (raised rings): a dark groove with a light ridge under it
  for (const f of [-0.3, 0.3]) {
    const y = f * len;
    ctx.strokeStyle = 'rgba(40,28,4,0.75)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(0, y, rad, end, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,170,0.45)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(0, y + 1.6, rad, end, 0, 0.15, Math.PI - 0.15); ctx.stroke();
  }
  // bottom rim
  ctx.strokeStyle = 'rgba(30,20,2,0.8)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, len / 2 - 1.5, rad, end, 0, 0, Math.PI); ctx.stroke();
  // the radiation trefoil between the hoops, squeezed a little by the curve of the drum
  ctx.save(); ctx.translate(-rad * 0.08, 0); ctx.scale(0.82, 1); drawTrefoil(ctx, Math.min(rad * 0.82, len * 0.24)); ctx.restore();
  // rust blotches and streaks
  for (let k = 0; k < 2 + Math.round(old * 5); k++) {
    const rx = (hash(d.seed, k) - 0.5) * rad * 1.7, ry = (hash(d.seed, k + 9) - 0.5) * len * 0.9, rr = 1.2 + hash(d.seed, k + 17) * rad * 0.28;
    ctx.fillStyle = `rgba(${110 + hash(d.seed, k + 3) * 40 | 0},${50 + hash(d.seed, k + 4) * 20 | 0},16,${(0.35 + 0.4 * old).toFixed(2)})`;
    ctx.beginPath(); ctx.ellipse(rx, ry, rr, rr * 0.7, hash(d.seed, k + 5) * 3, 0, TAU); ctx.fill();
    if (hash(d.seed, k + 30) < 0.5) { ctx.fillRect(rx - 0.6, ry, 1.2, rr * 2.5); } // a rust run
  }
  // a dent
  if (hash(d.seed, 40) < 0.6) {
    const dx = (hash(d.seed, 41) - 0.5) * rad, dy = (hash(d.seed, 42) - 0.5) * len * 0.6;
    ctx.strokeStyle = 'rgba(30,20,0,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(dx, dy, rad * 0.35, 0.3, 2.2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,170,0.35)'; ctx.beginPath(); ctx.arc(dx, dy - 1.2, rad * 0.35, 0.5, 2.0); ctx.stroke();
  }
  // the lid: a rim, a slightly sunken top and the bung (a leaking one has lost its cap)
  ctx.fillStyle = yel[3]; ctx.beginPath(); ctx.ellipse(0, -len / 2, rad, end, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = yel[1]; ctx.beginPath(); ctx.ellipse(0, -len / 2 + 0.4, rad * 0.84, end * 0.78, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(40,28,4,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(0, -len / 2, rad, end, 0, 0, TAU); ctx.stroke();
  ctx.fillStyle = d.leak ? ooze : '#3a2a06'; ctx.beginPath(); ctx.ellipse(rad * 0.45, -len / 2, rad * 0.16, end * 0.4, 0, 0, TAU); ctx.fill();
  // leaking: glowing green ooze pooled on the lid
  if (d.leak) {
    ctx.fillStyle = ooze; ctx.beginPath(); ctx.ellipse(rad * 0.35, -len / 2 + 0.3, rad * 0.38, end * 0.45, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(220,255,190,0.55)'; ctx.beginPath(); ctx.ellipse(rad * 0.25, -len / 2, rad * 0.12, end * 0.18, 0, 0, TAU); ctx.fill(); // a wet glint
  }
  ctx.restore();
  // ... and running down from the lid in thin drips (in world space, so they always run downward)
  if (d.leak) {
    const tot = d.a + (d.tipped ? Math.PI / 2 * (d.seed % 2 < 1 ? 1 : -1) : 0);
    const lx = d.cx + Math.sin(tot) * len / 2, ly = d.cy - Math.cos(tot) * len / 2; // the lid centre
    ctx.fillStyle = ooze;
    for (let k = 0; k < 3; k++) {
      const off = (k - 1) * rad * 0.55 + (hash(d.seed, 80 + k) - 0.5) * 2;
      const x = lx + Math.cos(tot) * off, y0 = ly + Math.sin(tot) * off;
      const l = Math.max(3, Math.min(d.y - y0 - 2, len * (0.2 + 0.5 * hash(d.seed, 50 + k)))), wd = 0.9 + hash(d.seed, 60 + k) * 0.9;
      ctx.beginPath(); ctx.moveTo(x - wd, y0); ctx.lineTo(x - wd * 0.6, y0 + l); ctx.arc(x, y0 + l, wd * 1.1, Math.PI, 0, true); ctx.lineTo(x + wd, y0); ctx.closePath(); ctx.fill();
    }
  }
  // a puddle of ooze on the seabed beside a leaking drum
  if (d.leak) {
    ctx.fillStyle = ooze; ctx.globalAlpha = 0.75;
    ctx.beginPath(); ctx.ellipse(d.cx + (hash(d.seed, 70) - 0.3) * d.w, d.y - 1, d.w * 0.55, 3, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  }
}

function updateToxic(game, dt) {
  const T = CONFIG.toxic, w = game.whale;
  if (game.cosmic) { game.toxicBlobs = []; return; }
  const blobs = game.toxicBlobs || (game.toxicBlobs = []), R = game.activeRadius();
  for (const z of game.world.toxic || []) {
    if (Math.abs(z.x - w.x) > R) continue;
    for (const b of z.barrels) {
      if (!b.leak) continue;
      b.leakT = (b.leakT ?? rand(0, 1)) - dt;
      if (b.leakT > 0 || blobs.length >= T.maxBlobs) continue;
      b.leakT = rand(T.leakEvery[0], T.leakEvery[1]);
      blobs.push({ src: b, x: b.cx + rand(-4, 4), y: b.cy - b.h * 0.4, vx: rand(-3, 3), vy: -T.rise * rand(0.6, 1.3), r: rand(T.size[0], T.size[1]) * 0.5,
                   age: 0, life: T.life * rand(0.7, 1.2), ph: rand(0, TAU) });
    }
  }
  const cur = T.drift * Math.sin(game.time * 0.05 + 1.3), ax = whaleAxis(w), bodyR = 26 * w.bodyScale();
  let touched = false;
  for (const b of blobs) {
    b.age += dt;
    b.vx += (cur - b.vx) * 0.3 * dt + Math.sin(game.time * 0.7 + b.ph) * 2 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const r = b.r * (1 + T.grow * b.age / b.life);
    if (!touched && w.alive) {
      const c = closestOnSeg(b.x, b.y, ax[0], ax[1], ax[2], ax[3]);
      if (dist(b.x, b.y, c[0], c[1]) < r * 0.8 + bodyR && b.age / b.life < 0.85) touched = true;
    }
  }
  game.toxicBlobs = blobs.filter(b => b.age < b.life && Math.abs(b.x - w.x) < R * 1.2);
  if (touched) {
    if (!(w.poisonT > 0)) { game.say('Radioactive sludge! It seeps into you - you are POISONED.', 4, '#b8ff6a'); game.sfx.hurt(); }
    w.poisonT = Math.max(w.poisonT || 0, T.poison); w.poisonReason = 'Killed by radioactive waste.';
  }
}

// The leaking liquid glows (drawn after the darkness, so it is seen in the deep too). Each barrel's leak is drawn as ONE
// continuous brush swipe through its blobs (newest at the barrel, oldest at the far end): a thick body that swells
// and tapers out, a few thin bristle streaks along it, and small spatter droplets beside it.
function drawToxic(ctx, game, px) {
  const T = CONFIG.toxic, blobs = game.toxicBlobs;
  if (!blobs || !blobs.length) return;
  const c = T.color, t = game.time, rgb = `${c[0]},${c[1]},${c[2]}`;
  const trails = new Map();
  for (const b of blobs) { if (!trails.has(b.src)) trails.set(b.src, []); trails.get(b.src).push(b); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const pts of trails.values()) {
    pts.sort((p, q) => p.age - q.age); // from the barrel outwards
    const n = pts.length;
    if (n < 2) continue;
    const W = i => { const p = pts[i], f = p.age / p.life; return p.r * (1 + T.grow * f) * Math.sin(Math.min(1, (1 - f) * 1.6) * Math.PI / 2) * Math.min(1, p.age * 3); };
    const A = i => { const f = pts[i].age / pts[i].life; return (1 - f) * Math.min(1, pts[i].age * 2); };
    // soft glow under the stroke
    for (let i = 1; i < n; i++) {
      const a = pts[i - 1], b = pts[i], w = (W(i - 1) + W(i)) / 2;
      ctx.strokeStyle = `rgba(${rgb},${(0.035 * A(i)).toFixed(3)})`; ctx.lineWidth = Math.max(2 * px, w * 3.2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // the stroke body (segment by segment so its width swells and tapers like a brush); normal blending, so the
    // overlapping segments don't pile up into white
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 1; i < n; i++) {
      const a = pts[i - 1], b = pts[i], w = (W(i - 1) + W(i)) / 2;
      ctx.strokeStyle = `rgba(${Math.round(c[0] * 0.75)},${Math.round(c[1] * 0.85)},${Math.round(c[2] * 0.6)},${(0.22 * A(i)).toFixed(3)})`; ctx.lineWidth = Math.max(1.5 * px, w * 1.5);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter';
    // bristle streaks: thin lines offset to the sides, each breaking off at its own point
    for (let k = 0; k < T.bristles; k++) {
      const off = (k / (T.bristles - 1) - 0.5) * 1.3, stop = n * (0.45 + 0.55 * hash(k, n % 7));
      ctx.strokeStyle = 'rgba(200,255,170,0.16)'; ctx.lineWidth = Math.max(0.8 * px, 1.2);
      ctx.beginPath();
      for (let i = 0; i < Math.min(n, stop); i++) {
        const p = pts[i], q = pts[Math.min(n - 1, i + 1)], dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
        const x = p.x - dy / l * W(i) * off, y = p.y + dx / l * W(i) * off;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    // spatter: a few droplets flung off the stroke
    for (let i = 2; i < n; i += 3) {
      if (hash(i, pts[i].ph) > T.spatter) continue;
      const p = pts[i], s = (hash(pts[i].ph, i) - 0.5) * 2;
      ctx.fillStyle = `rgba(${rgb},${(0.5 * A(i)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(p.x + s * W(i) * 1.4, p.y - Math.abs(s) * W(i) * 0.6, Math.max(1.5 * px, W(i) * 0.18), 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

// ================================================================ radioactive fish (around the dump sites)
function manageRadFish(game, minD) {
  const w = game.whale, T = CONFIG.toxic, def = CONFIG.fauna.find(d => d.radioactive), R = game.activeRadius();
  game.radSites = game.radSites || new Set();
  for (const z of game.world.toxic || []) {
    if (Math.abs(z.x - w.x) > R || game.radSites.has(z.id)) continue;
    game.radSites.add(z.id);
    const fy = game.world.floorAt(z.x), n = randInt(T.fish[0], T.fish[1]);
    for (let i = 0; i < n; i++) {
      const fx = z.x + rand(-1, 1) * T.roam * 0.6, f = new Fauna(def, fx, fy - rand(80, T.roam * 0.7));
      f.site = { x: z.x, y: fy }; f.wx = f.x; f.wy = f.y; game.fauna.push(f);
    }
  }
  for (const id of game.radSites) if (Math.abs(id - w.x) > game.despawnRadius() + 400) game.radSites.delete(id);
}

// They swim in loose loops around their site, through the glowing plumes, and dart away when you come close.
function radFishUpdate(f, dt, game) {
  const T = CONFIG.toxic, S = f.site, w = game.whale, d = f.def;
  f.wt = (f.wt || 0) - dt;
  if (w.alive && dist(f.x, f.y, w.x, w.y) < 160 + 110 * w.size) {
    f.steer(f.x + (f.x - w.x), f.y + (f.y - w.y), d.speed * 2.2, dt, 4);
  } else {
    if (f.wt <= 0 || dist(f.x, f.y, f.wx, f.wy) < 20) {
      f.wx = S.x + rand(-1, 1) * T.roam; f.wy = Math.min(game.world.floorAt(f.wx) - 50, S.y - rand(40, T.roam * 0.8)); f.wt = rand(3, 7);
    }
    f.steer(f.wx, f.wy, d.speed, dt, 1.6);
  }
  f.avoidTerrain(dt, game, 60);
  f.integrate(dt, game, f.bodyRadius());
}

// ================================================================ last chance
// Second Chance (Sentient mystery upgrade, CONFIG.secondChance): an extra life that recharges cooldown s after use.
function secondChanceLeft(game, w) { return Math.max(0, (w.secondChanceReadyT || 0) - game.time); }
function secondChance(game, w) {
  const C = CONFIG.secondChance, s = w.stats;
  if (!(s.secondChance > 0) || secondChanceLeft(game, w) > 0) return false;
  w.secondChanceReadyT = game.time + C.cooldown;
  w.health = s.maxHealth * C.health; w.invuln = C.invuln; w.poisonT = 0;
  w.oxygen = Math.max(w.oxygen, s.maxOxygen * C.air); w.energy = Math.max(w.energy, s.maxEnergy * C.energy);
  game.flash = Math.max(game.flash || 0, 0.8);
  game.popup(w.x, w.y - 120 * w.bodyScale(), 'SECOND CHANCE', '#d8b8ff');
  game.say(`Second Chance! You should be dead - you are not. It returns in ${Math.round(C.cooldown / 60)} minutes.`, 6, '#d8b8ff');
  game.sfx.whaleCall && game.sfx.whaleCall();
  return true;
}

// A blow that would kill you instead boots you away from the danger - once every CONFIG.lastChance.cooldown s.
function lastChance(game, w) {
  const L = CONFIG.lastChance, s = w.stats;
  if (game.time - (w.lastChanceT ?? -1e9) < L.cooldown) return false;
  w.lastChanceT = game.time;
  w.health = s.maxHealth * L.health; w.invuln = L.invuln;
  w.oxygen = Math.max(w.oxygen, s.maxOxygen * L.air); w.energy = Math.max(w.energy, s.maxEnergy * L.energy); w.poisonT = 0;
  releaseGrab(game);
  // away from the nearest danger (or back the way you came)
  const R = L.threatRange * w.size;
  let tx = null, ty = null, best = R;
  const consider = (x, y) => { const d = dist(x, y, w.x, w.y); if (d < best) { best = d; tx = x; ty = y; } };
  for (const o of game.orcas) consider(o.x, o.y);
  for (const p of game.prey) if (p.sp.attack || p.sp.hunter) consider(p.x, p.y);
  for (const sb of game.subs) consider(sb.x, sb.y);
  for (const t of game.torpedoes) consider(t.x, t.y);
  for (const m of game.world.mines || []) for (const d of m.list) if (!d.dead) consider(d.mx, d.my);
  if (game.kraken) consider(game.kraken.x, game.kraken.y);
  let a = tx === null ? Math.atan2(-w.vy, -w.vx) : Math.atan2(w.y - ty, w.x - tx);
  if (!Number.isFinite(a) || (w.vx === 0 && w.vy === 0 && tx === null)) a = -Math.PI / 2;
  const v = L.speed * Math.sqrt(w.size);
  w.vx = Math.cos(a) * v; w.vy = Math.sin(a) * v;
  game.flash = Math.max(game.flash, 0.6); addShake(game, 0.8);
  game.say('LAST CHANCE - you tear yourself away from death! (again in 2 min)', 4, '#ffd166');
  game.popup(w.head.x, w.head.y - 50 * w.size, 'LAST CHANCE', '#ffd166');
  return true;
}

// ================================================================ sea mines
function buildMines(world, x0, cw, rng, out) {
  const M = CONFIG.mines;
  out.mines = [];
  if (world.cosmic || Math.abs(x0) < M.minDistFromStart || rng() >= M.chance) return;
  const cx = x0 + cw * (0.25 + 0.5 * rng()), field = { x: cx, list: [] };
  const n = M.count[0] + Math.floor(rng() * (M.count[1] - M.count[0] + 1));
  for (let i = 0; i < n; i++) {
    const ax = cx + (rng() - 0.5) * M.spread, ay = world.floorAt(ax);
    const h = Math.min(M.height[0] + rng() * (M.height[1] - M.height[0]), ay - M.surfaceGap - M.radius);
    if (h < 40) continue;
    const d = { type: 'mine', x: ax, y: ay, mx: ax, my: ay - h, h, w: M.radius * 2, seed: rng() * 1000, dead: false };
    const poly = [];
    for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, r = M.radius * (k % 2 ? 1 : 1.35); poly.push([d.mx + Math.cos(a) * r, d.my + Math.sin(a) * r]); }
    d.solids = [makeSolid('hazard', poly)];
    out.push(d); field.list.push(d);
  }
  if (field.list.length) out.mines.push(field);
}

function drawMine(ctx, d, t) {
  if (d.dead) return;
  const M = CONFIG.mines, sway = Math.sin(t * 0.6 + d.seed) * 6, mx = d.mx + sway, my = d.my;
  ctx.strokeStyle = '#3a3a36'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); // the chain
  ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.quadraticCurveTo(d.x + sway * 0.5, (d.y + my) / 2, mx, my + M.radius); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#2a2d2e'; ctx.strokeStyle = '#3e4244'; ctx.lineWidth = 4;
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.2; ctx.beginPath(); ctx.moveTo(mx + Math.cos(a) * M.radius * 0.8, my + Math.sin(a) * M.radius * 0.8);
    ctx.lineTo(mx + Math.cos(a) * M.radius * 1.4, my + Math.sin(a) * M.radius * 1.4); ctx.stroke(); } // horns
  ctx.beginPath(); ctx.arc(mx, my, M.radius, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.arc(mx - M.radius * 0.3, my - M.radius * 0.3, M.radius * 0.45, 0, TAU); ctx.fill();
}

// The faint red blink of each mine - drawn after the darkness so it shows in the deep (a warning, not a full picture).
function drawMineLights(ctx, game, px) {
  const M = CONFIG.mines, t = game.time;
  for (const f of game.world.mines || []) for (const d of f.list) {
    if (d.dead) continue;
    const ph = ((t + d.seed) % M.blink) / M.blink;
    if (ph > 0.12) continue;
    const a = M.light * (1 - ph / 0.12), mx = d.mx + Math.sin(t * 0.6 + d.seed) * 6;
    const g = ctx.createRadialGradient(mx, d.my - M.radius, 0, mx, d.my - M.radius, 26 * px + 10);
    g.addColorStop(0, `rgba(255,70,50,${a})`); g.addColorStop(1, 'rgba(255,70,50,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(mx, d.my - M.radius, 26 * px + 10, 0, TAU); ctx.fill();
  }
}

function updateMines(game, dt) {
  const M = CONFIG.mines, w = game.whale;
  if (game.cosmic || !w.alive) return;
  const ax = whaleAxis(w), bodyR = 30 * w.bodyScale();
  for (const f of game.world.mines || []) {
    if (Math.abs(f.x - w.x) > M.spread + 600 * w.bodyScale()) continue;
    for (const d of f.list) {
      if (d.dead) continue;
      const c = closestOnSeg(d.mx, d.my, ax[0], ax[1], ax[2], ax[3]);
      if (dist(d.mx, d.my, c[0], c[1]) > M.radius * 1.3 + bodyR) continue;
      // BOOM
      d.dead = true; d.solids[0].poly = [];
      const a = Math.atan2(w.y - d.my, w.x - d.mx), v = M.knock * Math.sqrt(w.size);
      w.vx += Math.cos(a) * v; w.vy += Math.sin(a) * v;
      w.damage(M.damage * w.stats.maxHealth, 'Blown apart by a sea mine.', game, true); // no matter your upgrades
      game.flash = 1; game.shake = Math.max(game.shake || 0, CONFIG.grab.shake * 2.5); game.sfx.hurt(); game.sfx.beat && game.sfx.beat(1);
      game.spawnGore(d.mx, d.my, M.blast * 0.5, 'hazard', 0, 0, true);
      game.say('A SEA MINE! It tears into you.', 4, '#ffb0a0');
      // the blast lights the water around it like a click would
      game.popup(d.mx, d.my - 40, 'BOOM', '#ffb070');
    }
  }
}

// ================================================================ pilot fish
// Small fish that keep company with a big animal: each one holds a slot in a stream along the host's flank and
// chases it with a little lag, so the group trails and wobbles with every turn of the host. They echo on sonar
// (kind 'pilot', seafloor blue like other small food) and you can eat them as a snack.
function updatePilots(game, dt) {
  const P = CONFIG.pilots, w = game.whale;
  if (game.cosmic) return;
  for (const h of [...game.prey, ...game.fauna]) {
    if (h.dead || (h.def && (h.def.mythic || h.def.reef))) continue;
    const L = h.length || 0;
    if (L < P.minHost) continue;
    if (h.pilots === undefined) {
      h.pilots = Math.random() < P.chance ? [] : null;
      if (h.pilots) { const n = randInt(P.count[0], P.count[1]);
        for (let i = 0; i < n; i++) { const f = { x: h.x + rand(-40, 40), y: h.y + rand(-40, 40), vx: 0, vy: 0, s: rand(-0.45, 0.45),
          side: Math.random() < 0.7 ? 1 : -1, ph: rand(0, TAU), len: rand(P.size[0], P.size[1]), col: P.colors[i % P.colors.length], a: 0, pilot: true };
          f.solid = makeSolid('pilot', [], f); h.pilots.push(f); } }
    }
    if (!h.pilots) continue;
    const c = Math.cos(h.angle), s = Math.sin(h.angle), nx = -s, ny = c, t = game.time;
    const hs = Math.hypot(h.vx || 0, h.vy || 0), maxV = Math.max(60, hs * P.speed + 40);
    for (const f of h.pilots) {
      const along = f.s * L + Math.sin(t * 0.7 + f.ph) * L * 0.06;
      const off = f.side * (P.side * L * 0.5 + Math.sin(t * 1.3 + f.ph * 2) * L * P.wave);
      const tx = h.x + c * along + nx * off, ty = h.y + s * along + ny * off;
      f.vx += ((tx - f.x) * 3 - f.vx) * Math.min(1, dt * 3); f.vy += ((ty - f.y) * 3 - f.vy) * Math.min(1, dt * 3);
      const v = Math.hypot(f.vx, f.vy); if (v > maxV) { f.vx *= maxV / v; f.vy *= maxV / v; }
      f.x += f.vx * dt; f.y = Math.max(12, f.y + f.vy * dt); // never out of the water
      if (v > 5) f.a = Math.atan2(f.vy, f.vx); else f.a = h.angle;
      // a sonar outline (a small fish shape) - they echo like any fish
      const ca = Math.cos(f.a), sa = Math.sin(f.a), hl = f.len * 0.55, hw = f.len * 0.2;
      f.solid.poly = [[f.x + ca * hl, f.y + sa * hl], [f.x - sa * hw, f.y + ca * hw], [f.x - ca * hl, f.y - sa * hl], [f.x + sa * hw, f.y - ca * hw]];
      refreshSolid(f.solid);
      // ...and you can snap one up: a small snack
      if (w.alive && w.canReach(f.x, f.y, f.len * 0.4)) {
        f.dead = true; game.sfx.chomp(0.15);
        w.energy = Math.min(w.stats.maxEnergy, w.energy + P.energy); w.mass += P.mass; w.score += P.scoreEp; w.eaten++;
        game.popup(f.x, f.y - 16, 'pilot fish', '#9fd0ff');
      }
    }
    h.pilots = h.pilots.filter(f => !f.dead);
  }
}

function drawPilots(ctx, game, inView) {
  const t = game.time;
  for (const h of [...game.prey, ...game.fauna]) {
    if (!h.pilots || h.dead) continue;
    if (h.solid && !inView(h.solid, h.length)) continue;
    for (const f of h.pilots) {
      const c = Math.cos(f.a), s = Math.sin(f.a), L = f.len, tail = Math.sin(t * 14 + f.ph) * 0.4;
      ctx.fillStyle = f.col;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, L * 0.5, L * 0.17, f.a, 0, TAU); ctx.fill();
      const tx = f.x - c * L * 0.45, ty = f.y - s * L * 0.45, ta = f.a + Math.PI + tail;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.lineTo(tx + Math.cos(ta - 0.5) * L * 0.3, ty + Math.sin(ta - 0.5) * L * 0.3);
      ctx.lineTo(tx + Math.cos(ta + 0.5) * L * 0.3, ty + Math.sin(ta + 0.5) * L * 0.3); ctx.fill();
      ctx.fillStyle = 'rgba(20,30,40,0.7)'; // dark bands
      for (const k of [-0.15, 0.1]) { ctx.beginPath(); ctx.ellipse(f.x + c * L * k, f.y + s * L * k, L * 0.05, L * 0.16, f.a, 0, TAU); ctx.fill(); }
    }
  }
}

// ================================================================ Echo Intention (upgrade id 'perfection'; formerly Echo Hunter)
// How likely you are to win a direct fight with this creature, 0..1 (a rough estimate from the grab rules).
function fightOdds(game, o) {
  const w = game.whale, G = CONFIG.grab, hp = w.health / w.stats.maxHealth;
  if (o instanceof Orca || o instanceof Submarine) return 0.05;
  if (o instanceof Swimmer) return 1;
  if (o instanceof Fauna) return o.def.mythic ? 0 : null; // ambient life: no fight to judge
  if (!(o instanceof Prey)) return null;
  const need = grabNeed(game, o);
  if (need.mode === 'boot') return 0.08;
  const struggleCost = need.struggle ? need.struggle.damage * w.stats.damageTaken : 0;
  if (need.mode === 'instant') return clamp(1 - struggleCost / Math.max(0.05, hp), 0, 1);
  const hpLeft = o.maxHp !== undefined ? o.hp : (o.sp.hp || 0) + need.bites * CONFIG.whale.bite; // (as startGrab sets it)
  const bites = Math.max(1, Math.ceil(hpLeft / w.stats.bite));
  const killT = bites * G.biteInterval;
  const net = G.escapeRate * need.strength - G.biteKnock / G.biteInterval;
  const holdK = net <= 0 ? 1 : clamp((1 / net) / killT, 0, 1);
  const cost = bites * ((need.ratio > G.biteHurtFrom ? G.biteHurt * need.ratio : 0) + struggleCost) * w.stats.damageTaken
             + (o.sp.attack ? o.sp.attack.damage / w.stats.maxHealth * killT / (o.sp.attack.cooldown * G.heldAttackEvery) : 0);
  return clamp(holdK * (1 - cost / Math.max(0.05, hp)), 0, 1);
}

// The weak point of a big creature, in world coordinates (null for small ones).
function weakPointOf(o, x = o.x, y = o.y, angle = o.angle, scale = o.scale) {
  const P = CONFIG.perfection;
  if (!((o.length || 0) >= P.weakMinLength)) return null;
  if (!o.shapeName) return null;
  return transformShape([P.weakAt], x, y, angle, scale)[0];
}
// Echo Intention only works on prey you have to FIGHT: anything you could eat but not without taking damage - prey above
// your diet (a struggle), prey big enough to grab and bite (each bite costs health), prey that throws you off, the
// boss. Small fish you swallow whole for free get nothing, and so do hunters and mythical creatures (never food).
function isHunterTarget(game, o) {
  if (!(o instanceof Prey) || o.dead) return false;
  if (o.sp.hunter) return o.sp.tracker || !game.whale.rules(o.sp); // hunters (Goblin Shark, Abyssal Shark...) you fight: an angry eye
  const need = grabNeed(game, o);
  return !(need.mode === 'instant' && !need.struggle);
}
// Is your jaw on this creature's weak point right now (and do you know where it is)?
function weakHit(game, o) { // only REALLY big prey (too big to grab: boot mode) has one; you don't need to see it
  if (!(o instanceof Prey) || o.dead || grabNeed(game, o).mode !== 'boot') return false;
  const wp = weakPointOf(o);
  return !!wp && game.whale.canReach(wp[0], wp[1], (o.length || 100) * CONFIG.perfection.weakReach);
}

// Drawn with each hologram (so it never shows more than the echo did): a little face for your odds, and the weak point.
function drawPerfection(ctx, game, m, mx, my, a, px) {
  const o = m.owner, P = CONFIG.perfection;
  if (!o || o.dead || !isHunterTarget(game, o)) return; // only big prey you can eat
  const len = o.length || 100 * (o.scale || 1);
  drawHunterEye(ctx, game, o, m, mx, my, a, px, len);
  const wp = grabNeed(game, o).mode === 'boot' ? weakPointOf(o, mx, my, m.angle, m.scale) : null; // crosshair: really big prey only
  if (wp) { // a pulsing target on the weak spot
    const t = game.time, R = (6 + 3 * Math.sin(t * 5)) * px + len * 0.03;
    ctx.strokeStyle = `rgba(255,233,160,${Math.min(1, a * 1.5).toFixed(3)})`; ctx.lineWidth = 2 * px;
    ctx.beginPath(); ctx.arc(wp[0], wp[1], R, 0, TAU); ctx.stroke();
    for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2 + t * 0.8;
      ctx.beginPath(); ctx.moveTo(wp[0] + Math.cos(an) * R * 1.3, wp[1] + Math.sin(an) * R * 1.3); ctx.lineTo(wp[0] + Math.cos(an) * R * 2, wp[1] + Math.sin(an) * R * 2); ctx.stroke(); }
  }
}

// ================================================================ the deep sun (below ~3000 m)
function updateDeepSun(game, dt) {
  const D = CONFIG.deepSun, w = game.whale, m = w.y * CONFIG.metersPerUnit;
  let s = game.deepSun;
  if (game.cosmic) { game.deepSun = null; return; }
  if (!s && m >= D.depthM) { // appears out of the dark somewhere near you
    const a = rand(0, TAU), r = 500 * w.size;
    s = game.deepSun = { cx: w.x + Math.cos(a) * r, cy: w.y + Math.sin(a) * r * 0.5, ph: rand(0, TAU), k: 0, x: 0, y: 0, vx: 0, vy: 0, length: D.radius * 3 };
  }
  if (!s) return;
  const want = m >= D.leaveM ? 1 : 0;
  s.k = clamp(s.k + (want - s.k) * Math.min(1, dt * 0.4), 0, 1);
  if (!want && s.k < 0.02) { game.deepSun = null; return; }
  // the centre wanders and stays near you; the sun swirls around it
  const tx = w.x + Math.sin(game.time * 0.05 + s.ph) * 400 * w.size, ty = w.y + Math.cos(game.time * 0.04 + s.ph) * 200 * w.size;
  s.cx += (tx - s.cx) * Math.min(1, dt * 0.05) + Math.sin(game.time * 0.3 + s.ph) * D.wander * dt;
  s.cy += (ty - s.cy) * Math.min(1, dt * 0.05);
  s.ph += dt * D.orbitSpeed;
  const nx = s.cx + Math.cos(s.ph) * D.orbit * (1 + 0.3 * Math.sin(s.ph * 2.3)), ny = s.cy + Math.sin(s.ph * 1.3) * D.orbit * 0.6;
  s.vx = (nx - s.x) / Math.max(dt, 1e-3); s.vy = (ny - s.y) / Math.max(dt, 1e-3);
  if (!s.x && !s.y) { s.vx = s.vy = 0; }
  s.x = nx; s.y = ny;
}
function drawDeepSun(ctx, game, px) { // after the darkness: it glows
  const s = game.deepSun, D = CONFIG.deepSun;
  if (!s || s.k < 0.01) return;
  const t = game.time, c = D.color, R = D.radius * game.whale.size; // reads as 'big' at every zoom
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, R * 7);
  halo.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${(0.35 * s.k).toFixed(3)})`); halo.addColorStop(0.3, `rgba(${c[0]},${c[1]},${c[2]},${(0.1 * s.k).toFixed(3)})`);
  halo.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(s.x, s.y, R * 7, 0, TAU); ctx.fill();
  const core = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, R);
  core.addColorStop(0, `rgba(255,248,225,${(0.75 * s.k).toFixed(3)})`); core.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},${(0.15 * s.k).toFixed(3)})`);
  ctx.fillStyle = core; ctx.beginPath(); ctx.arc(s.x, s.y, R * (1 + 0.06 * Math.sin(t * 1.7)), 0, TAU); ctx.fill();
  for (let i = 0; i < D.motes; i++) { // little motes swirling around it
    const a = t * (0.6 + 0.1 * i) + i * TAU / D.motes, rr = R * (1.8 + 0.9 * Math.sin(t * 0.5 + i * 1.7));
    const mx = s.x + Math.cos(a) * rr, my = s.y + Math.sin(a) * rr * 0.7;
    ctx.fillStyle = `rgba(255,236,190,${(0.5 * s.k).toFixed(3)})`; ctx.beginPath(); ctx.arc(mx, my, Math.max(1.5 * px, R * 0.08), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ================================================================ Gobble: a little fish that follows you around
function updateGobble(game, dt) {
  const G = CONFIG.gobble, w = game.whale;
  if (game.cosmic || !w.alive) return;
  let g = game.gobble;
  if (!g) {
    game.gobbleT = (game.gobbleT ?? 0) - dt;
    if (game.time - (game.lastInputT || 0) < G.afkAfter || game.gobbleT > 0 || w.y < 30) return; // it only comes to a whale left alone (no input) for afkAfter s
    game.gobbleT = G.every; // (at most one visit per `every` s)
    const a = rand(0, TAU), r = 700 * w.size; // swims in from out of sight
    g = game.gobble = { x: w.x + Math.cos(a) * r, y: Math.max(40, w.y + Math.sin(a) * r * 0.5), vx: 0, vy: 0, a: 0, ph: rand(0, TAU),
                        stay: rand(G.stay[0], G.stay[1]), len: G.size, length: G.size, gobble: true, leaving: false };
    g.solid = makeSolid('pilot', [], g);
    game.say('A little fish has taken a liking to you. Careful not to gobble it up...', 4, '#bfe3ff');
  }
  g.stay -= dt; g.len = g.length = G.size * Math.max(1, w.bodyScale() * 0.8); // stays visible as you grow
  if (g.stay <= 0 && !g.leaving) g.leaving = true;
  if (!g.leaving && !g.home) { // led to a coral reef: it settles there - and you earn a mystery point
    const reef = (game.world.reefs || []).find(r => Math.abs(g.x - r.x) < r.w / 2 + G.reefRange && Math.abs(g.y - (r.y - r.h)) < G.reefRange + r.h);
    if (reef) {
      g.home = reef; g.leaving = true; w.mystery = (w.mystery || 0) + G.reefMystery;
      game.popup(g.x, g.y - 30, `HOME!  +${G.reefMystery} MYSTERY POINT`, '#d8b8ff');
      game.say('You led your little follower home to the reef. +1 mystery point.', 5, '#d8b8ff');
    }
  }
  const L = 190 * w.bodyScale(), c = Math.cos(w.angle), s = Math.sin(w.angle);
  let tx, ty;
  if (g.home) { tx = g.home.x + Math.sin(game.time * 0.7 + g.ph) * g.home.w * 0.3; ty = g.home.y - g.home.h * 0.6; } // swims down into its reef
  else if (g.leaving) { tx = g.x + (g.x - w.x); ty = g.y + (g.y - w.y); }
  else { // a slot just above and behind your head, wobbling about
    const R = L * G.radius * (1 + G.radiusGrow * Math.max(0, w.size - 1)); // further away the bigger you are
    tx = w.x + c * L * 0.1 - s * R * (w.vx >= 0 ? 1 : -1) + Math.sin(game.time * 1.3 + g.ph) * R * 0.3;
    ty = w.y + s * L * 0.1 - Math.abs(c) * R + Math.cos(game.time * 1.1 + g.ph) * R * 0.25;
  }
  const maxV = Math.hypot(w.vx, w.vy) * 1.35 + 90; // keeps up with you, even sprinting
  g.vx += ((tx - g.x) * 3 - g.vx) * Math.min(1, dt * 3 * G.follow); g.vy += ((ty - g.y) * 3 - g.vy) * Math.min(1, dt * 3 * G.follow);
  const v = Math.hypot(g.vx, g.vy); if (v > maxV) { g.vx *= maxV / v; g.vy *= maxV / v; }
  g.x += g.vx * dt; g.y = Math.max(12, g.y + g.vy * dt);
  if (v > 4) g.a = Math.atan2(g.vy, g.vx);
  const hl = g.len * 0.6, hw = g.len * 0.45, ca = Math.cos(g.a), sa = Math.sin(g.a);
  g.solid.poly = [[g.x + ca * hl, g.y + sa * hl], [g.x - sa * hw, g.y + ca * hw], [g.x - ca * hl, g.y - sa * hl], [g.x + sa * hw, g.y - ca * hw]];
  refreshSolid(g.solid);
  if (g.leaving && dist(g.x, g.y, w.x, w.y) > 900 * w.size) { game.gobble = null; if (!g.home) game.say('Your little follower swam off.', 3, '#bfe3ff'); return; }
  if (!g.home && w.canReach(g.x, g.y, g.len * 0.4)) { // oops
    g.dead = true; game.gobble = null; game.sfx.chomp(0.15);
    w.energy = Math.min(w.stats.maxEnergy, w.energy + G.energy); w.mass += G.mass; w.eaten++;
    game.popup(g.x, g.y - 20, 'gulp... oops', '#bfe3ff');
    game.say('You gobbled up your little follower. Oops.', 4, '#bfe3ff');
  }
}
function drawGobble(ctx, game, px) { // a round little fish with big eyes and a faint glow (after the darkness)
  const g = game.gobble;
  if (!g) return;
  const G = CONFIG.gobble, t = game.time, L = g.len, flip = Math.cos(g.a) < 0 ? -1 : 1;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gl = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, L * 2.2);
  gl.addColorStop(0, `rgba(${G.glow[0]},${G.glow[1]},${G.glow[2]},0.35)`); gl.addColorStop(1, `rgba(${G.glow[0]},${G.glow[1]},${G.glow[2]},0)`);
  ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(g.x, g.y, L * 2.2, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(flip > 0 ? g.a : g.a + Math.PI); ctx.scale(flip, 1);
  const wag = Math.sin(t * 12 + g.ph) * 0.4;
  ctx.fillStyle = '#ffd38a'; ctx.beginPath(); ctx.moveTo(-L * 0.45, 0); // tail
  ctx.lineTo(-L * 0.85, -L * 0.3 + wag * L * 0.2); ctx.lineTo(-L * 0.85, L * 0.3 + wag * L * 0.2); ctx.fill();
  ctx.fillStyle = '#ffc25e'; ctx.beginPath(); ctx.ellipse(0, 0, L * 0.55, L * 0.45, 0, 0, TAU); ctx.fill(); // round body
  ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.ellipse(L * 0.05, L * 0.18, L * 0.35, L * 0.18, 0, 0, TAU); ctx.fill(); // belly
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L * 0.25, -L * 0.1, L * 0.2, 0, TAU); ctx.fill(); // big eye
  ctx.fillStyle = '#1a2230'; ctx.beginPath(); ctx.arc(L * 0.3, -L * 0.08, L * 0.11, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L * 0.33, -L * 0.13, L * 0.04, 0, TAU); ctx.fill();
  ctx.restore();
}

// ================================================================ ominous lightning (below ~3000 m)
function drawDeepLightning(ctx, game, W, H) { // screen space, after the darkness - dim and hazy, lights nothing up
  const L = CONFIG.deepLightning, m = game.whale.y * CONFIG.metersPerUnit;
  if (game.cosmic || m < L.depthM - 200) { game.deepBolt = null; return; }
  const k = clamp((m - (L.depthM - 200)) / 400, 0, 1), t = game.time;
  let b = game.deepBolt;
  if (!b || t > b.t0 + L.flicker + b.wait) { // the next flash
    b = game.deepBolt = { t0: t + (b ? 0 : rand(1, 4)), wait: rand(L.every[0], L.every[1]), x: rand(0.1, 0.9) * W, y: rand(0.15, 0.8) * H,
                          pts: [], branch: [] };
    let x = b.x, y = b.y - H * 0.25;
    for (let i = 0; i < 9; i++) { b.pts.push([x, y]); x += rand(-30, 30); y += H * 0.06; }
    const j = 3 + randInt(0, 3); x = b.pts[j][0]; y = b.pts[j][1];
    for (let i = 0; i < 4; i++) { b.branch.push([x, y]); x += rand(10, 40) * (j % 2 ? 1 : -1); y += H * 0.04; }
  }
  const u = (t - b.t0) / L.flicker;
  if (u < 0 || u > 1) return;
  const fl = (u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85) * (0.6 + 0.4 * Math.sin(u * 40)); // flickering
  const a = L.maxAlpha * k * Math.max(0, fl), c = L.color;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, Math.max(W, H) * 0.5);
  g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`); g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.filter = 'blur(6px)'; ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(a * 1.4).toFixed(3)})`; ctx.lineWidth = 5;
  for (const line of [b.pts, b.branch]) { ctx.beginPath(); line.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); }
  ctx.restore();
}

// Echo Intention's eye: drawn where the creature's eye is (a bit oversized). A calm oval for prey; a cartoonishly angry
// eye with a heavy brow pushed down over it for anything hostile (it will attack you).
function isHostile(game, o) {
  const w = game.whale;
  if (o instanceof Orca || o instanceof Submarine) return true;
  if (!(o instanceof Prey)) return false;
  const sp = o.sp;
  if (sp.tracker) return true; // the Goblin Shark hunts you whoever rules the Abyss
  if (w.rules(sp)) return false;
  if (sp.hunter) return true;
  if (!sp.attack) return false;
  return !w.canEat(sp) || !!sp.hp || o.length > CONFIG.aggression.biggerRatio * 190 * w.bodyScale();
}
const EYE_AT = {}; // per shape: the eye in local shape coordinates (front of the head, a little above the middle)
function eyeLocal(shape) {
  if (EYE_AT[shape]) return EYE_AT[shape];
  const poly = SHAPES[shape];
  if (!poly) return null;
  let maxX = -1e9, minX = 1e9, minY = 1e9, maxY = -1e9;
  for (const [x, y] of poly) { maxX = Math.max(maxX, x); minX = Math.min(minX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const e = [maxX * 0.66, minY * 0.12];
  e.h = maxY - minY; e.l = maxX - minX; // body height and length (local units) - the eye is sized from these
  return (EYE_AT[shape] = e);
}
function drawHunterEye(ctx, game, o, m, mx, my, a, px, len) {
  const P = CONFIG.perfection, e = eyeLocal(m.shape || o.shapeName);
  if (!e || !m.scale) return;
  const hostile = isHostile(game, o), c = hostile ? P.angryColor : P.eyeColor, al = Math.min(1, a * 1.7);
  const img = hunterEyeImage(hostile ? 'angry' : 'calm', c);
  if (!img) return; // still loading
  // eye height (world units) like a real eye: a share of the body's height / length at the hologram's drawn scale,
  // never more than maxOfHeight of the body - so it can never outgrow the model
  const bodyH = e.h * m.scale, eyeH = Math.min(bodyH * P.eyeOfHeight, e.l * m.scale * P.eyeOfLength);
  const hgt = Math.min(Math.max(eyeH, P.eyeMinPx * px), bodyH * P.eyeMaxOfHeight);
  const rw = hgt / 2;
  const [cE] = transformShape([e], mx, my, m.angle, m.scale);
  const F = P.eyeFrame, k = hgt / F.eyeH; // image px -> world
  const flip = Math.cos(m.angle) < 0 ? -1 : 1; // same mirroring as transformShape: brow slopes down to the nose
  ctx.save(); ctx.globalCompositeOperation = 'source-over';
  ctx.translate(cE[0], cE[1]); ctx.rotate(m.angle); ctx.scale(-k, k * flip); // the art faces left, the shapes face +x: mirror it
  if (P.eyeGlow > 0) { ctx.shadowColor = `rgba(${c[0]},${c[1]},${c[2]},${(al * P.eyeGlow).toFixed(3)})`; ctx.shadowBlur = rw * 0.8; }
  ctx.globalAlpha = al;
  ctx.drawImage(img, -F.cx, -F.cy, F.w, F.h); // (cx, cy) = the eye's centre in the image
  ctx.restore();
}
// The user's eye art: black silhouettes, loaded once and tinted to a colour via an offscreen canvas (cached).
const HUNTER_EYES = { src: {}, tint: {} };
function hunterEyeImage(kind, c) {
  const key = kind + c.join(',');
  if (HUNTER_EYES.tint[key]) return HUNTER_EYES.tint[key];
  let im = HUNTER_EYES.src[kind];
  if (!im) { im = HUNTER_EYES.src[kind] = new Image(); im.src = CONFIG.perfection.eyeImages[kind]; }
  if (!im.complete || !im.naturalWidth) return null;
  const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
  const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; g.fillRect(0, 0, cv.width, cv.height);
  return (HUNTER_EYES.tint[key] = cv);
}

// ---- The Goblin Shark (species `tracker`, CONFIG.tracker) --------------------------------------------------------
// Unaware it just roams. A sonar ping of YOURS that hits it makes it AWARE and tells it exactly where you are. From then
// on it echolocates you itself: every pingEvery s it fires a narrow beam (like your left click, coneDeg wide) at where
// it PREDICTS you are - your last known position moved on by your last known velocity, including the beam's travel
// time. A beam that reaches you LOCATES you again (your outline lights up in the ping colour) and refreshes its memory;
// while it has you located it follows - and gains on you (speedLocated x your speed). If its beams keep missing - you
// turned, stopped or dived since it last had you - it swims to where it thinks you are and searches; memory s after it
// last located you it gives up. So: stop pinging it, and break your line so its predicted ping misses.
function trackerKnow(game, o) { // it knows exactly where you are right now
  const w = game.whale;
  o.kx = w.x; o.ky = w.y; o.kvx = w.vx || 0; o.kvy = w.vy || 0; o.kt = game.time;
  o.trackT = CONFIG.tracker.memory; o.locatedAt = game.time;
}
function trackerGuess(game, o, extra = 0) { // where it thinks you are (dead reckoning from what it last knew)
  const T = CONFIG.tracker, dt = Math.min(game.time - (o.kt || game.time) + extra, T.predictMax);
  return [o.kx + o.kvx * dt, o.ky + o.kvy * dt];
}
function trackerHeard(game, o) { // your ping hit it
  const T = CONFIG.tracker, w = game.whale;
  if (!w.alive) return;
  trackerKnow(game, o);
  if (!o.tracking) {
    o.tracking = true;
    game.popup(o.x, o.y - o.length * 0.5, '!', '#ffaa5a');
    if (!game.goblinHint) { game.goblinHint = true;
      game.say(`The ${o.sp.name} felt your click - now it echolocates YOU. Stop pinging it and swerve so its pings miss.`, 6, '#ffcf9a'); }
  }
  if (!(o.pingT < T.pingBackDelay)) o.pingT = T.pingBackDelay; // it answers at once
}
function trackerPing(game, o) { // a narrow beam toward where it predicts you will be when the sound arrives
  const T = CONFIG.tracker, w = game.whale, speed = T.pingSpeed * w.size;
  let [gx, gy] = trackerGuess(game, o);
  for (let i = 0; i < 2; i++) [gx, gy] = trackerGuess(game, o, dist(o.x, o.y, gx, gy) / speed);
  (game.enemyPings || (game.enemyPings = [])).push({ owner: o, x: o.x, y: o.y, t: game.time, speed,
    dir: Math.atan2(gy - o.y, gx - o.x), half: T.coneDeg * Math.PI / 360, r: T.pingRange * w.size });
  if (game.sfx && game.sfx.enemyPing) game.sfx.enemyPing(0.6 * (1 - Math.min(1, dist(o.x, o.y, w.x, w.y) / (T.pingHear * w.size))));
}
function trackerUpdate(o, dt, game) {
  const T = CONFIG.tracker, w = game.whale, sp = o.sp;
  const bite = () => { if (o.attackT <= 0 && o.touches(w)) { w.damage(sp.attack.damage, `Killed by a ${sp.name.toLowerCase()}.`, game); o.attackT = sp.attack.cooldown; trackerKnow(game, o); } };
  if (!w.alive) { o.trackT = 0; o.tracking = false; return false; }
  if (!o.tracking) { bite(); return false; } // unaware: roams (a touch still bites - and gives you away)
  o.trackT -= dt;
  if (o.trackT <= 0) { game.popup(o.x, o.y - o.length * 0.5, '?', '#ffcf9a'); o.tracking = false; return false; } // lost you
  o.pingT = (o.pingT === undefined ? 0 : o.pingT) - dt;
  if (o.pingT <= 0) { trackerPing(game, o); o.pingT = T.pingEvery; }
  // three pings in a row found you and you are close: it LAUNCHES at you (fast, straight, a hard hit)
  o.lungeCd = (o.lungeCd || 0) - dt;
  const body = 190 * w.bodyScale(), dw = dist(o.x, o.y, w.x, w.y);
  const ready = !(o.lungeT > 0) && o.lungeCd <= 0 && (o.hitStreak || 0) >= T.lungeAfter;
  const minD = T.lungeMinRange * body + o.length * 0.5; // it launches from at least lungeMinRange body lengths away
  if (ready && dw < minD) { // too close for a real launch: it peels away to get its run-up, then comes back like a torpedo
    const a = Math.atan2(o.y - w.y, o.x - w.x), r = T.lungeBackOff * body + o.length * 0.5;
    o.steer(w.x + Math.cos(a) * r, w.y + Math.sin(a) * r, T.speedLocated * Math.max(w.stats.maxSpeed, Math.hypot(w.vx || 0, w.vy || 0)) * 1.3, dt, 4);
    return true;
  }
  if (ready && dw < T.lungeRange * body + o.length) {
    const v = T.lungeSpeed * w.stats.maxSpeed * w.stats.sprintMultiplier, lead = dw / v; // faster than your sprint
    o.hitStreak = 0; o.lungeHit = false; o.lungeCd = T.lungeCooldown;
    o.lungeT = Math.max(T.lungeTime, (dw + body) / v); // long enough to reach you and carry on a body length past
    const a = Math.atan2(w.y + (w.vy || 0) * lead - o.y, w.x + (w.vx || 0) * lead - o.x);
    o.vx = Math.cos(a) * v; o.vy = Math.sin(a) * v; o.angle = a; o.planVx = o.vx; o.planVy = o.vy; o.planT = o.lungeT;
    game.popup(o.x, o.y - o.length * 0.5, 'LUNGE!', '#ff9a5a');
    if (!game.lungeHint) { game.lungeHint = true; game.say(`Its pings found you three times in a row - the ${sp.name} lunges! Swerve, and don't let it lock onto you.`, 5, '#ffcf9a'); }
  }
  if (o.lungeT > 0) { // mid-lunge: committed to its line, homing only a little
    o.lungeT -= dt;
    if (o.lungeT <= 0) { o.planT = 0; o.planVx = o.vx; o.planVy = o.vy; o.planTurn = o.planTurn || 1.5; } // lunge over: steer normally again next frame
    const want = Math.atan2(w.y - o.y, w.x - o.x), cur = Math.atan2(o.vy, o.vx), v = Math.hypot(o.vx, o.vy);
    const a = cur + clamp(angleDiff(cur, want), -T.lungeTurn * dt, T.lungeTurn * dt);
    o.vx = Math.cos(a) * v; o.vy = Math.sin(a) * v; o.angle = a;
    if (!o.lungeHit && o.touches(w)) {
      o.lungeHit = true;
      w.damage(T.lungeDamage, `Rammed by a ${sp.name.toLowerCase()}.`, game);
      const k = Math.atan2(w.y - o.y, w.x - o.x); w.vx += Math.cos(k) * 160; w.vy += Math.sin(k) * 160;
      game.flash = Math.max(game.flash || 0, 0.4); addShake(game, 1);
    }
    return true;
  }
  const located = game.time - o.locatedAt < T.fresh;
  const [gx, gy] = trackerGuess(game, o, located ? T.lead : 0);
  if (located) { // it has you: follows, and gains
    o.steer(gx, gy, T.speedLocated * Math.max(w.stats.maxSpeed, Math.hypot(o.kvx, o.kvy)), dt, 3);
  } else { // always heading for the spot it is trying to scan (where it thinks you are) - slowing as it gets there
    const near = clamp(dist(o.x, o.y, gx, gy) / (o.length * 2), T.searchSpeed / T.speedSearch, 1);
    o.steer(gx, gy, T.speedSearch * w.stats.maxSpeed * near, dt, 2.5);
  }
  bite();
  return true;
}
function updateEnemyPings(game, dt = 1 / 60) {
  const T = CONFIG.tracker, w = game.whale;
  if (w.pingLitT > 0) w.pingLitT -= dt;
  if (!game.enemyPings) return;
  for (const p of game.enemyPings) {
    if (p.done || !w.alive) continue;
    const R = (game.time - p.t) * p.speed, d = dist(p.x, p.y, w.x, w.y);
    if (R < d) continue;
    p.done = true; // the front has passed you: hit or miss
    const tol = p.half + Math.atan2(60 * w.bodyScale(), Math.max(d, 1)); // your body's width as seen from the shark
    const o = p.owner;
    if (d <= p.r && Math.abs(angleDiff(p.dir, Math.atan2(w.y - p.y, w.x - p.x))) <= tol) {
      w.pingLitT = T.litTime; p.hit = true;
      if (o) o.hitStreak = (o.hitStreak || 0) + 1; // pings that found you in a row (3 = it launches at you)
      if (o && !o.dead && o.tracking) trackerKnow(game, o);
      if (game.sfx && game.sfx.enemyPing) game.sfx.enemyPing(1);
    } else if (o) o.hitStreak = 0; // a miss breaks the streak
  }
  game.enemyPings = game.enemyPings.filter(p => (game.time - p.t) * p.speed < p.r);
}
function drawEnemyPings(ctx, game, px) { // a narrow wave like your own beam, drawn after the darkness: you hear it
  const T = CONFIG.tracker, c = T.pingColor;
  for (const p of game.enemyPings || []) {
    const R = (game.time - p.t) * p.speed, f = R / p.r;
    if (R <= 0 || f >= 1) continue;
    const a = 0.85 * (1 - f) ** 1.3;
    ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
    ctx.lineWidth = 3 * px; ctx.beginPath(); ctx.arc(p.x, p.y, R, p.dir - p.half, p.dir + p.half); ctx.stroke();
    ctx.lineWidth = 1.2 * px; ctx.beginPath(); ctx.arc(p.x, p.y, R * 0.95, p.dir - p.half * 0.9, p.dir + p.half * 0.9); ctx.stroke();
    ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(a * 0.18).toFixed(3)})`; ctx.lineWidth = 1 * px; // faint cone edges
    ctx.beginPath();
    for (const s of [-1, 1]) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(p.dir + s * p.half) * R, p.y + Math.sin(p.dir + s * p.half) * R); }
    ctx.stroke();
  }
}

// ================================================================ kelp strands (CONFIG.kelp)
// Long strands of kelp in the upper ocean: anchored to shallow seabeds (rising toward the light) or drifting free in
// open water. They ECHO on sonar (solid kind 'flora') and block the rays behind them, so things hiding behind kelp
// stay unseen. They grow mostly at the stonefish's depths. Stonefish hide in them when you come close (stonefishHide).
function updateKelp(game, dt) {
  const K = CONFIG.kelp, V = viewRect(game), t = game.time;
  const list = game.kelp || (game.kelp = []);
  if (game.cosmic) { list.length = 0; return; }
  const span = V.x1 - V.x0, m = span * 0.6;
  for (let i = list.length - 1; i >= 0; i--) { const k = list[i]; if (k.x < V.x0 - m * 1.6 || k.x > V.x1 + m * 1.6) list.splice(i, 1); }
  const want = V.y0 > K.maxDepth + 400 ? 0 : Math.round(K.perScreenWidth * (span + 2 * m) / 1600);
  for (let n = 0; list.length < want && n < 6; n++) {
    const side = Math.random() < 0.5 ? -1 : 1, onScreen = list.length < want * 0.5 && !game.kelpSeeded;
    const x = onScreen ? rand(V.x0 - m, V.x1 + m) : (side < 0 ? rand(V.x0 - m, V.x0 - 50) : rand(V.x1 + 50, V.x1 + m));
    const floor = game.world.floorAt(x);
    if (floor < K.anchorFloor) { // a small forest on the shallow seabed, rising toward the surface
      // a natural cluster: the tallest strands in the middle, shorter ones toward the edges (clusterLayout)
      const top = rand(K.anchoredLen[0], K.anchoredLen[1]);
      for (const c of clusterLayout()) {
        const xx = x + c.off * K.forestWidth, fl = game.world.floorAt(xx);
        const len = Math.min(top * c.k, fl - 30);
        if (len > 30) { const kk = makeKelp(xx, fl, len, true); kk.wid *= 0.5 + 0.5 * c.k; list.push(kk); }
      }
    } else {
      const lo = K.floatDepth[0], hi = Math.random() < K.deepShare ? K.deepDepth : K.floatDepth[1]; // mostly the stonefish band
      const y = rand(lo, Math.min(hi, floor - 300));
      if (y > lo) list.push(makeKelp(x, y, rand(K.floatLen[0], K.floatLen[1]), false));
    }
  }
  game.kelpSeeded = true;
  for (const k of list) {
    if (!k.anchored) k.x += K.drift * Math.sin(t * 0.05 + k.ph) * dt;
    const pts = k.spine, n = K.segments;
    // a long flat leaf: anchored ones rise from the seabed and wave like a flag in the swell (the wave runs to the
    // tip); floating ones lie at a slowly changing angle, bobbing and rippling as they drift
    const ang = k.anchored ? -Math.PI / 2 : Math.PI / 2 + 0.8 * Math.sin(t * K.floatTurn + k.ph) + 0.4 * Math.sin(t * K.floatTurn * 2.3 + k.ph * 2);
    const bx = k.x, by = k.y + (k.anchored ? 0 : Math.sin(t * 0.25 + k.ph) * K.bob);
    const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
    for (let i = 0; i <= n; i++) {
      const f = i / n, sway = Math.sin(t * K.swaySpeed + k.ph + f * 2.2) * K.sway * f * (k.anchored ? 1 : 0.4);
      const wave = Math.sin(t * K.waveSpeed - f * K.waveK + k.ph) * K.wave * (k.anchored ? f : 0.3 + f * 0.7);
      const off = sway + wave + (k.anchored ? Math.sin(f * 3 + k.ph) * 12 : 0);
      pts[i][0] = bx + ux * f * k.len + nx * off; pts[i][1] = by + uy * f * k.len + ny * off;
    }
    pushKelp(game, k, dt); // the water the whale pushes bends it (CONFIG.flow)
    k.solid.poly = stripPoly(pts, k.wid * 0.6, k.wid * 0.25); refreshSolid(k.solid);
  }
}
function makeKelp(x, y, len, anchored) {
  const K = CONFIG.kelp, spine = [];
  for (let i = 0; i <= K.segments; i++) spine.push([x, y]);
  const k = { x, y, len, anchored, ph: rand(0, TAU), spine, wid: (anchored ? K.leafWidth : K.floatWidth) * rand(0.75, 1.25), col: K.colors[randInt(0, K.colors.length - 1)] };
  k.solid = makeSolid('flora', [], null); // echoes pale blue like other plants
  return k;
}
function kelpSolids(game) { return (game.kelp || []).map(k => k.solid); }
// A flat leaf along a spine: a ribbon that is narrow at the stem and the tip and twists as it waves - where it turns
// edge-on it narrows and darkens, so it reads as a flat blade turning in the water. `wf(f)` = width profile (0..1).
function drawLeaf(ctx, P, width, col, t, ph, wf, px) {
  const n = P.length - 1, L = [], R = [], sh = [];
  // level of detail (CONFIG.leafLod): a leaf that is small on screen gets fewer shaded quads, a tiny one a single shape
  let len = 0; for (let i = 1; i <= n; i++) len += Math.abs(P[i][0] - P[i - 1][0]) + Math.abs(P[i][1] - P[i - 1][1]);
  const LD = CONFIG.leafLod, sl = len / (px || 1), stride = sl < LD.one ? n : sl < LD.quarter ? 4 : sl < LD.half ? 2 : 1;
  for (let i = 0; i <= n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], f = i / n;
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const tw = Math.cos(t * 0.6 + ph + f * 2.4), w = width * wf(f) * (0.3 + 0.7 * Math.abs(tw)) / 2;
    const ruf = 1 + 0.12 * Math.sin(f * 40 + ph); // a ruffled edge
    L.push([P[i][0] + nx * w * ruf, P[i][1] + ny * w * ruf]); R.push([P[i][0] - nx * w, P[i][1] - ny * w]); sh.push(0.55 + 0.45 * Math.abs(tw));
  }
  const [r, g, b] = col;
  if (stride >= n) { // tiny on screen: one shape in the average shade, no midrib
    const k = sh.reduce((a, v) => a + v, 0) / sh.length;
    ctx.fillStyle = `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
    ctx.beginPath(); L.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    for (let i = n; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
    ctx.closePath(); ctx.fill(); return;
  }
  for (let i = 0; i < n; i += stride) { // shaded quads (lit face bright, edge-on dark)
    const j = Math.min(n, i + stride), k = (sh[i] + sh[j]) / 2, c = `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
    ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(L[i][0], L[i][1]);
    for (let q = i + 1; q <= j; q++) ctx.lineTo(L[q][0], L[q][1]);
    for (let q = j; q >= i; q--) ctx.lineTo(R[q][0], R[q][1]);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.strokeStyle = `rgba(${Math.min(255, r + 70)},${Math.min(255, g + 60)},${Math.min(255, b + 30)},0.55)`; ctx.lineWidth = Math.max(0.8, width * 0.06); // midrib
  ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
}
const KELP_SHAPE = f => Math.min(1, f * 6) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + f * 0.92)), 0.5); // thin stem, broad blade, pointed tip
function drawKelp(ctx, game, px) {
  const t = game.time;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const k of game.kelp || []) drawLeaf(ctx, k.spine, k.wid, k.col, t, k.ph, k.anchored ? KELP_SHAPE : f => Math.pow(Math.sin(Math.PI * (0.04 + f * 0.92)), 0.6), px);
  ctx.restore();
}
// Stonefish hide in kelp: when you come close they slip into the nearest strand (out of your jaws' reach, and the
// kelp swallows your sonar); once you have gone they settle back on the seabed.
function stonefishHide(f, dt, game) {
  const K = CONFIG.kelp, w = game.whale, near = w.alive && dist(f.x, f.y, w.x, w.y) < K.hideNotice + K.hideNoticePerSize * w.size;
  if (f.homeX === undefined) { f.homeX = f.x; f.homeY = f.y; }
  if (near && !f.kelp) { // pick the nearest strand within reach
    let best = null, bd = K.hideReach, bi = 1;
    for (const k of game.kelp || []) k.spine.forEach((p, i) => { const d = dist(f.x, f.y, p[0], p[1]); if (i > 0 && d < bd) { bd = d; best = k; bi = i; } });
    if (best) { f.kelp = best; f.kelpI = bi; } // tucks into the nearest part of the strand
  }
  if (f.kelp && !(game.kelp || []).includes(f.kelp)) { f.kelp = null; f.hidden = false; }
  if (f.kelp) {
    f.calmT = near ? K.calmTime : (f.calmT || 0) - dt;
    const target = f.calmT > 0 ? f.kelp.spine[f.kelpI] : [f.homeX, f.homeY];
    const dx = target[0] - f.x, dy = target[1] - f.y, d = Math.hypot(dx, dy);
    const step = Math.min(d, K.hideSpeed * dt);
    if (d > 1) { f.x += dx / d * step; f.y += dy / d * step; f.angle = Math.atan2(dy, dx); }
    f.hidden = f.calmT > 0 && d < 25;
    if (f.calmT <= 0 && d < 3) { f.kelp = null; f.hidden = false; f.angle = 0; } // back on the seabed
    f.updatePoly();
    return true;
  }
  return false;
}

// ================================================================ the call from below (CONFIG.deepCall)
// Down at the edge of your dive limit you sometimes hear something from deeper than you can ever swim: a long, low
// whale call, then a few clicks - and their sonar waves sweep up past you (pale arcs drawn after the darkness, your
// outline lighting up faintly as they pass). Pure atmosphere: nothing follows, it never shows what called.
function updateDeepCall(game, dt) {
  const D = CONFIG.deepCall, w = game.whale;
  if (w.deepLitT > 0) w.deepLitT -= dt;
  const calls = game.deepCalls || (game.deepCalls = []);
  for (const c of calls) if (!c.lit && w.alive && (game.time - c.t) * c.speed >= dist(c.x, c.y, w.x, w.y)) { c.lit = true; w.deepLitT = D.litTime; }
  game.deepCalls = calls.filter(c => (game.time - c.t) * c.speed < c.r);
  if (!w.alive || game.cosmic) return;
  const near = w.y * CONFIG.metersPerUnit > w.stats.maxDepth * D.nearLimit;
  game.deepCallT = (game.deepCallT ?? rand(D.first[0], D.first[1])) - (near ? dt : 0);
  if (!near || game.deepCallT > 0) return;
  game.deepCallT = rand(D.every[0], D.every[1]);
  const x = w.x + rand(-1, 1) * D.side * w.size, y = w.y + rand(D.below[0], D.below[1]) * w.size, d = dist(x, y, w.x, w.y);
  const dir = Math.atan2(w.y - y, w.x - x), speed = D.speed * w.size;
  for (let i = 0; i < D.clicks; i++) // the clicks: a train of arcs rising toward you, after the call
    game.deepCalls.push({ x, y, t: game.time + D.callTime + i * D.clickGap, speed, dir, half: D.coneDeg * Math.PI / 360, r: d * 1.6 + 400 * w.size });
  game.sfx.whaleCall && game.sfx.whaleCall(D.callTime, D.clicks, D.clickGap);
}
function drawDeepCall(ctx, game, px) {
  const D = CONFIG.deepCall, c0 = D.color, w = game.whale;
  for (const c of game.deepCalls || []) {
    const R = (game.time - c.t) * c.speed, f = R / c.r;
    if (R <= 0 || f >= 1) continue;
    const a = 0.55 * Math.sin(Math.min(1, f * 4) * Math.PI / 2) * (1 - f);
    ctx.strokeStyle = `rgba(${c0},${a.toFixed(3)})`; ctx.lineWidth = 2 * px;
    ctx.beginPath(); ctx.arc(c.x, c.y, R, c.dir - c.half, c.dir + c.half); ctx.stroke();
  }
  if (w.deepLitT > 0) { // the sound washes over you
    ctx.save(); ctx.strokeStyle = `rgba(${c0},${(0.6 * w.deepLitT / D.litTime).toFixed(3)})`; ctx.shadowColor = `rgba(${c0},0.6)`; ctx.shadowBlur = 10;
    drawWhaleModel(ctx, w, 'outline', px); ctx.restore();
  }
}

// ================================================================ the water the whale pushes (CONFIG.flow)
// Water velocity at (x, y) caused by the whale swimming: carried along near its body and pushed out to the sides
// (and ahead of the head), fading out within flow.radius x body scale. Returns [vx, vy] in units/s.
function whaleFlowAt(game, x, y) {
  const w = game.whale, F = CONFIG.flow;
  if (!w || !w.alive) return [0, 0];
  const sp = Math.hypot(w.vx, w.vy); if (sp < 1) return [0, 0];
  const R = F.radius * w.bodyScale(), [ax, ay, bx, by] = whaleAxis(w);
  const [cx, cy] = closestOnSeg(x, y, ax, ay, bx, by), dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
  if (d > R) return [0, 0];
  const k = (1 - d / R) * (1 - d / R), nx = d > 0.01 ? dx / d : 0, ny = d > 0.01 ? dy / d : 0;
  return [(w.vx * F.carry + nx * sp * F.spread) * k, (w.vy * F.carry + ny * sp * F.spread) * k];
}
// Kelp strands: each spine point has a little offset with its own velocity, dragged toward the water's motion and
// springing back slowly (underdamped), so a strand the whale swims past sways away and floats back.
function pushKelp(game, k, dt) {
  const F = CONFIG.flow, n = k.spine.length - 1;
  if (!k.off) k.off = k.spine.map(() => [0, 0, 0, 0]);
  const maxOff = k.len * F.kelpMax, w = game.whale;
  const near = w && w.alive && dist(k.x, k.y, w.x, w.y) < k.len + F.radius * w.bodyScale() * 2;
  let moving = near;
  for (let i = 0; i <= n; i++) {
    const o = k.off[i], f = i / n, c = k.anchored ? Math.pow(f, 1.2) : 0.6 + 0.4 * f; // anchored stems hold at the base
    const [wx, wy] = near ? whaleFlowAt(game, k.spine[i][0] + o[0], k.spine[i][1] + o[1]) : [0, 0];
    o[2] += ((wx * c - o[2]) * F.kelpDrag - o[0] * F.kelpSpring) * dt;
    o[3] += ((wy * c - o[3]) * F.kelpDrag - o[1] * F.kelpSpring) * dt;
    o[0] += o[2] * dt; o[1] += o[3] * dt;
    const l = Math.hypot(o[0], o[1]), cap = maxOff * Math.max(0.05, c);
    if (l > cap) { o[0] *= cap / l; o[1] *= cap / l; }
    if (l > 0.3 || Math.abs(o[2]) + Math.abs(o[3]) > 0.3) moving = true;
  }
  if (!moving) return;
  for (let i = 0; i <= n; i++) { k.spine[i][0] += k.off[i][0]; k.spine[i][1] += k.off[i][1]; }
  k.solid.poly = stripPoly(k.spine, k.wid * 0.6, k.wid * 0.25); refreshSolid(k.solid);
}

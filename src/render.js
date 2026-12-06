// Drawing. Order matters: world -> darkness overlay -> things the whale can "see" in the dark -> HUD.
// The camera zooms out as the whale grows: world drawing uses scale cam.z; line widths divide by z
// so lines stay the same thickness on screen.

const WATER_STOPS = () => [[0, '#3aa0d4'], [250, '#1f73a8'], [800, '#0d3f66'], [1800, '#06203a'], [CONFIG.world.depth, '#020b16']];
// The water's colour at depth y (and over a seabed at x: the green shallow tint), as [r, g, b] - so scenery can be
// painted opaque in exactly the water's tone
function waterRGB(y, game, x) {
  const st = WATER_STOPS(), hx = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  let c = hx(st[st.length - 1][1]);
  for (let i = 0; i < st.length - 1; i++) if (y <= st[i + 1][0]) { const f = clamp((y - st[i][0]) / (st[i + 1][0] - st[i][0]), 0, 1), a = hx(st[i][1]), b = hx(st[i + 1][1]);
    c = a.map((v, j) => v + (b[j] - v) * f); break; }
  c = c.map((v, j) => v + ([255, 170, 90][j] - v) * 0.05); // the warm daylight cast
  if (game && game.world.floorAt && x !== undefined) { const S = CONFIG.shallows, k = shallowK(game.world, x), a = S.alpha * k * k * (3 - 2 * k);
    c = c.map((v, j) => v + (S.color[j] - v) * a); }
  return c;
}
function buildGradients(ctx) {
  const D = CONFIG.world.depth, sky = CONFIG.world.skyHeight, g = {};
  g.sky = ctx.createLinearGradient(0, -sky, 0, 0);
  g.sky.addColorStop(0, '#6fa9d6'); g.sky.addColorStop(1, '#d9eef8');

  g.water = ctx.createLinearGradient(0, 0, 0, D);
  WATER_STOPS().forEach(([y, c]) => g.water.addColorStop(y / D, c));

  g.terrain = ctx.createLinearGradient(0, 0, 0, D);
  [[0, '#b3a26c'], [700, '#6e6649'], [1600, '#3b3d36'], [D, '#22262a']]
    .forEach(([y, c]) => g.terrain.addColorStop(y / D, c));

  g.dark = buildDark(ctx); g.darkK = DAYLIGHT.k;

  g.cosmicRock = ctx.createLinearGradient(0, 4000, 0, D + 800);
  g.cosmicRock.addColorStop(0, '#2a1f4a'); g.cosmicRock.addColorStop(0.4, '#171230'); g.cosmicRock.addColorStop(1, '#08060f');

  g.ray = ctx.createLinearGradient(0, 0, 0, 700);
  g.ray.addColorStop(0, 'rgba(255,255,230,0.14)'); g.ray.addColorStop(1, 'rgba(255,255,230,0)');
  return g;
}

// The darkness overlay follows the time of day (lightAt includes the daylight): cooler and darker at night.
function buildDark(ctx) {
  const D = CONFIG.world.depth, g = ctx.createLinearGradient(0, 0, 0, D), n = 1 - DAYLIGHT.k;
  for (let i = 0; i <= 40; i++) {
    const f = (i / 40) ** 2, y = f * D;
    const a = y >= CONFIG.light.blackBelow ? 1 : Math.min(CONFIG.light.maxDarkness, 1 - lightAt(y)); // no light at all down there
    g.addColorStop(f, `rgba(${Math.round(2 * n)},${Math.round(3 + 6 * n)},${Math.round(10 + 22 * n)},${a.toFixed(3)})`);
  }
  // pitch black exactly from blackBelow down (no gradient stop in between that would let light fade through)
  g.addColorStop(CONFIG.light.blackBelow / D, `rgba(${Math.round(2 * n)},${Math.round(3 + 6 * n)},${Math.round(10 + 22 * n)},1)`);
  return g;
}

// Sky (screen space, behind everything): a gradient through night, dawn, day and dusk, the sun and moon on their
// arcs, stars at night and drifting clouds tinted by the time of day.
const SKY_KEYS = [ // [dayT, top colour, horizon colour]
  [0.00, [6, 10, 28], [18, 30, 62]], [0.20, [16, 18, 52], [70, 50, 96]], [0.26, [54, 70, 130], [250, 160, 110]],
  [0.33, [70, 130, 200], [235, 205, 170]], [0.50, [64, 140, 214], [205, 232, 246]], [0.67, [70, 120, 190], [240, 200, 160]],
  [0.74, [60, 50, 110], [255, 130, 80]], [0.80, [22, 22, 60], [90, 50, 90]], [1.00, [6, 10, 28], [18, 30, 62]]];
function skyColors(t) {
  for (let i = 1; i < SKY_KEYS.length; i++) if (t <= SKY_KEYS[i][0]) {
    const A = SKY_KEYS[i - 1], B = SKY_KEYS[i], f = (t - A[0]) / (B[0] - A[0]);
    return [0, 1].map(j => A[j + 1].map((v, k) => Math.round(lerp(v, B[j + 1][k], f))));
  }
  return [SKY_KEYS[0][1], SKY_KEYS[0][2]];
}
// Is any part of the kraken (body or arms) inside the view? A cheap box test over its arm points.
function krakenInView(k, x0, x1, y0, y1) {
  const m = 400; // margin: mantle, arm width, lash
  if (k.x > x0 - m && k.x < x1 + m && k.y > y0 - m && k.y < y1 + m) return true;
  for (const a of k.armWorld || []) for (const p of a.pts) if (p[0] > x0 - m && p[0] < x1 + m && p[1] > y0 - m && p[1] < y1 + m) return true;
  return false;
}
const CLOUD_CACHE = new Map(); // cloud sprites by layer:cell (drawSky)
function drawSky(ctx, game, W, H) {
  const z = game.cam.z, horizon = (0 - game.cam.y) * z; // screen y of the water surface
  if (horizon + waveMax() * z <= 0) return; // (the sky still shows in the wave troughs)
  const S = CONFIG.sky, t = game.time, hy = Math.min(horizon, H), band = Math.min(horizon, H * 0.6);
  const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  // a soft pastel gradient: periwinkle above, lilac in the middle, a warm pearly glow at the horizon
  const top = horizon - CONFIG.world.skyHeight * z, g = ctx.createLinearGradient(0, Math.min(top, horizon - band * 1.2), 0, horizon);
  g.addColorStop(0, rgb(S.top)); g.addColorStop(0.55, rgb(S.mid)); g.addColorStop(1, rgb(S.horizon));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, Math.min(H, horizon + waveMax() * z + 2)); // down into the wave troughs
  // the sun: a big soft glow with slow, faint rays
  const sx = W * S.sunX - game.cam.x * z * 0.01 % W, sy = horizon - band * S.sunY;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, S.sunGlow);
  sg.addColorStop(0, 'rgba(255,250,235,0.7)'); sg.addColorStop(0.1, 'rgba(255,236,210,0.3)'); sg.addColorStop(0.45, 'rgba(255,210,220,0.08)'); sg.addColorStop(1, 'rgba(255,200,220,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, S.sunGlow, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,252,240,0.95)'; ctx.beginPath(); ctx.arc(sx, sy, 18, 0, TAU); ctx.fill();
  ctx.restore();
  // real-looking cumulus clouds in parallax layers: a cluster of puffs with a bright sunlit top, a shaded flat base
  for (let L = 0; L < S.cloudLayers; L++) {
    const depth = (L + 1) / S.cloudLayers, cell = 340 + 300 * depth, ox = game.cam.x * z * (0.05 + 0.2 * depth) - t * (2 + 5 * depth);
    for (let gx = Math.floor(ox / cell) - 1; gx <= Math.floor((ox + W) / cell) + 1; gx++) {
      const h = hash(gx, 21 + L * 7); if (h > 0.7) continue;
      const cx = gx * cell - ox + h * 160, base = horizon - (0.2 + 0.55 * hash(gx, 33 + L)) * band * (1.1 - depth * 0.3);
      const sc = (0.55 + 0.8 * hash(gx, 41 + L)) * (0.5 + 0.7 * depth), wid = (90 + 90 * hash(gx, 57)) * sc;
      if (base < -40) continue;
      // a body of overlapping puffs: a row along the flat base plus a few big towers on top
      const puffs = [], n = 7 + Math.floor(hash(gx, 63 + L) * 5), step = wid * 2 / (n - 1);
      for (let k = 0; k < n; k++) { const u = k / (n - 1), bump = Math.sin(u * Math.PI);
        const r = step * (0.85 + 0.5 * hash(gx * 3 + k, 11)) * (0.6 + 0.6 * bump);
        puffs.push([cx - wid + u * wid * 2, base - r * 0.55, r]); }
      const towers = 2 + Math.floor(hash(gx, 67 + L) * 3);
      for (let k = 0; k < towers; k++) { const u = 0.25 + 0.5 * hash(gx * 5 + k, 13), r = wid * (0.22 + 0.16 * hash(gx + k * 3, 17));
        puffs.push([cx - wid + u * wid * 2, base - r * 0.9 - wid * 0.12 * Math.sin(u * Math.PI), r]); }
      const al = 0.7 + 0.3 * depth;
      // each cloud is painted ONCE into a cached image (a radial gradient per puff every frame was slow), then blitted
      const key = L + ':' + gx, cache = CLOUD_CACHE;
      let spr = cache.get(key);
      if (!spr) {
        let top = base; for (const [, y, r] of puffs) top = Math.min(top, y - r);
        const ox0 = cx - wid * 2, oy0 = Math.floor(top) - 2, cw = Math.ceil(wid * 4), ch = Math.ceil(base - oy0) + 1;
        const cv = document.createElement('canvas'); cv.width = Math.max(1, cw); cv.height = Math.max(1, ch);
        const c2 = cv.getContext('2d'); c2.translate(-ox0, -oy0);
        c2.beginPath(); c2.rect(ox0, oy0, cw, base - oy0); c2.clip(); // flat base
        c2.fillStyle = 'rgb(200,194,222)'; // shaded body
        for (const [x, y, r] of puffs) { c2.beginPath(); c2.arc(x, y, r, 0, TAU); c2.fill(); }
        for (const [x, y, r] of puffs) { // sunlit tops: soft white, lit from above
          const lg = c2.createRadialGradient(x + r * 0.15, y - r * 0.35, 0, x + r * 0.15, y - r * 0.35, r * 1.05);
          lg.addColorStop(0, 'rgba(255,255,255,1)'); lg.addColorStop(0.6, 'rgba(250,248,252,0.85)'); lg.addColorStop(1, 'rgba(250,248,252,0)');
          c2.fillStyle = lg; c2.beginPath(); c2.arc(x, y, r, 0, TAU); c2.fill();
        }
        spr = { cv, dx: ox0 - cx, dy: oy0 - base };
        cache.set(key, spr); if (cache.size > 80) cache.delete(cache.keys().next().value); // keep it small
      }
      ctx.globalAlpha = al; ctx.drawImage(spr.cv, cx + spr.dx, base + spr.dy); ctx.globalAlpha = 1;
    }
  }
  // haze: drifting mist bands lying over the horizon
  for (let i = 0; i < S.mistBands; i++) {
    const y = horizon - band * (0.04 + 0.11 * i), hgt = band * (0.1 + 0.05 * i), drift = Math.sin(t * 0.05 + i * 1.9) * 40;
    const mg = ctx.createLinearGradient(0, y - hgt, 0, y + hgt);
    mg.addColorStop(0, 'rgba(255,236,240,0)'); mg.addColorStop(0.5, `rgba(255,236,240,${(0.22 - 0.04 * i).toFixed(3)})`); mg.addColorStop(1, 'rgba(255,236,240,0)');
    ctx.fillStyle = mg; ctx.fillRect(drift - 60, y - hgt, W + 120, hgt * 2);
  }
  // seagulls: little birds gliding and flapping across the sky in loose groups
  ctx.strokeStyle = 'rgba(60,62,80,0.8)'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < S.gulls; i++) {
    const spd = 18 + 22 * hash(i, 71), dir = hash(i, 73) < 0.5 ? -1 : 1, span = W + 400;
    const gx = (((hash(i, 75) * span + dir * t * spd - game.cam.x * z * 0.3) % span) + span) % span - 200;
    const gy = horizon - band * (0.35 + 0.5 * hash(i, 77)) + Math.sin(t * 0.4 + i) * 12;
    if (gy < 0 || gy > horizon - 8) continue;
    const flap = hash(i, 79) < 0.5 ? Math.sin(t * 7 + i * 2) : Math.sin(t * 7 + i * 2) * 0.25 + 0.3, ws = (6 + 4 * hash(i, 81)) * Math.max(0.6, z);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(gx - ws, gy - flap * ws * 0.6); ctx.quadraticCurveTo(gx - ws * 0.4, gy - ws * 0.35 - flap * ws * 0.3, gx, gy);
    ctx.quadraticCurveTo(gx + ws * 0.4, gy - ws * 0.35 - flap * ws * 0.3, gx + ws, gy - flap * ws * 0.6); ctx.stroke();
  }
}

function drawGame(game) {
  const ctx = game.ctx, W = game.cw, H = game.ch, t = game.time, z = game.cam.z;
  const VW = W / z, VH = H / z, px = 1 / z; // view size in world units; px = one screen pixel
  M3D_VIEW.px = px;
  const sh = game.shake || 0; // a violent bite shakes the view (screen px)
  const cx = game.cam.x + (sh ? rand(-sh, sh) * px : 0), cy = game.cam.y + (sh ? rand(-sh, sh) * px : 0);
  const x0 = cx, y0 = cy, x1 = cx + VW, y1 = cy + VH;
  const inView = (s, m = 0) => s.x1 > x0 - m && s.x0 < x1 + m && s.y1 > y0 - m && s.y0 < y1 + m;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(z, 0, 0, z, -cx * z, -cy * z);

  // --- Sky and water (or, after the ascension, outer space)
  const wy = game.cosmic ? y0 : Math.max(0, y0);
  if (game.cosmic) {
    drawNeonBack(ctx, game, x0, y0, x1, y1, px, t); // the White beyond the Veil (neon.js)
  } else {
  if (y0 < waveMax()) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); drawSky(ctx, game, W, H); ctx.setTransform(z, 0, 0, z, -cx * z, -cy * z);
    drawCoastLand(ctx, x0, x1, t, game.world, game);
  }
  // the water body: its top is the moving wave surface (waveY), so the sky shows in the troughs
  const seaPath = () => { ctx.beginPath();
    if (y0 < waveMax() + 1) { const st = Math.max(6, 5 * px); ctx.moveTo(x0 - st, y1);
      for (let x = x0 - st; x <= x1 + st; x += st) ctx.lineTo(x, waveY(x, t)); ctx.lineTo(x1 + st, y1); ctx.closePath(); }
    else ctx.rect(x0, wy, VW, y1 - wy); };
  seaPath(); ctx.fillStyle = game.grad.water; ctx.fill();
  // time of day in the water: warm sunlight by day, a cool blue cast at night
  const nk = 1 - DAYLIGHT.k;
  ctx.fillStyle = `rgba(${Math.round(lerp(255, 10, nk))},${Math.round(lerp(170, 30, nk))},${Math.round(lerp(90, 90, nk))},${(0.05 + 0.28 * nk).toFixed(3)})`;
  seaPath(); ctx.fill();
  drawShallowTint(ctx, game, seaPath, x0, x1, y0, y1);
  if (!game.neon && !game.cosmic) { ctx.save(); seaPath(); ctx.clip(); drawBackdrop(ctx, game, x0, x1, y0, y1, px); ctx.restore(); }

  // --- Sunlight breaking through the waves: shafts of light and the caustic net (drawn later, over the pixel art,
  // when the pixel-art look is on)
  drawWaterShading(ctx, game, x0, x1, y0, y1, px, t);
  if (!CONFIG.pixelArt.lightOver || !(CONFIG.pixelArt.on && !PIXEL.failed)) drawSurfaceLight(ctx, game, x0, x1, y0, y1, px, t, false); // in the pixel pipeline
  }

  // --- Terrain (cosmic rock in space)
  ctx.fillStyle = game.neon ? CONFIG.neon.rock : game.grad.terrain;
  for (const s of game.world.solids) {
    if (!inView(s)) continue;
    tracePoly(ctx, s.poly); ctx.fill();
  }
  if (!game.neon && !game.cosmic) { drawSeabedSkin(ctx, game, inView, x0, x1, y0, y1, px); drawShallowBubbles(ctx, game, x0, x1, y0, y1, px, t); }
  drawReefFish(ctx, game, inView); // behind the coral, so they can hide in it
  drawDecor(ctx, game.world.decor, x0, x1, t, game);
  if (!game.neon && !game.cosmic) drawSeabedGlow(ctx, game, x0, x1, y0, y1, px); // colour play over reef + ground

  if (game.neon) drawNeonHalos(ctx, game, inView, px); // neon edges on the white floor + a glow around every neon creature
  // --- Creatures, humans
  for (const p of game.prey) {
    if (p.tentacles) drawTrailTentacles(ctx, p, t); // (they reach far beyond the body)
    if (!inView(p.solid, 20)) continue;
    if (CONFIG.models3d.enabled && drawCreature3D(ctx, p, t, { color: p.sp.color })) continue;
    ctx.fillStyle = p.sp.color; tracePoly(ctx, p.poly); ctx.fill();
  }
  drawFaunaBodies(ctx, game, inView);
  drawPilots(ctx, game, inView); // little fish streaming along the big ones
  for (const o of game.orcas) {
    if (!inView(o.solid, 20)) continue;
    if (CONFIG.models3d.enabled && drawCreature3D(ctx, o, t, { color: '#16181c' })) continue;
    ctx.fillStyle = '#0c0d10'; tracePoly(ctx, o.poly); ctx.fill();
    ctx.fillStyle = '#e8eef0';
    tracePoly(ctx, transformShape(SHAPES.orcaEye, o.x, o.y, o.angle, o.scale)); ctx.fill();
    tracePoly(ctx, transformShape(SHAPES.orcaBelly, o.x, o.y, o.angle, o.scale)); ctx.fill();
  }
  ctx.strokeStyle = '#2b2630'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
  for (const cb of game.world.cables) {
    if (cb.x1 < x0 || cb.x0 > x1 || cb.y1 < y0 || cb.y0 > y1) continue;
    ctx.beginPath(); cb.line.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
  }
  if (game.kraken && krakenInView(game.kraken, x0, x1, y0, y1)) drawKrakenBody(ctx, game.kraken); // it was drawn even km away
  for (const sb of game.subs) { // submarines (3D hull) and their torpedoes
    if (!inView(sb.solid, 60)) continue;
    if (!(CONFIG.models3d.enabled && drawCreature3D(ctx, sb, t, { color: '#3d444c', belly: '#2b3036' }))) { ctx.fillStyle = '#3d444c'; tracePoly(ctx, sb.poly); ctx.fill(); }
  }
  drawKelp(ctx, game, px); // kelp strands (they swallow sonar)
  drawOutposts(ctx, game, inView, t); // anchored balloons and their divers
  drawWarships(ctx, game); // warships and their depth mines
  for (const tp of game.torpedoes) {
    ctx.fillStyle = '#5a6068'; tracePoly(ctx, tp.poly); ctx.fill();
    ctx.fillStyle = 'rgba(220,240,255,0.35)'; // bubble trail
    for (let k = 1; k <= 4; k++) { ctx.beginPath(); ctx.arc(tp.x - Math.cos(tp.angle) * 14 * k, tp.y - Math.sin(tp.angle) * 14 * k + Math.sin(t * 9 + k) * 2, 2 + k * 0.4, 0, TAU); ctx.fill(); }
  }
  for (const s of game.ships) drawShip(ctx, s);
  ctx.fillStyle = '#c9c2b0';
  for (const h of game.harpoons) {
    if (h.shell) { ctx.beginPath(); ctx.arc(h.x, h.y, 9, 0, TAU); ctx.fill(); continue; } // a cannon shell
    tracePoly(ctx, transformShape(SHAPES.harpoon, h.x, h.y, h.angle, h.lob ? CONFIG.ship.lobScale : 1)); ctx.fill();
    if (h.from) { // a diver's speargun line
      ctx.strokeStyle = 'rgba(220,210,180,0.45)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.from.x, h.from.y - 10); ctx.stroke();
    } else if (h.y > -10) { // rope back to the surface
      ctx.strokeStyle = 'rgba(220,210,180,0.5)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x - h.vx * 0.15, -5); ctx.stroke();
    }
  }

  // --- Whale (lit)
  const w = game.whale;
  const blink = w.invuln > 0 && Math.floor(t * 20) % 2 === 0;
  if (!blink) drawWhaleModel(ctx, w, 'fill', px);

  drawGore(ctx, game, px);
  if (!game.cosmic) drawDrift(ctx, game, px); // torn-off seagrass floating in the upper water

  // Marine snow: slow sinking specks, lit only where there is light (the darkness covers them deeper down)
  const sn = game.cosmic ? 1e9 : 110;
  ctx.fillStyle = 'rgba(225,240,250,0.35)';
  for (let gx = Math.floor(x0 / sn); gx <= Math.ceil(x1 / sn); gx++) {
    for (let gy = Math.max(0, Math.floor(y0 / sn) - 1); gy <= Math.ceil(y1 / sn); gy++) {
      const h = hash(gx * 3 + 1, gy * 7 - 2); if (h > 0.5) continue;
      const fall = (t * (4 + h * 6)) % sn;
      const sx = gx * sn + hash(gy, gx * 5) * sn + Math.sin(t * 0.5 + h * 20) * 6, sy = gy * sn + hash(gx, gy + 9) * sn + fall;
      if (sy < 4) continue;
      ctx.fillRect(sx, sy, 1.6 * px, 1.6 * px);
    }
  }

  // ================= DARKNESS =================
  if (game.neon) drawWhiteout(ctx, game, x0, y0, VW, VH); // beyond the Veil the 'darkness' is a white-out fog
  else {
    if (Math.abs(DAYLIGHT.k - game.grad.darkK) > 0.01) { game.grad.dark = buildDark(ctx); game.grad.darkK = DAYLIGHT.k; }
    const lights = collectLights(game, x0, x1, y0, y1);
    if (!lights.length) { ctx.fillStyle = game.grad.dark; ctx.fillRect(x0, wy, VW, y1 - wy); }
    else drawLitDarkness(ctx, game, lights, x0, wy, VW, y1 - wy, W, H, z, cx, cy);
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); drawDeepLightning(ctx, game, W, H); ctx.restore(); // ominous, dim, far away

  // The sea surface: the wave line, its bright underside and foam on the crests
  if (y0 < CONFIG.surface.sheen + waveMax() && !game.cosmic) drawSeaSurface(ctx, game, x0, x1, px, t);

  drawBeachBall(ctx, game); // a beach ball off the coast (CONFIG.beachBall)
  // Spout / particles
  for (const p of game.particles) {
    if (p.foam) { // flat white foam on the surface, fading as it spreads
      ctx.fillStyle = `rgba(240,248,255,${(0.55 * p.life / p.max).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, p.size, p.size * 0.22, 0, 0, TAU); ctx.fill(); continue;
    }
    ctx.fillStyle = p.spark ? `rgba(230,180,255,${(p.life / p.max).toFixed(3)})` : `rgba(235,245,255,${Math.min(1, p.life / p.max * (p.drop ? 1.3 : 1)) * (p.drop ? 0.85 : 0.7)})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
  }

  // Bioluminescent specks (also give a sense of motion in total darkness)
  const cs = 140;
  for (let gx = Math.floor(x0 / cs); gx <= Math.ceil(x1 / cs); gx++) {
    for (let gy = Math.max(2, Math.floor(y0 / cs)); gy <= Math.ceil(y1 / cs); gy++) {
      const h = hash(gx, gy); if (h > 0.55) continue;
      const bx = gx * cs + hash(gy, gx) * cs + Math.sin(t * 0.2 + h * 10) * 10;
      const by = gy * cs + hash(gx + 3, gy - 5) * cs;
      const fl = 0.5 + 0.5 * Math.sin(t * (0.6 + h * 2) + h * 50);
      const a = (1 - lightAt(by)) * fl * fl * 0.5;
      if (a < 0.03) continue;
      ctx.fillStyle = `rgba(120,255,220,${a.toFixed(3)})`; ctx.fillRect(bx, by, 2 * px, 2 * px);
    }
  }

  if (game.grab && game.grab.openT > 0) { // the opening: a gold ring shrinks to nothing - bite while it is in the sweet spot
    const G = CONFIG.grab, p = game.grab.prey, k = game.grab.openT / G.openingTime, R0 = p.length * 0.6 + 90 * px;
    const inSweet = k <= G.sweetSpot;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.setLineDash([6 * px, 6 * px]); ctx.lineWidth = 2 * px; // the sweet spot
    ctx.strokeStyle = `rgba(255,240,200,${inSweet ? 0.9 : 0.45})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, R0 * G.sweetSpot, 0, TAU); ctx.stroke();
    ctx.setLineDash([]); ctx.lineWidth = (inSweet ? 5 : 3) * px; // the shrinking ring
    ctx.strokeStyle = inSweet ? 'rgba(255,230,120,1)' : 'rgba(255,209,102,0.85)';
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1 * px, R0 * k), 0, TAU); ctx.stroke();
    ctx.restore();
  }
  if (game.kraken) drawKrakenLash(ctx, game.kraken, t, px);
  drawTorpedoNoise(ctx, game, px); // torpedoes are loud: always visible, even in the dark
  drawLobs(ctx, game, px); // long-range harpoons: a bright streak across the sky
  drawDeepCall(ctx, game, px); // the call from below: pale arcs rising past you
  drawWarLights(ctx, game, px); // depth-mine lights and explosions
  drawVeil(ctx, game, x0, x1, y0, y1, px, t); // the barrier at the bottom (neon.js)
  drawRadGlow(ctx, game, px); // radioactive whale: neon green aura, wider per fish eaten
  drawOutpostEnergy(ctx, game, px); // the balloons' cosmic energy, pulsing up the envelope
  drawToxic(ctx, game, px); // glowing leaks from radioactive barrels
  drawMineLights(ctx, game, px); // sea mines blink a faint red warning light
  drawDeepSun(ctx, game, px); // a small dim sun swirling in the deepest water
  drawGobble(ctx, game, px); // your little follower
  drawEnemyPings(ctx, game, px); // the Goblin Shark pinging you back
  drawAlgae(ctx, game, px); // glowing plankton in the deep, flashing where you push through it
  drawGlows(ctx, game, x0, x1, y0, y1, px);
  // Pixel-art look (pixel.js) over everything drawn so far. The LINE renders below - the self-outline, holograms and
  // sonar echo lines - are drawn after it at full resolution, so thin lines stay sharp and easy to see.
  ctx.save(); pixelPass(ctx, game, W, H); ctx.restore();
  // light on the water (sun shafts, caustics) is layered ON TOP of the pixel art, faded with depth like the darkness did
  if (CONFIG.pixelArt.lightOver && PIXEL.gl && CONFIG.pixelArt.on && !game.cosmic) drawSurfaceLight(ctx, game, x0, x1, y0, y1, px, t, true);
  // the LINE renders go on their own layer and get a finer pixel pass of their own (pixel.js), so they stay readable
  const lc = pixelLineLayer(ctx, game, W, H) || ctx;
  // Faint self-outline so the player can find themself in the dark
  const selfA = game.cosmic ? 0.3 : 0.5 * (1 - lightAt(w.y));
  if (selfA > 0.02 && !blink) {
    lc.strokeStyle = `rgba(150,180,210,${selfA})`;
    drawWhaleModel(lc, w, 'outline', px);
  }
  if (w.pingLitT > 0 && !blink) { // the Goblin Shark's ping just found you: you light up in its colour
    const c = CONFIG.tracker.pingColor, k = Math.min(1, w.pingLitT / CONFIG.tracker.litTime);
    lc.save(); lc.shadowColor = `rgba(${c[0]},${c[1]},${c[2]},${k.toFixed(3)})`; lc.shadowBlur = 14;
    lc.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(0.95 * k).toFixed(3)})`;
    drawWhaleModel(lc, w, 'outline', px); drawWhaleModel(lc, w, 'outline', px * 0.6);
    lc.restore();
  }

  drawModels(lc, game, px);
  drawSonar(lc, game, px);
  if (lc !== ctx) pixelLinePass(ctx, game, W, H);

  // Floating "+EP" texts
  ctx.textAlign = 'center'; ctx.font = `bold ${14 * px}px system-ui, sans-serif`;
  for (const p of game.popups) {
    ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, p.life);
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'left';

  // ================= SCREEN SPACE =================
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // soft vignette: the water closes in at the edges
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, 'rgba(0,4,10,0)'); vg.addColorStop(1, 'rgba(0,4,10,0.45)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  drawSpeech(ctx, game, W, H);
  drawTalk(ctx, game, W, H); // saying a word back: the wave, the pulse and your pitch dot (talk.js)
  if (game.whale.poisonT > 0) { // poisoned: a sickly green pulse at the edges
    const pa = 0.12 + 0.08 * Math.sin(game.time * 4), pg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.72);
    pg.addColorStop(0, 'rgba(120,200,40,0)'); pg.addColorStop(1, `rgba(120,200,40,${pa.toFixed(3)})`);
    ctx.fillStyle = pg; ctx.fillRect(0, 0, W, H);
  }
  if (game.flash > 0) { // taking damage: a faint red tint at the screen edges only, the centre stays clear
    const D = CONFIG.damageFx, hg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * D.inner, W / 2, H / 2, Math.max(W, H) * 0.72);
    hg.addColorStop(0, 'rgba(150,20,25,0)'); hg.addColorStop(1, `rgba(150,20,25,${(game.flash * D.alpha).toFixed(3)})`);
    ctx.fillStyle = hg; ctx.fillRect(0, 0, W, H);
  }
  drawHUD(ctx, game);
  updateCursor(game);
}

// The darkness with light sources cut out of it (anglerfish lures): drawn on an offscreen canvas, holes punched with
// destination-out, then laid over the world. The lit world drawing shows through the holes.
function drawLitDarkness(ctx, game, lights, x, y, w, h, W, H, z, cx, cy) {
  let oc = game.darkCanvas;
  if (!oc) { oc = game.darkCanvas = document.createElement('canvas'); game.darkCtx = oc.getContext('2d'); }
  if (oc.width !== W || oc.height !== H) { oc.width = W; oc.height = H; }
  const o = game.darkCtx;
  if (!game.darkOffGrad || Math.abs(game.darkOffK - DAYLIGHT.k) > 0.01) { game.darkOffGrad = buildDark(o); game.darkOffK = DAYLIGHT.k; }
  o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, W, H);
  o.setTransform(z, 0, 0, z, -cx * z, -cy * z);
  o.globalCompositeOperation = 'source-over';
  o.fillStyle = game.darkOffGrad; o.fillRect(x, y, w, h);
  o.globalCompositeOperation = 'destination-out';
  for (const L of lights) {
    const g = o.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
    g.addColorStop(0, `rgba(0,0,0,${(0.92 * L.a).toFixed(3)})`); g.addColorStop(0.45, `rgba(0,0,0,${(0.55 * L.a).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    o.fillStyle = g; o.beginPath(); o.arc(L.x, L.y, L.r, 0, TAU); o.fill();
  }
  o.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(oc, 0, 0); ctx.restore();
  // the light's own colour, intense: what it lights takes its hue ('color' blend keeps the brightness), plus a haze
  const LT = CONFIG.lightTint;
  ctx.save();
  for (const L of lights) {
    const c = L.color || [150, 255, 200];
    ctx.globalCompositeOperation = 'color';
    const g = ctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
    g.addColorStop(0, `rgba(${c},${(LT.tint * L.a).toFixed(3)})`); g.addColorStop(0.6, `rgba(${c},${(LT.tint * 0.7 * L.a).toFixed(3)})`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(L.x, L.y, L.r, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    glowDot(ctx, L.x, L.y, L.r * 0.9, c, LT.haze * L.a);
  }
  ctx.restore();
  drawLitCreatures(ctx, game, lights); // whatever swims in the light is lit by it
}

function drawCosmos(ctx, game, W, H, t) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a0620'); bg.addColorStop(1, '#03020c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  cosmosLayer(game, W, H, 0.04, 650, (x, y, h) => { // nebulae
    if (h > 0.6) return;
    const c = COSMOS_COLORS[Math.floor(h * 97) % COSMOS_COLORS.length], r = 350 + h * 700;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},0.2)`); g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  });
  cosmosLayer(game, W, H, 0.07, 46, (x, y, h) => { // far stars
    if (h > 0.6) return;
    const a = 0.35 + 0.35 * Math.sin(t * (0.5 + h * 3) + h * 90);
    ctx.fillStyle = `rgba(220,230,255,${a.toFixed(3)})`; ctx.fillRect(x, y, 1 + (h > 0.5 ? 1 : 0), 1 + (h > 0.5 ? 1 : 0));
  });
  cosmosLayer(game, W, H, 0.11, 620, (x, y, h) => { // spiral galaxies
    if (h > 0.4) return;
    const c = COSMOS_COLORS[Math.floor(h * 311) % COSMOS_COLORS.length], sc = 0.7 + h * 3.5;
    ctx.save(); ctx.translate(x, y); ctx.rotate(h * 20); ctx.scale(sc, sc * 0.45);
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 60);
    core.addColorStop(0, 'rgba(255,245,230,0.5)'); core.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, 60, 0, TAU); ctx.fill();
    for (let arm = 0; arm < 2; arm++) for (let k = 0; k < 110; k++) {
      const a = k * 0.075 + arm * Math.PI + t * 0.01, r = 6 + k * 1.15;
      ctx.fillStyle = `rgba(${c[0] + 60},${c[1] + 60},${c[2] + 60},${(0.28 * (1 - k / 110)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 4.5 - k * 0.03, 0, TAU); ctx.fill();
    }
    ctx.restore();
  });
  ctx.restore();
  cosmosLayer(game, W, H, 0.18, 700, (x, y, h, gx, gy) => { // planets
    if (h > 0.28) return;
    const r = 25 + h * 600, c = COSMOS_COLORS[(gx * 3 + gy * 5 + 99) % COSMOS_COLORS.length];
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, `rgb(${Math.min(255, c[0] + 90)},${Math.min(255, c[1] + 90)},${Math.min(255, c[2] + 90)})`);
    g.addColorStop(0.7, `rgb(${c[0] * 0.55 | 0},${c[1] * 0.55 | 0},${c[2] * 0.55 | 0})`); g.addColorStop(1, 'rgb(8,6,18)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    if (hash(gx, gy + 77) > 0.5) { // rings
      ctx.strokeStyle = `rgba(${c[0] + 80},${c[1] + 80},${c[2] + 80},0.45)`; ctx.lineWidth = Math.max(2, r * 0.07);
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.8, r * 0.45, -0.3, 0, TAU); ctx.stroke();
    }
  });
  cosmosLayer(game, W, H, 0.3, 150, (x, y, h) => { // near stars, a few with a flare
    if (h > 0.35) return;
    const a = 0.6 + 0.4 * Math.sin(t * (1 + h * 4) + h * 40);
    ctx.fillStyle = `rgba(255,250,240,${a.toFixed(3)})`; ctx.beginPath(); ctx.arc(x, y, 1 + h * 3, 0, TAU); ctx.fill();
    if (h < 0.05) { ctx.fillRect(x - 8, y - 0.5, 16, 1); ctx.fillRect(x - 0.5, y - 8, 1, 16); }
  });
}

// ---------------------------------------------------------------- gore (a kill: blood clouds + flesh chunks)
// Lit world drawing, so it is hidden by the darkness in the deep; there it is seen only through sonar echoes
// (Game.echoGore).
function drawGore(ctx, game, px) {
  // blood: soft dark-red blobs made of a few wobbling lobes, swelling and fading as they spread
  for (const b of game.gore.blobs) {
    if (b.age < 0) continue;
    const f = b.age / b.life, R = b.r * (0.5 + 0.8 * Math.sqrt(f)), a = 0.55 * (1 - f) * (1 - f * 0.5);
    for (const L of b.lobes) {
      const wob = 1 + 0.12 * Math.sin(game.time * 1.3 + L.ph);
      const x = b.x + L.ox * R, y = b.y + L.oy * R, r = R * L.s * wob;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (b.ink) { // squid ink: a dense blue-black cloud
        g.addColorStop(0, `rgba(8,10,22,${(a * 1.4).toFixed(3)})`); g.addColorStop(0.6, `rgba(10,12,26,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(10,12,26,0)');
      } else {
        g.addColorStop(0, `rgba(105,6,14,${a.toFixed(3)})`); g.addColorStop(0.55, `rgba(90,4,12,${(a * 0.8).toFixed(3)})`);
        g.addColorStop(1, 'rgba(70,2,8,0)');
      }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }
  // ship wreckage
  for (const k of game.gore.chunks) {
    const a = Math.min(1, (k.life - k.age) / 1.5);
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.rot); ctx.globalAlpha = a;
    ctx.fillStyle = k.color; ctx.beginPath();
    k.shape.forEach(([sx, sy], i) => i ? ctx.lineTo(sx * k.r, sy * k.r) : ctx.moveTo(sx * k.r, sy * k.r));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- water shading
// Drawn before the darkness overlay, so it only shows where there is light.
// Caustics: shimmering light bands just under the surface. Haze: big soft light/dark patches drifting slowly
// at half camera speed (parallax), so open water has depth and texture instead of a flat gradient.
// A fill whose alpha fades smoothly with depth: thin strips (~3 screen px) whose edges sit exactly on device pixels,
// so they never overlap or leave seams (overlapping strips under 'lighter' drew bright horizontal lines).
// alphaAt(f) gets f = 0 at top .. 1 at bottom and must be smooth in f.
function fadeBands(ctx, xa, xb, top, bottom, y0, y1, alphaAt) {
  const T = ctx.getTransform(), sy = T.d, oy = T.f; if (!(sy > 0)) return;
  const toS = y => y * sy + oy, toW = Y => (Y - oy) / sy;
  const Ya = Math.round(toS(Math.max(top, y0 - 2))), Yb = Math.round(toS(Math.min(bottom, y1 + 2)));
  for (let Y = Ya; Y < Yb; Y += 3) {
    const Y2 = Math.min(Y + 3, Yb), wa = toW(Y), wb = toW(Y2);
    const a = alphaAt(clamp(((wa + wb) / 2 - top) / (bottom - top), 0, 1)); if (a <= 0.001) continue;
    ctx.globalAlpha = a; ctx.fillRect(xa, wa, xb - xa, wb - wa);
  }
}
function drawWaterShading(ctx, game, x0, x1, y0, y1, px, t) {
  // haze (parallax: drawn in a frame that moves at half the camera speed)
  const HZ = 1100, par = 0.5, ox = game.cam.x * par, oy = game.cam.y * par;
  for (let gx = Math.floor((x0 - ox) / HZ) - 1; gx <= Math.ceil((x1 - ox) / HZ); gx++) {
    for (let gy = Math.floor((y0 - oy) / HZ) - 1; gy <= Math.ceil((y1 - oy) / HZ); gy++) {
      const h = hash(gx + 41, gy - 17);
      const bx = gx * HZ + hash(gy, gx + 3) * HZ + ox + Math.sin(t * 0.05 + h * 9) * 120;
      const by = gy * HZ + hash(gx - 8, gy) * HZ + oy;
      if (by < 0) continue;
      const r = 450 + h * 500, light = h > 0.5;
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, r);
      g.addColorStop(0, light ? 'rgba(140,210,240,0.07)' : 'rgba(0,12,28,0.12)');
      g.addColorStop(1, light ? 'rgba(140,210,240,0)' : 'rgba(0,12,28,0)');
      ctx.fillStyle = g; ctx.fillRect(bx - r, Math.max(0, by - r), 2 * r, 2 * r);
    }
  }
}

// Shallow water: how shallow the seabed under x is (1 = fully shallow, 0 = open water)
function shallowK(world, x) {
  const S = CONFIG.shallows; return clamp((S.none - world.floorAt(x)) / (S.none - S.full), 0, 1);
}
// Over shallow seabeds the water turns a rich green (a horizontal gradient sampled from the floor across the view)
function drawShallowTint(ctx, game, seaPath, x0, x1, y0, y1) {
  const S = CONFIG.shallows, w = game.world;
  if (y0 > S.none || !w.floorAt) return;
  const n = Math.min(120, Math.ceil((x1 - x0) / S.sample) + 1), ks = []; let any = false;
  for (let i = 0; i <= n; i++) { const k = shallowK(w, x0 + (x1 - x0) * i / n); ks.push(k); if (k > 0) any = true; }
  if (!any) return;
  const g = ctx.createLinearGradient(x0, 0, x1, 0), [r, gg, b] = S.color;
  ks.forEach((k, i) => g.addColorStop(i / n, `rgba(${r},${gg},${b},${(S.alpha * k * k * (3 - 2 * k)).toFixed(3)})`));
  seaPath(); ctx.fillStyle = g; ctx.fill();
  // a light, sunlit green glow on top near the surface, fading out by deepFade
  ctx.save(); seaPath(); ctx.clip();
  const m = ctx.createLinearGradient(x0, 0, x1, 0);
  ks.forEach((k, i) => m.addColorStop(i / n, `rgba(150,235,150,${(0.16 * k).toFixed(3)})`));
  ctx.fillStyle = m; ctx.globalCompositeOperation = 'lighter';
  fadeBands(ctx, x0, x1, 0, S.deepFade, y0, y1, f => 1 - f);
  ctx.restore();
}
// Underwater parallax (CONFIG.backdrop): far-off seabed ridges in layers behind the real terrain. Each layer moves
// slower than the camera (par: 0 = fixed in the distance, 1 = like the world) and is faded into the water colour, so
// the ocean has depth instead of being flat. Pure scenery: its own noise (never the real seabed ahead), no collision,
// drawn before the darkness - so it shows nothing in the dark and leaks nothing.
function drawBackdrop(ctx, game, x0, x1, y0, y1, px) {
  const B = CONFIG.backdrop; if (!B || !B.on) return;
  const ccx = (x0 + x1) / 2, ccy = (y0 + y1) / 2, step = Math.max(B.step, 4 * px);
  const hill = (u, s) => Math.sin(u / 900 + s) * 0.36 + Math.sin(u / 410 + s * 2.3) * 0.3 + Math.sin(u / 180 + s * 4.1) * 0.2 + Math.sin(u / 68 + s * 7.7) * 0.07 +
    (0.5 - Math.abs(Math.sin(u / 260 + s * 3.3))) * B.crag; // crag: sharp ridges between the round hills
  // pass 1: every layer's ridge line (so a layer is only filled down to where the nearer one covers it - less overdraw)
  const lay = B.layers.map(L => {
    const ox = ccx * (1 - L.par), oy = ccy * (1 - L.par) * B.vertical; // shift so it moves at par x the camera
    const ridge = x => { const u = (x - ox) / L.scale; // the layer's own coordinate
      // a seabed, not mountains: broad hills flattened into plateaus (terrace), and now and then a rock outcrop
      let h = 0.5 + hill(u, L.seed); { const f = h * B.terraces, i = Math.floor(f), r = f - i, e = r * r * (3 - 2 * r); h = lerp(h, (i + e * e * (3 - 2 * e)) / B.terraces, B.terrace); } // soft ledges
      const y = L.depth + oy - L.height * h - Math.max(0, hill(u * 0.37, L.seed + 9) - B.outcropFrom) * L.peaks;
      return y > B.minDepth + 120 ? y : B.minDepth + 120 * Math.exp((y - B.minDepth - 120) / 120); }; // eases in above minDepth
    const pts = []; let top = Infinity, low = -Infinity;
    for (let x = x0 - step; x <= x1 + step; x += step) { const y = ridge(x); pts.push(x, y); if (y < top) top = y; if (y > low) low = y; }
    return { L, ox, ridge, pts, top, low };
  });
  for (let li = 0; li < lay.length; li++) { // far first
    const { L, ox, ridge, pts, top } = lay[li];
    if (top > y1) continue;
    const bottom = Math.min(y1 + 10, li + 1 < lay.length ? lay[li + 1].low + 4 * px : Infinity); // hidden below this
    if (B.glow && B.glow.alpha > 0) { // a faint halo above the ridge (the layer's fill covers its lower half), so each
      // layer is lifted off the one behind it - drawn as a few soft strokes, widest and faintest first
      const G = B.glow; ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = `rgb(${G.color})`;
      ctx.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? ctx.lineTo(pts[i], pts[i + 1]) : ctx.moveTo(pts[i], pts[i + 1]);
      for (let q = G.passes; q >= 1; q--) { ctx.globalAlpha = G.alpha / G.passes; ctx.lineWidth = G.width * 2 * q / G.passes * px; ctx.stroke(); }
      ctx.restore(); }
    ctx.beginPath(); ctx.moveTo(x0 - step, bottom);
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], Math.min(bottom, pts[i + 1]));
    ctx.lineTo(x1 + step, bottom); ctx.closePath();
    // OPAQUE: the water's own colour at that depth, darkened the nearer the layer is (water haze = distance), so a
    // front layer fully hides the ones behind it - no see-through overlaps
    const dark = B.color.split(',').map(Number), tone = (y, a) => waterRGB(y, game, ccx).map((v, j) => Math.round(v + (dark[j] - v) * Math.min(1, a)));
    const cTop = tone(top, L.alpha), cBot = tone(top + L.fade, L.alpha * B.deepen);
    const g = ctx.createLinearGradient(0, top, 0, top + L.fade);
    g.addColorStop(0, `rgb(${cTop})`); g.addColorStop(1, `rgb(${cBot})`);
    ctx.fillStyle = g; ctx.fill(); L._rgb = cTop;
    drawBackdropLife(ctx, game, B, L, ridge, ox, x0, x1, px); // distant kelp, coral fans and boulders, same colour
    if (L.rim > 0) { // the ridge line catches a little light from above
      ctx.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? ctx.lineTo(pts[i], pts[i + 1]) : ctx.moveTo(pts[i], pts[i + 1]);
      ctx.strokeStyle = `rgba(${B.rimColor},${L.rim})`; ctx.lineWidth = 2.5 * px; ctx.stroke();
    }
  }
}
// Seabed life on a backdrop layer: silhouettes of kelp, coral fans, sponges and boulders standing on its ridge, in
// the layer's own single colour (so the far seabed stays one tone). Placed by hash in the layer's coordinates, so
// they scroll with the layer.
function drawBackdropLife(ctx, game, B, L, ridge, ox, x0, x1, px) {
  const D = B.life, gap = D.gap * L.scale, sz = D.size * L.scale, t = game.time;
  if (sz < 3 * px) return;
  const hash = k => { const v = Math.sin(k * 12.9898 + L.seed * 78.233) * 43758.5453; return v - Math.floor(v); };
  const fine = sz > 10 * px; // fewer bends and branches when they are small on screen
  ctx.fillStyle = ctx.strokeStyle = `rgb(${L._rgb})`; ctx.lineCap = 'round'; // the layer's own solid colour
  ctx.lineWidth = Math.max(px, sz * 0.055);
  // batched: every stalk and branch goes into ONE stroke path and every sponge/boulder into ONE fill path
  const st = new Path2D(), fl = new Path2D();
  for (let k = Math.floor((x0 - ox) / gap) - 1; k <= Math.ceil((x1 - ox) / gap) + 1; k++) {
    const h = hash(k); if (h > D.density) continue;
    const h2 = hash(k + 0.5), x = ox + (k + h2 * 0.8) * gap, y = ridge(x) + sz * 0.15, s = sz * (0.55 + hash(k + 0.25) * 0.9);
    const kind = h2 < 0.4 ? 'kelp' : h2 < 0.62 ? 'fan' : h2 < 0.8 ? 'sponge' : 'rock';
    if (kind === 'kelp') { // a few tall swaying stalks
      const Q = fine ? 6 : 3;
      for (let j = 0; j < 3; j++) { const hh = s * (1.1 + hash(k + j) * 1.0), bx = x + (j - 1) * s * 0.22;
        st.moveTo(bx, y);
        for (let q = 1; q <= Q; q++) { const qq = q * 6 / Q; st.lineTo(bx + Math.sin(t * 0.7 + k + j + qq * 0.6) * s * 0.06 * qq, y - hh * q / Q); } }
    } else if (kind === 'fan') { // a branching sea fan
      const br = (bx, by, a, len, d) => { const ex = bx + Math.cos(a) * len, ey = by + Math.sin(a) * len;
        st.moveTo(bx, by); st.lineTo(ex, ey);
        if (d > 0) { br(ex, ey, a - 0.45, len * 0.72, d - 1); br(ex, ey, a + 0.45, len * 0.72, d - 1); } };
      br(x, y, -Math.PI / 2 + (h2 - 0.5) * 0.3, s * 0.55, fine ? 3 : 2);
    } else if (kind === 'sponge') { // barrel sponges / tube clusters
      for (let j = 0; j < 3; j++) { const w = s * (0.16 + hash(k + j * 3) * 0.1), hh = s * (0.5 + hash(k + j * 7) * 0.7);
        fl.rect(x + (j - 1) * s * 0.3 - w / 2, y - hh, w, hh + s * 0.2); }
    } else { // a boulder half sunk in the sand
      fl.moveTo(x + s * 0.6, y); fl.ellipse(x, y, s * 0.6, s * 0.38, 0, 0, Math.PI, true); fl.closePath();
    }
  }
  ctx.stroke(st); ctx.fill(fl);
}
// A colour overlay along the seabed (CONFIG.seabed.overlay): bands that follow the floor - warm coral light in the
// water just above it, rose then violet sinking into the ground - blended with 'soft-light' so the reef and the sand
// answer the blue-green water instead of turning grey. Nested bands (no gradients), so no seams between columns.
function drawSeabedGlow(ctx, game, x0, x1, y0, y1, px) {
  const O = CONFIG.seabed.overlay, w = game.world;
  if (!O || !O.on || !w.floorAt) return;
  const step = Math.max(O.step, 6 * px), xs = [], fs = [];
  for (let x = Math.floor(x0 / step) * step - step; x <= x1 + step; x += step) { xs.push(x); fs.push(w.floorAt(x)); }
  if (Math.min(...fs) - O.height > y1 || Math.max(...fs) + O.depth < y0) return;
  ctx.save(); ctx.globalCompositeOperation = O.mode;
  const bands = O.bands, n = bands.length;
  for (let i = 0; i < n; i++) {
    const [a, b, col, al] = bands[i]; // offsets from the floor (negative = up in the water), colour, alpha
    let k = 1; // dimmer with depth, so the abyss floor isn't lit up (it stays under the darkness anyway)
    const fade = f => k = Math.max(O.minK, 1 - Math.max(0, f - O.fullTo) / O.fadeOver);
    ctx.beginPath();
    xs.forEach((x, j) => j ? ctx.lineTo(x, fs[j] + a) : ctx.moveTo(x, fs[j] + a));
    for (let j = xs.length - 1; j >= 0; j--) ctx.lineTo(xs[j], fs[j] + b);
    fade(fs[Math.floor(fs.length / 2)]);
    ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(al * k * O.alpha).toFixed(3)})`; ctx.fill();
  }
  ctx.restore();
}
// Bubbles in the shallows: streams rising from the seabed (vents, coral, sand) and loose bubbles drifting up.
// Procedural (positions come from hashes and time), so they cost no state.
function drawShallowBubbles(ctx, game, x0, x1, y0, y1, px, t) {
  const S = CONFIG.shallows, w = game.world;
  if (!S.bubbles || y0 > S.none || y1 < 0) return;
  // batched: bubbles are collected into a few paths by alpha bucket (one fill + one rim + one highlight per bucket)
  // instead of three draw calls each - they were one of the costliest things to draw in the shallows
  const NB = 6, body = [], hi = [];
  for (let i = 0; i < NB; i++) { body.push(new Path2D()); hi.push(new Path2D()); }
  const bub = (x, y, r, a) => {
    if (a <= 0.02) return;
    r = Math.max(r, 0.9 * px); const i = Math.min(NB - 1, Math.floor(a * NB));
    body[i].moveTo(x + r, y); body[i].arc(x, y, r, 0, TAU);
    if (r > 1.6 * px) { const hx = x - r * 0.35, hy = y - r * 0.35; hi[i].moveTo(hx + r * 0.3, hy); hi[i].arc(hx, hy, r * 0.3, 0, TAU); } // a highlight only where it shows
  };
  ctx.save(); ctx.lineWidth = Math.max(0.5, 0.8 * px);
  // streams
  for (let gx = Math.floor(x0 / S.streamGap) - 1; gx <= Math.ceil(x1 / S.streamGap) + 1; gx++) {
    if (hash(gx, 5.1) > S.streamChance) continue;
    const x = (gx + hash(gx, 8.3)) * S.streamGap, k = shallowK(w, x); if (k <= 0.05) continue;
    const fl = w.floorAt(x), period = fl / (S.rise * (0.7 + 0.6 * hash(gx, 2.9)));
    for (let j = 0; j < S.perStream; j++) {
      const ph = ((t / period + j / S.perStream + hash(gx, j)) % 1 + 1) % 1, y = fl - 4 - ph * (fl - 4);
      if (y < y0 - 10 || y > y1 + 10) continue;
      const r = (0.8 + 2.4 * ph) * (0.7 + 0.6 * hash(j, gx));
      bub(x + Math.sin(t * 2.3 + j * 1.7 + gx) * (1.5 + 4 * ph), y, r, k * (ph > 0.93 ? (1 - ph) / 0.07 : 1));
    }
  }
  // loose bubbles, drifting up through the water
  const C = 100;
  for (let gx = Math.floor(x0 / C); gx <= Math.ceil(x1 / C); gx++) {
    const k = shallowK(w, gx * C + C / 2); if (k <= 0.05) continue;
    const fl = w.floorAt(gx * C + C / 2);
    for (let gy = Math.max(0, Math.floor(y0 / C)); gy <= Math.min(Math.ceil(y1 / C), Math.ceil(fl / C)); gy++) {
      const cnt = Math.floor(S.loose * k * 3 * hash(gx, gy + 0.5) + 0.5);
      for (let j = 0; j < cnt; j++) {
        const sp = S.rise * (0.4 + 0.5 * hash(gx + j, gy)), ph = ((hash(gy, gx + j * 3) - t * sp / C) % 1 + 1) % 1;
        const y = gy * C + ph * C, x = gx * C + hash(gx * 3 + j, gy) * C + Math.sin(t * 1.4 + j + gy) * 5;
        if (y > fl - 3 || y < 2) continue;
        bub(x, y, 0.6 + 1.6 * hash(j, gx + gy), 0.75 * k);
      }
    }
  }
  for (let i = 0; i < NB; i++) { const a = (i + 0.5) / NB;
    ctx.globalAlpha = a; ctx.fillStyle = 'rgba(210,250,255,0.18)'; ctx.fill(body[i]); ctx.strokeStyle = 'rgba(235,255,255,0.75)'; ctx.stroke(body[i]);
    ctx.globalAlpha = a * 0.9; ctx.fillStyle = '#fff'; ctx.fill(hi[i]); }
  ctx.restore();
}

// The seabed's skin: a sediment texture inside the terrain, a rim of sand/growth along its surface that wraps round
// rocks and pillars, and encrusting life (coral, sponges, pebbles - by depth) along every edge that faces up.
let SEABED_PAT = null;
function seabedPattern(ctx) {
  if (SEABED_PAT) return SEABED_PAT;
  const N = 160, cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d');
  for (let i = 0; i < 26; i++) { const y = hash(i, 2.2) * N, a = 0.05 + 0.06 * hash(i, 4.4); // faint wavy strata
    c.strokeStyle = hash(i, 6.6) < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,240,210,${a * 0.8})`; c.lineWidth = 1 + 3 * hash(i, 8.8);
    c.beginPath(); for (let x = -4; x <= N + 4; x += 8) { const yy = y + Math.sin(x / N * TAU * 2 + i) * 3; x < 0 ? c.moveTo(x, yy) : c.lineTo(x, yy); } c.stroke(); }
  for (let i = 0; i < 900; i++) { const x = hash(i, 1.1) * N, y = hash(i, 3.3) * N, r = 0.4 + 1.8 * hash(i, 5.5) ** 3; // grains + pebbles
    c.fillStyle = hash(i, 7.7) < 0.55 ? `rgba(0,0,0,${0.12 + 0.2 * hash(i, 9.9)})` : `rgba(255,238,205,${0.08 + 0.16 * hash(i, 9.1)})`;
    for (const ox of [0, N, -N]) for (const oy of [0, N, -N]) { c.beginPath(); c.arc(x + ox, y + oy, r, 0, TAU); c.fill(); } }
  return (SEABED_PAT = ctx.createPattern(cv, 'repeat'));
}
function drawSeabedSkin(ctx, game, inView, x0, x1, y0, y1, px) {
  const B = CONFIG.seabed, pat = seabedPattern(ctx), stride = Math.max(1, Math.round(2.5 * px)), t = game.time;
  if (!game.grad.rim) { const D = CONFIG.world.depth, g1 = ctx.createLinearGradient(0, 0, 0, D), g2 = ctx.createLinearGradient(0, 0, 0, D);
    [[0, '#e6d6a0'], [500, '#a89a6e'], [1600, '#5c5a4c'], [D, '#34383a']].forEach(([y, c]) => g1.addColorStop(y / D, c));
    [[0, 'rgba(255,248,215,0.55)'], [700, 'rgba(220,210,170,0.3)'], [2000, 'rgba(150,150,140,0.15)'], [D, 'rgba(120,125,130,0.1)']].forEach(([y, c]) => g2.addColorStop(y / D, c));
    game.grad.rim = g1; game.grad.rimHi = g2; }
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const s of game.world.solids) {
    if (s.kind !== 'terrain' || !inView(s, 30)) continue;
    const P = s.poly, L = P.length, ne = s.isFloor ? L - 3 : L; // a floor chunk: only its top line is seabed
    // sediment texture inside
    tracePoly(ctx, P); ctx.globalAlpha = B.texAlpha; ctx.fillStyle = pat; ctx.fill(); ctx.globalAlpha = 1;
    if (s.ori === undefined) { let a = 0; for (let i = 0; i < L; i++) { const p = P[i], q = P[(i + 1) % L]; a += p[0] * q[1] - q[0] * p[1]; } s.ori = a > 0 ? 1 : -1; }
    // the rim: a layer of sand and growth that follows the surface (round the whole rock / pillar)
    // (a rock's edges that lie buried under the seabed get no rim and no growth)
    const W = game.world, buried = (a, b) => !s.isFloor && W.floorAt && (a[1] + b[1]) / 2 > W.floorAt((a[0] + b[0]) / 2) + 3;
    const rimPath = () => { ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
      for (let i = 1; i <= ne; i++) { const p = P[i - 1], q = P[i % L]; buried(p, q) ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]); } };
    rimPath(); ctx.strokeStyle = game.grad.rim; ctx.lineWidth = B.rim; ctx.stroke();
    ctx.save(); ctx.translate(0, -B.rim * 0.25); rimPath(); ctx.strokeStyle = game.grad.rimHi; ctx.lineWidth = B.rim * 0.3; ctx.stroke(); ctx.restore();
    // encrusting life along the edges that face up
    for (let i = 0; i < ne; i++) {
      const a = P[i], b = P[(i + 1) % L];
      if (Math.max(a[0], b[0]) < x0 - 20 || Math.min(a[0], b[0]) > x1 + 20 || Math.max(a[1], b[1]) < y0 - 20 || Math.min(a[1], b[1]) > y1 + 20) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); if (len < 1) continue;
      if (buried(a, b)) continue;
      const nx = dy / len * s.ori, ny = -dx / len * s.ori, up = -ny; // outward normal; up = how much it faces up
      if (up < -0.15) continue;
      const edgeShallow = (a[1] + b[1]) / 2 < B.shallow, step = edgeShallow ? B.shallowStep : B.step;
      const dens = edgeShallow ? B.shallowDensity : B.density * clamp(0.25 + up, 0.25, 1);
      for (let k = 0; k * step < len; k++) {
        if (k % stride) continue;
        const h1 = hash(i * 37.1 + k, s.bx * 0.013 + s.by * 0.007); if (h1 > dens) continue;
        const h2 = hash(k * 1.7 + i, s.bx * 0.021), h3 = hash(i + k * 3.1, s.by * 0.017), f = (k * step + h2 * step * 0.6) / len;
        const x = a[0] + dx * f, y = a[1] + dy * f, deep = y > B.mid, shallow = y < B.shallow;
        const pal = shallow ? B.coral : deep ? B.silt : B.sponge, col = pal[Math.floor(h3 * pal.length) % pal.length];
        const r = (shallow ? 2.5 + 6.5 * h2 : deep ? 1 + 3 * h2 : 2 + 5 * h2) * B.crustScale; // world size: never grows with the zoom
        const cx = x + nx * r * 0.35, cy = y + ny * r * 0.35;
        if (shallow && up > 0.55 && h1 < B.tallChance) { // a tall branching coral or a sea fan, swaying gently
          const T = CONFIG.shallows.coralTall, hgt = (T[0] + (T[1] - T[0]) * hash(k, i * 1.3)); // (zooming out only thins them - stride - never enlarges them)
          const sw = Math.sin(t * 0.9 + x * 0.05) * 0.08;
          if (h2 < 0.5) { // branching: recursive forks
            ctx.strokeStyle = col;
            const br = (bx, by, an, l, wd, d) => { const ex = bx + Math.cos(an) * l, ey = by + Math.sin(an) * l;
              ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
              if (d < 3) { br(ex, ey, an - 0.45 + sw, l * 0.72, wd * 0.7, d + 1); br(ex, ey, an + 0.4 + sw, l * 0.68, wd * 0.7, d + 1); }
              else { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(ex, ey, wd * 0.6, 0, TAU); ctx.fill(); } };
            br(x, y, -Math.PI / 2 + sw + (h3 - 0.5) * 0.3, hgt * 0.42, hgt * 0.13, 0);
          } else { // a sea fan: a flat lacy fan on a short stalk
            const fx = x, fy = y - hgt * 0.15, R = hgt * 0.8, a0 = -Math.PI / 2 + sw;
            ctx.strokeStyle = col; ctx.lineWidth = Math.max(px, hgt * 0.03); ctx.globalAlpha = 0.85;
            for (let j = -5; j <= 5; j++) { const an = a0 + j * 0.13; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx + Math.cos(an) * R * 0.6, fy + Math.sin(an) * R * 0.6 + 2, fx + Math.cos(an) * R, fy + Math.sin(an) * R); ctx.stroke(); }
            for (let q = 1; q <= 3; q++) { ctx.beginPath(); ctx.arc(fx, fy, R * q / 3.3, a0 - 0.68, a0 + 0.68); ctx.stroke(); }
            ctx.globalAlpha = 1; ctx.lineWidth = hgt * 0.06; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(fx, fy); ctx.stroke();
          }
        } else if (shallow && h2 < 0.22) { // staghorn nub: a few thick branches reaching up and out
          ctx.strokeStyle = col; ctx.lineWidth = r * 0.45;
          for (let j = 0; j < 3; j++) { const an = Math.atan2(ny, nx) + (j - 1) * 0.55 + (hash(k, j) - 0.5) * 0.4, l = r * (1.4 + hash(i, j + k));
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); ctx.stroke(); }
        } else if (shallow && h2 < 0.36) { // tube cluster
          ctx.strokeStyle = col; ctx.lineWidth = r * 0.35;
          for (let j = 0; j < 4; j++) { const ox = (j - 1.5) * r * 0.45, l = r * (0.9 + hash(k + j, i) * 1.2);
            ctx.beginPath(); ctx.moveTo(x + ox, y + 1); ctx.lineTo(x + ox + nx * l, y + 1 + ny * l); ctx.stroke(); }
        } else { // a crust blob: shadow, body, highlight
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(cx - nx * r * 0.25, cy - ny * r * 0.25 + r * 0.15, r, 0, TAU); ctx.fill();
          ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx, cy, r, r * (deep ? 0.7 : 0.85), Math.atan2(dy, dx), 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(cx + nx * r * 0.35 - r * 0.2, cy + ny * r * 0.35, r * 0.35, 0, TAU); ctx.fill();
        }
      }
    }
  }
  ctx.restore();
}

// A tileable caustic texture (built once): bright thin lines along the edges of wrapped Voronoi cells.
let CAUSTIC_PAT = null;
function causticPattern(ctx) {
  if (CAUSTIC_PAT) return CAUSTIC_PAT;
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const c2 = cv.getContext('2d'), img = c2.createImageData(N, N), pts = [];
  for (let i = 0; i < 22; i++) pts.push([hash(i, 1.3) * N, hash(i, 7.9) * N]);
  const P = TAU / N; // the sample point is warped by tileable sines, so the cell edges come out as wavy filaments
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let d1 = 1e9, d2 = 1e9;
    const wx = x + 9 * Math.sin(y * P * 2 + 1.3) + 5 * Math.sin((x + y) * P * 3), wy = y + 9 * Math.sin(x * P * 2 + 0.4) + 5 * Math.cos((x - y) * P * 3);
    for (const [px, py] of pts) { let dx = Math.abs(((wx % N) + N) % N - px), dy = Math.abs(((wy % N) + N) % N - py); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy);
      const d = Math.sqrt(dx * dx + dy * dy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    const e = Math.exp(-(d2 - d1) * 0.32) * (0.55 + 0.45 * Math.sin(d1 * 0.21 + x * P + 2 * y * P) ** 2), v = Math.pow(e, 1.6), i4 = (y * N + x) * 4;
    img.data[i4] = 210; img.data[i4 + 1] = 245; img.data[i4 + 2] = 255; img.data[i4 + 3] = Math.round(255 * v);
  }
  c2.putImageData(img, 0, 0);
  return (CAUSTIC_PAT = ctx.createPattern(cv, 'repeat'));
}

// Light on the water: the sun shafts and the caustic net. `over` = drawn after the darkness (over the pixel art): then
// every bit is faded by lightAt(depth), as the darkness overlay used to fade it.
function drawSurfaceLight(ctx, game, x0, x1, y0, y1, px, t, over) {
  const dim = over ? y => lightAt(Math.max(0, y)) : () => 1;
  drawLightShafts(ctx, game, x0, x1, y0, y1, px, t, dim);
  // caustics: a moving net of light just under the surface (two layers of a tileable caustic texture sliding
  // across each other, so the bright lines shimmer and re-form like real ones), fading with depth
  const C = CONFIG.surface.caustics, top = waveMax() * (1 - CONFIG.surface.steep) * 0.5;
  if (y0 < C.depth && DAYLIGHT.k > 0.05) {
    const pat = causticPattern(ctx);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const xa = x0 - 10, xb = x1 + 10;
    for (let L = 0; L < 2; L++) {
      const sc = C.scale * (L ? 1.37 : 1), m = new DOMMatrix();
      if (L) m.translateSelf(-t * 7, t * 3).rotateSelf(23).scaleSelf(sc, sc); else m.translateSelf(t * 9, t * 2).scaleSelf(sc, sc);
      pat.setTransform(m); ctx.fillStyle = pat;
      fadeBands(ctx, xa, xb, top, C.depth, y0, y1, f => dim(top + f * (C.depth - top)) * C.alpha * DAYLIGHT.k * Math.pow(1 - f, 1.6) *
        (0.75 + 0.25 * Math.sin(t * 0.9 + L * 2 + f * C.bands)));
    }
    ctx.restore();
  }
}
// Sun shafts: each hangs from the wave surface and widens and fades with depth, leaning away from the sun. They drift
// slowly and flicker as the waves passing over them focus the light (a crest bends light together, so a shaft under a
// sharply curved bit of surface shines brighter). Two layers: a far, wide, faint one (parallax) and a near one.
function drawLightShafts(ctx, game, x0, x1, y0, y1, px, t, dim = () => 1) {
  const L = CONFIG.surface.shafts, k = DAYLIGHT.k;
  if (k < 0.05) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const ly of L.layers) {
    if (y0 > ly.depth) continue;
    const g = ctx.createLinearGradient(0, 0, 0, ly.depth);
    const D = ly.depth; // (faded with depth when drawn over the darkness)
    g.addColorStop(0, `rgba(235,250,255,${dim(0)})`); g.addColorStop(0.12, `rgba(215,245,255,${0.6 * dim(0.12 * D)})`);
    g.addColorStop(0.45, `rgba(180,230,255,${0.2 * dim(0.45 * D)})`); g.addColorStop(1, 'rgba(160,220,255,0)');
    ctx.fillStyle = g;
    const ox = game.cam.x * ly.parallax, lean = L.lean * ly.depth, sp = ly.spacing;
    const i0 = Math.floor((Math.min(x0, x0 - lean) - ox) / sp) - 2, i1 = Math.ceil((Math.max(x1, x1 - lean) - ox) / sp) + 2;
    for (let i = i0; i <= i1; i++) {
      const h = hash(i, ly.seed); if (h < ly.skip) continue;
      const bx = i * sp + ox + hash(i, ly.seed + 1) * sp * 0.8 + Math.sin(t * 0.11 + h * 20) * sp * 0.35;
      const wd = lerp(ly.width[0], ly.width[1], hash(i, ly.seed + 2)) * (0.85 + 0.15 * Math.sin(t * 0.5 + h * 9));
      const curv = (waveY(bx - 25, t) + waveY(bx + 25, t) - 2 * waveY(bx, t)) / 625; // > 0 under a crest (y is down), < 0 under a trough
      const foc = clamp(1 + curv * L.focus * 100, 0.35, 2), fl = 0.55 + 0.45 * Math.sin(t * (0.5 + h * 0.8) + h * 31);
      const a = ly.alpha * k * foc * fl; if (a < 0.004) continue;
      const top = waveY(bx, t), bw = wd * ly.spread;
      const quad = (w0, w1) => { ctx.beginPath(); ctx.moveTo(bx - w0 / 2, top); ctx.lineTo(bx + w0 / 2, top);
        ctx.lineTo(bx + lean + w1 / 2, ly.depth); ctx.lineTo(bx + lean - w1 / 2, ly.depth); ctx.closePath(); ctx.fill(); };
      ctx.globalAlpha = a * 0.55; quad(wd * 1.8, bw * 1.6); // soft edge
      ctx.globalAlpha = a; quad(wd * 0.6, bw * 0.7);         // bright core
    }
  }
  ctx.restore();
}

// The sea surface over the water (drawn after the darkness, like the old surface line): the bright silvery underside
// of the waves seen from below, a crisp wave line, and white foam where the crests are high and sharp.
function drawSeaSurface(ctx, game, x0, x1, px, t) {
  const S = CONFIG.surface, st = Math.max(4, 4 * px), M = waveMax(), pts = [];
  for (let x = Math.floor(x0 / st) * st - st; x <= x1 + st; x += st) pts.push([x, waveY(x, t)]);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  // underside sheen: total internal reflection makes the surface glow silvery from below, brightest under the crests
  const g = ctx.createLinearGradient(0, -M, 0, S.sheen + M);
  g.addColorStop(0, 'rgba(210,240,255,0.3)'); g.addColorStop(0.3, 'rgba(180,230,252,0.1)'); g.addColorStop(0.65, 'rgba(160,220,248,0.03)'); g.addColorStop(1, 'rgba(150,215,245,0)');
  ctx.fillStyle = g; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + S.sheen); ctx.closePath(); ctx.fill();
  ctx.restore();
  // the wave line
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.6 * px; ctx.beginPath();
  pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
  // foam: white streaks along the highest crests, with a few flecks trailing down the wave face
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], c = -y / M; if (c < S.foam) continue;
    const k = (c - S.foam) / (1 - S.foam);
    ctx.lineWidth = (1.5 + 2.5 * k) * px; ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1] - 0.6 * px); ctx.lineTo(x, y - 0.6 * px); ctx.stroke();
    const fx = Math.floor(x / 9);
    for (let j = 0; j < 3; j++) { const hh = hash(fx, j + 3); if (hh > k) continue;
      const fy = y + 1.5 + hash(fx, j + 11) * 6 * k, fxx = x + (hash(fx, j + 17) - 0.5) * st;
      ctx.fillStyle = `rgba(255,255,255,${(0.35 + 0.4 * k).toFixed(3)})`; ctx.beginPath(); ctx.arc(fxx, waveY(fxx, t) + (fy - y), (0.6 + hash(fx, j + 23)) * Math.max(px, 0.4), 0, TAU); ctx.fill(); }
  }
}

// ---------------------------------------------------------------- whale body model
// A sperm whale drawn along a bending spine, in whale-local units (snout at +90, tail stock at -80), scaled by
// size and mirrored when facing left so the back stays up. The tail beats with swim speed (swimPhase/swimAmp)
// and the body curves into turns (bend). Shading: dark back to pale belly, a lit ridge along the back,
// wrinkled skin behind the head, jaw line, eye, a flipper and tail flukes that tilt with each beat.
// Collision and sonar still use the simple w.poly; this is only the picture.
const WHALE_PROFILE = [ // u (0 = snout, 1 = tail stock), top, bottom
  [0, -21, 9], [0.02, -27, 17], [0.1, -29, 21], [0.36, -29, 22], [0.48, -26, 26], [0.6, -20, 23],
  [0.75, -12, 14], [0.9, -6, 7], [1, -4, 4]];
function whaleProfile(u) {
  const P = WHALE_PROFILE;
  for (let i = 1; i < P.length; i++) {
    if (u <= P[i][0]) {
      let f = (u - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); f = f * f * (3 - 2 * f);
      return [lerp(P[i - 1][1], P[i][1], f), lerp(P[i - 1][2], P[i][2], f)];
    }
  }
  return [P[P.length - 1][1], P[P.length - 1][2]];
}

function drawWhaleModel(ctx, w, mode, px) {
  const A = CONFIG.whaleLook, flip = Math.cos(w.angle) < 0 ? -1 : 1, z = w.bodyScale();
  const ph = w.swimPhase || 0, amp = w.swimAmp || 0, bend = (w.bend || 0) * flip;
  const N = 26, X0 = 94, X1 = -80;
  // spine offset: travelling wave that grows toward the tail + a curve into the turn
  const off = u => amp * A.tailSwing * Math.pow(u, 2.2) * Math.sin(ph - u * 3.2) - bend * A.bend * u * u;
  const top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, x = lerp(X0, X1, u), o = off(u), [tp, bt] = whaleProfile(u);
    top.push([x, o + tp]); bot.push([x, o + bt]);
  }
  const tailY = off(1), slope = (off(1) - off(0.94)) / (0.06 * (X0 - X1)); // tail direction (local dy/dx, x backwards)
  const fl = Math.atan(slope * 2.2) + 0.25 * Math.sin(ph - 3.6) * amp; // flukes lead the stroke

  ctx.save();
  ctx.translate(w.x, w.y); ctx.rotate(w.angle); ctx.scale(z, z * flip);
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i <= N; i++) ctx.lineTo(top[i][0], top[i][1]);
    for (let i = N; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.quadraticCurveTo(X0 + 4, (top[0][1] + bot[0][1]) / 2, top[0][0], top[0][1]); // blunt rounded snout
    ctx.closePath();
  };
  const flukes = () => { // a tapered blade + a second lobe seen in perspective
    ctx.save(); ctx.translate(X1 + 2, tailY); ctx.rotate(-fl);
    const spread = 4 + 5 * Math.abs(Math.cos(ph - 3.6));
    ctx.beginPath();
    ctx.moveTo(4, -4); ctx.quadraticCurveTo(-12, -6 - spread, -26, -10 - spread);
    ctx.quadraticCurveTo(-20, 0, -26, 10 + spread * 0.6);
    ctx.quadraticCurveTo(-12, 5 + spread * 0.5, 4, 4);
    ctx.closePath(); ctx.restore();
  };
  const fin = () => {
    const a = 0.55 + 0.25 * Math.sin(ph * 0.5) + 0.15 * amp;
    ctx.save(); ctx.translate(36, bot[9][1] - 4); ctx.rotate(a); // on the lower flank, below the eye
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.quadraticCurveTo(-10, -2, -20, 3); ctx.quadraticCurveTo(-8, 6, 0, 4); ctx.closePath();
    ctx.restore();
  };

  if (mode === 'outline') {
    ctx.lineWidth = 1.5 * px / z; ctx.lineJoin = 'round';
    body(); ctx.stroke(); flukes(); ctx.stroke();
    ctx.restore(); return;
  }

  const alive = w.alive;
  const g = ctx.createLinearGradient(0, -30, 0, 27);
  const SK = A.skin; // a white whale (CONFIG.whaleLook.skin): shaded back -> bright belly
  SK.body.forEach(([at, c, dead]) => g.addColorStop(at, alive ? c : dead));
  ctx.fillStyle = g;
  flukes(); ctx.fill();
  body(); ctx.fill();
  fin(); ctx.fillStyle = alive ? SK.fin : SK.finDead; ctx.fill();

  // lit ridge along the back (light comes from above)
  ctx.strokeStyle = 'rgba(220,235,250,0.22)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 1; i <= N - 4; i++) { const p = top[i]; i === 1 ? ctx.moveTo(p[0] - 1, p[1] + 2.2) : ctx.lineTo(p[0], p[1] + 2.2); }
  ctx.stroke();
  // soft rim shadow along the belly
  ctx.strokeStyle = 'rgba(10,20,30,0.25)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 2; i <= N - 2; i++) { const p = bot[i]; i === 2 ? ctx.moveTo(p[0], p[1] - 1.5) : ctx.lineTo(p[0], p[1] - 1.5); }
  ctx.stroke();
  // wrinkled skin behind the head
  ctx.strokeStyle = SK.wrinkle; ctx.lineWidth = 1;
  for (let k = 0; k < 6; k++) {
    const i = 12 + k * 1.4 | 0, p = top[i], q = bot[i];
    ctx.beginPath(); ctx.moveTo(p[0], p[1] + 6); ctx.quadraticCurveTo(p[0] - 3, (p[1] + q[1]) / 2, p[0] + 1, q[1] - 6); ctx.stroke();
  }
  // age (0 = calf, 1 = full grown) shows on the head: scars, and a narrow lower jaw that hangs open with more teeth
  const age = clamp((w.size - 1) / (CONFIG.growth.maxSize - 1), 0, 1);
  // scars: round squid-sucker rings and long scratches on the head, more of them the older you are
  const nScar = Math.round(lerp(A.scars[0], A.scars[1], age));
  ctx.lineCap = 'round';
  for (let k = 0; k < nScar; k++) {
    const sx = 40 + hash(k, 3.1) * 50, i = Math.max(1, Math.min(10, Math.round((94 - sx) / (174 / N))));
    const sy = top[i][1] + 4 + hash(k, 7.7) * (bot[i][1] - top[i][1] - 12) * 0.75;
    ctx.strokeStyle = `rgba(${SK.scar},${(0.22 + 0.2 * hash(k, 1.9)).toFixed(3)})`; ctx.lineWidth = 0.7;
    if (hash(k, 5.3) < 0.55) { ctx.beginPath(); ctx.arc(sx, sy, 0.9 + hash(k, 2.2) * 1.6, 0, TAU); ctx.stroke(); } // sucker ring
    else { const a = (hash(k, 4.4) - 0.5) * 1.2, l = 5 + hash(k, 6.6) * 11; // scratch
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx - l * 0.5 * Math.cos(a), sy - l * 0.5 * Math.sin(a) + 1.5, sx - l * Math.cos(a), sy - l * Math.sin(a)); ctx.stroke(); }
  }
  // the narrow lower jaw, hinged at the back of the mouth, hanging open a little (more with age, and while eating)
  let hang = lerp(A.jawHang[0], A.jawHang[1], age) + (w.jawOpen || 0) * 0.25 + 0.015 * Math.sin(ph * 0.5);
  if (w.crunchT !== undefined && w.crunchT !== null) { // Crushing Bite: gape wide, then slam shut hard (a little past closed)
    const C = CONFIG.grab.crunch, t = w.crunchT;
    const k = t < C.open ? Math.sin(t / C.open * Math.PI / 2) : t < C.open + C.snap ? 1 - Math.pow((t - C.open) / C.snap, 2) : 0;
    hang = t < C.open + C.snap ? hang + C.wide * k : hang * Math.min(1, (t - C.open - C.snap) / C.hold) - 0.04 * (1 - Math.min(1, (t - C.open - C.snap) / C.hold));
  }
  const hx = 28, hy = bot[8][1] - 4;
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(hang);
  const jl = 58, nT = Math.round(lerp(A.teeth[0], A.teeth[1], age)), tH = lerp(1.6, 3.4, age);
  ctx.fillStyle = '#f2ede2'; // teeth on top of the jaw, pointing up into the gap
  for (let k = 0; k < nT; k++) { const tx = 6 + (k + 0.5) * (jl - 10) / nT;
    ctx.beginPath(); ctx.moveTo(tx - 1, -1.2); ctx.lineTo(tx, -1.2 - tH * (0.8 + 0.4 * hash(k, 9))); ctx.lineTo(tx + 1, -1.2); ctx.fill(); }
  ctx.fillStyle = alive ? SK.jaw : SK.finDead; // the jaw itself: a long, narrow rod
  ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(jl, -1.4); ctx.quadraticCurveTo(jl + 3, 0.5, jl - 1, 2.4); ctx.lineTo(4, 3.4); ctx.quadraticCurveTo(-2, 1, 0, -2); ctx.fill();
  ctx.fillStyle = 'rgba(220,230,238,0.35)'; ctx.fillRect(6, 1.2, jl - 10, 1); // pale underside
  ctx.restore();
  // the dark gap of the open mouth under the head
  ctx.strokeStyle = 'rgba(14,18,22,0.7)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(86, bot[1][1] - 4); ctx.quadraticCurveTo(60, bot[4][1] - 3, 28, bot[8][1] - 5); ctx.stroke();
  // eye with a glint
  const ey = top[8][1] + 0.62 * (bot[8][1] - top[8][1]);
  ctx.fillStyle = '#101418'; ctx.beginPath(); ctx.arc(30, ey, 2.4, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(230,240,250,0.7)'; ctx.beginPath(); ctx.arc(30.8, ey - 0.8, 0.8, 0, TAU); ctx.fill();
  // blowhole
  ctx.fillStyle = 'rgba(20,26,32,0.55)'; ctx.beginPath(); ctx.ellipse(80, top[1][1] + 1.5, 3, 1, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

// The system cursor is hidden only during play (the sonar crosshair replaces it).
// In menus and overlays the normal cursor shows, and a hand over anything clickable.
function updateCursor(game) {
  let cursor = 'none';
  if (game.state !== 'playing') {
    cursor = 'default';
    if (game.state === 'upgrades') {
      const { mx, my } = game.input;
      if (game.menuRects.some(r => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h)) cursor = 'pointer';
    } else if (game.state === 'paused') {
      const { mx, my } = game.input;
      if (game.soundDrag || game.soundRects.some(r => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h)) cursor = 'pointer';
    } else if (game.state === 'title' || game.state === 'dead') cursor = 'pointer'; // click anywhere to start
  }
  if (game.canvas.style.cursor !== cursor) game.canvas.style.cursor = cursor;
}

function drawShip(ctx, s) {
  const d = s.dir;
  ctx.save(); ctx.translate(s.x, s.y); ctx.rotate((s.tilt || 0) + (s.roll || 0)); ctx.translate(-s.x, -s.y); // it rides the waves; a sinking ship lists over
  ctx.fillStyle = '#3b2f2f'; tracePoly(ctx, s.poly); ctx.fill();
  ctx.fillStyle = '#d8d4c8'; ctx.fillRect(s.x - 50 * d - (d < 0 ? 70 : 0), s.y - 48, 70, 34);
  ctx.fillStyle = '#9b2b1f'; ctx.fillRect(s.x - 30 * d - 6, s.y - 70, 12, 22);
  ctx.strokeStyle = '#2a2222'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(s.x + 100 * d, s.y - 16); ctx.lineTo(s.x + 125 * d, s.y - 36); ctx.stroke();
  ctx.restore();
  if (!s.sinking && s.hp < CONFIG.ship.hp) { // damaged: a thin hull bar over the ship
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(s.x - 60, s.y - 96, 120, 6);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(s.x - 60, s.y - 96, 120 * Math.max(0, s.hp) / CONFIG.ship.hp, 6);
  }
}

// Cross-sections of a shape: for evenly spaced x along the body, the top and bottom of the outline.
// Used to draw "ribs" (ellipses) that make the hologram read as a 3D body.
const RIB_CACHE = {};
function shapeRibs(name) {
  if (RIB_CACHE[name]) return RIB_CACHE[name];
  const pts = SHAPES[name];
  let x0 = Infinity, x1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
  const ribs = [];
  for (let i = 1; i <= 12; i++) {
    const x = lerp(x0, x1, i / 13);
    let top = Infinity, bot = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const A = pts[j], B = pts[(j + 1) % pts.length];
      if ((A[0] - x) * (B[0] - x) > 0 || A[0] === B[0]) continue;
      const y = lerp(A[1], B[1], (x - A[0]) / (B[0] - A[0]));
      top = Math.min(top, y); bot = Math.max(bot, y);
    }
    if (bot > top) ribs.push([x, top, bot]);
  }
  return (RIB_CACHE[name] = { ribs, x0, x1 });
}

// Hologram models of scanned creatures. Accuracy and detail grow with familiarity f (0..1):
//   low f  -> a vague dashed ellipse, wrong-ish size and angle
//   mid f  -> outline + a few cross-section ribs
//   f = 1  -> exact outline, many ribs, spine and shaded translucent body
function drawModels(ctx, game, px) {
  const t = game.time, S = CONFIG.sonar, drawn = new Set();
  ctx.save();
  ctx.globalCompositeOperation = echoBlend(game);
  // Echo-locked creatures: a live model that follows the creature (drawn first, so it wins over snapshots).
  const lockModels = [];
  for (const [o, L] of game.locks) {
    if (t < L.start || t > L.until || o.dead) continue;
    const rem = L.until - t;
    lockModels.push({ owner: o, shape: o.shapeName, kind: game.echoClass(o.solid), f: 1, lock: true,
      x: o.x, y: o.y, angle: o.angle, scale: o.scale, t: 0, life: 1, lockAge: rem < 1 ? 1 - rem : 0,
      path: o.predictPath(Math.min(o.planT || 1, CONFIG.creatures.reactionTime)) });
  }
  const list = lockModels.concat(game.sonar.models.slice().reverse());
  for (const m of list) {
    if (!m.lock && t < m.t) continue;
    if (drawn.has(m.owner)) continue; // only the newest revealed snapshot per creature
    drawn.add(m.owner);
    const age = m.lock ? m.lockAge : (t - m.t) / m.life;
    const a = Math.pow(1 - age, 1.2) * (0.3 + 0.6 * m.f);
    if (a < 0.02) continue;
    const c = (S.colorCode && S.colors[m.kind]) || S.colors.terrain;
    const col = (al) => `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, al).toFixed(3)})`;
    if (m.kraken) { drawKrakenModel(ctx, m, col, Math.pow(1 - age, 1.2) * 0.9, px, t); continue; }
    // the snapshot glides along the heading it had at the hit (dead reckoning) until a newer one replaces it
    const canGlide = S.driftMax > 0; // snapshots are still images; only an active Echo Lock follows the creature
    const dr = m.lock || !canGlide ? 0 : Math.min(t - m.t, S.driftMax), mx = m.x + (m.vx || 0) * dr, my = m.y + (m.vy || 0) * dr;
    const mpath = m.path && dr ? m.path.map(q => [q[0] + (m.vx || 0) * dr, q[1] + (m.vy || 0) * dr]) : m.path;
    if (game.whale.stats.perfection > 0) drawPerfection(ctx, game, m, mx, my, a, px); // fight-odds face + weak point
    else if (m.lock && m.owner instanceof Prey && !m.owner.dead && isHostile(game, m.owner)) drawHunterEye(ctx, game, m.owner, m, mx, my, a, px, m.owner.length || 100); // locked on something that hunts you: always the angry eye
    // well-known creatures: the hologram is their 3D model, in the pose they had when the sound hit (live when locked)
    const pose = m.lock ? m.owner.v3 : m.pose;
    if (CONFIG.models3d.enabled && pose && m.f >= S.model.full3d && MODELS3D[m.shape]) {
      // position and pose stay frozen (no live tracking) but the body keeps its swim cycle, so the hologram swims in place
      const ghost = { x: mx, y: my, angle: m.angle, scale: m.scale, shapeName: m.shape, vx: 0, vy: 0,
                      v3: { ...pose, t, phase: pose.phase + (m.lock || !canGlide ? 0 : (t - m.t) * 3), amp: Math.max(pose.amp || 0.5, 0.6) } };
      const ha = a * (0.45 + 0.55 * (m.f - S.model.full3d) / (1 - S.model.full3d));
      if (drawCreature3D(ctx, ghost, t, { frozen: true, holo: c, holoAlpha: ha })) {
        if (mpath) drawPath(ctx, mpath, col, a, px);
        if (m.lock) drawLockReticle(ctx, m.x, m.y, 60 * m.scale + 20 * px, col(a), px);
        continue;
      }
    }
    const flip = Math.cos(m.angle) < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(mx, my); ctx.rotate(m.angle); ctx.scale(m.scale, m.scale * flip);
    const lw = px / m.scale, { ribs, x0, x1 } = shapeRibs(m.shape);
    ctx.lineWidth = lw * 1.2;

    if (m.f < 0.3) {
      ctx.setLineDash([6 * lw, 6 * lw]);
      ctx.strokeStyle = col(a * 0.8);
      ctx.beginPath(); ctx.ellipse((x0 + x1) / 2, 0, (x1 - x0) / 2, (x1 - x0) / 6, 0, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      const pts = SHAPES[m.shape];
      if (m.f > 0.65) { // translucent shaded body: lighter on top, darker below
        const g = ctx.createLinearGradient(0, -30, 0, 30);
        g.addColorStop(0, col(a * 0.35 * m.f)); g.addColorStop(1, col(a * 0.05));
        ctx.fillStyle = g; tracePoly(ctx, pts); ctx.fill();
      }
      ctx.strokeStyle = col(a * (0.4 + 0.6 * m.f)); tracePoly(ctx, pts); ctx.stroke();
      // ribs: more of them as familiarity grows
      const n = Math.round(2 + m.f * 10);
      ctx.strokeStyle = col(a * 0.5);
      for (let k = 0; k < n; k++) {
        const r = ribs[Math.floor(k * ribs.length / n)];
        if (!r) continue;
        const half = (r[2] - r[1]) / 2;
        ctx.beginPath(); ctx.ellipse(r[0], r[1] + half, half * 0.35, half, 0, 0, TAU); ctx.stroke();
      }
      if (m.f > 0.5) { // spine (drawn below)
        ctx.strokeStyle = col(a * 0.4);
        ctx.beginPath();
        ribs.forEach((r, k) => { const y = (r[1] + r[2]) / 2; k ? ctx.lineTo(r[0], y) : ctx.moveTo(r[0], y); });
        ctx.stroke();
      }
    }
    ctx.restore();
    if (mpath) drawPath(ctx, mpath, col, a, px);
    if (m.lock) drawLockReticle(ctx, m.x, m.y, 60 * m.scale + 20 * px, col(a), px);
  }
  ctx.restore();
}

// Corner brackets around an echo-locked creature.
function drawLockReticle(ctx, x, y, r, color, px) {
  const k = r * 0.35;
  ctx.strokeStyle = color; ctx.lineWidth = 2 * px;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(x + sx * r, y + sy * (r - k)); ctx.lineTo(x + sx * r, y + sy * r); ctx.lineTo(x + sx * (r - k), y + sy * r);
    ctx.stroke();
  }
}

// Dotted line along the creature's committed path, with an arrowhead where it will be in ~1 s.
function drawPath(ctx, pts, col, a, px) {
  ctx.setLineDash([5 * px, 4 * px]); ctx.lineWidth = 2.5 * px; ctx.strokeStyle = col(Math.min(1, a * 1.4));
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  ctx.stroke(); ctx.setLineDash([]);
  const [x1, y1] = pts[pts.length - 1], [x0, y0] = pts[pts.length - 2];
  const ang = Math.atan2(y1 - y0, x1 - x0), s = 12 * px;
  ctx.fillStyle = col(Math.min(1, a * 1.4));
  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(ang) * s, y1 + Math.sin(ang) * s);
  ctx.lineTo(x1 + Math.cos(ang + 2.5) * s, y1 + Math.sin(ang + 2.5) * s);
  ctx.lineTo(x1 + Math.cos(ang - 2.5) * s, y1 + Math.sin(ang - 2.5) * s);
  ctx.closePath(); ctx.fill();
}

function drawSonar(ctx, game, px) {
  const S = CONFIG.sonar, t = game.time;
  ctx.save();
  ctx.globalCompositeOperation = echoBlend(game);
  ctx.lineCap = 'round';

  for (const p of game.sonar.pings) {
    const r = (t - p.t0) * p.speed, f = 1 - r / p.range;
    ctx.strokeStyle = `rgba(160,230,255,${(0.35 * f).toFixed(3)})`; ctx.lineWidth = 2 * px;
    ctx.beginPath();
    if (p.full) ctx.arc(p.x, p.y, r, 0, TAU);
    else ctx.arc(p.x, p.y, r, p.angle - p.cone / 2, p.angle + p.cone / 2);
    ctx.stroke();
  }

  // A creature's echoes keep gliding along the heading it had when the sound hit (dead reckoning from that click,
  // capped at driftMax s) until a newer echo of it arrives - then the older lines give way to the new ones.
  const newest = new Map();
  for (const e of game.sonar.echoes) if (e.owner && t >= e.t && e.t > (newest.get(e.owner) || -1)) newest.set(e.owner, e.t);
  for (const e of game.sonar.echoes) {
    if (t < e.t) continue;
    if (e.owner && newest.get(e.owner) - e.t > 0.15) continue; // refreshed by a newer echo
    const age = (t - e.t) / e.life;
    const a = e.i * Math.pow(1 - age, 1.4);
    if (a < 0.02) continue;
    const c = (S.colorCode && S.colors[e.kind]) || S.colors.terrain; // (an unknown kind falls back to terrain, never crashes)
    const rgb = `${c[0]},${c[1]},${c[2]}`;
    const dr = S.driftMax > 0 ? Math.min(t - e.t, S.driftMax) : 0; // echoes are still images (driftMax 0)
    const ox = (e.vx || 0) * dr, oy = (e.vy || 0) * dr;
    if (ox || oy) { ctx.save(); ctx.translate(ox, oy); }
    if (e.kind === 'cable') { drawCableEcho(ctx, e, a, c, px); if (ox || oy) ctx.restore(); continue; }
    if (e.line) {
      ctx.strokeStyle = `rgba(${rgb},${(a * 0.25).toFixed(3)})`; ctx.lineWidth = 7 * px;
      ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
      ctx.strokeStyle = `rgba(${rgb},${a.toFixed(3)})`; ctx.lineWidth = 2 * px;
      ctx.beginPath(); ctx.moveTo(e.x1, e.y1); ctx.lineTo(e.x2, e.y2); ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(${rgb},${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(e.x1, e.y1, 2.5 * px, 0, TAU); ctx.fill();
    }
    if (ox || oy) ctx.restore();
  }
  ctx.restore();
}

// Torpedoes scream through the water: drawn over the darkness with a hot outline and a churning bubble trail.
function drawTorpedoNoise(ctx, game, px) {
  if (!game.torpedoes.length) return;
  const t = game.time;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
  for (const tp of game.torpedoes) {
    const c = Math.cos(tp.angle), s = Math.sin(tp.angle), L = 20 * CONFIG.subs.torpedoScale;
    for (let k = 1; k <= 10; k++) { // churning bubbles behind it
      const bx = tp.x - c * L * (0.9 + k * 0.35) + Math.sin(t * 13 + k * 2.1) * 3 * px, by = tp.y - s * L * (0.9 + k * 0.35) + Math.cos(t * 11 + k) * 3 * px;
      ctx.fillStyle = `rgba(200,235,255,${(0.35 * (1 - k / 11)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(bx, by, Math.max(1.2 * px, (2 + k * 0.6) * CONFIG.subs.torpedoScale * 0.5), 0, TAU); ctx.fill();
    }
    glowDot(ctx, tp.x, tp.y, Math.max(L * 1.6, 26 * px), [255, 130, 90], 0.35 + 0.15 * Math.sin(t * 20));
    ctx.strokeStyle = 'rgba(255,190,150,0.9)'; ctx.lineWidth = 1.6 * px; tracePoly(ctx, tp.poly); ctx.stroke();
  }
  ctx.restore();
}

// Cable echoes look volatile, as if current runs through them: the line jitters and flickers every frame, with a
// white-hot core now and then and small sparks forking off (CONFIG.sonar.cableFx).
function drawCableEcho(ctx, e, a, c, px) {
  const F = CONFIG.sonar.cableFx, fl = 1 - F.flicker * Math.random() * Math.random();
  a *= fl;
  const rgb = `${c[0]},${c[1]},${c[2]}`, J = F.jitter * px;
  if (!e.line) {
    ctx.fillStyle = `rgba(${rgb},${a.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(e.x1 + rand(-J, J), e.y1 + rand(-J, J), 2.5 * px, 0, TAU); ctx.fill();
    return;
  }
  const dx = e.x2 - e.x1, dy = e.y2 - e.y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, n = F.segments;
  const pts = [];
  for (let k = 0; k <= n; k++) { const f = k / n, j = rand(-1, 1) * J * (k === 0 || k === n ? 0.4 : 1); pts.push([e.x1 + dx * f + nx * j, e.y1 + dy * f + ny * j]); }
  const path = () => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); };
  ctx.strokeStyle = `rgba(${rgb},${(a * 0.3).toFixed(3)})`; ctx.lineWidth = rand(6, 11) * px; path(); ctx.stroke();
  ctx.strokeStyle = `rgba(${rgb},${a.toFixed(3)})`; ctx.lineWidth = 2 * px; path(); ctx.stroke();
  if (Math.random() < 0.3) { ctx.strokeStyle = `rgba(255,245,255,${(a * 0.8).toFixed(3)})`; ctx.lineWidth = 1 * px; path(); ctx.stroke(); }
  if (Math.random() < F.sparkChance) { // a spark forks off
    const f = Math.random(), sx = e.x1 + dx * f, sy = e.y1 + dy * f, side = Math.random() < 0.5 ? 1 : -1;
    ctx.strokeStyle = `rgba(255,235,255,${Math.min(1, a * 1.5).toFixed(3)})`; ctx.lineWidth = 1.2 * px;
    ctx.beginPath(); ctx.moveTo(sx, sy);
    let x = sx, y = sy;
    for (let k = 0; k < 3; k++) { x += (nx * side + rand(-0.8, 0.8) * dx / l) * F.sparkLen * px / 3; y += (ny * side + rand(-0.8, 0.8) * dy / l) * F.sparkLen * px / 3; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}

// HUD style ("Sonar Instrument"): thin cyan lines, Space Mono labels, Space Grotesk text, numbers only where
// they matter (depth). Fonts load from Google Fonts in index.html; the fallbacks keep it readable offline.
const HUD = {
  mono: "'Space Mono', ui-monospace, Menlo, monospace", sans: "'Space Grotesk', system-ui, sans-serif",
  cyan: '#7FE3F0', ink: '#E6F7FA', text: '#CFEFF5', label: '#9ED9E3', food: '#F2D36B', warn: '#FF8A7A',
  green: '#7CF29A', track: 'rgba(127,227,240,0.16)', line: 'rgba(127,227,240,0.35)', panel: 'rgba(2,14,26,0.55)',
};
function hudFont(ctx, size, mono = false, bold = false) {
  ctx.font = `${bold ? '700 ' : ''}${size}px ${mono ? HUD.mono : HUD.sans}`;
}
function hudLabel(ctx, text, x, y, color = HUD.label) {
  hudFont(ctx, 11, true); ctx.fillStyle = color;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
  ctx.fillText(text, x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
// stat bar: LABEL  [▓▓▓▓▓▓▓░░░]  - a clear rounded bar with a soft glow, no numbers
function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, h / 2, w / 2); ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// Classic, readable bar colours: red health, blue air, amber food (darker when too low to sprint), violet size,
// green zone adaptation (gold when you rule it), yellow-green venom.
const BARS = { health: '#D9443F', air: '#3E8FD6', food: '#E0A23A', foodLow: '#8A6A34', size: '#8E79D2', zone: '#5FAE5A',
               zoneRuled: '#D8B443', venom: '#A6C93A' };
function bar(ctx, x, y, w, frac, color, label, warn) {
  hudFont(ctx, 12, true, true); ctx.fillStyle = warn ? HUD.warn : HUD.text;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
  ctx.fillText(label, x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const bx = x + 52, h = 8, f = clamp(frac, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; roundRect(ctx, bx, y - h / 2, w, h, 4); ctx.fill();
  ctx.strokeStyle = 'rgba(207,239,245,0.25)'; ctx.lineWidth = 1; roundRect(ctx, bx + 0.5, y - h / 2 + 0.5, w - 1, h - 1, 4); ctx.stroke();
  if (f > 0.01) {
    ctx.save(); ctx.shadowColor = warn ? HUD.warn : color; ctx.shadowBlur = 3; // a soft glow, not neon
    ctx.fillStyle = warn ? HUD.warn : color; roundRect(ctx, bx, y - h / 2, Math.max(h, w * f), h, 4); ctx.fill(); ctx.restore();
  }
  return bx;
}

// The regen steps on the HP bar (CONFIG.whale.regenThirds, CONFIG.regenHud): notches split the bar into thirds, and
// while you heal little chevrons drift right from the fill's edge - one per x of regen speed (>>> in the lowest third,
// >> in the middle, > in the top), so the player sees that a low bar heals faster.
function drawRegenSteps(ctx, game, bx, y, bw, poisoned) {
  const w = game.whale, H = CONFIG.regenHud, h = 8;
  ctx.save();
  ctx.fillStyle = H.notch; // two notches cut into the bar at 1/3 and 2/3
  for (const k of [1 / 3, 2 / 3]) ctx.fillRect(Math.round(bx + bw * k) - 1, y - h / 2 - 1, 2, h + 2);
  if (w.regenOn && !poisoned && game.state === 'playing') {
    const f = clamp(w.health / w.stats.maxHealth, 0, 1), n = regenBoost(w), ex = bx + bw * f;
    const room = bx + bw - ex - 3; // only inside the empty part of the bar
    if (room > 6) {
      ctx.beginPath(); ctx.rect(ex + 2, y - h, room + 1, h * 2); ctx.clip();
      ctx.strokeStyle = H.color; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const ph = (game.time * H.speed * n) % 1; // faster drift at a faster step
      for (let i = 0; i < n; i++) {
        const cx = ex + 5 + (i + ph) * H.gap; ctx.globalAlpha = H.alpha * (1 - 0.6 * (i + ph) / n);
        ctx.beginPath(); ctx.moveTo(cx - 2, y - 3); ctx.lineTo(cx + 1.5, y); ctx.lineTo(cx - 2, y + 3); ctx.stroke();
      }
    }
  }
  ctx.restore();
}
function canAffordAny(w) {
  return CONFIG.upgrades.some(u => w.canBuy(u) && w.canAfford(u));
}

function drawHUD(ctx, game) {
  const w = game.whale, s = w.stats, W = game.cw, H = game.ch, t = game.time, G = CONFIG.growth;
  const blinkOn = Math.floor(t * 4) % 2 === 0;
  ctx.textBaseline = 'middle';

  if (game.state !== 'title') {
    const lowAir = w.oxygen / s.maxOxygen < 0.25;
    // --- top left: four thin stat lines, no numbers
    const BW = 220, L = 28;
    ctx.fillStyle = HUD.panel; roundRect(ctx, L - 12, 14, BW + 52 + 24, (game.wanted > 0 ? 184 : 148) + (s.secondChance > 0 ? 20 : 0), 6); ctx.fill(); // backing for contrast
    bar(ctx, L, 32, BW, w.oxygen / s.maxOxygen, BARS.air, 'AIR', lowAir && blinkOn);
    const poisoned = w.poisonT > 0; // stonefish venom: the health bar turns sickly green and blinks
    bar(ctx, L, 54, BW, w.health / s.maxHealth, poisoned ? BARS.venom : BARS.health, poisoned ? 'VENOM' : 'HP', (w.health / s.maxHealth < 0.25 || poisoned) && blinkOn);
    drawRegenSteps(ctx, game, L + 52, 54, BW, poisoned);
    const canSprint = w.energy > s.maxEnergy * s.sprintMinEnergy;
    const fx = bar(ctx, L, 76, BW, w.energy / s.maxEnergy, canSprint ? BARS.food : BARS.foodLow, 'FOOD', w.energy < s.maxEnergy * 0.12 && blinkOn);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(fx + BW * s.sprintMinEnergy - 1, 69, 2, 14); // sprint threshold mark
    if (s.secondChance > 0) { const left = secondChanceLeft(game, w); // the Sentient extra life: ready, or recharging
      hudLabel(ctx, left > 0 ? `SECOND CHANCE ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : 'SECOND CHANCE READY', L, game.wanted > 0 ? 194 : 158, left > 0 ? '#8f7fae' : '#d8b8ff'); }
    if (w.momentumK > 0) { ctx.globalAlpha = w.momentumK; hudLabel(ctx, `MOMENTUM +${Math.round(CONFIG.momentum.boosts[Math.min(Math.round(s.momentum), CONFIG.momentum.boosts.length) - 1] * 100)}%`, L, (game.wanted > 0 ? 198 : 162) + (s.secondChance > 0 ? 20 : 0), HUD.cyan); ctx.globalAlpha = 1; }
    if (w.hunterK > 0) hudLabel(ctx, `ECHO HUNTER +${Math.round(s.hunterBoost * 100)}%`, L, (game.wanted > 0 ? 198 : 162) + (s.secondChance > 0 ? 20 : 0) + (w.momentumK > 0 ? 18 : 0), '#bfffd0');
    bar(ctx, L, 98, BW, (w.size - 1) / (G.maxSize - 1), BARS.size, 'SIZE');
    // zone: how adapted you are to the zone you're in; gold once you rule it
    const zd = w.zone ? game.zoneDef(w.zone) : null, ruled = zd && w.apex.has(zd.id);
    if (zd) {
      bar(ctx, L, 120, BW, ruled ? 1 : (w.adapt[zd.id] || 0), ruled ? BARS.zoneRuled : BARS.zone, 'ZONE');
      hudLabel(ctx, `${zd.name.toUpperCase()} · ${ruled ? 'YOU RULE IT' : 'ADAPTING - YOU ARE WEAK HERE'}`, L, 142, ruled ? HUD.food : HUD.text);
    }
    if (game.wanted > 0) { // GTA-style wanted stars
      hudLabel(ctx, 'WANTED', L, 170, HUD.food);
      hudFont(ctx, 15, true, true); ctx.fillStyle = blinkOn ? HUD.food : HUD.warn;
      ctx.fillText(`${'★'.repeat(game.wanted)}${'☆'.repeat(CONFIG.wanted.maxStars - game.wanted)}`, L + 66, 170);
      ctx.fillStyle = HUD.track; ctx.fillRect(L + 66, 182, 110, 2); // time until the next star drops
      ctx.fillStyle = HUD.food; ctx.fillRect(L + 66, 182, 110 * clamp(game.wantedT / CONFIG.wanted.decayTime, 0, 1), 2);
    }

    // --- right edge: depth thread (0 m at the top) with your dive limit, big depth readout above the quests
    const depthM = Math.max(0, w.y * CONFIG.metersPerUnit), TX = W - 30, T0 = 28, T1 = H - 40;
    const scaleM = Math.max(3000, s.maxDepth * 1.1), ty = m => T0 + (T1 - T0) * clamp(m / scaleM, 0, 1);
    if (!game.cosmic) { // no depth in space
    const tg = ctx.createLinearGradient(0, T0, 0, T1);
    tg.addColorStop(0, 'rgba(127,227,240,0.55)'); tg.addColorStop(1, 'rgba(127,227,240,0.12)');
    ctx.fillStyle = tg; ctx.fillRect(TX - 1, T0, 2, T1 - T0);
    for (let m = 500; m < scaleM; m += 500) { ctx.fillStyle = 'rgba(127,227,240,0.3)'; ctx.fillRect(TX - 4, ty(m), 8, 1); }
    ctx.fillStyle = HUD.warn; ctx.fillRect(TX - 8, ty(s.maxDepth) - 1, 16, 2); // your dive limit
    const markY = ty(depthM);
    ctx.save(); ctx.shadowColor = w.overDepth ? HUD.warn : HUD.cyan; ctx.shadowBlur = 14;
    ctx.fillStyle = w.overDepth ? HUD.warn : HUD.cyan; ctx.beginPath(); ctx.arc(TX, markY, 6, 0, TAU); ctx.fill(); ctx.restore();
    }

    ctx.textAlign = 'right';
    hudFont(ctx, 36, true, true); ctx.fillStyle = w.overDepth && blinkOn ? HUD.warn : HUD.ink;
    if (game.neon) { ctx.save(); ctx.fillStyle = HUD.panel; ctx.fillRect(W - 230, 8, 222, 72); ctx.restore(); } // readable on the White
    const dTxt = `${Math.round(depthM)}`; ctx.fillText(dTxt, W - 72, 40);
    ctx.textAlign = 'left'; hudFont(ctx, 15, true); ctx.fillStyle = HUD.label; ctx.fillText('m', W - 68, 46);
    ctx.textAlign = 'right';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.5px';
    hudFont(ctx, 11, true); ctx.fillStyle = w.overDepth ? HUD.warn : HUD.label;
    ctx.fillText(game.cosmic ? 'BEYOND THE DEEP' : `LIMIT ${Math.round(s.maxDepth)} M`, W - 54, 68);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.textAlign = 'left';

    drawQuests(ctx, game);
    if (game.showChain) drawFoodChain(ctx, game);
    else drawHunting(ctx, game);

    // --- bottom right: the EVOLVE button - only at the surface (you can only evolve up there); points shown below
    game.evolveRect = null;
    const airborne = w.breachAir && w.y < 0 && !game.cosmic; // mid-breach: the button "presses itself" to teach the shortcut
    if (game.canEvolve() || airborne) {
      const bw = 190, can = canAffordAny(w), press = airborne && (performance.now() / 1000 * 1.8) % 1 < 0.35;
      const bh = press ? 37 : 40, bx = W - 54 - bw, by = H - 84 + (press ? 4 : 0);
      if (airborne) { ctx.save(); ctx.shadowColor = HUD.food; ctx.shadowBlur = press ? 6 : 18; ctx.fillStyle = 'rgba(0,0,0,0)';
        ctx.strokeStyle = 'rgba(255,209,102,0.5)'; ctx.lineWidth = 3; roundRect(ctx, bx - 2, H - 86, bw + 4, 44 + 4, 8); ctx.stroke(); ctx.restore();
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(ctx, bx, H - 84 + 4, bw, 40 - 1, 6); ctx.fill(); } // the key's side, seen when it is up
      const hover = game.input.mx > bx && game.input.mx < bx + bw && game.input.my > by && game.input.my < by + bh;
      ctx.fillStyle = press ? 'rgba(255,209,102,0.35)' : hover ? 'rgba(127,227,240,0.28)' : 'rgba(2,14,26,0.85)'; roundRect(ctx, bx, by, bw, bh, 6); ctx.fill();
      ctx.strokeStyle = airborne || (can && blinkOn) ? HUD.food : HUD.cyan; ctx.lineWidth = 1.5; roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 6); ctx.stroke();
      ctx.textAlign = 'center'; hudFont(ctx, 15, false, true); ctx.fillStyle = can ? HUD.food : HUD.ink;
      ctx.fillText('EVOLVE  [SPACE]', bx + bw / 2, by + bh / 2 + 1); ctx.textAlign = 'left';
      game.evolveRect = { x: bx, y: by, w: bw, h: bh };
    }
    if (w.mystery > 0) { ctx.textAlign = 'right'; hudLabel(ctx, `◆ ${w.mystery} MYSTERY POINT${w.mystery === 1 ? '' : 'S'}`, W - 54, H - (w.points > 0 ? 48 : 30), '#d8b8ff'); ctx.textAlign = 'left'; }
    if (w.points > 0) {
      ctx.textAlign = 'right';
      const txt = `${w.points} UPGRADE POINT${w.points === 1 ? '' : 'S'}${game.canEvolve() ? '' : ' · U TO READ · SURFACE TO EVOLVE'}`;
      hudLabel(ctx, txt, W - 54, H - 30, canAffordAny(w) && blinkOn ? HUD.cyan : HUD.text);
      ctx.textAlign = 'left';
    }

    // --- top centre: messages and warnings the whale could plausibly hear
    const msgs = [];
    if (game.message) msgs.push([game.message.text, game.message.color]);
    if (game.pods.some(p => p.alertT > 0)) msgs.push(['Orca calls nearby — you are being hunted', HUD.warn]);
    if (lowAir) msgs.push(['Low air — surface!', HUD.cyan]);
    if (w.overDepth) msgs.push(['Too deep — the pressure is crushing you!', HUD.warn]);
    ctx.textAlign = 'center'; hudFont(ctx, 13, true);
    const my0 = W > 1250 ? 34 : 200; // below the stat lines on narrow screens
    msgs.forEach(([m, c], i) => {
      const tw = ctx.measureText(m).width, yy = my0 + i * 34;
      ctx.fillStyle = HUD.panel; ctx.fillRect(W / 2 - tw / 2 - 14, yy - 14, tw + 28, 28);
      ctx.strokeStyle = HUD.line; ctx.lineWidth = 1; ctx.strokeRect(W / 2 - tw / 2 - 14 + 0.5, yy - 14 + 0.5, tw + 27, 27);
      ctx.fillStyle = c; ctx.fillText(m, W / 2, yy + 1);
    });
    ctx.textAlign = 'left';

    // Fight bar: shown while biting something that takes several bites (struggles, giant squid)
    const fp = game.fight && game.fight.prey;
    if (fp && !fp.dead && fp.maxHp) {
      const bw = 360, bx = W / 2 - bw / 2, by = H - 46;
      ctx.fillStyle = HUD.track; ctx.fillRect(bx, by, bw, 4);
      ctx.fillStyle = HUD.food; ctx.fillRect(bx, by, bw * Math.max(0, fp.hp) / fp.maxHp, 4);
      if (game.grab && game.fight.grip !== undefined) { // how firmly you hold it: when this runs out it breaks loose
        const gp = game.fight.grip;
        ctx.fillStyle = HUD.track; ctx.fillRect(bx, by + 10, bw, 3);
        ctx.fillStyle = gp < 0.3 ? HUD.warn : HUD.cyan; ctx.fillRect(bx + bw * (1 - gp) / 2, by + 10, bw * gp, 3);
        ctx.textAlign = 'center'; hudFont(ctx, 10, true); ctx.fillStyle = HUD.label;
        ctx.fillText((game.grab.openings ? 'GRIP · SHIFT: SHAKE IT · SPACE IN AN OPENING: POWER BITE' : 'GRIP · SHIFT: SHAKE IT'), W / 2, by + 24);
        if (game.fight.open) { // an opening: it tires for a moment
          const pulse = 0.7 + 0.3 * Math.sin(game.time * 30);
          ctx.font = `bold 26px ${HUD.sans}`; ctx.fillStyle = `rgba(255,209,102,${pulse.toFixed(3)})`;
          const k = game.grab.openT / CONFIG.grab.openingTime, sweet = k <= CONFIG.grab.sweetSpot;
          ctx.fillText(sweet ? 'BITE!  [SPACE / CLICK]' : 'BITE WHEN THE RING CLOSES IN', W / 2, by - 70);
        }
      }
      ctx.textAlign = 'center';
      hudLabel(ctx, `${fp.sp.name.toUpperCase()} · ${game.fight.label.toUpperCase()}`, W / 2, by - 14, HUD.food);
      ctx.textAlign = 'left';
    }

    drawLearnedIndicators(ctx, game);

    // Torpedo noise: an edge arrow toward every torpedo you can hear but not see - and every lobbed harpoon in flight
    for (const tp of [...game.torpedoes, ...game.harpoons.filter(h => h.lob)]) {
      const d = dist(tp.x, tp.y, w.x, w.y);
      if (!tp.lob && d > CONFIG.subs.hearRange * w.size) continue;
      const sx = (tp.x - game.cam.x) * game.cam.z, sy = (tp.y - game.cam.y) * game.cam.z;
      if (sx > 0 && sx < W && sy > 0 && sy < H) continue;
      const a = Math.atan2(sy - H / 2, sx - W / 2);
      const ex = clamp(W / 2 + Math.cos(a) * W, 40, W - 80), ey = clamp(H / 2 + Math.sin(a) * H, 140, H - 40);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
      ctx.fillStyle = `rgba(255,110,80,${(0.5 + 0.5 * Math.abs(Math.sin(game.time * 10))).toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -10); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,170,140,0.9)'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(tp.shell ? 'SHELL' : tp.lob ? 'HARPOON' : 'TORPEDO', ex, ey + 22); ctx.textAlign = 'left';
    }
    // (the 'propellers' edge arrow for ships you can hear was removed at the user's request)

    // Crosshair with cooldown rings (only while playing; menus use the normal mouse cursor)
    const mx = game.input.mx, my = game.input.my;
    if (game.state === 'playing') {
    ctx.strokeStyle = 'rgba(180,235,255,0.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx, my, 6, 0, TAU); ctx.stroke();
    const cb = game.sonar.cool.beam / game.sonar.maxCool.beam;
    const cu = game.sonar.cool.burst / game.sonar.maxCool.burst;
    if (cb > 0) { ctx.strokeStyle = 'rgba(180,235,255,0.6)'; ctx.beginPath(); ctx.arc(mx, my, 11, -Math.PI / 2, -Math.PI / 2 + TAU * cb); ctx.stroke(); }
    if (cu > 0) { ctx.strokeStyle = 'rgba(255,220,150,0.6)'; ctx.beginPath(); ctx.arc(mx, my, 16, -Math.PI / 2, -Math.PI / 2 + TAU * cu); ctx.stroke(); }
    }
  }

  if (game.state === 'title') overlay(ctx, W, H, 'DEEP ECHO', [
    'You are a young sperm whale. The deep is pitch black — click to see.',
    `Hunt your FAVORITE SNACK (bottom left) to move up the food chain — and finally hunt the Giant Squid.`,
    '',
    'WASD / Arrows — swim      Shift — sprint (burns air + energy)',
    'Left click — sonar beam toward mouse      Right click / E — 360° burst      Space — evolve',
    'U — evolve (spend upgrade points)      F — food chain      M — mute      P — pause + sound settings',
    'Quests (top right) give free upgrades. The thread on the right edge shows your depth and dive limit.',
    'Surface for air. Orcas hear your clicks. Once you are big, whalers hunt the surface.',
    '',
    'Click or press Enter to dive',
  ]);
  else if (game.state === 'paused') drawSoundMenu(ctx, game);
  else if (game.state === 'upgrades') drawUpgradeMenu(ctx, game);
  else if (game.state === 'dead') overlay(ctx, W, H, w.lastDamage || 'You died.', [
    `Score ${w.score}   ·   Eaten ${w.eaten}   ·   Size ${w.size.toFixed(2)}   ·   Survived ${Math.floor(w.timeAlive)}s`,
    `Best ${game.best}`,
    '',
    'Press R or click to try again',
  ]);
  else if (game.state === 'won' && game.wonSpecies && game.wonSpecies.id === 'starserpent') overlay(ctx, W, H, 'You devoured the stars', [
    'You ate the Star Serpent. Nothing glimmers in the abyss that you have not eaten.',
    `Score ${w.score}   ·   Eaten ${w.eaten}   ·   Time ${Math.floor(w.timeAlive)}s`,
    '',
    'C — keep swimming      R — new game',
  ]);
  else if (game.state === 'won') overlay(ctx, W, H, 'You are the Leviathan', [
    'You ate the Giant Squid. Nothing in the deep can challenge you now. But something glimmers further down...',
    `Score ${w.score}   ·   Eaten ${w.eaten}   ·   Time ${Math.floor(w.timeAlive)}s`,
    '',
    'C — keep swimming      R — new game',
  ]);
}

// Bottom-left: the food chain. Grey = too big for now, white = edible, ✓ = eaten at least once.
// Off-screen pings of fully learned (100% scanned) creatures: an arrow at the screen edge with a small
// silhouette of the creature, like the propeller indicator. Fades with the echo.
function drawLearnedIndicators(ctx, game) {
  const W = game.cw, H = game.ch, t = game.time, S = CONFIG.sonar, seen = new Set();
  for (let i = game.sonar.models.length - 1; i >= 0; i--) {
    const m = game.sonar.models[i];
    if (m.f < 1 || t < m.t || seen.has(m.owner)) continue; // (the kraken counts once it is complete)
    seen.add(m.owner);
    const age = (t - m.t) / m.life;
    if (age >= 1) continue;
    const sx = (m.x - game.cam.x) * game.cam.z, sy = (m.y - game.cam.y) * game.cam.z;
    if (sx > 0 && sx < W && sy > 0 && sy < H) continue;
    const a = Math.atan2(sy - H / 2, sx - W / 2);
    // project onto the screen border (with margin)
    const mx = W / 2 - 50, my = H / 2 - 50, k = Math.min(mx / Math.abs(Math.cos(a) || 1e-6), my / Math.abs(Math.sin(a) || 1e-6));
    const ex = W / 2 + Math.cos(a) * k, ey = H / 2 + Math.sin(a) * k;
    const c = S.colors[m.kind] || S.colors.inedible, al = Math.pow(1 - age, 1.2);
    const col = `rgba(${c[0]},${c[1]},${c[2]},${al.toFixed(3)})`;
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(22, -8); ctx.lineTo(22, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
    // tiny silhouette of the creature, facing the way it was swimming
    const pts = transformShape(SHAPES[m.shape], ex, ey, m.angle, 0.32);
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${(al * 0.25).toFixed(3)})`; ctx.strokeStyle = col; ctx.lineWidth = 1.2;
    tracePoly(ctx, pts); ctx.fill(); ctx.stroke();
  }
}

// Bottom left, compact: what you hunt now and how far to the next species. F opens the full food chain.
function drawHunting(ctx, game) {
  const w = game.whale, st = w.snack(), sp = w.snackSpecies(), next = w.nextSpecies(), H = game.ch, x = 28;
  const chain = game.chainOf(w.topSpecies()), tier = chain.indexOf(w.topSpecies()) + 1;
  if (game.neon) { ctx.fillStyle = HUD.panel; ctx.fillRect(x - 12, H - 76, 420, 64); } // readable on the White
  hudLabel(ctx, 'FAVORITE SNACK', x, H - 58);
  hudFont(ctx, 18, false, true); ctx.fillStyle = HUD.green; ctx.fillText(sp.name, x, H - 36);
  const tw = ctx.measureText(sp.name).width;
  hudFont(ctx, 14); ctx.fillStyle = HUD.text;
  const kind = st.off > 0 ? '  ·  hard fight' : st.off < 0 ? '  ·  easy' : '';
  ctx.fillText(`  ·  ${st.got} / ${st.need}${kind}`, x + tw, H - 36);
  // overall progress: your tier in the chain, and the snack steps to the next one
  const need = w.unlockNeed(), have = Math.min(need, w.snackState().steps);
  const prog = next ? `TIER ${tier}/${chain.length} · ${'●'.repeat(have)}${'○'.repeat(need - have)} TO ${next.name.toUpperCase()}` : `TIER ${tier}/${chain.length}`;
  hudLabel(ctx, `${prog} · F · FOOD CHAIN`, x, H - 16, 'rgba(158,217,227,0.6)');
}

function drawFoodChain(ctx, game) {
  const w = game.whale, list = game.realmSpecies(), rowH = 17;
  const x = 28, y = game.ch - 30 - (list.length + 1) * rowH;
  ctx.fillStyle = HUD.panel;
  ctx.fillRect(x - 10, y - 30, 312, (list.length + 1) * rowH + 40);
  ctx.strokeStyle = HUD.line; ctx.lineWidth = 1; ctx.strokeRect(x - 9.5, y - 29.5, 311, (list.length + 1) * rowH + 39);
  { // the kraken: not food, but a discovery
    const yy = y + list.length * rowH + 4, pct = Math.round(100 * game.krakenFraction() / CONFIG.kraken.completeAt);
    hudFont(ctx, 12); ctx.fillStyle = game.krakenFound ? HUD.food : '#6F8A96';
    ctx.fillText(game.krakenFound ? 'Kraken' : '??? (something in the abyss)', x + 16, yy);
    ctx.textAlign = 'right';
    if (game.krakenFound) ctx.fillText(game.krakenDone ? '◉ scanned' : `scanned ${Math.min(99, pct)}%`, x + 290, yy);
    ctx.textAlign = 'left';
  }
  hudLabel(ctx, 'FOOD CHAIN · F TO CLOSE', x, y - 14);
  hudFont(ctx, 12);
  list.forEach((sp, i) => {
    const yy = y + i * rowH + 4, edible = w.canEat(sp), n = w.eatenBy[sp.id] || 0, isTop = sp === w.topSpecies();
    ctx.fillStyle = sp.color; ctx.fillRect(x, yy - 4, 8, 8);
    ctx.fillStyle = edible ? (sp.final ? '#ff9b8a' : '#e8f4ff') : '#5f7080';
    ctx.fillText(`${i + 1}·${sp.name}`, x + 16, yy);
    const M = CONFIG.sonar.model, sc = w.scans[sp.id] || 0, pct = Math.min(100, Math.round(100 * sc / M.scansForFull));
    const lockPct = Math.round(100 * clamp((sc - M.scansForFull) / (M.scansForLock - M.scansForFull), 0, 1));
    // scan %, then ◉ (fully learned) with the Echo Lock progress, then ◉L (Echo Lock learned)
    if (pct > 0) { ctx.fillStyle = sc >= M.scansForLock ? '#bfffd0' : pct >= 100 ? '#9fe8ff' : '#4f8aa8';
      ctx.fillText(sc >= M.scansForLock ? '◉L' : pct >= 100 ? `◉${lockPct}%` : `${pct}%`, x + 162, yy); }
    ctx.fillStyle = edible ? (sp.final ? '#ff9b8a' : '#e8f4ff') : '#5f7080';
    ctx.textAlign = 'right';
    const r = w.nutrition(sp);
    if (edible && r < 0.999) ctx.fillStyle = r < 0.3 ? '#5f7080' : '#c9b37a';
    const gap = w.tierGap(sp);
    let lockText = 'locked';
    if (!edible && gap >= 1) {
      lockText = 'fight · ' + w.struggleFor(sp).label.replace(' fight', '');
      ctx.fillStyle = gap <= 2 ? '#c9b37a' : '#8a7a5a';
    }
    let text = edible ? (r < 0.999 ? `worth ${Math.round(r * 100)}%` : n ? `✓ ${n}` : 'new') : lockText;
    if (sp === w.snackSpecies()) { // your favorite snack
      const st = w.snack(); text = `snack ${st.got}/${st.need}`; ctx.fillStyle = '#bfffd0';
    } else if (isTop && w.nextSpecies()) { // your tier: snack steps towards the next species
      text = `tier · ${Math.min(w.snackState().steps, w.unlockNeed())}/${w.unlockNeed()} → next`; ctx.fillStyle = '#ffd166';
    }
    ctx.fillText(text, x + 290, yy);
    ctx.textAlign = 'left';
  });
}

// Evolve menu: spend scarce upgrade points (1 point = 1 level). Quest rewards show as bonus levels.
// Evolve: three random choices from the skills you can level now (game.evolveChoices, rerolled after each pick; skill
// categories you have nothing in yet are forced in first), and
// the skill tree below them - 7 main skills, each with its nested skills (which can't pass the main skill's level).
function evolveChoices(game) {
  const w = game.whale;
  const R = CONFIG.upgrades.find(u => u.id === CONFIG.upgradeRoot);
  if (R && w.totalLevel(R.id) < CONFIG.rootForceTo && w.canBuy(R)) return [R]; // your first evolution is forced: Breach Strike
  if (!game.evolveChoices || game.evolveChoices.some(id => !w.canBuy(CONFIG.upgrades.find(u => u.id === id)))) {
    const U = CONFIG.upgrades, open = U.filter(u => w.canBuy(u)).sort(() => Math.random() - 0.5);
    // a skill category (main skill + its nested skills) you have no levels in at all is FORCED into the choices
    const root = CONFIG.upgradeRoot, isMain = u => u.requires === root || (!u.requires && u.id !== root);
    const untouched = open.filter(u => isMain(u) && U.every(x => (x.id !== u.id && x.requires !== u.id) || !w.totalLevel(x.id)));
    const pick = untouched.slice(0, 3);
    for (const u of open) if (pick.length < 3 && !pick.includes(u)) pick.push(u);
    game.evolveChoices = pick.sort(() => Math.random() - 0.5).map(u => u.id);
  }
  return game.evolveChoices.map(id => CONFIG.upgrades.find(u => u.id === id));
}

function drawUpgradeMenu(ctx, game) {
  const w = game.whale, W = game.cw, H = game.ch, U = CONFIG.upgrades, E = CONFIG.evolveUI, t = performance.now() / 1000;
  const atSurface = game.canEvolve(), mx = game.input.mx, my = game.input.my;
  const choices = evolveChoices(game), choosing = atSurface && choices.length > 0 && choices.some(u => w.canAfford(u));
  const pick = new Set(choosing ? choices.map(u => u.id) : []);
  ctx.save();
  ctx.fillStyle = 'rgba(1,8,16,0.97)'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  // header
  ctx.textAlign = 'left'; hudFont(ctx, 22, false, true); ctx.fillStyle = HUD.ink; ctx.fillText('EVOLVE', 28, 44);
  hudFont(ctx, 13); ctx.fillStyle = w.points > 0 && atSurface ? HUD.food : '#8fa6b8';
  const pts = `${w.points} upgrade point${w.points === 1 ? '' : 's'}${w.mystery ? `  ·  ${w.mystery} ◆` : ''}`;
  ctx.fillText(!atSurface ? `${pts}  ·  READ ONLY - surface to evolve` : choosing
    ? `${pts}  ·  ${choices.length === 1 && choices[0].id === CONFIG.upgradeRoot ? 'your first evolution: Breach Strike' : 'choose one of the three below'}`
    : w.points > 0 ? `${pts}  ·  nothing you can afford right now` : 'No upgrade points - grow your diet and finish quests to earn them', 28, 66);
  ctx.textAlign = 'right'; hudFont(ctx, 12); ctx.fillStyle = '#6f8aa0';
  ctx.fillText('hover a skill to read it  ·  Space, 1 / 2 / 3 or click a choice  ·  U / Esc to close (Space closes when there is nothing to buy)', W - 28, 44);

  // layout: the tree fits a 820 x 470 box above the choice row
  const bottom = 128, k = Math.max(0.45, Math.min(W / 840, (H - 84 - bottom) / 470));
  const cx = W / 2, cy = 84 + (H - 84 - bottom) / 2, z = E.whaleScale * k;
  const ph = t * 1.6, amp = 0.3, A = CONFIG.whaleLook;
  const off = u => amp * A.tailSwing * Math.pow(clamp(u, 0, 1), 2.2) * Math.sin(ph - u * 3.2);
  const wx = cx + 7 * k, wy = cy + 4 * k;
  const at = (id) => { const [x, y] = E.anchor[id] || [0, 0]; return [wx + x * z, wy + (y + off((94 - x) / 174)) * z]; };
  const ring = (deg, r) => [cx + Math.cos(deg * Math.PI / 180) * r[0] * k, cy + Math.sin(deg * Math.PI / 180) * r[1] * k];
  for (let i = 1; i <= 5; i++) { ctx.strokeStyle = 'rgba(127,227,240,0.06)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(cx, cy, i * 72 * k, i * 43 * k, 0, 0, TAU); ctx.stroke(); }

  // the whale: its real outline (as you see yourself in the deep); Breach Strike pulses inside it, clipped to the body
  const fake = { x: wx, y: wy, angle: 0, bodyScale: () => z, swimPhase: ph, swimAmp: amp, bend: 0 };
  const root = U.find(u => u.id === CONFIG.upgradeRoot), bp = at(CONFIG.upgradeRoot);
  ctx.save(); ctx.beginPath();
  for (let i = 0; i <= 26; i++) { const u = i / 26, [tp] = whaleProfile(u); const x = wx + (94 - 174 * u) * z, y = wy + (off(u) + tp) * z; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  for (let i = 26; i >= 0; i--) { const u = i / 26, [, bt] = whaleProfile(u); ctx.lineTo(wx + (94 - 174 * u) * z, wy + (off(u) + bt) * z); }
  ctx.closePath(); ctx.clip();
  ctx.globalAlpha = choosing && !pick.has(root.id) ? 0.5 : 1;
  for (let i = 0; i < 3; i++) { const q = (t / E.pulseEvery + i / 3) % 1, r = (14 + q * 190) * k;
    ctx.strokeStyle = `rgba(255,209,102,${(0.35 * (1 - q)).toFixed(3)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(bp[0], bp[1], r, r * 0.55, 0, 0, TAU); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(150,180,210,0.6)'; ctx.lineJoin = 'round'; drawWhaleModel(ctx, fake, 'outline', 1);
  { // BLUBBER is the whale's skin: each level adds a layer of outline around the body (gold bought, blue from quests);
    // while it is one of the choices (or hovered) the next layer shows as a pulsing preview
    const bu = U.find(u => u.id === E.skin.id);
    if (bu) {
      // the body outline as one open line: along the back from the tail to the snout, round the snout, back along the belly
      const P = [];
      for (let i = 26; i >= 0; i--) { const u = i / 26, [tp] = whaleProfile(u); P.push([94 - 174 * u, off(u) + tp]); }
      { const [t0, b0] = whaleProfile(0), m = (t0 + b0) / 2 + off(0); for (let k2 = 1; k2 < 6; k2++) { const a2 = -Math.PI / 2 + Math.PI * k2 / 6; P.push([94 + 2 * Math.cos(a2), m + (b0 - t0) / 2 * Math.sin(a2)]); } }
      for (let i = 0; i <= 26; i++) { const u = i / 26, [, bt] = whaleProfile(u); P.push([94 - 174 * u, off(u) + bt]); }
      const S = P.map(([x, y]) => [wx + x * z, wy + y * z]);
      const skin = (d) => { ctx.beginPath();
        S.forEach((p, i) => { const a2 = S[Math.max(0, i - 1)], b2 = S[Math.min(S.length - 1, i + 1)], dx = b2[0] - a2[0], dy = b2[1] - a2[1], L = Math.hypot(dx, dy) || 1;
          const x = p[0] + dy / L * d, y = p[1] - dx / L * d; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.stroke(); };
      const bl = w.levels[bu.id] || 0, ql = w.bonusLevels[bu.id] || 0, n = Math.min(bu.max, bl + ql);
      const mp = ring(E.angle[bu.id] ?? 0, E.inner), hov = Math.hypot(mx - mp[0], my - mp[1]) < 30 * k;
      ctx.save(); ctx.lineJoin = 'round'; ctx.globalAlpha = choosing && !pick.has(bu.id) ? E.dim + 0.2 : 1;
      if (n) { ctx.shadowColor = 'rgba(255,209,102,0.6)'; ctx.shadowBlur = 6; }
      for (let i = 0; i < n; i++) { ctx.lineWidth = E.skin.width; ctx.strokeStyle = i < bl ? HUD.food : '#9fe8ff'; skin(E.skin.gap * (i + 1)); }
      if ((pick.has(bu.id) || hov) && n < bu.max) { ctx.globalAlpha = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * 3.9)); ctx.shadowBlur = 0;
        ctx.setLineDash([4, 4]); ctx.strokeStyle = '#ffe7a8'; ctx.lineWidth = E.skin.width; skin(E.skin.gap * (n + 1)); }
      ctx.restore();
    }
  }

  // skill state + drawing helpers
  const st = u => w.totalLevel(u.id) > 0 ? 'own' : w.canBuy(u) ? 'open' : 'lock';
  const col = (u, s) => u.mystery ? (s === 'lock' ? '#5c4f78' : '#d8b8ff') : s === 'own' ? HUD.food : s === 'open' ? HUD.cyan : '#3d5a70';
  const alphaOf = u => choosing && !pick.has(u.id) ? E.dim : 1;
  const nodes = [];
  // a level just went up (bought or from a quest): a ping from that node
  game.evoSeen = game.evoSeen || {}; game.evoPings = (game.evoPings || []).filter(p => t - p.t < 1.4);
  for (const u of U) { const lv = w.totalLevel(u.id); if (game.evoSeen[u.id] !== undefined && lv > game.evoSeen[u.id]) game.evoPings.push({ id: u.id, t }); game.evoSeen[u.id] = lv; }
  const pips = (u, x, y) => { // gold = bought, blue = quest levels (outlined while still open)
    if (u.category) { hudFont(ctx, 10, true); ctx.textAlign = 'center'; ctx.fillStyle = '#d8b8ff'; ctx.fillText(`${w.mystery} ◆`, x, y + 6); return; }
    const bl = w.levels[u.id] || 0, ql = w.bonusLevels[u.id] || 0, bm = w.buyMax(u), n = u.max, s = 6, x0 = x - (n * (s + 3) - 3) / 2;
    for (let i = 0; i < n; i++) { const qk = i >= bm && n > 1, f = qk ? i - bm < ql : i < bl;
      if (f) { ctx.fillStyle = qk ? '#9fe8ff' : u.mystery ? '#d8b8ff' : HUD.food; ctx.fillRect(x0 + i * (s + 3), y, s, s); }
      else { ctx.strokeStyle = qk ? 'rgba(159,232,255,0.45)' : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + i * (s + 3) + 0.5, y + 0.5, s - 1, s - 1); } }
  };
  // every level (bought or from a quest) adds a tight ring around the node: gold bought, blue from quests
  const LR = E.levelRing, outR = (u, r) => r + (u.max > 0 ? LR.gap * (u.max + 0.5) : 0);
  const node = (u, p, r) => {
    const s = st(u), c = col(u, s), R = outR(u, r), hov = Math.hypot(mx - p[0], my - p[1]) < R + 4;
    nodes.push({ u, x: p[0], y: p[1], r: R });
    ctx.globalAlpha = alphaOf(u);
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fillStyle = s === 'own' ? 'rgba(255,209,102,0.2)' : 'rgba(3,18,30,0.95)'; ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = hov ? 2.6 : r > 10 ? 2 : 1.4; ctx.setLineDash(s === 'lock' ? [3, 3] : []); ctx.stroke(); ctx.setLineDash([]);
    if (s === 'own') { ctx.beginPath(); ctx.arc(p[0], p[1], r * 0.42, 0, TAU); ctx.fillStyle = c; ctx.fill(); }
    const bl = w.levels[u.id] || 0, ql = w.bonusLevels[u.id] || 0;
    for (let i = 0; i < Math.min(u.max, bl + ql); i++) {
      ctx.beginPath(); ctx.arc(p[0], p[1], r + LR.gap * (i + 1), 0, TAU); ctx.lineWidth = LR.width;
      ctx.strokeStyle = i < bl ? (u.mystery ? '#d8b8ff' : HUD.food) : '#9fe8ff'; ctx.stroke(); }
    if (pick.has(u.id) || (!choosing && s === 'open')) { ctx.globalAlpha *= 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 3.9));
      ctx.beginPath(); ctx.arc(p[0], p[1], R + 4, 0, TAU); ctx.strokeStyle = pick.has(u.id) ? '#ffe7a8' : c; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.globalAlpha = 1;
    const ci = choices.indexOf(u); if (pick.has(u.id) && ci >= 0) { const bx = p[0] + R * 0.75 + 4, by = p[1] - R * 0.75 - 4;
      ctx.beginPath(); ctx.arc(bx, by, 8, 0, TAU); ctx.fillStyle = HUD.food; ctx.fill();
      hudFont(ctx, 11, true, true); ctx.textAlign = 'center'; ctx.fillStyle = '#071420'; ctx.fillText(String(ci + 1), bx, by + 4); }
  };
  const link = (a, b, u, dash) => { const s = st(u); ctx.globalAlpha = alphaOf(u) * (s === 'lock' ? 0.45 : 0.75);
    ctx.strokeStyle = col(u, s); ctx.lineWidth = s === 'own' ? 1.8 : 1; ctx.setLineDash(dash || (s === 'lock' ? [3, 4] : []));
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; };
  const label = (u, x, y, align, size, bold, color) => { ctx.globalAlpha = alphaOf(u); hudFont(ctx, size, false, bold); ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(u.name, x, y); };

  // the whale's silhouette in screen space (body + flukes, as drawWhaleModel draws them) for the leader lines
  const bodyPoly = [], flukePoly = [];
  for (let i = 0; i <= 26; i++) { const u = i / 26, [tp] = whaleProfile(u); bodyPoly.push([wx + (94 - 174 * u) * z, wy + (off(u) + tp) * z]); }
  for (let i = 26; i >= 0; i--) { const u = i / 26, [, bt] = whaleProfile(u); bodyPoly.push([wx + (94 - 174 * u) * z, wy + (off(u) + bt) * z]); }
  { const tailY = off(1), slope = (off(1) - off(0.94)) / (0.06 * 174), fl = Math.atan(slope * 2.2) + 0.25 * Math.sin(ph - 3.6) * amp;
    const spread = 4 + 5 * Math.abs(Math.cos(ph - 3.6)), c = Math.cos(-fl), sn = Math.sin(-fl);
    const F = ([x, y]) => [wx + (-78 + x * c - y * sn) * z, wy + (tailY + x * sn + y * c) * z];
    const q = (p0, cp, p1) => { for (let j = 1; j <= 6; j++) { const tt = j / 6, a1 = (1 - tt) * (1 - tt), b1 = 2 * (1 - tt) * tt, d1 = tt * tt;
      flukePoly.push(F([a1 * p0[0] + b1 * cp[0] + d1 * p1[0], a1 * p0[1] + b1 * cp[1] + d1 * p1[1]])); } };
    flukePoly.push(F([4, -4])); q([4, -4], [-12, -6 - spread], [-26, -10 - spread]); q([-26, -10 - spread], [-20, 0], [-26, 10 + spread * 0.6]); q([-26, 10 + spread * 0.6], [-12, 5 + spread * 0.5], [4, 4]); }
  const skinOut = (() => { const bu = U.find(u => u.id === E.skin.id); return bu ? E.skin.gap * Math.min(bu.max, w.totalLevel(bu.id)) : 0; })();
  const toSkin = (from, to) => { // first point where the line from -> to meets the outline, pulled back past the skin layers
    let best = null, bt = 2;
    for (const poly of [bodyPoly, flukePoly]) for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q2 = poly[(i + 1) % poly.length], rx = to[0] - from[0], ry = to[1] - from[1], sx = q2[0] - p[0], sy = q2[1] - p[1];
      const den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) continue;
      const tt = ((p[0] - from[0]) * sy - (p[1] - from[1]) * sx) / den, uu = ((p[0] - from[0]) * ry - (p[1] - from[1]) * rx) / den;
      if (tt >= 0 && tt <= 1 && uu >= 0 && uu <= 1 && tt < bt) { bt = tt; best = poly === bodyPoly; } }
    if (best === null) return to;
    const L = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, back = (best ? skinOut : 0) + 2;
    return [from[0] + (to[0] - from[0]) * Math.max(0, bt - back / L), from[1] + (to[1] - from[1]) * Math.max(0, bt - back / L)]; };
  // main skills on the inner ring, nested skills on the outer ring
  const mains = U.filter(u => u.id !== CONFIG.upgradeRoot && (u.requires === CONFIG.upgradeRoot || u.category || !u.requires));
  const ks = Math.max(10, 10 * k), ms = Math.max(11, 12.5 * k);
  for (const m of mains) {
    const deg = E.angle[m.id] ?? 0, mp = ring(deg, E.inner), kids = U.filter(u => u.requires === m.id), a = at(m.id), s = st(m);
    kids.forEach((kd, j) => { const d = deg + (j - (kids.length - 1) / 2) * (kids.length > 3 ? E.fanMany : E.fan) * 180 / Math.PI, p = ring(d, E.outer);
      link(mp, p, kd); node(kd, p, Math.max(6, 7 * k));
      const kr = outR(kd, Math.max(6, 7 * k)), cs = Math.cos(d * Math.PI / 180), right = cs > 0.2, left = cs < -0.2, sk = st(kd);
      const c = sk === 'lock' ? '#5a768a' : kd.mystery ? '#d8b8ff' : '#a9c8dc';
      if ((kids.length > 1 && Math.abs(cs) > 0.12) || right || left) { hudFont(ctx, ks); const tw = ctx.measureText(kd.name).width; let r2 = cs >= 0; if (r2 && p[0] + kr + 5 + tw > W - 6) r2 = false; else if (!r2 && p[0] - kr - 5 - tw < 6) r2 = true;
        label(kd, p[0] + (r2 ? kr + 5 : -kr - 5), p[1] + 4, r2 ? 'left' : 'right', ks, false, c); }
      else label(kd, p[0], p[1] + (Math.sin(d * Math.PI / 180) > 0 ? kr + 13 : -kr - 6), 'center', ks, false, c);
      ctx.globalAlpha = 1; });
    // leader line from the skill toward its body part, ending at the whale's skin (outside any Blubber layers)
    link(toSkin(mp, a), mp, m, [2, 3]);
  }
  for (const m of mains) {
    const deg = E.angle[m.id] ?? 0, mp = ring(deg, E.inner), r = Math.max(11, 15 * k), up = Math.sin(deg * Math.PI / 180) < -0.3, s = st(m), R = outR(m, r);
    node(m, mp, r);
    label(m, mp[0], mp[1] + (up ? -R - 7 : R + 16), 'center', ms, true, s === 'lock' ? '#a9c8dc' : m.mystery ? '#d8b8ff' : HUD.ink);
    if (m.category) { ctx.globalAlpha = alphaOf(m); pips(m, mp[0], mp[1] + R + 21); }
    ctx.globalAlpha = 1;
  }
  { const r = Math.max(9, 11 * k); node(root, bp, r);
    label(root, bp[0], bp[1] - outR(root, r) - 7, 'center', ms, true, HUD.food); ctx.globalAlpha = 1; }
  for (const p of game.evoPings) { const n = nodes.find(o => o.u.id === p.id); if (!n) continue; const q = (t - p.t) / 1.4;
    ctx.globalAlpha = 0.9 * (1 - q); ctx.strokeStyle = HUD.food; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + q * 110 * k, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }

  // the three choices: dots at the bottom (the "cards"); hovering one lights its node in the tree
  game.menuRects = [];
  let hoverU = null, tipAt = null;
  const dy = H - 74, gap = Math.min(220, (W - 80) / 3), dx0 = W / 2 - (choices.length - 1) * gap / 2;
  ctx.strokeStyle = 'rgba(127,227,240,0.12)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(40, H - bottom + 8); ctx.lineTo(W - 40, H - bottom + 8); ctx.stroke();
  if (!choices.length) { hudFont(ctx, 14); ctx.textAlign = 'center'; ctx.fillStyle = '#8fd18f'; ctx.fillText('Every level you can buy is bought - the last levels of each skill only come from quest rewards.', W / 2, dy); }
  // the default choice (Space): the dot under the mouse, else the first one
  let defIdx = 0;
  choices.forEach((u, i) => { const x = dx0 + i * gap; if (Math.hypot(mx - x, my - dy) < 32 || (mx > x - gap / 2 + 10 && mx < x + gap / 2 - 10 && my > dy - 32 && my < H - 8)) defIdx = i; });
  game.evoDefault = defIdx;
  choices.forEach((u, i) => {
    const x = dx0 + i * gap, r = 24, hov = Math.hypot(mx - x, my - dy) < r + 8 || (mx > x - gap / 2 + 10 && mx < x + gap / 2 - 10 && my > dy - r - 8 && my < H - 8);
    const can = w.canAfford(u) && atSurface, c = u.mystery ? '#d8b8ff' : HUD.food, cost = w.costOf(u);
    if (hov) { hoverU = u; tipAt = [x - 150, dy - 150]; const n = nodes.find(o => o.u === u); if (n) { ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.globalAlpha = 0.5; ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.moveTo(x, dy - r); ctx.lineTo(n.x, n.y + n.r); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 6, 0, TAU); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke(); } }
    ctx.globalAlpha = can ? 1 : 0.45;
    ctx.beginPath(); ctx.arc(x, dy, r, 0, TAU); ctx.fillStyle = hov && can ? 'rgba(255,209,102,0.25)' : 'rgba(3,18,30,0.95)'; ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = hov ? 3 : 2; ctx.stroke();
    ctx.globalAlpha *= 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 3.9 + i)); ctx.beginPath(); ctx.arc(x, dy, r + 6, 0, TAU); ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = can ? 1 : 0.45;
    hudFont(ctx, 18, true, true); ctx.textAlign = 'center'; ctx.fillStyle = HUD.ink; ctx.fillText(String(i + 1), x, dy + 6);
    hudFont(ctx, 14, false, true); ctx.fillStyle = HUD.ink; ctx.fillText(u.name, x, dy + r + 22);
    hudFont(ctx, 12, true); ctx.fillStyle = w.canAfford(u) ? c : '#c07a6a'; ctx.fillText(u.mystery ? `${cost} ◆` : `${cost} pt${cost === 1 ? '' : 's'}`, x, dy + r + 40);
    if (i === defIdx && can) { hudFont(ctx, 10, true, true); const tw = ctx.measureText('SPACE').width + 12; // Space buys this one
      ctx.fillStyle = 'rgba(255,209,102,0.16)'; roundRect(ctx, x - tw / 2, dy - r - 26, tw, 15, 4); ctx.fill();
      ctx.fillStyle = c; ctx.fillText('SPACE', x, dy - r - 15); }
    ctx.globalAlpha = 1;
    game.menuRects.push({ x: x - gap / 2 + 10, y: dy - r - 8, w: gap - 20, h: H - 8 - (dy - r - 8), upgrade: u });
  });
  // clicking a chosen skill in the tree buys it too
  for (const n of nodes) if (pick.has(n.u.id)) game.menuRects.push({ x: n.x - n.r - 6, y: n.y - n.r - 6, w: 2 * n.r + 12, h: 2 * n.r + 12, upgrade: n.u });
  if (!hoverU) { const n = nodes.find(o => Math.hypot(mx - o.x, my - o.y) < o.r + 6); if (n) hoverU = n.u; }
  ctx.restore();
  ctx.textBaseline = 'middle';
  if (hoverU) drawSkillTip(ctx, game, hoverU, tipAt ? tipAt[0] : mx, tipAt ? tipAt[1] : my);
  ctx.textAlign = 'left';
}

// Tooltip for a skill in the tree: what it does, your level, what it needs and what it opens up.
function drawSkillTip(ctx, game, u, mx, my) {
  const w = game.whale, U = CONFIG.upgrades, W = game.cw, H = game.ch;
  const parent = u.requires && U.find(p => p.id === u.requires), kids = U.filter(k => k.requires === u.id);
  const lv = w.levels[u.id] || 0, bonus = w.bonusLevels[u.id] || 0;
  const lines = [[u.name, 'bold 14px system-ui', '#e8f4ff'], [u.desc + (u.max > 1 ? ' (per level)' : ''), '13px system-ui', '#cfe3f0'],
    u.category ? [`A category of mystery upgrades - you have ${w.mystery} ◆`, '12px system-ui', '#d8b8ff']
    : u.mystery ? [`Level ${Math.min(1, lv)}/${u.max}  ·  costs ${w.costOf(u)} ◆ mystery point (never from quests)`, '12px system-ui', '#d8b8ff']
    : u.max > 1 ? [`Bought ${lv}/${w.buyMax(u)} with points  ·  quest levels ${bonus}/${u.max - w.buyMax(u)} (only from quest rewards)`, '12px system-ui', '#ffd166']
              : [`Level ${Math.min(1, lv + bonus)}/1 (buy it, or get it from a quest)`, '12px system-ui', '#ffd166']];
  if (parent && !parent.category) lines.push([`Under ${parent.name}: can't have more levels than it (${w.totalLevel(parent.id)} now)`, '12px system-ui', '#9ed9e3']);
  if (u.requiresFull) lines.push([`Needs ${u.requiresFull.map(id => U.find(x => x.id === id).name).join(' + ')} maxed first`, '12px system-ui', '#9ed9e3']);
  if (kids.length) lines.push([`Opens up: ${kids.map(k => k.name).join(', ')}`, '12px system-ui', '#9ed9e3']);
  if (!game.canEvolve()) lines.push(['Surface to buy it', '12px system-ui', '#8fa6b8']);
  ctx.textAlign = 'left';
  let tw = 0; for (const [t, f] of lines) { ctx.font = f; tw = Math.max(tw, ctx.measureText(t).width); }
  const bw = Math.min(W - 20, tw + 24), bh = lines.length * 19 + 14;
  const bx = clamp(mx + 16, 10, W - bw - 10), by = clamp(my + 16, 10, H - bh - 10);
  ctx.fillStyle = 'rgba(6,20,34,0.97)'; roundRect(ctx, bx, by, bw, bh, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(127,227,240,0.6)'; ctx.lineWidth = 1; roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 8); ctx.stroke();
  lines.forEach(([t, f, c], i) => { ctx.font = f; ctx.fillStyle = c; ctx.fillText(t, bx + 12, by + 17 + i * 19); });
}

// Pause screen with the sound menu: a slider per channel (drag or click), a mute toggle and Continue.
function drawSoundMenu(ctx, game) {
  const W = game.cw, H = game.ch, sfx = game.sfx;
  const rows = [{ id: 'master', name: 'Master volume' }, ...CONFIG.audio.channels];
  ctx.fillStyle = 'rgba(0,6,16,0.6)'; ctx.fillRect(0, 0, W, H);
  const tools = CONFIG.debug.tools, toolsH = tools ? 118 : 0;
  const pw = Math.min(460, W - 32), rowH = 46, ph = 120 + rows.length * rowH + toolsH + 60;
  const px = (W - pw) / 2, py = Math.max(10, (H - ph) / 2);
  ctx.fillStyle = 'rgba(8,24,40,0.95)'; ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = 'rgba(120,200,240,0.4)'; ctx.lineWidth = 1; ctx.strokeRect(px, py, pw, ph);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillStyle = '#bfefff'; ctx.font = 'bold 32px system-ui'; ctx.fillText('PAUSED', W / 2, py + 34);
  ctx.font = '13px system-ui'; ctx.fillStyle = '#8fa6b8'; ctx.fillText('P / Esc to continue  ·  M to mute', W / 2, py + 64);
  ctx.textAlign = 'left';
  ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#9fb8cc'; ctx.fillText('SOUND', px + 20, py + 94);

  game.soundRects = [];
  const mx = game.input.mx, my = game.input.my;
  rows.forEach((r, i) => {
    const y = py + 116 + i * rowH, v = sfx.volume[r.id];
    const sx = px + 20, sw = pw - 110, barY = y + 22;
    ctx.font = '13px system-ui'; ctx.fillStyle = sfx.muted ? '#6f8294' : '#e8f4ff'; ctx.fillText(r.name, sx, y + 6);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(sx, barY - 3, sw, 6);
    ctx.fillStyle = sfx.muted ? '#4f6070' : '#4fb8e0'; ctx.fillRect(sx, barY - 3, sw * v, 6);
    const hover = game.soundDrag === r.id || (mx >= sx - 8 && mx <= sx + sw + 8 && my >= barY - 12 && my <= barY + 12);
    ctx.fillStyle = hover ? '#ffffff' : '#bfefff';
    ctx.beginPath(); ctx.arc(sx + sw * v, barY, hover ? 8 : 7, 0, TAU); ctx.fill();
    ctx.textAlign = 'right'; ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#ffd166';
    ctx.fillText(`${Math.round(v * 100)}%`, px + pw - 20, barY);
    ctx.textAlign = 'left';
    game.soundRects.push({ x: sx - 8, y: barY - 12, w: sw + 16, h: 24, slider: r.id, sx, sw });
  });

  // TESTING block (prototype only): Unstuck + start from one of five stage presets ("saves")
  const button = (x, y, w, h, label, rect, sub) => {
    const hover = mx >= x && mx <= x + w && my >= y && my <= y + h;
    ctx.fillStyle = hover ? 'rgba(255,209,102,0.25)' : 'rgba(255,255,255,0.07)'; ctx.fillRect(x, y, w, h);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b0';
    ctx.font = 'bold 13px system-ui'; ctx.fillText(label, x + w / 2, sub ? y + h / 2 - 7 : y + h / 2);
    if (sub) { ctx.font = '11px system-ui'; ctx.fillStyle = '#c9b37a'; ctx.fillText(sub, x + w / 2, y + h / 2 + 9); }
    ctx.textAlign = 'left';
    game.soundRects.push({ x, y, w, h, ...rect });
  };
  if (tools) {
    const ty = py + 116 + rows.length * rowH;
    ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#c9b37a'; ctx.fillText('TESTING', px + 20, ty + 4);
    const hw = (pw - 56) / 3;
    button(px + 20, ty + 16, hw, 30, 'Unstuck', { action: 'unstuck' });
    button(px + 28 + hw, ty + 16, hw, 30, 'Go to the Veil', { action: 'veil' });
    button(px + 36 + hw * 2, ty + 16, hw, 30, 'Talk to a dolphin', { action: 'talk' });
    ctx.font = '12px system-ui'; ctx.fillStyle = '#8fa6b8'; ctx.fillText('Start from save:', px + 20, ty + 60);
    const n = CONFIG.debug.stages.length, gap = 8, sw = (pw - 40 - gap * (n - 1)) / n;
    CONFIG.debug.stages.forEach((f, i) => button(px + 20 + i * (sw + gap), ty + 70, sw, 36, `${i + 1}`,
      { stage: i + 1 }, i === 0 ? 'new game' : `${Math.round(f * 100)}%`));
  }

  const by = py + ph - 52, bw = (pw - 50) / 2;
  [{ label: sfx.muted ? 'Unmute' : 'Mute', action: 'mute', x: px + 20 }, { label: 'Continue', action: 'continue', x: px + 30 + bw }]
    .forEach(b => {
      const hover = mx >= b.x && mx <= b.x + bw && my >= by && my <= by + 34;
      ctx.fillStyle = hover ? 'rgba(80,160,210,0.35)' : 'rgba(255,255,255,0.07)'; ctx.fillRect(b.x, by, bw, 34);
      ctx.textAlign = 'center'; ctx.font = 'bold 14px system-ui'; ctx.fillStyle = '#e8f4ff';
      ctx.fillText(b.label, b.x + bw / 2, by + 17); ctx.textAlign = 'left';
      game.soundRects.push({ x: b.x, y: by, w: bw, h: 34, action: b.action });
    });
}

function overlay(ctx, W, H, title, lines) {
  ctx.fillStyle = 'rgba(0,6,16,0.6)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#bfefff'; ctx.font = 'bold 44px system-ui, sans-serif';
  const top = H / 2 - (lines.length * 24) / 2 - 40;
  ctx.fillText(title, W / 2, top);
  ctx.font = '16px system-ui, sans-serif'; ctx.fillStyle = '#d8ecf7';
  lines.forEach((l, i) => ctx.fillText(l, W / 2, top + 56 + i * 24));
  ctx.textAlign = 'left';
}

// Long-range lobbed harpoons are easy to see: a glowing streak along their flight and a hot tip (after the darkness).
function drawLobs(ctx, game, px) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (const h of game.harpoons) {
    if (!h.lob || !h.trail || h.trail.length < 2) continue;
    const n = h.trail.length;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      ctx.strokeStyle = `rgba(255,200,120,${(0.5 * k).toFixed(3)})`; ctx.lineWidth = (2 + 6 * k) * px;
      ctx.beginPath(); ctx.moveTo(h.trail[i - 1][0], h.trail[i - 1][1]); ctx.lineTo(h.trail[i][0], h.trail[i][1]); ctx.stroke();
    }
    const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, 26 * px);
    g.addColorStop(0, 'rgba(255,240,200,0.9)'); g.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, 26 * px, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- speech (Game.speak / Game.think)
// Comic-style lines next to whoever spoke, floating slowly up. Drawn in screen space (after the darkness, it's
// something you hear) at a fixed pixel size so it reads at every zoom. Pops in, types out, then fades.
function wrapSpeech(ctx, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const wd of words) {
    const tryL = cur ? cur + ' ' + wd : wd;
    if (cur && ctx.measureText(tryL).width > maxW) { lines.push(cur); cur = wd; } else cur = tryL;
  }
  if (cur) lines.push(cur);
  return lines;
}
function drawSpeech(ctx, game, W, H) {
  if (!game.speech || !game.speech.length) return;
  const S = CONFIG.speech, z = game.cam.z, cx = game.cam.x, cy = game.cam.y;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  ctx.font = `bold ${S.size}px ${S.font}`;
  for (const e of game.speech) {
    const sx = (e.x - cx) * z, sy = (e.y - e.r - cy) * z - 14 - e.t * S.rise - e.stack;
    if (sx < -S.maxWidth || sx > W + S.maxWidth || sy < -80 || sy > H + 80) continue;
    const a = Math.min(1, e.t / S.fadeIn, (e.life - e.t) / S.fadeOut);
    if (a <= 0) continue;
    // typewriter reveal, wrapped on the full text so lines don't jump while typing
    const lines = wrapSpeech(ctx, e.text, S.maxWidth);
    let left = Math.floor(e.t * S.typeSpeed);
    // pop-in: a quick overshoot, like a comic panel lettering stamp
    const k = Math.min(1, e.t / 0.22), pop = 1 + Math.sin(k * Math.PI) * 0.18 - (1 - k) * 0.4;
    ctx.globalAlpha = Math.max(0, a);
    ctx.setTransform(pop, 0, 0, pop, sx, sy); ctx.rotate(e.tilt);
    const y0 = -(lines.length - 1) * S.lineHeight;
    lines.forEach((ln, i) => {
      if (left <= 0) return;
      const shown = ln.slice(0, left); left -= ln.length + 1;
      // measure the full line so typed text grows from a stable left edge
      const fullW = ctx.measureText(ln).width, x = -fullW / 2 + ctx.measureText(shown).width / 2, y = y0 + i * S.lineHeight;
      ctx.lineWidth = 5; ctx.strokeStyle = e.outline; ctx.strokeText(shown, x, y);
      ctx.fillStyle = e.color; ctx.fillText(shown, x, y);
    });
    // inner voice gets small "thought" bubbles trailing down toward the whale; creatures get a speech tick
    const by = 10;
    ctx.fillStyle = e.color; ctx.strokeStyle = e.outline; ctx.lineWidth = 2;
    if (e.inner) {
      for (const [ox, oy, r] of [[-4, by, 3.2], [-9, by + 8, 2]]) { ctx.beginPath(); ctx.arc(ox, oy, r, 0, TAU); ctx.stroke(); ctx.fill(); }
    } else {
      ctx.beginPath(); ctx.moveTo(-5, by - 2); ctx.lineTo(5, by - 2); ctx.lineTo(-3, by + 8); ctx.closePath(); ctx.stroke(); ctx.fill();
    }
  }
  ctx.restore();
}

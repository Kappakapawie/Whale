// Every tunable gameplay number lives here.
// The whale builds whale.stats from CONFIG.whale + bought upgrades + its current size (Whale.recomputeStats).
const CONFIG = {
  // The world is endless horizontally. Terrain is built in chunks; creatures and ships are kept
  // populated within activeRadius of the whale and removed beyond despawnRadius.
  // Both radii are multiplied by size^growth.viewExp as the whale grows (the camera zooms out).
  world: {
    depth: 26000, skyHeight: 500, // deepest point (~10 km): the abyss has no reachable bottom
    chunkWidth: 1600,
    activeRadius: 4500, despawnRadius: 5500,
    // Depth counts too: anything further than despawnDepth units (~1200 m, fixed; never less than half the view
    // height + 800) above or below you is removed, and spawns land within spawnDepth x that window - so diving down
    // frees the species caps for the water around you (it used to fill up with creatures far above).
    despawnDepth: 3000, spawnDepth: 0.85,
    shelfDepth: 520, abyssDepth: 6500,   // used to scale roughness/ridges between shallow and deep segments
    // Open water: rocks are few and pillars are uncommon (deep sea segments only).
    rocksPerChunk: [1, 4], pillarChance: 0.2, ridgeHeight: 1300,
  },

  // The map is stitched from segments (world.js). Each new segment is rolled with weights that slide from
  // weight[0] (new whale) to weight[1] (fully grown + upgraded: the average of size and upgrade-level progress).
  // width / depth in world units (1 unit = 0.4 m; the whale swims ~75-130 units/s). Between neighbours the seabed
  // slopes inside the deeper segment, over max(ramp, depth difference x rampPerDepth), at most maxRampShare of
  // that segment's width. The start is always a small shelf with open sea right next to it on both sides.
  // Beaches are rare.
  segments: {
    types: {
      // little shallow water: shelves and beaches are the exception, open and deep sea the rule
      beach: { weight: [0.02, 0.002], width: [1600, 2400], depth: [200, 250] }, // ~80-100 m, beach on the horizon
      shelf: { weight: [0.07, 0.005], width: [1800, 3500], depth: [375, 625] },   // ~150-250 m
      open:  { weight: [0.28, 0.04], width: [3000, 7000], depth: [1500, 3750] }, // ~600-1500 m
      deep:  { weight: [0.23, 0.15], width: [3500, 8000], depth: [5500, 6500] }, // ~2200-2600 m
      // open ocean: the late game. The abyss has NO reachable bottom: the seabed is ~9000-9500 m down, far below even a
      // maxed whale's dive limit (~7100 m with every Pressure Tolerance level + quest bonus) - flat, no ridges or pillars
      pelagic: { weight: [0.40, 0.75], width: [6000, 14000], depth: [22500, 23750] }, // bottomless from the start: reachable bottoms are the exception
      // trench (ascension): even deeper and also bottomless; the ritual starts by DEPTH there (ascension.triggerM)
      trench: { weight: [0, 0.06], width: [4200, 5200], depth: [25000, 25500] },
    },
    start: { type: 'shelf', halfWidth: 900, neighbour: 'open' },
    // lookahead: segments are decided this far beyond the loaded area (short, so they reflect your progress now).
    // forgetMargin: segments further than loaded area + lookahead + this are forgotten (no memory of old places).
    // progressCurve: weights use progress^curve (< 1: the late-game deep mix arrives earlier).
    ramp: 700, rampPerDepth: 0.6, maxRampShare: 0.45, lookahead: 2500, forgetMargin: 4500, progressCurve: 0.7,
  },
  population: { pods: 2, ships: 1, checkInterval: 1, groupSpread: 130 }, // groupSpread: how loose schools are
  // Free swimmers keep this much water between themselves and terrain (nearFloor species are exempt).
  // Depth discipline: nothing ever rises above its depthMin (a hard limit), and big animals (length >= bigLength) keep
  // within homeBand x their spawn depth (homeBandMin..homeBandMax units) of where they spawned (Creature.keepDepth).
  depthKeep: { bigLength: 100, homeBand: 0.12, homeBandMin: 300, homeBandMax: 700 }, // band in units (700 = 280 m)
  terrainAvoid: { minMargin: 140, perLength: 0.5, maxMargin: 320, push: 180, waypointClearance: 250 },
  // Meal director: there is always something to hunt. If no edible prey worth >= minWorth has been within
  // huntRange (x size) for graceTime seconds, a random unlocked species (not necessarily the best one) is
  // spawned just out of sight, within spawnMaxDist (x size) - inside sonar range.
  // spawnMaxDist stays below the sonar beam range (1400 x size) so a spawned meal can always be found with one click.
  // graceTime shrinks to hungryGraceTime when energy is below hungryAt. Spawns favour the top tiers of your diet.
  // topGrace: if none of your TOP species (the one that unlocks the next step) is within huntRange x size for this
  // long, some are brought in (inside sonar reach) - so the food chain keeps flowing all the way up.
  mealDirector: { graceTime: 10, hungryGraceTime: 4, hungryAt: 0.35, retryTime: 2, huntRange: 1800, minWorth: 0.3, spawnMaxDist: 1300,
                  topGrace: 12 },
  // Depth: 1 world unit = 0.4 m, so the deepest seabed (7500) is 3000 m - about the deepest a sperm whale dives.
  // Bodies use their own scale (lengths would otherwise make the ocean absurdly shallow): 1 unit = 0.026 m,
  // so a size-1 whale (180 units) is a 4.7 m calf and a size-3 whale a 14 m adult.
  metersPerUnit: 0.4, bodyMetersPerUnit: 0.026,

  // light = exp(-y / falloff). Darkness overlay alpha = min(maxDarkness, 1 - light).
  // blackBelow: no natural light at all from here down (1000 m) - the darkness is total, nothing shows through
  light: { falloff: 430, maxDarkness: 0.985, blackBelow: 2500 },
  // Day/night cycle: one full day lasts `length` s, starting at `start` (0 = midnight, 0.25 = sunrise, 0.5 = noon,
  // 0.75 = sunset). nightLight = how much sunlight is left at night (darker water, better stealth, worse orca sight).
  // fixed: true = always day (no day/night cycle); the clock stays at `start` (0.5 = noon)
  dayNight: { fixed: true, length: 480, start: 0.4, nightLight: 0.35 },
  // The sky above the water: a magical day - pastel gradient, a soft glowing sun, layered real-looking cumulus clouds,
  // a little mist over the horizon and seagulls (render.js drawSky)
  // The sea surface and the sunlight coming through it (render.js drawSeaSurface/drawLightShafts/caustics, util.js
  // waveY). waves: [amplitude, wavelength, speed, phase] in world units (0.4 m) - swells summed; steep sharpens crests.
  // shafts: layers of sun shafts hanging from the wave surface, leaning away from the sun (lean = dx per unit of depth),
  // swaying and flickering as the waves focus the light (focus). caustics: a moving net of light just under the surface.
  // The seabed's skin (render.js drawSeabedSkin): a sediment texture inside all terrain (texAlpha), a rim of sand /
  // growth along the surface that wraps round rocks and pillars (rim width), and encrusting life along every edge
  // that faces up (spacing `step`, `density`): coral crust, staghorn nubs and tube clusters in the shallows (above
  // `shallow`), sponges and crust mid-depth (above `mid`), silt and pale shells deeper.
  // Shallow water (render.js drawShallowTint/drawShallowBubbles + the shallow corals in drawSeabedSkin): over a seabed
  // shallower than `full` units the water turns a rich green (`color` at `alpha`, fading out by `none`, sampled every
  // `sample` units across the view); streams of bubbles rise from the seabed there (one stream per `streamGap` units
  // with chance `streamChance`, `perStream` bubbles, rising at `rise` units/s) plus loose drifting bubbles (`loose`
  // per 100x100 units). The seabed there grows dense, colourful coral: branching corals and sea fans that sway (`coralTall`).
  // Pixel-art look (src/pixel.js, V toggles - the steps are explained at the top of that file). size: screen px per art
  // pixel. keepBright: a much brighter sample wins its block. light/chroma/hueSteps: OKLCH colour bands. hueShift:
  // shadows toward blue-violet, lights toward warm. navy/lift: lifted blacks.
  // OFF (0) because they put a blurry band of colour round things: smooth (wide averaging in flat areas), glow (halos),
  // outline/rim (edge bands), lineGlow. They still work if set above 0.
  pixelArt: { on: false, size: 2, smooth: 0, keepBright: 0.14, glow: 0, glowFrom: 0.5, glowRadius: 3,
    lightSteps: 12, chromaSteps: 7, hueSteps: 28, hueShift: 0.22, edge: 0.09, outline: 0, rim: 0, saturation: 1.12,
    lift: 0.5, navy: [9, 11, 32],
    // darker, not greyer, with depth: darkChroma gives back the colour the darkness drains (x(1 + darkChroma) at black);
    // deepChroma is the least colour a dark band keeps, pulled toward deepHue (OKLab radians: -1.9 = deep sea blue)
    darkChroma: 1.4, deepChroma: 0.085, deepHue: -1.95,
    // bandHue: hue turn per unit of lightness for cool (water) colours - cyan at bandTop, then blue, indigo, violet down
    // the bands. lightOver: draw the sun shafts/caustics over the pixel art (false = inside the pixel pipeline)
    bandHue: 0.6, bandTop: 0.8, lightOver: false,
    // the line renders (echo lines, holograms, self-outline): their own finer pass
    lineSize: 1, lineAlphaSteps: 5, lineGlow: 0 },
  // Underwater parallax (render.js drawBackdrop): layers of far-off seabed ridges behind the real terrain, far first.
  // par: how fast a layer follows the camera (lower = further away); vertical: share of that in y; depth/height: base
  // depth and hill height (world units); peaks: extra tall summits; scale: stretches the hills; color/alpha: faded into
  // the water (the darkness covers them in the deep).
  // The regen steps on the HP bar (render.js drawRegenSteps): notches at 1/3 and 2/3, and while you heal `regenThirds`
  // chevrons (3 / 2 / 1) drift right from the fill's edge, `gap` px apart, `speed` cycles/s per x of regen.
  regenHud: { notch: 'rgba(6,16,24,0.9)', color: '#ffb3a8', alpha: 0.9, gap: 7, speed: 0.45 },
  backdrop: { on: true, step: 20, vertical: 0.12, minDepth: 260, crag: 0.07, // vertical: little - distant seabed stays deep; minDepth: no ridge shallower
    // seabed, not mountains: hills flattened toward `terraces` levels by `terrace`, rock outcrops only above outcropFrom;
    // life: silhouettes of kelp / fans / sponges / boulders on the ridges every ~gap (x layer scale), size x layer scale
    terraces: 5, terrace: 0.55, outcropFrom: 0.42, life: { gap: 120, density: 0.55, size: 14 },
    color: '2,12,22', deepen: 1.12, glow: { color: '150,210,240', alpha: 0.09, width: 14, passes: 2 }, // glow: a faint halo above each ridge (width in screen px) that lifts it off the layer behind
     rimColor: '190,235,255',
    // you can't see far under water: SIX layers close behind the terrain (par 0.45-0.9 of your speed - slower ones look
    // glued to the screen), stacked a little lower each, the farthest palest
    layers: [
    { par: 0.45, depth: 520, height: 300, peaks: 360, scale: 1.5, seed: 1.3, alpha: 0.12, fade: 600, rim: 0.1 },
    { par: 0.54, depth: 600, height: 290, peaks: 330, scale: 1.35, seed: 4.1, alpha: 0.26, fade: 580, rim: 0.11 },
    { par: 0.63, depth: 680, height: 280, peaks: 300, scale: 1.2, seed: 7.9, alpha: 0.4, fade: 560, rim: 0.12 },
    { par: 0.72, depth: 760, height: 270, peaks: 270, scale: 1.1, seed: 11.2, alpha: 0.54, fade: 540, rim: 0.13 },
    { par: 0.81, depth: 840, height: 260, peaks: 240, scale: 1, seed: 15.7, alpha: 0.68, fade: 520, rim: 0.14 },
    { par: 0.9, depth: 920, height: 250, peaks: 210, scale: 0.92, seed: 19.4, alpha: 0.82, fade: 500, rim: 0.15 }] },
  shallows: { bubbles: true, full: 520, // bubbles: rising bubble streams in shallow water (set false to switch them off)
    none: 820, sample: 50, color: [24, 150, 92], alpha: 0.5, deepFade: 700,
    streamGap: 70, streamChance: 0.45, perStream: 9, rise: 38, loose: 0.6, coralTall: [14, 42] },
  seabed: { texAlpha: 0.5, rim: 9, step: 10, density: 0.55, shallow: 700, shallowStep: 9, mid: 2200,
    shallowDensity: 0.5, tallChance: 0.07, crustScale: 0.8, // fewer, smaller crust/coral pieces (they were out of hand)
    // colour overlay along the floor (render.js drawSeabedGlow): bands [from, to (offsets from the floor, - = up into the
    // water), colour, alpha], blended 'soft-light'; full strength down to fullTo, then fading over fadeOver to minK
    overlay: { on: true, mode: 'soft-light', alpha: 1, step: 24, height: 140, depth: 320, fullTo: 900, fadeOver: 2400, minK: 0.35,
      bands: [[-140, -90, [255, 170, 120], 0.18], [-90, -45, [255, 140, 120], 0.32], [-45, -8, [255, 110, 140], 0.5],
        [-8, 40, [255, 90, 150], 0.75], [40, 120, [210, 80, 200], 0.7], [120, 220, [140, 70, 230], 0.6], [220, 320, [90, 60, 200], 0.5]] },
    coral: ['#ff7a8a', '#ff9f5a', '#c86bd8', '#ffd166', '#4fd1b5', '#f2a0c8', '#e86a4a', '#9a7cf0'],
    sponge: ['#b8863a', '#8a8a4a', '#a0583a', '#c8b48a', '#6f7a5a', '#9a6a8a'],
    silt: ['#5a5e60', '#6c6a62', '#4c5258', '#7a7468', '#d8d0c0'] },
  surface: {
    waves: [[7.5, 1150, 18, 0], [3.6, 470, -12, 1.7], [1.8, 190, 14, 4.1], [0.7, 70, 9, 2.3]], steep: 0.3,
    foam: 0.72, sheen: 26,
    shafts: { lean: -0.22, focus: 2.5, layers: [
      // few, long shafts: wide spacing + many skipped slots, reaching far down
      { spacing: 300, width: [14, 52], spread: 2.2, depth: 2300, alpha: 0.09, parallax: 0.35, skip: 0.45, seed: 3 },
      { spacing: 210, width: [8, 30], spread: 1.7, depth: 1800, alpha: 0.16, parallax: 0, skip: 0.5, seed: 9 }] },
    caustics: { depth: 340, scale: 0.5, alpha: 0.2, bands: 9 },
  },
  sky: { top: [150, 175, 225], mid: [214, 200, 236], horizon: [255, 226, 214], sunX: 0.68, sunY: 0.55, sunGlow: 260,
         cloudLayers: 3, mistBands: 2, gulls: 9 },

  // Growth: size = 1 + (maxSize - 1) * sqrt(massEaten / massForMax).
  // Size scales the whale's body, speed, lungs, sonar range and the camera zoom.
  growth: {
    depthPerSize: 0.6,       // max dive depth x (1 + depthPerSize x (size - 1)): 2200 m at size 3 - Pressure Tolerance matters early
    maxSize: 3, massForMax: 6000,   // slow growth: ~size 1.6 by tier 6, ~2.9 by the giant squid
    // The body you see (drawing, collision, mouth) grows from bodyStart x the base model at size 1 to bodyEnd x at
    // maxSize (Whale.bodyScale) - a small calf at the start, so you feel the growth; fish stay big next to you.
    bodyStart: 0.6, bodyEnd: 1.9,
    zoomStart: 1.4,          // camera zoom at size 1 (closer, for the small calf); it eases out to 1/maxSize at full size
    zoomEnd: 1.3,            // camera zoom at full size = zoomEnd / maxSize (1 = the old, furthest view; higher = closer)
    humansAtSize: 1.45,      // whaling ships start hunting once you're about half of max size
    // Bigger = slower and heavier: top speed, acceleration and turning all DROP with size,
    // while the camera zooms out, so the whale feels huge and the ocean feels vast.
    speedExp: -0.5, accelExp: -0.6, turnExp: -0.6,  // size 3: swim 38 / sprint 120 (size 1: 65 / 208)
    oxygenExp: 1, healthExp: 0.5,
    // A bigger body needs more meat: energy use AND stomach size grow with size^1.5, so small prey
    // (fixed energy values) becomes a snack that barely registers.
    energyDrainExp: 1.3, energyMaxExp: 1.5,
    // Prey well below your size also gives less growth and EP: value = 1 - (size - minSize) / nutritionFalloff,
    // never below minNutrition. Forces you to hunt bigger animals.
    nutritionFalloff: 1.0, minNutrition: 0.05,
    firstCatchBonus: 5,      // the first time you eat a species you get this many times its score
    zoomExp: 1.0,            // (unused: see zoomStart)
    preyNoticePerSize: 260,  // prey notices the whale this much further per size unit
    viewExp: 0.9,            // spawn/despawn radius grows with size^viewExp
  },

  whale: {
    accel: 260, maxSpeed: 65, sprintMultiplier: 3.2, drag: 1.1, turnRate: 2, // swim is slow (65); sprint stays at ~208 (65 x 3.2)
    maxOxygen: 120, oxygenDrain: 1, sprintOxygenDrain: 4, oxygenRefill: 9, breathDepth: 22, // refilling is slow (9/s): Deep Breath matters
    maxHealth: 100, suffocateDamage: 12, starveDamage: 4, scanMult: 1, regenRate: 0.55, regenThirds: [3, 2, 1], // regen x3 in the lowest third of the health bar, x2 in the middle, x1 in the top
    maxEnergy: 100, energyDrain: 0.3,
    sprintEnergyDrain: 11.25, // 2.5x the old 4.5 (it was 22.5 - too punishing early): sprint has no cooldown, but it eats your food - ~6 s from a full bar to the sprint threshold at size 1
    maxDepth: 1000,         // metres you can dive before the pressure hurts; x size (size 3 = 3000 m)
    pressureDamage: 6,      // health/s when deeper than maxDepth, growing the deeper you go
    sprintMinEnergy: 1 / 3,
    lockTime: 3,            // seconds a lock lasts; Echo Memory adds to it
    breachPower: 0,         // Breach Strike level (upgrade): leap boost out of the water + damage to ships you hit
    airGravity: 900,        // gravity in the air (breaching)
    surfaceSpeedMult: 0.3,  // near the surface (breathing) you are slow: getting air is a risk // can only sprint while energy is above this fraction of max (so ~9 s of sprint per full bar)
    damageTaken: 1,
    bite: 10,               // damage per bite against prey with hp (giant squid)
    biteDown: 0.15,         // chance per bite that held prey gives you an opening for a power bite (upgrade: Crushing Jaws)
    sonarTargets: 4,        // creatures one click can resolve (nearest first; upgrade: Echo Focus)
    momentum: 0,            // Momentum level (upgrade): see CONFIG.momentum
    secondChance: 0,        // Second Chance (Sentient mystery upgrade): an extra life, see CONFIG.secondChance
    perfection: 0,          // Echo Intention (upgrade, id 'perfection'): fight-odds faces + weak points on big creatures (CONFIG.perfection)
    hunterBoost: 0,         // Echo Hunter (upgrade, id 'hunter'): extra speed share while chasing a fully learned prey's echo (CONFIG.echoHunter)
    invulnTime: 0.8,
    sonarRangeMult: 1, sonarConeMult: 1, sonarCooldownMult: 1, sonarLoudnessMult: 1, echoLifeMult: 1,
  },

  // Upgrades. Each level costs 1 upgrade point (points are scarce - see `points`). Quests also hand out free levels
  // ('bonus levels'). Every multi-level upgrade has max 4: the first `upgradeSplit.buy` (2) are BOUGHT with points and
  // the other `upgradeSplit.quest` (2) can ONLY come from quest rewards (Whale.buyMax/questMax). One-level upgrades
  // (Echo Intention) can come from either. `cost` is unused now.
  // `mult` multiplies the stat per level, `add` adds per level. `stat` may be a list.
  // `requires`: this upgrade can never have more levels (bought + quest bonus) than the named upgrade has.
  // Echo Lock and Echo Memory are capped by Echo Focus.
  // Skill tree: 8 MAIN skills, each with skills nested under it (`requires`): a nested skill can never have more levels
  // (bought + quest bonus) than its main skill (Whale.upgradeCap / canBuy).
  upgradeSplit: { buy: 2, quest: 2 },
  upgradeCost: { base: 1, perRank: 1 }, // points for the next bought rank: base + perRank x ranks you already bought (1, then 2)
  // Echo Hunter (upgrade 'hunter', Game.updateEchoHunter): while your mouse is on the echo/hologram of a creature whose
  // species you know FULLY (its full-image scans) and you swim toward it (followDot = cos of the angle), you get
  // +hunterBoost speed (10% a level). hoverPad: screen px of slack around its body. Uses only what your sonar showed.
  echoHunter: { hoverPad: 30, followDot: 0.6, minSpeed: 0.3 },
  upgradeRoot: 'breach', // the skill every other skill is nested under (the Sentient mystery category stays apart)
  rootStart: 1,     // a new whale starts with this many (bought) levels of the root - it can breach from the first second
  rootForceTo: 2,   // until the root has this many levels, it is the ONLY Evolve choice (your first points go into it)
  // The Evolve screen ("whale at the centre", drawUpgradeMenu): your whale's faint outline in the middle of sonar rings,
  // Breach Strike pulsing inside it, the main skills on an inner ring (angle in degrees, 0 = right, + = down) joined by a
  // leader line to their body part (`anchor`: the whale's local outline coordinates, snout +x), nested skills on the
  // outer ring. While choosing, everything that isn't one of the three choices is dimmed to `dim`.
  evolveUI: {
    whaleScale: 1.8, inner: [268, 150], outer: [345, 208], fan: 0.2, fanMany: 0.17, dim: 0.14, pulseEvery: 2.2,
    skin: { id: 'blubber', gap: 3.5, width: 1.5 }, // Blubber = the skin: one outline layer around the whale per level
    levelRing: { gap: 3, width: 1.4 }, // one tight ring around a skill per level it has: gold bought, blue from quests
    angle: { rapid: 0, jaws: 32, sentient: 72, stomach: 120, agility: 180, blubber: -136, lungs: -92, focus: -46 },
    anchor: { breach: [-8, -3], rapid: [91, -2], focus: [63, -14], jaws: [60, 17], lungs: [31, -9], stomach: [-14, 16],
              blubber: [-38, -14], agility: [-95, 0], sentient: [30, 3] },
  },
  upgrades: [
    // Few but strong levels (max 4: 2 bought + 2 from quests): points are scarce, so every level should be felt.
    // BREACH STRIKE is the ROOT of the whole tree (upgradeRoot): the 7 main skills are nested under it, so none of them
    // can have more levels than Breach Strike.
    { id: 'breach',     name: 'Breach Strike',   desc: 'Leap out and smash whaling ships; a leap refills air +50% faster', stat: 'breachPower', add: 1, max: 4, cost: 6 },
    { id: 'lungs',      name: 'Lungs',           desc: '+40% max air',          stat: 'maxOxygen', mult: 1.4, max: 4, cost: 5, requires: 'breach' },
    { id: 'efflungs',   name: 'Efficient Lungs', desc: '-24% air use',          stat: ['oxygenDrain', 'sprintOxygenDrain'], mult: 0.76, max: 4, cost: 6, requires: 'lungs' },
    { id: 'breath',     name: 'Deep Breath',     desc: '+60% air refill speed', stat: 'oxygenRefill', mult: 1.6, max: 4, cost: 4, requires: 'lungs' },
    { id: 'pressure',   name: 'Pressure Tolerance', desc: '+30% max dive depth', stat: 'maxDepth', mult: 1.3, max: 4, cost: 6, requires: 'lungs' },
    { id: 'agility',    name: 'Agility',         desc: '+40% turn speed',       stat: 'turnRate', mult: 1.4, max: 4, cost: 4, requires: 'breach' },
    { id: 'fluke',      name: 'Fluke Power',     desc: '+20% swim speed',       stat: ['maxSpeed', 'accel'], mult: 1.2, max: 4, cost: 8, requires: 'agility' },
    { id: 'sprint',     name: 'Sprint Muscles',  desc: '+11% sprint speed',     stat: 'sprintMultiplier', add: 0.36, max: 4, cost: 6, requires: 'agility' }, // (nerfed by 1/4: was 0.48)
    // Sprint Efficiency (id kept as 'sprintdist'): sprint costs less food. (Upgrades may also use `also`: extra stats per
    // level, and `atMax`: stats set at the max level - see Whale.recomputeStats)
    { id: 'sprintdist', name: 'Sprint Efficiency', desc: '-12% food used while sprinting', stat: 'sprintEnergyDrain', mult: 0.88, max: 4, cost: 5, requires: 'agility' },
    { id: 'momentum',   name: 'Momentum',        desc: '+60% speed after swimming straight a while (sooner per level)', stat: 'momentum', add: 1, max: 4, cost: 6, requires: 'agility' },
    { id: 'blubber',    name: 'Blubber',         desc: '+40% max health',       stat: 'maxHealth', mult: 1.4, max: 4, cost: 6, requires: 'breach' },
    { id: 'healing',    name: 'Recovery',        desc: '+40% health regen',     stat: 'regenRate', mult: 1.4, max: 4, cost: 5, requires: 'blubber' },
    { id: 'skin',       name: 'Thick Skin',      desc: '-20% damage taken',     stat: 'damageTaken', mult: 0.8, max: 4, cost: 8, requires: 'blubber' },
    { id: 'surface',    name: 'Surface Agility', desc: '+30% speed while at the surface', stat: 'surfaceSpeedMult', mult: 1.3, max: 4, cost: 5, requires: 'blubber' },
    { id: 'stomach',    name: 'Big Stomach',     desc: '+40% max energy',       stat: 'maxEnergy', mult: 1.4, max: 4, cost: 5, requires: 'breach' },
    { id: 'metabolism', name: 'Slow Metabolism', desc: '-24% energy use',       stat: ['energyDrain', 'sprintEnergyDrain'], mult: 0.76, max: 4, cost: 6, requires: 'stomach' },
    { id: 'jaws',       name: 'Jaws',            desc: '+20% bite damage',      stat: 'bite', mult: 1.2, max: 4, cost: 10, requires: 'breach' },
    { id: 'crush',      name: 'Crushing Bite',   desc: '+12% chance per bite to bite down hard (power bite)', stat: 'biteDown', add: 0.12, max: 4, cost: 6, requires: 'jaws' },
    { id: 'rapid',      name: 'Rapid Clicks',    desc: '-15% sonar cooldown',   stat: 'sonarCooldownMult', mult: 0.85, max: 4, cost: 6, requires: 'breach' },
    { id: 'reach',      name: 'Sonar Reach',     desc: '+30% sonar range',      stat: 'sonarRangeMult', mult: 1.3, max: 4, cost: 7, requires: 'rapid' },
    { id: 'wide',       name: 'Wide Beam',       desc: '+30% beam width',       stat: 'sonarConeMult', mult: 1.3, max: 4, cost: 5, requires: 'rapid' },
    { id: 'quiet',      name: 'Quiet Clicks',    desc: '-30% loudness; prey in the dark may miss you', stat: 'sonarLoudnessMult', mult: 0.7, max: 4, cost: 7, requires: 'rapid' },
    { id: 'focus',      name: 'Echo Focus',      desc: '+2 creatures resolved per click', stat: 'sonarTargets', add: 2, max: 4, cost: 6, requires: 'breach' },
    { id: 'perfection', name: 'Echo Intention',  desc: 'Prey you must fight to eat shows its eye on sonar - calm, or angry if it will attack you - and a weak point', stat: 'perfection', add: 1, max: 1, cost: 6, requires: 'focus' },
    { id: 'learner',    name: 'Quick Learner',   desc: '+12.5% learning from every sonar scan', stat: 'scanMult', add: 0.125, max: 4, cost: 5, requires: 'focus' },
    { id: 'hunter',     name: 'Echo Hunter',     desc: '+10% speed while you chase prey you know fully (100% scanned) with your mouse on its echo', stat: 'hunterBoost', add: 0.1, max: 4, cost: 6, requires: 'focus' },
    { id: 'memory',     name: 'Echo Memory',     desc: '+40% echo duration, +3 s Echo Lock time', stat: 'echoLifeMult', mult: 1.4, max: 4, cost: 4, requires: 'rapid',
      also: [{ stat: 'lockTime', add: 3 }] },
    // SENTIENT: the category of MYSTERY upgrades - bought with mystery points (◆, whale.mystery: balloon harvests, Gobble's
    // reef), never from quests, not part of the save presets. `category`: a heading in the tree, not a skill itself (its
    // nested skills aren't capped by it). mysteryCost: ◆ per rank.
    { id: 'sentient',   name: 'Sentient',        desc: 'Mystery upgrades, bought with mystery points (◆)', category: true, mystery: true, max: 0 },
    { id: 'secondchance', name: 'Second Chance', desc: 'An extra life: a blow that would kill you revives you instead. It comes back 10 minutes after it is used', stat: 'secondChance', add: 1, max: 1, mystery: true, mysteryCost: 1, requires: 'sentient' },
  ],
  // Second Chance (Sentient): when a blow would kill you (and Last Chance is spent) you revive with `health` of your max
  // health, `air`/`energy` topped up to at least those shares, venom cleared and `invuln` s of invulnerability. It
  // recharges `cooldown` s (10 min) after it was used.
  secondChance: { cooldown: 600, health: 1, air: 0.6, energy: 0.6, invuln: 3 },

  sonar: {
    speed: 800, // world units per second at size 1 (scales with size so it looks the same on screen)
    beam:  { range: 1400, coneDeg: 23,  rays: 150, cooldown: 1.45, loudness: 1700 },
    burst: { range: 285,  coneDeg: 360, rays: 240, cooldown: 3.5, loudness: 1100 },
    echoLife: 6,        // seconds an echo stays visible
    lockWindow: 4,      // Echo Lock: the second beam hit must come within this many seconds of the first
    // Sonar knowledge: every click that hits a creature counts as one scan of its species. With more scans,
    // a 3D hologram model is drawn over the echo, getting more accurate (size, orientation, position,
    // detail) until scansForFull. Below minScans no model is shown, only the raw echo faces.
    // full3d: from this familiarity the hologram is the creature's 3D model in the pose it had when the sound hit.
    // mythicMaxF / mythicMinError: mythical creatures never get past a vague, slightly wrong image (no lock, no path).
    driftMax: 0, // 0 = echoes/holograms are still images of where the creature was; only an active Echo Lock follows it
    // scansForModel: the hologram's ACCURACY (size/angle/position, 3D at full3d of it) is learned by this many clicks;
    // scansForPath: from here the snapshot also shows the committed path arrow; scansForFull: fully learned - no echo
    // lines, Echo Lock, off-screen indicator. So there is a long stretch of an accurate but outdated 3D image + arrow.
    // scansForLock: Echo Lock on that species is LEARNED (no skill) - as long again as all the steps before it
    // eatScans: eating (or killing) a creature counts as this many scans of its species; soloMult: species that live
    // alone (no `group`) learn this many times faster per scan
    // learnTier: how fast each species is learned by its place in its food chain - the first tier counts learnTier[0] (2x)
    // per scan, the last learnTier[1] (0.5x = twice as hard), geometric in between; anything outside a chain counts 1x
    model: { learnTier: [2, 0.5], eatScans: 5, soloMult: 2, minScans: 6, scansForModel: 60, scansForPath: 60, scansForFull: 200, scansForLock: 400, maxSizeError: 0.45, maxAngleError: 0.8, maxPosError: 0.35, full3d: 0.6,
             mythicMaxF: 0.45, mythicMinError: 0.5 },
    faceJoinDist: 60,   // max gap between neighbouring hits that still counts as the same face
    colorCode: true,    // color echoes by what they hit
    offscreenOnlyPrey: true, // outside the screen a click only resolves the prey you hunt (green); the rest gives nothing
    // Creature echoes/holograms are only ever green or yellow: green = in your diet (you can eat it),
    // yellow = everything else (prey you haven't unlocked, predators, ships). Terrain stays cyan.
    colors: {
      terrain:   [120, 230, 255],
      edible:    [110, 255, 140], // your FAVORITE SNACK (also when it is a fight above your diet) - the only green creatures
      old:       [120, 230, 255], // species you can eat but have outgrown, carcasses, swimmers, stonefish: the same blue as the seafloor
      inedible:  [255, 222, 90],
      cable:     [225, 160, 255],
      flora:     [175, 205, 255], // plants and corals
      hazard:    [255, 170, 90],  // toxic barrels
    },
    // Cable echoes are volatile: lines jitter (jitter screen px) and flicker as if current runs through them, with
    // sparks forking off (sparkChance per line per frame, sparkLen screen px).
    cableFx: { jitter: 5, flicker: 0.75, sparkChance: 0.06, sparkLen: 22, segments: 4 },
  },

  // Momentum (upgrade, stat `momentum`): after swimming fairly straight (at least minSpeed of your top speed) for
  // delays[level - 1] s you get +boosts[level - 1] speed (swim AND sprint), easing in over rampTime s. It is forgiving:
  // small turns don't matter - it only resets when your heading changes more than resetAngle (45 deg) within
  // turnWindow s (or you stop).
  momentum: { boosts: [0.6, 0.8, 1.0, 1.2], delays: [5, 3.5, 2, 1.2], resetAngle: Math.PI / 4, turnWindow: 1.2, minSpeed: 0.5, rampTime: 0.8 },

  // Upgrade points: the only currency for Evolve. Scarce on purpose; quests supplement them.
  points: { firstBonus: 1, // your very first upgrade point comes with firstBonus extra (and the breach tutorial)
            perDietStep: 1, squidBonus: 1, perNewSpecies: 1 }, // (perNewSpecies was 2: too many points mid-game) // perNewSpecies: the first time you eat any species   // diet steps to a squid species give squidBonus extra
  // start: the species you can eat from the first second (the first quest then asks for the first squid)
  diet: { start: ['sardine', 'mackerel'] },
  // FAVORITE SNACK (Whale.snack/rollSnack/snackSpecies, the hunting goal - replaces "eat 10 of your top species").
  // The game shows ONE favorite snack: a species and a small count (count, or higherCount for a hard fight). Eat
  // that many and you have finished a snack; a new one is rolled at once. The snack is usually your current tier (the
  // top of your diet - the CENTRE of the band), sometimes lower (easy, no fight) or one higher (a hard fight):
  // offsets/weights below. Finishing snacks moves you up the food chain: a snack is worth `worth` steps by its offset,
  // and every `perTier` steps (perTier[i] for the i-th step, then perTierAfter) the next species joins your diet.
  // The very first snack is the bottom of the chain (sardines). Bosses are only a snack when they are your centre.
  snack: { offsets: [-2, -1, 0, 1], weights: [0.06, 0.22, 0.57, 0.15], worth: { lower: 1, centre: 1, higher: 2 },
           count: [2, 4], higherCount: [1, 2], perTier: [1, 2, 2, 2, 2], perTierAfter: 3,
           spawnChance: 0.4, // the meal director picks your favorite snack first this often (else as before)
           patience: 180 }, // a snack you haven't touched for patience s loses its appeal: a new one is rolled (no progress lost)

  // Quests: always some active (at least 5 in the midgame). Rewards are free stat levels or a point.
  quests: {
    active: { early: 3, mid: 5, late: 5 }, midSize: 1.3, lateSize: 2.6,
    // quests are EASY to finish so you earn more points: small counts, a high chance the reward is a point
    newQuestDelay: 4, pointChance: 0.45, travelKm: [1, 3],
    eatBase: 4,      // eat quests ask for max(1, eatBase - floor(tier / 3)) of a species (1 for a fight)
    tierNeed: [1, 2], // "eat N animals of tier T or higher"
    learnScans: 80,  // "scan a <species> N times" (not full mastery any more)
  },

  // Struggle: you may also attack prey 1 or 2 tiers above the top of your diet (tier = position in the
  // food chain). It takes `bites` x base bite to kill (Jaws upgrades shorten it) and every bite costs you
  // `damage` x your max health. 1 tier up = an easy fight, 2 up = fair, 3 up = hard.
  // Any tier above your diet can be fought - the higher it is, the more bites it takes and the more each bite
  // hurts: bites = baseBites + bitesPerTier x gap, damage per bite = damageBase x damageGrowth^(gap-1) (x max
  // health). Steep on purpose: small gaps are cheap, only really big fish hurt a lot.
  // 1 up ~4% of your health, 2 up ~12%, 3 up ~32%, 4 up ~80%, 5+ up is fatal without upgrades.
  // Bites now also depend on SIZE (see `grab`): bites = baseBites + bitesPerTier x gap + size bites.
  struggle: { baseBites: 1, bitesPerTier: 1.5, damageBase: 0.01, damageGrowth: 2,
              labels: ['', 'easy fight', 'fair fight', 'hard fight', 'deadly fight', 'suicidal fight'] },

  // Grabbing (Game.updateGrab in life.js). ratio = prey length / your body length. Prey in your diet shorter than
  // swallowRatio is gulped down in one bite. Anything bigger (or above your diet) is GRABBED: held across your jaw
  // while you bite it every biteInterval s (Shift = shake it: thrashInterval, burns thrashEnergy/s). Size bites =
  // ceil(ratio x bitesPerBody). The prey thrashes (yanks you around: jerk x strength, slows you by drag x ratio) and
  // fights to get loose: escape grows by escapeRate x strength per s (each bite knocks it back by biteKnock). At 1 it
  // breaks free - bursting away at breakSpeed x its flee speed, wounded (its hp stays down), not grabbable for
  // regrabTime s - and if strength >= fightBackAt it hits you on the way out (breakDamage x strength x max health).
  // Prey with an attack also bites you while held (every heldAttackEvery x its cooldown). strength = ratio x
  // ratioStrength + tier gap x strengthPerTier (capped at maxStrength). Each bite tears a little blood loose.
  // SIZE decides (ratio = prey length / your body length):
  //   ratio <= instantRatio (you are 3x its size): eaten instantly
  //   up to ~0.5: a short grab, it barely struggles; ~1 (your size): a real struggle with power-bite openings
  //   ratio >= bootRatio (clearly bigger than you; not the final boss): you get one bite in and it throws you off -
  //   knocked away at bootSpeed and hurt by bootPerRatio x (ratio - 0.8) of max health (bootMin..bootMax).
  //   Biting a mythical creature costs mythicBoot of your max health - it almost kills you.
  // Size bites = max(2, ceil(bitesPerBody x ratio^2)). strength = ratioStrength x ratio^1.5 + tier gap x strengthPerTier.
  // Openings (strength >= openingMinStrength): every openingEvery s the prey tires for openingTime s - press
  // Space / click then for a power bite (powerBite x your bite, resets its escape). Pressing outside an opening is a
  // miss: it gains missPenalty escape.
  grab: { instantRatio: 0.34, bootRatio: 1.5, bootSpeed: 260, bootPerRatio: 0.18, bootMin: 0.05, bootMax: 0.6, mythicBoot: 0.85,
          openingMinStrength: 0.3, openingTime: 1.3,
          // the opening is a ring that shrinks to nothing over openingTime: press while it is inside the sweet spot
          // (sweetSpot of its start size) for the full power bite; earlier gives earlyMult of it; at zero it's gone
          sweetSpot: 0.3, earlyMult: 0.4, powerBite: 4, missPenalty: 0.2,
          swallowRatio: 0.34, bitesPerBody: 18, bitesExp: 1.2, minBites: 3, biteInterval: 0.55, thrashInterval: 0.33, thrashEnergy: 5,
          escapeRate: 0.3, biteKnock: 0.12, ratioStrength: 2.2, strengthPerTier: 0.25, maxStrength: 3.5,
          breakSpeed: 1.7, regrabTime: 1.3, fightBackAt: 0.9, breakDamage: 0.035, heldAttackEvery: 1.6,
          // the fight's bumps come at half the old rate: thrash jerks every jerkEvery x the old interval, and the bite's thump +
          // shake only on every feedbackEvery-th bite. Crushing Bite (a perfect power bite) plays crunch: the jaw gapes wide
          // for crunch.open s, then snaps shut over crunch.snap s (crunch.wide = extra jaw angle)
          jerkEvery: 2, feedbackEvery: 2, crunch: { open: 0.16, snap: 0.09, hold: 0.12, wide: 0.85 },
          jerk: 70, drag: 0.6, shake: 3, shakeDecay: 9, bloodPerBite: 0.45,
          // easy prey (strength below easyStrength) makes no screen shake and only a soft gulp; above it, shake and
          // bite sound grow with the prey's strength
          easyStrength: 0.5,
          // prey too big to swallow fights harder: bites = max(minBites, ceil(bitesPerBody x ratio^bitesExp)), and each of
          // your bites ALSO costs you biteHurt x ratio of max health (from ratio biteHurtFrom)
          biteHurt: 0.018, biteHurtFrom: 0.3,
          // Crushing Bite chain (life.js chainMult): perfect power bites in a row multiply every bite - 2 = 2x .. chainMax.
          // hpMult: everything in your jaws takes this much longer to kill (balanced assuming every opening is hit perfectly).
          // skipOpeningBites: no opening is offered when this few bites would finish it anyway. weakChainTime: weak-spot
          // bites within this many s of each other chain too.
          chainMax: 4, hpMult: 2.2, skipOpeningBites: 3, weakChainTime: 6 },

  // Echo Intention (upgrade 'perfection' under Echo Focus, life.js isHunterTarget/drawPerfection/weakHit): works ONLY on
  // prey you have to fight - anything you can't eat without taking damage (struggles, grabs, throw-offs, the boss). Their hologram shows an eye (calm in the
  // Echo Lock colour, or angry with a heavy brow (angryColor) if it will attack you). REALLY BIG prey (too big to grab,
  // grab.bootRatio) also shows a pulsing WEAK SPOT crosshair (weakAt: shape units, facing +x): it is the ONLY place a
  // bite hurts such a creature (weakMult x your bite), and a bite there (within weakReach x its length) costs you nothing
  // - you slip off (weakPush). A bite anywhere else does nothing to it and throws you off, hurting you. The weak spot
  // works even without Echo Intention - you just can't see it. (weakBoot, weakMythic, showBelow, faces: unused.)
  perfection: { // works only on prey you must FIGHT to eat (isHunterTarget: anything but a free single gulp)
                eyeColor: [191, 255, 208], angryColor: [255, 170, 90], showBelow: 0.5, faces: [0.8, 0.55, 0.35, 0.15], weakPush: 0.5, weakMinLength: 0, weakAt: [2, 4], weakReach: 0.14, // weakAt: behind the eye (the gills / flank)
                // The eye is the user's own art (assets/*.png, black silhouettes tinted in-game): eyeHeight = the eye
                // capsule's height = min(eyeOfHeight x body height, eyeOfLength x body length), at least eyeMinPx screen px but
                // never above eyeMaxOfHeight x body height (it can't outgrow the model); eyeGlow = soft halo behind it.
                eyeImages: { calm: 'assets/Echo_Lock_Eye.png', angry: 'assets/Echo_Lock_Angry_Eye.png' },
                eyeFrame: { w: 249, h: 270, cx: 145.5, cy: 174, eyeH: 192 }, eyeOfHeight: 0.22, eyeOfLength: 0.05, eyeMinPx: 5, eyeMaxOfHeight: 0.35, eyeGlow: 0.35,
                weakMult: 3, weakBoot: 0.5, weakMythic: 0.35, size: 9 },

  // The deep sun (life.js updateDeepSun/drawDeepSun): below `depthM` metres one big glowing particle appears near you -
  // a small dim sun that drifts in slow swirls (orbit `orbit` units around a wandering centre), with a few motes
  // circling it. It is a real light (lightRadius) and parts the algae haze.
  // lights: every light cut out of the darkness tints what it lights in its colour (lightTint: strength of that tint)
  lightTint: { tint: 1, haze: 0.6 },
  deepSun: { depthM: 3000, leaveM: 2800, radius: 26, lightRadius: 320, light: 0.55, orbit: 260, orbitSpeed: 0.18,
             wander: 18, motes: 7, color: [255, 214, 150] },

  // Ominous lightning in the deep (life.js drawDeepLightning): below depthM metres, every `every` s a very dim, hazy
  // flash flickers somewhere far in the background - a soft glow and a blurred, faint bolt. Never bright enough to
  // light anything up (maxAlpha).
  deepLightning: { depthM: 3000, every: [5, 14], flicker: 0.7, maxAlpha: 0.1, color: [170, 160, 255] },

  // Gobble (life.js updateGobble/drawGobble): a small, round, big-eyed fish that sometimes adopts you and follows you
  // around (keeps up even when you sprint), hovering just behind your head. Careless turns can swallow it - it is
  // edible (a tiny snack) and gone for good then. It glows faintly so you can see it in the deep. One at a time.
  // reefMystery: lead Gobble to a coral reef (within reefRange of one) and it settles there: +1 mystery point
  gobble: { afkAfter: 30, // it ONLY comes when you have given no input (keys, mouse) for afkAfter s - then it always comes (at most once per `every` s)
            reefMystery: 1, reefRange: 350, every: 60, minDist: 5000, stay: [90, 200], size: 14, energy: 2, mass: 0.5, follow: 0.75, radius: 0.45, radiusGrow: 0.7, // radius: its slot distance in body lengths at size 1, x (1 + radiusGrow x (size - 1))
            glow: [170, 230, 255] },

  // The deep crowd: below fromM metres, `share` of all spawns land within `band` metres of your depth (Game.depthNearYou)
  deepCrowd: { fromM: 2500, band: 500, share: 0.75 },

  // Bigger animals bite: any prey with an attack that is longer than biggerRatio x your body attacks you, even if it is
  // already in your diet (Prey.update). They still give up after chaseTime and chase slower than you swim.
  // rangeMult: attackers come for you from attack.range x this; chaseVsSwim: they chase at least this x YOUR swim speed
  // (below 1, so swimming straight away still escapes them - but they catch a whale that dawdles or turns); they keep
  // chasing attack.chaseTime x chaseTimeMult s before resting
  aggression: { biggerRatio: 1.0, rangeMult: 2.2, chaseVsSwim: 0.85, chaseTimeMult: 2.5, followMult: 3, minChase: 14 }, // followMult: once chasing it follows you out to 3x the range it noticed you at; minChase: it keeps at it at least this many s

  // Last chance: a blow that would kill you instead boots you away from the danger (health left at `health` of max,
  // air/food/venom patched up, invulnerable for `invuln` s) - at most once every `cooldown` s.
  lastChance: { cooldown: 120, health: 0.15, invuln: 2.5, speed: 420, threatRange: 1600, air: 0.4, energy: 0.3 },

  // Sea mines (life.js buildMines/updateMines/drawMine): rare minefields (`chance` per chunk, never within
  // minDistFromStart of the start) of `count` mines tethered to the seabed by chains at `height` above it. Touching
  // or biting one blows it up: `damage` (80%) of your max health, no matter your upgrades (no Thick Skin, no
  // invulnerability). They echo orange (hazard) on sonar and blink a faint red light (`blink` s) in the dark.
  mines: { chance: 0.09, minDistFromStart: 5000, count: [3, 7], spread: 700, height: [120, 900], radius: 22, surfaceGap: 60,
           damage: 0.8, blast: 160, knock: 380, blink: 2.2, light: 0.55 },

  // Pilot fish (life.js updatePilots/drawPilots): little striped fish that live with big animals (length >= minHost;
  // not mythical) and swim with them in a loose stream along their flank (`chance` that a host has a crowd of `count`).
  // Ambient only: not food, not sonar solids.
  pilots: { minHost: 110, chance: 0.6, count: [2, 5], energy: 3, mass: 1.5, scoreEp: 1, size: [15, 23], speed: 1.6, side: 0.32, wave: 0.12, colors: ['#9fb8cc', '#c7d4dc', '#7f98a8'] },

  // Dead fish: carcasses of random species drift down and settle on the seabed. You (and scavengers: octopus,
  // toothfish, sleeper sharks, crabs) can eat them regardless of tier - dead animals don't fight back.
  // Eating one gives energyFrac of the species' energy and massFrac of its growth (scaled by remaining meat).
  carcass: { count: 4, spawnChance: 0.35, maxTierAbove: 3, sinkSpeed: 10, life: 240,
             energyFrac: 0.6, massFrac: 0.4, smellRange: 700, scavengeRate: 0.06 },

  // Prey stamina: fleeing at full speed drains stamina over `endurance` seconds; once empty the animal is
  // exhausted and swims at exhaustedSpeed x its normal speed until it has recovered to `recoverTo`.
  // This is what makes the hunt: stalk, make it bolt, wear it out, then close in.
  // Creatures don't react instantly: an AI decision (direction + speed) is committed for reactionTime seconds.
  // A sonar hit also locks the current path for reactionTime. For fully scanned species the sonar
  // reveals that committed path as a dotted arrow (see Game.scanCreature / drawModels).
  creatures: { reactionTime: 1.0, reactionJitter: 0.25 },

  // Fleeing swordfish (species fleeVsYou, Prey.update): its velocity reaches fleeSpeed at accel /s and its swerves stay
  // within swerveMax rad of straight away from you, so it always keeps its lead (cos(0.3) x 1.12 = ~1.07 x your speed).
  swordFlee: { swerveMax: 0.3, accel: 6 },
  preyStamina: { endurance: 5, recoverPerSec: 0.08, recoverTo: 0.5, exhaustedSpeed: 0.45 }, // tired prey drops below your swim speed

  // How each kind of animal moves (species `move`, Prey.moveStyle in life.js), from their natural behaviour:
  //  darter  (sardine, mackerel): fleeing schools flash-turn - every zig s a sharp new heading up to zigAngle off
  //  jet     (squids, octopus): swim in pulses - a jet of `impulse` x speed every `period` s, then glide; when startled
  //          they jet off (x startle) and squirt an ink cloud (inkCooldown s) that echoes on sonar like a decoy
  //  burst   (tuna, swordfish): fast cruisers; fleeing, they make sudden sprints (impulse) with sharp swerves
  //  glide   (manta ray): wide, slow banking turns (turnMult < 1)
  //  stalk   (sleeper shark): slow S-curves while cruising, a short lunge (impulse) when it closes on you
  //  oarfish: hangs vertically, head up, while resting
  // turnK: how quickly the body turns to its swim direction (default 5).
  moves: {
    darter: { zig: [0.35, 0.8], zigAngle: 1.1, fleeTurn: 7, turnK: 12 },
    jet:    { period: [0.9, 1.6], glide: 1.8, glideTurn: 1.4, startle: 1.6, inkCooldown: 9, inkSize: 1.4, turnK: 6 }, // burst + glide (life.js jetPulse): average speed = its swim speed
    burst:  { every: [0.8, 1.6], impulse: 1.3, swerve: 0.7, turnK: 9 },
    sword:  { every: [0.25, 0.55], impulse: 1.12, swerve: 1.3, turnK: 14, cruiseZig: [0.8, 1.6], cruiseAngle: 0.9 }, // swordfish: turns all the time
    glide:  { turnMult: 0.4, turnK: 2.2 },
    stalk:  { weave: 0.5, weaveSpeed: 0.6, impulse: 1.5, lungeRange: 260, turnK: 4 },
    oarfish:{ turnK: 3 },
    // the big squids (Humboldt, giant, void squid): they move in BURSTS (a jet that sets their speed to burst x, then a
    // glide) and turn on a dime (dime: no big-animal turn slowdown, turnK snaps the body). Close to you while fleeing
    // they juke sideways (evadeAngle off the line away from you, evadeBurst x fleeSpeed, every evadeCooldown s); when
    // attacking they brace for strikeWind s, then shoot straight at you (strikeSpeed x attack.chaseSpeed, aimed at that
    // moment) for strikeTime s, whip round and strike again after strikeCooldown. Ranges are in your body lengths.
    bigsquid: { dime: true, turnK: 22, period: [1.3, 2.3], burst: 1.9, fleeBurst: 1.35, glide: 1.5, startle: 2.4,
                inkCooldown: 8, inkSize: 1.4, evadeRange: 1.4, evadeAngle: 1.35, evadeBurst: 1.45, evadeCooldown: [1.1, 2.0],
                strikeRange: 2.2, strikeWind: 0.35, strikeSpeed: 3.4, strikeTime: 0.55, strikeCooldown: [1.5, 2.6] },
  },

  // The food chain, smallest to largest. Only sardines are on the menu at first. Eating `diet.unlockAfter`
  // of the top species in your diet adds the next one automatically (no buying). `ep` is the score value.
  // mass -> growth, ep -> evolution points, energy -> refills the energy bar.
  // count = individuals (or groups, if `group` is set) kept around the whale. Groups are loose (groupSpread)
  // so you hunt individuals, not swallow a clump. energy roughly follows mass.
  // nearFloor species live just above the seabed (depthMax = deepest seabed they like).
  // Flee speeds stay below the whale's sprint AT THE SIZE THE SPECIES UNLOCKS, so everything is catchable.
  // Small fast fish outrun a big slow whale - that's intended: you outgrow them.
  // attack: chases and hurts the whale while it can't eat them yet (always, for prey with hp).
  //   chaseSpeed stays below the whale's normal swim speed so you can always get away;
  //   after chaseTime seconds the attacker gives up and rests for `rest` seconds.
  // hp: must be bitten several times. final: eating it wins the game.
  species: [
    // Real-world lengths at bodyMetersPerUnit (1 m ~ 38 units). Depths at metersPerUnit (1 unit = 0.4 m).
    // Gameplay over realism for depth: each tier lives a bit deeper than the last and deeper tiers are more
    // plentiful, so going deeper means more and bigger prey (and more darkness, pressure and air risk).
    // The deep tiers reach down into the open ocean (to ~3500 m for the giant squid), so the deep water is never empty.
    { id: 'sardine',   name: 'Sardine',        shape: 'fish',      length: 14,  color: '#c9d6df', minSize: 1.0,      // 0.2 m (drawn bigger to read)
      mass: 2,   ep: 1,   energy: 4,   depthMin: 20,   depthMax: 300,  count: 5, group: 6, speed: 28, fleeSpeed: 52, move: 'darter' }, // early prey: slower than your swim (65)
    { id: 'mackerel',  name: 'Mackerel',       shape: 'fish',      length: 22,  color: '#7fa6a0', minSize: 1.0,      // 0.4 m (drawn bigger to read)
      mass: 4,   ep: 2,   energy: 7,   depthMin: 60,   depthMax: 700,  count: 5, group: 4, speed: 30, fleeSpeed: 56, move: 'darter' },
    { id: 'squid',     name: 'Squid',          shape: 'squid',     length: 30,  color: '#c7a27c', minSize: 1.15,     // 0.6 m
      mass: 8,   ep: 3,   energy: 13,  depthMin: 400,  depthMax: 1600, count: 10, speed: 26, fleeSpeed: 58, move: 'jet' },
    { id: 'octopus',   name: 'Deep Octopus',   shape: 'octopus',   length: 34,  color: '#c08a5a', minSize: 1.3,      // 0.9 m
      mass: 14,  ep: 5,   energy: 19,  depthMin: 700,  depthMax: 2000, count: 14, speed: 18, fleeSpeed: 50, scavenger: true, move: 'jet' }, // plenty of deep octopuses
    { id: 'humboldt',  name: 'Humboldt Squid', shape: 'squid',     length: 57,  color: '#d1a35f', minSize: 1.45,     // 1.5 m
      mass: 22,  ep: 7,   energy: 29,  depthMin: 900,  depthMax: 3600, count: 3, group: 3, speed: 40, fleeSpeed: 130, move: 'bigsquid',
      attack: { damage: 8, cooldown: 1.2, range: 300, chaseSpeed: 30, chaseTime: 4, rest: 25 } }, // humboldt squid are aggressive
    { id: 'toothfish', name: 'Toothfish',      shape: 'fatfish',   length: 68,  color: '#8a7a55', minSize: 1.6,      // 1.8 m
      mass: 32,  ep: 10,  energy: 40,  depthMin: 1300, depthMax: 4200, count: 5, speed: 25, fleeSpeed: 100, scavenger: true },
    { id: 'tuna',      name: 'Bluefin Tuna',   shape: 'tuna',      length: 76,  color: '#3e5d7a', minSize: 1.75,     // 2 m
      // tuna: far faster than you can follow - only an ambush catches one. Skittish: it bolts for skittish.run s, then
      // calms down and ignores you for skittish.calm s, so you can stalk it again instead of chasing forever
      mass: 45,  ep: 13,  energy: 56,  depthMin: 1600, depthMax: 4800, count: 3, group: 3, speed: 55, fleeSpeed: 280, move: 'burst',
      skittish: { run: 2.5, calm: 6 } },
    { id: 'swordfish', name: 'Swordfish',      shape: 'swordfish', length: 114, color: '#5d6f8c', minSize: 1.9,      // 3 m
      // swordfish: ALWAYS a bit quicker than you, however fast you go - its flee speed follows YOUR speed every frame
      // (fleeVsYou x the faster of your swim speed and your current speed - sprint, momentum, everything; Game.update),
      // and it never tires (noTire). A chase never catches it: ambush it while it cruises slowly (speed 28).
      // Skittish, and it zigzags constantly ('sword' move)
      mass: 60,  ep: 17,  energy: 72,  depthMin: 2000, depthMax: 7000, count: 4, speed: 28, fleeSpeed: 180, fleeVsYou: 1.12, noTire: true, agile: true, move: 'sword',
      skittish: { run: 3, calm: 7 }, attack: { damage: 10, cooldown: 1.6, range: 320, chaseSpeed: 30, chaseTime: 3, rest: 30 } },
    { id: 'ray',       name: 'Manta Ray',      shape: 'ray',       length: 152, color: '#4b4f5a', minSize: 2.05,     // 4 m
      mass: 80,  ep: 22,  energy: 88,  depthMin: 2300, depthMax: 8000, count: 5, speed: 30, fleeSpeed: 110, move: 'glide' },
    { id: 'shark',     name: 'Sleeper Shark',  shape: 'shark',     length: 171, color: '#5a5f5a', minSize: 2.2,      // 4.5 m
      mass: 110, ep: 30,  energy: 120, depthMin: 2600, depthMax: 18000, count: 5, speed: 40, fleeSpeed: 95, scavenger: true, move: 'stalk',
      attack: { damage: 15, cooldown: 1.4, range: 350, chaseSpeed: 34, chaseTime: 4, rest: 35 } },
    { id: 'oarfish',   name: 'Oarfish',        shape: 'oarfish',   length: 300, color: '#b9c3cf', minSize: 2.4,      // 8 m
      mass: 150, ep: 40,  energy: 160, depthMin: 3000, depthMax: 18000, count: 4, speed: 25, fleeSpeed: 75, move: 'oarfish' },
    { id: 'giant',     name: 'Giant Squid',    shape: 'giantSquid',length: 460, color: '#b88d6a', minSize: 2.6,      // 12 m
      mass: 300, ep: 200, energy: 400, depthMin: 3500, depthMax: 18000, count: 1, speed: 30, fleeSpeed: 80, move: 'bigsquid',
      hp: 200, final: true, attack: { damage: 12, cooldown: 0.9, range: 700, chaseSpeed: 28, chaseTime: 10, rest: 15 },
      // two very long feeding tentacles trail behind it along the path it swam (life.js updateTrailTentacles); they
      // echo on sonar. length/spread/width in body lengths; spacing = path sample distance in units
      trailTentacles: { count: 2, length: 2.6, spread: 0.07, width: 0.045, club: 0.07, spacing: 14, wave: 0.03 } },

    // --- The abyss glimmer chain (once the cosmic realm): glowing deep creatures AFTER the giant squid, for a full-grown
    // whale. Beating the giant squid opens the Star Minnow at once (Game.finishPrey), then the usual rule: eat 10 of
    // your top species to unlock the next. They glow (sp.glow, drawn after the darkness) and live in the bottomless
    // abyss (3000-7200 m: you need Pressure Tolerance for the deeper ones). The Star Serpent is the last boss.
    { id: 'starminnow', name: 'Star Minnow',  shape: 'fish',      length: 30,  color: '#cfeeff', minSize: 3,
      mass: 60,  ep: 60,  energy: 120, depthMin: 7500, depthMax: 15000, count: 3, group: 7, speed: 45, fleeSpeed: 90,
      glow: { c: [190, 235, 255], pts: [[0, 0]], r: 6, speed: 3, share: 0.15 } },
    { id: 'cometeel',   name: 'Comet Eel',    shape: 'oarfish',   length: 180, color: '#8fd4ff', minSize: 3,
      mass: 90,  ep: 90,  energy: 160, depthMin: 8000, depthMax: 16250, count: 4, speed: 40, fleeSpeed: 88,
      glow: { c: [120, 210, 255], pts: [[50, 0], [-50, 0]], r: 10, speed: 2 } },
    { id: 'nebularay',  name: 'Nebula Ray',   shape: 'ray',       length: 280, color: '#b48cff', minSize: 3,
      mass: 130, ep: 130, energy: 200, depthMin: 8500, depthMax: 17500, count: 4, speed: 30, fleeSpeed: 80,
      glow: { c: [190, 140, 255], pts: [[-40, 0], [20, -6], [20, 6]], r: 14, speed: 1.4 } },
    { id: 'moonjelly',  name: 'Moon Jelly',   shape: 'jelly',     length: 320, color: '#e8e0c0', minSize: 3,
      mass: 170, ep: 170, energy: 240, depthMin: 9000, depthMax: 18000, count: 4, speed: 14, fleeSpeed: 60,
      glow: { c: [255, 240, 200], pts: [[10, 0]], r: 26, speed: 1 } },
    { id: 'voidsquid',  name: 'Void Squid',   shape: 'squid',     length: 420, color: '#4a3d8a', minSize: 3,
      mass: 220, ep: 220, energy: 300, depthMin: 9500, depthMax: 18000, count: 3, speed: 30, fleeSpeed: 85, move: 'bigsquid',
      glow: { c: [140, 120, 255], pts: [[30, 0], [-30, -8], [-30, 8]], r: 12, speed: 2.2 },
      attack: { damage: 14, cooldown: 1.4, range: 500, chaseSpeed: 30, chaseTime: 5, rest: 30 } },
    { id: 'starfin',    name: 'Starfin',      shape: 'tuna',      length: 460, color: '#ffd98a', minSize: 3,
      mass: 280, ep: 280, energy: 360, depthMin: 10000, depthMax: 18000, count: 3, speed: 45, fleeSpeed: 95,
      glow: { c: [255, 215, 140], pts: [[2, -26], [2, 24], [-46, 0]], r: 12, speed: 2.8 } },
    { id: 'starserpent', name: 'Star Serpent', shape: 'serpent',  length: 1100, color: '#6a4cff', minSize: 3,
      mass: 600, ep: 1000, energy: 800, depthMin: 11250, depthMax: 18000, count: 1, speed: 30, fleeSpeed: 70,
      glow: { c: [170, 140, 255], pts: [[46, -3], [30, 0], [10, 0], [-10, 0], [-30, 0]], r: 14, speed: 1.6 },
      hp: 260, final: true, attack: { damage: 16, cooldown: 1.0, range: 900, chaseSpeed: 28, chaseTime: 10, rest: 15 } },
  ],

  // Submarines (src/subs.js): rare - when none is around, one appears with spawnChance per population check. While
  // you are WANTED there are perStar per star (up to maxSubs); they hunt you within senseRange x size (anywhere from
  // wanted.trackAlwaysAt stars), hold a standoff, and fire homing torpedoes (turn slowly: dodge with a sharp turn;
  // they run out after torpedoLife s). huntSpeed stays below the whale's swim speed. On sonar they always stay a
  // level-1 echo (echoLevel familiarity: a vague dashed blob).
  subs: { length: 700, depthMin: 2500, depthMax: 6000, /* only below 1000 m */ speed: 30, huntSpeed: 28, spawnChance: 0.008, perStar: 1, maxSubs: 3,
          senseRange: 2200, standoff: 550, fireRange: 1000, cooldown: 7, minCooldown: 3.5,
          // torpedoes: speed x sqrt(size); they run for long enough to cover fireRange x size x torpedoReach
          torpedoSpeed: 140, torpedoTurn: 0.9, torpedoReach: 1.3, torpedoDamage: 18, echoLevel: 0.15,
          // torpedoes are LOUD: you always see them (a glowing outline + a churning bubble trail drawn over the darkness)
          // and hear them off-screen (an edge arrow within hearRange x size); torpedoScale = their drawn/hit size
          torpedoScale: 2.4, hearRange: 3500 },

  // Balloon outposts (src/outpost.js): rare balloons that look almost like real hot-air balloons, anchored to the seabed
  // by a long line (line units) over any floor deeper than floorMin - shelf slopes, deep sea and the open ocean alike -
  // at least minY deep (so submarines can reach them). Over deep water the balloon never sinks below maxY: it floats at
  // minY..maxY and its anchor line simply runs all the way down to the seabed (thousands of units long in open ocean). `divers` small divers in heavy suits float around each on air hoses (orbit); they notice you within sense +
  // sensePerSize x your size, back away from your jaws (keepAway x your body), and fire harpoons (fireRange x sqrt(size),
  // harpoonSpeed/Damage/Cooldown/Spread). Edible (diverEnergy/Mass/Score). Fight them for callSubAfter s and a submarine
  // comes to help them (subHelpTime s). Beat them all and swim into the balloon: harvest.time s inside fills your food,
  // heals harvest.heal of max health and gives harvest.points upgrade points. Rare: a chance per checkEvery s, never
  // before firstAfter s, cooldown s after the last one, at most one at a time. scans: learning the balloon and the divers
  // is quick (full image / Echo Lock after these many scans). energy: the cosmic pulses inside the envelope.
  outpost: { chance: 0.12, checkEvery: 3, firstAfter: 150, cooldown: 300, notNearStart: 4000,
             floorMin: 3200, minY: 2500, maxY: 5500, line: [500, 1300], balloonScale: 1.2,
             divers: 4, diverScale: 1, orbit: [170, 320], diverSpeed: 26, sense: 800, sensePerSize: 250, keepAway: 160,
             fireRange: 520, harpoonSpeed: 430, harpoonDamage: 7, harpoonCooldown: 3.2, harpoonSpread: 0.08,
             diverEnergy: 30, diverMass: 5, diverScore: 15, callSubAfter: 15, subHelpTime: 90,
             // harvest: bite and hold the balloon's WEAK POINT (its mouth, weakAt in balloon units, within weakReach + your
             // jaw) for `time` s - it never hurts you - for food, `heal` and `mystery` MYSTERY POINTS (for a future upgrade set)
             // wanted: absorbing the energy sets your WANTED level to this many stars (the humans want their balloon back)
             harvest: { time: 6, heal: 0.6, mystery: 1, mass: 30, score: 120, weakAt: [0, 100], weakReach: 40, wanted: 5 },
             scans: { full: 30, lock: 60 },
             // (floorMin/line are unused now: the balloon is always anchored on the Veil - look.rig)
             // look: the envelope is a window into deep space (like the old cosmic realm: violet dark, nebulae, stars, a
             // galaxy, a ringed planet) wrapped in pipes and machinery. It is painted once per variant into a sprite
             // (res px per balloon unit, box = [left, top, width, height] in balloon units) and drawn again after the
             // darkness at `glow` (spentGlow once drained) so it shows in the deep. meridians/rings: the big pipes,
             // runs: thin cables routed in right angles, panels/tanks: machinery, lights: blinking lamps.
             look: { variants: 3, res: 2.2, box: [132, 172, 264, 280], glow: 0.62, spentGlow: 0.22,
                     sky: ['#0a0620', '#03020c'], nebula: 5, nebulaAlpha: 0.45, stars: 190, twinkle: 22,
                     meridians: 5, rings: 3, runs: 16, panels: 7, tanks: 3, lights: 16,
                     pipe: ['#3a4452', '#4a3f38', '#2f4a4a'], pipeDark: '#0b0e13', pipeHi: '#a8b8cc',
                     cable: ['#b0703a', '#3aa0a0', '#8a6ad0', '#c0c8d0'], lightColors: ['255,80,80', '120,255,200', '255,200,90', '150,160,255'],
                     // tether: the anchor line is a tech cable down to the Veil - the balloon's POWER is harvested from the barrier
                     // by the rig anchored there (look.rig) and rises up the cable (pulseColors: the Veil's), seen after the darkness: a faint core
                     // (alpha), a lamp every `step` units (blinking red), energy pulses rising from the anchor (one every pulseGap units, speed)
                     tether: { alpha: 0.35, color: '150,120,255', step: 160, lamp: '255,90,80', pulseGap: 420, speed: 260, pulseColors: ['255,43,214', '0,229,255', '255,255,255'] },
                     // rig: the anchor is a harvester standing ON THE VEIL (the bottom, CONFIG.neon.barrierY), drilling into
                     // it for its energy - outposts only spawn where open ocean lies over the Veil (clear: checked to each
                     // side). top: cable tie point above the Veil; feed: feeder pipes along the membrane each side (taps every tapEvery); drills: x offsets; threads: light pulled from the
                     // membrane (within reach); arcChance: per drill per flicker; colours are the Veil's.
                     rig: { scale: 2, top: 340, feed: 620, tapEvery: 70, clear: 250, drills: [-55, 0, 55], threads: 14, reach: 260, arcChance: 0.45,
                            dark: '#0d1016', metal: '#5a6676', colors: ['255,43,214', '0,229,255', '255,255,255'] } },
             energy: { period: 1.8, bands: 3, alpha: 0.55, stars: 18, halo: 0.16,
                       colors: ['190,120,255', '110,210,255', '255,120,220'] } },

  // Warships (src/warships.js): after you first attack a balloon outpost (eat a diver or bite its weak point:
  // game.warAlert) `count` warships hunt you for good - bigger than whalers (`scale`), sailing to where they think you
  // are (trackError x size, re-planned every rethink s, leading your heading by `lead` s). Within mineRange x size of
  // you (horizontally) they drop DEPTH MINES every mineCooldown s: they sink (mineSink), blink red, and explode when
  // you come within mineTrigger x your body (or after mineLife s / at the bottom): up to mineDamage within blastRadius
  // x your body, pushing you away. At the surface (surfaceShotDepth x size) their CANNONS shell you from up to
  // cannonRange x sqrt(size): ballistic shells (shellSpeed), cannonDamage each - far more than a whaler's harpoon (28).
  warship: { count: 2, scale: 1.8, speed: 75, lead: 2, trackError: 300, rethink: [3, 6], spawnDist: [2600, 3600],
             mineRange: 450, mineCooldown: 5, mineSink: 60, mineSize: 16, mineTrigger: 90, mineLife: 45, mineDamage: 70, /* was 40 */
             blastRadius: 220, blastPush: 320, blastTime: 0.8,
             cannonRange: 2600, cannonCooldown: 4.5, cannonSpread: 0.025, shellSpeed: 1150, shellLife: 5, cannonDamage: 80, /* was 45 */
             surfaceShotDepth: 60 },

  // The call from below (life.js updateDeepCall/drawDeepCall, Sfx.whaleCall): deeper than nearLimit x your dive limit,
  // every `every` s (the first after `first` s there) something calls from far below you (below x size, up to side x
  // size sideways): a long low whale call (callTime s), then `clicks` clicks clickGap s apart whose pale sonar arcs
  // (coneDeg wide, speed x size) rise up past you; as they reach you your outline lights faintly (litTime). Atmosphere only.
  deepCall: { nearLimit: 0.85, first: [6, 14], every: [25, 55], below: [900, 1600], side: 500, callTime: 2.4, clicks: 6,
              clickGap: 0.22, coneDeg: 70, speed: 700, litTime: 1.2, color: '170,210,255' },

  // Zones - the core loop: arrive weak, adapt, rule, dive deeper and be weak again. The ocean has three zones by depth
  // (`top` in world units; the cosmic realm is a fourth). In a zone you are not adapted to, your stats are cut by
  // penalty x (1 - adaptation): slower, weaker bite, more damage taken and air used - and the zone's predators hunt
  // you. Surviving there adapts you slowly (full after `soak` s) and every meal in the zone adapts you (1/meals; fights x fightMult, eating a zone predator x predatorMult). At full
  // adaptation you RULE the zone: +apexPoints upgrade point, and its predators fear you and flee (orcas in the Shallows,
  // Frilled Hunters in the Deep, Abyssal Sharks in the Abyss; the Kraken never stops fighting you). Pure
  // predators are NEVER food: you can fight and kill them, but not eat them.
  zones: {
    list: [
      { id: 'shallows', name: 'the Shallows', top: 0,    meals: 18, soak: 240, penalty: 0.25 },
      { id: 'deep',     name: 'the Deep',     top: 1500, meals: 16, soak: 270, penalty: 0.3 },
      { id: 'abyss',    name: 'the Abyss',    top: 5000, meals: 18, soak: 300, penalty: 0.35 },
    ],
    cosmic: { id: 'white', name: 'the White', meals: 18, soak: 300, penalty: 0.35 }, // the zone beyond the Veil (key kept from the old realm)
    fightMult: 2, predatorMult: 3, apexPoints: 1, // predatorMult: killing (never eating) a zone predator
  },

  // Hunters: predators that come after a developed whale (not part of the food chain). They appear once
  // Game.progress() passes minProgress and grow more common up to full progress (count x ramp). They live in the
  // deep, chase you (chaseSpeed stays below a full-grown whale's swim speed, so you can always get away) and give
  // up after chaseTime. You can fight back: a hunter is a struggle fight `fightGap` tiers up, with extra `hp`.
  hunters: {
    minProgress: 0, // (hunters now belong to zones: they hunt you in their zone until you rule it)
    list: [
      { id: 'abyssshark', name: 'Abyssal Shark', shape: 'shark', length: 560, color: '#363c44', minSize: 3, hunter: true, fightGap: 2, hp: 200, zone: 'abyss',
        mass: 140, ep: 80, energy: 180, depthMin: 5200, depthMax: 18000, count: 3, speed: 40, fleeSpeed: 60,
        attack: { damage: 20, cooldown: 1.3, range: 1000, chaseSpeed: 31, chaseTime: 8, rest: 25 } },
      { id: 'goblinshark', name: 'Goblin Shark', shape: 'goblinShark', length: 420, color: '#c48a92', minSize: 3, hunter: true, fightGap: 2, hp: 170, zone: 'abyss', tracker: true, algaeWake: 1.6,
        mass: 120, ep: 70, energy: 160, depthMin: 9000, depthMax: 18000, count: 1, /* was 2: half as frequent */ speed: 38, fleeSpeed: 58,
        attack: { damage: 18, cooldown: 1.1, range: 900, chaseSpeed: 30, chaseTime: 7, rest: 20 } },
      { id: 'frilledhunter', name: 'Frilled Hunter', shape: 'serpent', length: 700, color: '#2a3638', minSize: 3, hunter: true, fightGap: 1, hp: 120, zone: 'deep',
        mass: 120, ep: 70, energy: 150, depthMin: 1700, depthMax: 4800, count: 1, speed: 35, fleeSpeed: 55,
        attack: { damage: 15, cooldown: 1.0, range: 800, chaseSpeed: 29, chaseTime: 7, rest: 20 } },
    ],
  },

  // The Goblin Shark (hunter with `tracker`, life.js trackerHeard/trackerPing/trackerUpdate/updateEnemyPings): your ping
  // hitting it makes it AWARE and tells it where you are. Then every pingEvery s (the first pingBackDelay s after your
  // ping) it fires a narrow beam (coneDeg, pingSpeed x your size, reach pingRange x your size) at where it PREDICTS you
  // are (last known position + last known velocity x elapsed time, at most predictMax s). A beam that reaches you
  // locates you again (your outline lights in pingColor for litTime s). Located (within fresh s) it chases at
  // speedLocated x your speed (it gains on you), aiming lead s ahead; otherwise it swims to its guess at speedSearch x
  // your swim and searches (searchSpeed). memory s after it last located you it gives up. While aware it follows you up
  // to chaseUpTo (units, 2000 m). Sound heard within pingHear x your size.
  tracker: { coneDeg: 14, pingEvery: 2.5, pingBackDelay: 0.35, pingSpeed: 450, pingRange: 2600, predictMax: 4,
             fresh: 3.2, lead: 0.6, speedLocated: 1.15, speedSearch: 0.95, searchSpeed: 0.45, memory: 8, litTime: 0.8,
             pingHear: 3000, pingColor: [255, 150, 70], chaseUpTo: 5000,
             // LUNGE: lungeAfter of its pings hit you IN A ROW (a miss resets it) while you are within lungeRange x your body:
             // it launches at you (lungeSpeed x your sprint speed, homing only lungeTurn rad/s, for lungeTime s) and a hit
             // does lungeDamage. Then lungeCooldown s before it can do it again. It always launches from at least lungeMinRange
             // body lengths away: if it is closer when its streak is ready it first peels off to lungeBackOff for a run-up.
             lungeAfter: 3, lungeMinRange: 2, lungeBackOff: 2.6, lungeRange: 6, lungeSpeed: 1.25, lungeTime: 1.1, lungeTurn: 0.6, lungeDamage: 32, lungeCooldown: 6 },

  // (The ascension ritual and the cosmic realm were removed at the user's request. Trench segments stay as rare,
  // extra-deep bottomless terrain. CONFIG.cosmic below is dormant: game.cosmic is always false.)

  // countMult: cosmic species counts are multiplied (space is big). mealDirector: overrides for the meal director in
  // space - it watches a smaller area (about one paint throw's reach) and spawns meals close by; the cosmic fish are
  // invisible anyway, so they can appear nearer than out-of-sight.
  cosmic: { ceiling: 250, darkness: 0.35, countMult: 1.5,
            mealDirector: { huntRange: 550, spawnMinDist: 420, spawnMaxDist: 650, graceTime: 6, hungryGraceTime: 3 },
            types: { void: { weight: [1, 1], width: [4000, 9000], depth: [6200, 7000] } } },

  // THE VEIL and THE WHITE (src/neon.js). A glowing barrier lies across the open ocean at barrierY units (4800 m) -
  // everything in the ocean stays above it (depth bands are capped keepAbove units over it). You can reach it, but it
  // throws you back (bounce) until you have beaten `unlockBy` (the Star Serpent). Then you pass through into the White:
  // a bright white sea down to floorY with the WHOLE food chain again (sardine .. giant squid) as neon clones, sized for
  // a full-grown whale (lengthMult; speeds x speedMult, energy x energyMult, attacks x damageMult, boss hp x hpMult).
  // No air and no pressure down there, and you can evolve anywhere. A white-out fog hides what is further than
  // `sight` x size (clear within fogFrom of that). halo: neon glow around each neon creature. Rise back up through the
  // Veil wherever open ocean lies above it.
  neon: { barrierY: 12000, floorY: 19500, realmPad: 380, keepAbove: 160, unlockBy: 'starserpent',
          bounce: 150, touchCooldown: 2.5, passDepth: 260,
          lengthMult: 3.2, massMult: 1, epMult: 3, energyMult: 5, speedMult: 0.6, damageMult: 2, hpMult: 2,
          prefixes: ['Glitch', 'Volt', 'Laser', 'Synth', 'Chrome', 'Pulse', 'Holo', 'Arc', 'Neon', 'Static', 'Wire', 'Prism'],
          palette: ['#ff2bd6', '#00e5ff', '#39ff14', '#b026ff', '#ff9f1c', '#ff3864', '#00ffa3', '#ffe600', '#7b5cff', '#ff5ef0', '#14f1ff', '#ff1f6b'],
          sight: 900, fogFrom: 0.35, fogAlpha: 0.94, halo: 0.42, grid: 260, rock: '#d7dcea',
          types: { white: { weight: [1, 1], width: [5000, 10000], depth: [19500, 19900] } } },

  orca: {
    podSize: 3, depthMin: 30, depthMax: 1925, // orcas dive to ~770 m
    patrolSpeed: 30, huntSpeed: 37, // as fast as a full-grown whale: a small whale outswims them, a big one must not get surrounded
    sightRange: 650,  // multiplied by light at the whale's depth
    closeSense: 130,  // always noticed inside this distance
    memory: 2.5,      // seconds a pod keeps hunting after losing sight/sound of you
    // far away (> approachDist x size) they close in fast at approachSpeed; near you they hunt at huntSpeed (below your swim)
    approachSpeed: 110, approachDist: 900,
    // Aggression rises over the game (Game.orcaAggression: progress x progressShare + play time / timeRamp x the rest):
    // at full aggression they chase lateMaxChase s, rest only lateGiveUp s and sprint every lateSprintCooldown s. When
    // YOU have Sprint Muscles levels they sprint after you while you sprint, sprintPerLevel faster per level.
    aggression: { progressShare: 0.6, timeRamp: 1800, lateMaxChase: 80, lateGiveUp: 4, lateSprintCooldown: 2.5, sprintPerLevel: 0.3 },
    huntRange: 4800,  // x size: orcas ALWAYS come for you within this range (they echolocate too) - they are always a threat
    maxChase: 30,     // after this many seconds of chasing, the pod gives up (then rests giveUpCooldown s)
    giveUpCooldown: 12, // seconds the pod then rests before it comes for you again
    territory: 12000, // pods never hunt further than this from their home
    // Pods hunt whales of ANY size by surrounding them: each orca takes a slot on a ring around you
    // (ringRadius + ringPerSize x size). Once the ring is closed for encircleTime they rush in for attackTime.
    ringRadius: 150, ringPerSize: 120, ringSpin: 30, // ringSpin = units/s along the ring
    encircleTime: 2.0, attackTime: 2.5,
    maxRingGap: 3.5,
    // An orca far from its ring slot sometimes sprints to get into position.
    sprintMult: 1.9, sprintTime: 1.8, sprintCooldown: 6, sprintIfOffBy: 0.6, // x ring radius  // radians: the ring counts as closed only if no gap between orcas is wider than this (~200 deg)
    damage: 18, biteCooldown: 1.1,
  },

  // Whalers. Once you are big enough (growth.humansAtSize) the human "heat" rises from 0 to 1 over heatRampTime.
  // With heat they get faster, more numerous, harpoon more often and further, and track you better:
  // every time you surface (or are spotted near the surface, or your clicks are heard) they learn your position
  // and heading, then sail to where they predict you will come up next.
  // Breach Strike (stat breachPower, upgrade 'breach'). Crossing the surface going up (faster than minExitSpeed)
  // launches you: extra upward speed = boost x (1 + (level-1) x boostPerLevel) x sqrt(size), at most once per
  // cooldown s. While breaching, hitting a ship (your body touches its hull, speed > minImpact) deals
  // damage x level x clamp(speed / refSpeed, 0.5, 2) and slows you down; each ship can be hit once per hitCooldown.
  // A sunk ship raises your WANTED level. Without the upgrade you just bump off ships.
  // Breach leap: the jump height is SET (not added): heightM metres (body scale, ~whale lengths) per rank (rank 1 ..
  // rank 4), x your body size / growth.bodyEnd - a full-size whale at rank 4 clears ~10 m. While airborne you can steer a
  // little (airControl units/s^2 x sqrt(size), horizontal only) and the whole game runs in slow motion (slowMo, eased
  // in/out at slowEase per s) while the camera follows you up.
  breach: { heightM: [5, 6.3, 7.6, 9], // (was 4/6/8/10: a higher first leap, a lower top one)
             airControl: 150, slowMo: 0.4, slowEase: 6, airBonus: 0.5, airBonusMax: 2, /* a breach leap breathes in +50% faster per rank, at most +200% */ minExitSpeed: 12, boost: 380, boostPerLevel: 0.5, cooldown: 3, minImpact: 60, damage: 28, refSpeed: 400,
            hitCooldown: 0.8, sinkTime: 6 },

  ship: {
    hp: 100, // Breach Strike damage sinks ships
    speed: 50, maxSpeed: 115, patrolRange: 1500,
    heatRampTime: 300, maxShips: 3, fanOut: 500,
    harpoonRange: 650, maxHarpoonRange: 1000, harpoonDepth: 260,
    harpoonCooldown: 4, minHarpoonCooldown: 1.8, cooldownJitter: 0.35, harpoonSpeed: 450, harpoonDamage: 28, // jitter: each ship fires on its own rhythm
    trackError: 1200, minTrackError: 120, maxLeadTime: 40,
    // every ship has a mind of its own: it re-plans only every rethink s, with its own guess error (guessError x
    // (1.2 - heat)), its own speed (speedVar) and sometimes a wrong hunch (hunchChance: it searches hunchRange off)
    rethink: [4, 9], guessError: 900, speedVar: [0.7, 1.1], hunchChance: 0.2, hunchRange: 1800,
    spotDepth: 150, spotRange: 1400, hydrophoneRange: 2500,
    // Long-range lobbed harpoons over the water at a whale at the surface.
    // DEAD SPACE: lobs are only fired at a whale further away than deadZone x the close-range harpoon reach, so
    // between the two there is a ring where neither weapon can hit you. Lobbed harpoons are big and glow (lobScale).
    deadZone: 1.5, lobScale: 2.2,
    lobRange: 1600, maxLobRange: 3000, lobSpeed: 1250, lobLife: 4.5, surfaceShotDepth: 60, // x whale size
    hearingRange: 3000, // whale hears propellers within this distance (HUD indicator)
  },

  // The Kraken: one gigantic monster roaming the abyss (~2300 m). Not food. Its arms grab and drag you.
  // It is revealed part by part: each sonar ray that hits it uncovers that bit of its body for good.
  kraken: {
    length: 2400, arms: 8, armSegments: 10, waveSpeed: 0.6, waveAmp: 0.9,
    depthMin: 5600, hover: 700, minFloor: 6600, speed: 18, huntSpeed: 30, senseRange: 1600,
    damage: 18, grabCooldown: 1.0, pull: 160,
    // It turns like a huge 3D animal: its yaw swings slowly (turnRate rad/s, through a head-on view), and it can only
    // swim the way it faces. It never rises above maxY (2000 m) - spawn or swim.
    turnRate: 0.35, maxY: 5000,
    // Tentacle lash: when you are within strikeRange (x size) it rears its two long tentacles back (windup s, the
    // tips glow) and shoots them at you at strikeSpeed. The tips turn toward you at only strikeTurn rad/s, so a sharp
    // sideways dodge beats them; they reach strikeReach from the body, then pull back (retract s). A hit does
    // strikeDamage and yanks you toward it (strikePull). Every strikeCooldown s at most.
    // It only lashes once you have hung around within strikeRange for lingerTime s (that clock drains twice as fast
    // while you are away) - pass by quickly and it won't.
    strikeRange: 1500, strikeReach: 1700, strikeSpeed: 430, strikeTurn: 0.45, windup: 2.0, retract: 1.4,
    strikeDamage: 30, strikePull: 260, strikeCooldown: [10, 16], lingerTime: 7,
    // 3D: armFanZ = how far the arms fan out in depth (local units). WEAK SPOTS (local 3D points on its body): a bite
    // within weakReach (local units) of one does your bite x perfection.weakMult (chaining like weak-spot bites) and you
    // slip off; hp of those. The hologram shows them once the scan is complete. Slay it: slayPoints upgrade points.
    armFanZ: 14, hp: 2400, biteCooldown: 0.9, weakReach: 3.5, slayPoints: 3, slayScore: 600,
    weakSpots: [{ name: 'eye', at: [40, -4, 9] }, { name: 'beak', at: [-3, 0, 0] }, { name: 'siphon', at: [18, 10, 6] }],
    spawnMinDist: 9000, spawnMaxDist: 16000, minDistFromStart: 12000, despawnDist: 30000,
    completeAt: 0.8, rewardPoints: 2, // arm roots hide behind other arms, so 100% is not reachable
  },

  // Coasts are the 'beach' segments (CONFIG.segments): shallow plateaus with a beach on the horizon.
  // Human swimmers at coasts. Edible - but every one you eat raises your WANTED level.
  // Splashes (Game.surfaceSplash): whenever the whale crosses the surface faster than minSpeed (leaving the water
  // or landing back in it) it throws up a crown of droplets (drops x size, scaled by speed / refSpeed up to maxK),
  // fine spray, white foam that spreads and fades on the surface (foam, foamLife s) and, when it lands, a cloud of
  // bubbles under the water. Droplets fall at `gravity` and vanish into the sea with a little foam.
  splash: { minSpeed: 40, refSpeed: 220, maxK: 2.2, drops: 70, spray: 40, foam: 14, foamLife: [2, 3.5], bubbles: 40,
            crownSpeed: [60, 300], crownUp: [180, 560], gravity: 900 },
  // Talking (talk.js, test: pause menu "Talk to a dolphin"): come within `range` x size of a talker and it says hello;
  // then you say the word back. It is spelled out above your head (spellTime s), a pulse sweeps it in
  // sweepTime s (after a count-in: a click every `beat` s on beats 1..countIn, the sweep starts on the next one)
  // and the MOUSE HEIGHT is your pitch (pitchBand = the screen-height share that spans low..high). Each
  // moment scores 1 within `tolerance` of the word's pitch contour, falling to 0 over `falloff` more; the average
  // must reach `pass`. Your whistle plays from freq[0] to freq[1] Hz. Words: contour = [u, pitch] control points,
  // cycles = how many wave wiggles across the word at low..high pitch (just the look of the sound). Swim more than
  // Letters start as sound-wave scribbles; one is revealed once you have been on pitch for revealNeed of the time the
  // pulse spends on it (it pops into shape over revealTime s); saying the word reveals the rest.
  // leaveMult x range away and the talk breaks off; after a talk, leave rearmMult x range and come back to talk again. box: the drawing above your head (screen px).
  talk: { range: 300, leaveMult: 2.2, rearmMult: 1.35, helloDelay: 1.4, spellTime: 0.9, beat: 0.55, countIn: 3, sweepTime: 3.2, resultTime: 2.8,
          font: '"Pirata One", "Comic Neue", cursive', // the word's lettering: a weathered sea-chart / pirate face
          pitchBand: [0.15, 0.85], tolerance: 0.08, falloff: 0.2, pass: 0.7, revealNeed: 0.45, revealTime: 0.35, freq: [420, 2200], voiceGain: 0.06,
          box: { w: 320, h: 110, above: 130, sub: 34, subGap: 40, line: 4, bob: 3, amp: 6, dot: 9, trail: 90 }, // sub: subtitle font px, line: pitch line width
          // what you say back, talk after talk (the last one repeats)
          sequence: ['hallo', 'nice'],
          words: { hallo: { say: 'Hallo!', contour: [[0, 0.35], [0.14, 0.62], [0.28, 0.55], [0.44, 0.8], [0.6, 0.5], [0.76, 0.28], [0.9, 0.42], [1, 0.36]], cycles: [8, 26] },
                   // a longer phrase: more time and a wider lane; one bump per syllable (nice / tal-king / to / you / friend)
                   nice: { say: 'Nice talking to you, friend!', sweepTime: 5.8, width: 560, cycles: [14, 44],
                           contour: [[0, 0.45], [0.09, 0.68], [0.17, 0.42], [0.27, 0.72], [0.36, 0.5], [0.45, 0.6], [0.54, 0.38], [0.64, 0.55], [0.72, 0.66], [0.82, 0.48], [0.91, 0.82], [1, 0.5]],
                           success: ['You too, friend! Eee!', 'Come back soon, friend!', 'Eee-hee! Friends!'] } },
          hello: ['Hello!', 'Hello there!', 'Hi! Hello!'],
          again: ['Hi again!', 'Hello again, friend!', 'You came back!'], // its greeting once you have talked before
          success: ['You speak dolphin! Hi hi hi!', 'Yes! Hallo, friend!', 'Eee! You said it!'],
          close: ['Almost! Try again!', 'So close! Again!'],
          fail: ['Huh? Try again!', '...what? Say it again!'],
          proud: ['I talked to a dolphin.', 'We understand each other.', 'It understood me!'] },
  // Beach ball (fauna.js updateBeachBall/drawBeachBall/beachPeople): sometimes (spawnChance per population check) a ball
  // floats in the water off a beach. Touching it bumps it into the air in the direction the whale is LOOKING, at
  // bumpSpeed x size^bumpSizeExp (+ bumpPerSpeed x your speed), always at least minUp of that upward. The people on
  // the sand (people per beach) catch it when it comes down within catchReach of one of them after rising at least
  // catchMinHeight: they hold it up and cheer, and the first catch of each ball gives `mystery` mystery points.
  // After holdTime s they throw it back into the sea (throwBack speed). Nobody plays while you are wanted.
  beachBall: { spawnChance: 0.35, radius: 13, bob: 2, gravity: 900, airDrag: 0.12, waterDrag: 2.5, buoyancy: 40,
               bumpSpeed: 470, bumpSizeExp: 0.3, bumpPerSpeed: 1.2, minUp: 0.6, bumpCooldown: 0.4,
               people: [3, 5], catchReach: 70, catchMinHeight: 80, holdTime: 3.5, throwBack: [260, 380], mystery: 1,
               colors: ['#e8473c', '#f6f2e8', '#2f7de1', '#f6f2e8', '#f5c531', '#f6f2e8'],
               cheers: ['Nice pass, whale!', 'Woohoo! Again!', 'Did you SEE that?!', 'The whale wants to play!', 'Best. Beach day. Ever.'],
               thanks: ['That was fun.', 'They liked that.', 'Humans can be nice too.'] },
  swimmers: { count: 5, depthMin: 6, depthMax: 20, speed: 12, fleeSpeed: 30, energy: 12, score: 5, length: 68, hideAtWanted: 2 },
  // GTA-style wanted level: each eaten swimmer adds a star (max 5). Each star brings shipsPerStar extra whaling
  // ships, raises their aggression (heat), and from trackAlwaysAt stars they track you even underwater.
  // A star always drops after decayTime seconds (eating another swimmer resets the timer).
  wanted: { maxStars: 5, shipsPerStar: 2, heatBase: 0.5, heatPerStar: 0.1, decayTime: 45, trackAlwaysAt: 3, trackInterval: 6 },

  // Ambient life (not food): giants, mammals, glowing deep-sea animals and seabed crawlers.
  // glow: points (local shape coords) that emit light in the dark. group: swims with a leader.
  // spawnChance: chance per population check to spawn one when missing (makes giants rare encounters).
  mythicMax: 1, // mythical creatures near you at the same time
  // the glowing abyss chain (species with `glow`): only `share` of the individuals glow (a species may set glow.share;
  // the schooling Star Minnows glow even less), and at `alpha` strength - so the abyss doesn't get cluttered
  glimmerGlow: { share: 0.35, alpha: 0.75 },
  mythicNoLockLength: 800, // mythical creatures this long or longer can never be echo-locked (Sea Serpent 900, Leviathan 1700)
  fauna: [
    // breathes: [min, max] s it can stay down; then it swims up, blows at the surface for a few seconds and dives again
    { id: 'bluewhale', name: 'Blue Whale',     shape: 'baleen',  length: 1100, color: '#4f6a86', depthMin: 30,   depthMax: 1500, count: 1, spawnChance: 0.1, speed: 28, breathes: [50, 110] },
    { id: 'humpback',  name: 'Humpback Whale', shape: 'baleen',  length: 600,  color: '#3d4650', depthMin: 20,   depthMax: 1000, count: 1, spawnChance: 0.2, speed: 35, breathes: [40, 90] },
    // Ocean sunfish (Mola): big, tall and flat, does little but float around; now and then it lies on its side basking
    // near the surface (basks: chance per new waypoint)
    { id: 'sunfish',   name: 'Ocean Sunfish',  shape: 'sunfish', length: 120,  color: '#a3abb0', depthMin: 15,   depthMax: 1200, count: 1, spawnChance: 0.15, speed: 7, basks: 0.35 },
    { id: 'dolphin',   name: 'Dolphin',        shape: 'dolphin', length: 95,   color: '#8796a6', depthMin: 10,   depthMax: 500,  count: 2, group: 5, speed: 80, shy: true },
    { id: 'turtle',    name: 'Sea Turtle',     shape: 'turtle',  length: 45,   color: '#6b7a4a', depthMin: 10,   depthMax: 400,  count: 2, speed: 20, shy: true },
    { id: 'seal',      name: 'Seal',           shape: 'seal',    length: 70,   color: '#6e6a66', depthMin: 10,   depthMax: 220,  count: 3, speed: 50, shy: true, coastOnly: true },
    { id: 'jelly',     name: 'Comb Jelly',     shape: 'jelly',   length: 25,   color: '#a8c8e8', depthMin: 150,  depthMax: 4000, count: 8, speed: 6, drift: true,
      glow: { c: [140, 220, 255], pts: [[0, -12], [0, 12], [20, 0]], r: 10, speed: 2.5 } },
    { id: 'lantern',   name: 'Lanternfish',    shape: 'fish',    length: 7,    color: '#7a8899', depthMin: 1000, depthMax: 3500, count: 3, group: 8, speed: 30,
      glow: { c: [120, 200, 255], pts: [[10, 4], [-10, 4]], r: 5, speed: 3 } },
    { id: 'firefly',   name: 'Firefly Squid',  shape: 'squid',   length: 8,    color: '#7d6a8a', depthMin: 500,  depthMax: 1600, count: 2, group: 6, speed: 25,
      glow: { c: [80, 170, 255], pts: [[30, 0], [0, -8], [0, 8], [-30, 0]], r: 6, speed: 4 } },
    { id: 'vampire',   name: 'Vampire Squid',  shape: 'squid',   length: 11,   color: '#5a2d3a', depthMin: 2000, depthMax: 4500, count: 3, speed: 12,
      glow: { c: [120, 190, 255], pts: [[-20, 0], [20, 0]], r: 8, speed: 1.5 } },
    { id: 'angler',    name: 'Anglerfish',     shape: 'angler',  length: 70,   color: '#3a3530', depthMin: 2200, depthMax: 7000, count: 1, spawnChance: 0.12, speed: 14, lure: true, // rare: at most one nearby
      glow: { c: [60, 235, 255], pts: [[62, -42]], r: 16, speed: 1.2 } },
    { id: 'hatchet',   name: 'Hatchetfish',    shape: 'fatfish', length: 10,   color: '#b8c4cc', depthMin: 1800, depthMax: 6000, count: 3, group: 7, speed: 22,
      glow: { c: [140, 200, 255], pts: [[0, 22]], r: 4, speed: 2.5 } },
    // The deep (~2-4 km): rattails, gulper eels, glowing atolla jellies, dumbo octopuses, giant isopods, sixgill sharks.
    { id: 'grenadier', name: 'Rattail',        shape: 'fish',    length: 50,   color: '#6d6a66', depthMin: 5000, depthMax: 18000, count: 5, group: 4, speed: 18 },
    { id: 'gulper',    name: 'Gulper Eel',     shape: 'oarfish', length: 90,   color: '#1c1a20', depthMin: 4500, depthMax: 18000, count: 3, speed: 16,
      glow: { c: [255, 120, 160], pts: [[-50, 0]], r: 6, speed: 2 } },
    { id: 'atolla',    name: 'Atolla Jelly',   shape: 'jelly',   length: 40,   color: '#9a2a3a', depthMin: 4000, depthMax: 18000, count: 6, speed: 5, drift: true,
      glow: { c: [90, 160, 255], pts: [[0, -22], [0, 22], [14, -16], [14, 16]], r: 8, speed: 3.5 } },
    { id: 'dumbo',     name: 'Dumbo Octopus',  shape: 'octopus', length: 30,   color: '#e0a8a0', depthMin: 6000, depthMax: 18000, count: 3, speed: 9 },
    { id: 'isopod',    name: 'Giant Isopod',   shape: 'crab',    length: 32,   color: '#b8a690', depthMin: 4500, depthMax: 11500, count: 4, speed: 6, bottom: true, scavenger: true },
    // the bottomless abyss (4000-7200 m) is alive too
    { id: 'dragonfish', name: 'Black Dragonfish', shape: 'oarfish', length: 45, color: '#121216', depthMin: 9000, depthMax: 18000, count: 4, speed: 15,
      glow: { c: [255, 110, 150], pts: [[48, 6], [-10, 0], [-30, 0]], r: 5, speed: 2.2 } },
    { id: 'barreleye', name: 'Barreleye',       shape: 'fatfish', length: 16, color: '#3a4048', depthMin: 9500, depthMax: 18000, count: 3, group: 3, speed: 10,
      glow: { c: [120, 255, 170], pts: [[20, -12]], r: 5, speed: 1.4 } },
    { id: 'siphon',    name: 'Giant Siphonophore', shape: 'oarfish', length: 420, color: '#d8b0c8', depthMin: 10000, depthMax: 18000, count: 2, speed: 4, drift: true,
      glow: { c: [200, 150, 255], pts: [[40, 0], [10, 0], [-20, 0], [-50, 0], [-80, 0]], r: 7, speed: 1.1 } },
    { id: 'chimaera',  name: 'Ghost Shark',     shape: 'shark',   length: 120, color: '#8a8f96', depthMin: 10000, depthMax: 18000, count: 2, speed: 18 },
    { id: 'sixgill',   name: 'Sixgill Shark',  shape: 'shark',   length: 190,  color: '#4a4c4c', depthMin: 4500, depthMax: 18000, count: 2, speed: 22, spawnChance: 0.3 },
    // Stonefish (venom: true): camouflaged as a stone on shallow seabeds and reefs, never moves. You can eat it - but
    // it poisons you (CONFIG.poison).
    { id: 'stonefish', name: 'Stonefish',      shape: 'fatfish', length: 30,   color: '#6f6252', depthMin: 60, depthMax: 700, count: 3, speed: 0, bottom: true, venom: true },
    // Radioactive fish (radioactive: true): live around the radioactive dump sites (CONFIG.toxic), glow green. Edible but
    // poisonous; eat enough of them and you start to glow yourself.
    { id: 'radfish',   name: 'Radioactive Fish', shape: 'fish',  length: 26,   color: '#8fbf4a', depthMin: 0, depthMax: 12000, count: 0, speed: 24, venom: true, radioactive: true,
      glow: { c: [130, 255, 90], pts: [[10, 0], [-20, 0]], r: 5, speed: 3 } },
    // Reef fish (reef: true): live on coral reefs (CONFIG.reefs), dart about and hide in the coral when you come close.
    { id: 'clownfish', name: 'Clownfish',      shape: 'fish',    length: 17,   color: '#ff7a1c', stripes: '#fff4ea', depthMin: 0, depthMax: 700, count: 0, speed: 30, reef: true },
    { id: 'bluetang',  name: 'Blue Tang',      shape: 'fatfish', length: 21,   color: '#2f6fe0', depthMin: 0, depthMax: 700, count: 0, speed: 34, reef: true },
    { id: 'yellowtang',name: 'Yellow Tang',    shape: 'fatfish', length: 19,   color: '#f4d12a', depthMin: 0, depthMax: 700, count: 0, speed: 32, reef: true },
    { id: 'butterfly', name: 'Butterflyfish',  shape: 'fatfish', length: 18,   color: '#f6eccb', stripes: '#1c1c1c', depthMin: 0, depthMax: 700, count: 0, speed: 28, reef: true },
    { id: 'damsel',    name: 'Damselfish',     shape: 'fish',    length: 14,   color: '#55b8ff', depthMin: 0, depthMax: 700, count: 0, speed: 36, reef: true },
    { id: 'wrasse',    name: 'Wrasse',         shape: 'fish',    length: 22,   color: '#3bd29a', stripes: '#ff5fa8', depthMin: 0, depthMax: 700, count: 0, speed: 32, reef: true },
    // Mythical creatures (mythic: true): rare (at most mythicMax nearby at once, low spawnChance per check), only below ~2400 m (the deepest deep sea and trenches). Not food, they ignore you; mostly seen by their glow and on sonar. At the trench floor they
    // gather around you before the ascension.
    { id: 'serpent',   name: 'Sea Serpent',    shape: 'serpent',   length: 900,  color: '#24414a', depthMin: 6000, depthMax: 18500, count: 1, spawnChance: 0.03, speed: 30, mythic: true,
      glow: { c: [90, 230, 210], pts: [[46, -3], [30, 0], [14, 0], [-2, 0], [-18, 0], [-34, 0]], r: 10, speed: 1.3 } },
    { id: 'leviathan', name: 'Leviathan',      shape: 'leviathan', length: 1700, color: '#151c24', depthMin: 6600, depthMax: 18500, count: 1, spawnChance: 0.015, speed: 20, mythic: true,
      glow: { c: [255, 120, 90], pts: [[40, -6]], r: 18, speed: 0.6 } },
    { id: 'ghostjelly', name: 'Ghost Jelly',   shape: 'jelly',     length: 520,  color: '#a8b8d8', depthMin: 6000, depthMax: 18500, count: 1, spawnChance: 0.03, speed: 6, drift: true, mythic: true,
      glow: { c: [170, 200, 255], pts: [[0, -14], [0, 14], [20, 0], [-30, 0]], r: 20, speed: 0.9 } },
    { id: 'dragon',    name: 'Lantern Dragon', shape: 'dragon',    length: 280,  color: '#2a2230', depthMin: 6000, depthMax: 18500, count: 1, spawnChance: 0.03, speed: 40, mythic: true,
      glow: { c: [255, 200, 120], pts: [[60, -30], [20, 4], [-10, 4], [-40, 2]], r: 9, speed: 2 } },
    { id: 'boneeel',   name: 'Bone Eel',       shape: 'serpent',   length: 420,  color: '#cfc6b0', depthMin: 6000, depthMax: 18500, count: 1, spawnChance: 0.03, speed: 35, mythic: true,
      glow: { c: [220, 230, 255], pts: [[46, -3]], r: 7, speed: 2.5 } },
    { id: 'crab',      name: 'Deep-sea Crab',  shape: 'crab',    length: 22,   color: '#9a6a3a', depthMin: 0,    depthMax: 7500, count: 6, speed: 8, bottom: true, scavenger: true },
  ],
  // Seabed decorations per chunk (kelp/reefs in the shallows, sponges/corals mid-depth, sea pens/tube worms/whale falls deep).
  // Every decoration has a detailed sonar outline (branches, blades, ribs: decorSolids in life.js) and echoes in the
  // `flora` colour. Shallow floors get seagrass meadows (seagrassChance per chunk, blades per meadow).
  // Natural clusters (util.js clusterLayout): seabed plants and corals come in groups - `big` big ones in the middle,
  // then on EACH side its own random count of medium (`mid`) and, outside those, small (`small`) ones, so a group
  // tapers big -> small toward its edges and is never symmetric. scale: size of big/medium/small (x jitter);
  // spacing: centre distance between neighbours in units of their width (below 1 = they overlap a little).
  cluster: { big: [1, 2], mid: [1, 3], small: [0, 3], scale: [1, 0.62, 0.34], jitter: 0.1, spacing: 0.8 },
  // clusters: decoration clusters of one kind per chunk; kelpH: height of a cluster's big seabed kelp
  decor: { clusters: [1, 2], kelpH: [90, 220], seagrassChance: 0.55, seagrassBlades: [26, 50] },

  // Coral reefs (life.js): on shallow floors (< maxFloor units) a chunk gets a reef with `chance`: a wide bed of bright
  // corals (pieces) with reef fish (fish per reef, from the reef: true fauna) that dart about and hide in the coral
  // when you come within hide + hidePerSize x size.
  reefs: { chance: 0.4, maxFloor: 640, width: [500, 900], clusters: [1, 3], bigSize: [1.1, 1.5], spacing: 40, // clusters of corals (clusterLayout); bigSize: size of the big middle ones; spacing: their width
           fish: [14, 22], hide: 160, hidePerSize: 120 },

  // Drifting seagrass (life.js): torn-off clumps floating in the upper water (to maxDepth units), perScreen of them on
  // screen near the surface; they drift with a slow current and tumble out of your way.
  // Kelp strands (life.js updateKelp/drawKelp/stonefishHide): long strands in the upper ocean (to maxDepth units) - over
  // floors shallower than anchorFloor they grow from the seabed in small groups (anchoredLen), in open water they float
  // free (floatLen). They ECHO on sonar (kind 'flora', pale blue) and block the rays behind them. They grow mostly where
  // stonefish live: forests on seabeds shallower than anchorFloor (stonefish floors: 60-700), and floating strands at
  // floatDepth (the stonefish band) - only deepShare of them drift deeper, down to deepDepth. perScreenWidth: strands
  // per 1600 units of width. Stonefish within hideReach of one slip into it when you come within hideNotice (+ per size)
  // and stay hidden (uncatchable) until you have been gone calmTime s.
  kelp: { maxDepth: 1600, anchorFloor: 760, deepShare: 0.2, deepDepth: 1400, perScreenWidth: 3, group: [3, 6], groupSpread: 90, anchoredLen: [110, 240], forestWidth: 45,
          floatLen: [70, 160], floatWidth: 14, floatDepth: [60, 700], segments: 16, leafWidth: 18, sway: 40, swaySpeed: 0.7, drift: 6,
          wave: 16, waveK: 5, waveSpeed: 1.2, bob: 12, floatTurn: 0.08, colors: [[196, 172, 48], [178, 160, 40], [210, 160, 44], [168, 150, 52]], // golden yellow: answers the blue water
          hideReach: 600, hideNotice: 260, hideNoticePerSize: 140, hideSpeed: 70, calmTime: 5 },
  // The water the whale pushes (life.js whaleFlowAt, pushKelp): invisible movement vectors, used only to move the kelp.
  // Within `radius` (x body scale) of the whale's body the water is carried along at `carry` x its velocity and pushed
  // out sideways at `spread` x its speed (falling off with distance squared). Kelp strands are dragged by that water
  // (`kelpDrag` per s) and spring back (`kelpSpring`), slowly and a little past rest, so they look like they float;
  // shallow seabed kelp leans with it (`decorLean` s, at most `decorMax` units).
  flow: { radius: 300, carry: 1, spread: 0.6, kelpDrag: 2.4, kelpSpring: 0.55, kelpMax: 0.5, decorLean: 1.4, decorMax: 90 },
  // Leaf level of detail (life.js drawLeaf): by a leaf's length on screen in px - below `one` it is one flat shape,
  // below `quarter` every 4th shaded quad, below `half` every 2nd, else all (kelp and drifting leaves; they were the
  // slowest thing to draw near the surface).
  leafLod: { one: 45, quarter: 110, half: 220 },
  drift: { maxDepth: 900, perScreen: 14, current: 8, push: 160, leaves: [1, 3], leafLen: [22, 50], leafWidth: [4, 7] },

  // Glowing algae (life.js): from startM metres down, bioluminescent plankton fills the water - perScreen[0] specks on
  // screen at startM, rising to perScreen[1] at fullM and below. They drift and are pushed out of your way when you swim
  // through them (within pushRadius x your body length, push x your speed), flashing brighter when disturbed.
  // A haze: many faint specks that fill the view; whatever swims through (you and fish) parts them (pushRadius x the
  // body length) and they slowly drift back to where they were (springBack), leaving a wake. fishPush: fish part it too.
  // levels: [metres, specks per screen] - fades in from 1000 m, 1.5x as many at 2000 m, 2x at 3000 m
  algae: { levels: [[1000, 0], [1100, 1100], [2000, 1650], [3000, 2200]], startM: 1000, fullM: 2000, pushRadius: 0.7, push: 2.4, drag: 2.2, springBack: 0.35,
           // no flashing, no swelling and no bloom: the specks never light up what moves through them, they only part
           fishPush: 2.6, fishRadius: 1.3, fishMinRadius: 45, // every moving creature parts the haze too (radius x its length)
           // the negative imprint: every creature, still or moving, keeps an ellipse of its body (x imprintPad, + imprintMin
           // units) clear of specks; imprintSnap = how fast specks are pushed out to its edge (per s)
           imprintPad: 1.25, imprintMin: 10, imprintSnap: 12,
           countMult: 3.5, // x the levels' counts: a dense haze, so the holes creatures leave read as their silhouettes
           glow: [90, 255, 205], flashColor: [170, 255, 235], baseAlpha: 0.28, flash: 0, flashDecay: 1.2, size: 1.8, bloom: 0, bloomAlpha: 0 },

  // Anglerfish (fauna `lure`, life.js): hovers with its lure lit. The lure is a real light: it lights up the water
  // around it (lightRadius, cut out of the darkness). Smaller fish and squid (length < preyRatio x the angler's)
  // within lureRange are drawn in toward the light; when one is within strikeRange of its mouth, it lunges
  // (strikeSpeed for strikeTime s) and swallows it, then digests for `digest` s.
  angler: { lightRadius: 260, color: [0, 225, 255], // an intense teal-blue light
            lureRange: 650, preyRatio: 0.7, strikeRange: 70, strikeSpeed: 330, strikeTime: 0.45,
            digest: 14, lureSpeed: 0.8, checkEvery: 1 },

  // Seafloor cables: lie on the seabed in some chunks. Touching one shocks you (uses the hurt cooldown).
  cables: { chancePerChunk: 0.3, lift: 6, damage: 12, knockback: 220 },

  // Stealth: prey in range rolls whether it notices you (re-rolled every rerollTime s). In light it always does;
  // in the dark the chance drops with Quiet Clicks (stealth = (1 - loudnessMult) x quietToStealth). Sprinting is loud.
  // quietNotice: Quiet Clicks also shrink how close prey lets you come before it notices you: notice distance x
  // (quietNotice + (1 - quietNotice) x loudness) - at Quiet Clicks 3 about 0.6x
  stealth: { rerollTime: 2, quietToStealth: 1.2, quietNotice: 0.4 },

  // Fish life: solitary fish switch between cruising, foraging (short stop-and-go pecks around a spot) and
  // resting (hovering, barely moving). Schools switch between cruising, milling (circling a spot) and resting.
  fishLife: {
    modeTime: [6, 14], cruise: 0.35, forage: 0.45, rest: 0.2,
    forageRadius: 90, forageSpeed: 0.55, foragePause: [0.4, 1.4], restSpeed: 0.1,
    millRadius: 160, millSpin: 0.5, wobble: 18,
  },

  // Radioactive dump sites (life.js: buildToxicZone/updateToxic/drawToxic): rare (`chance` per chunk, never near the
  // start) clusters of barrels on the seabed. Each leaking barrel lets out blobs of a glowing green liquid
  // (`leakEvery` s) that rise (`rise`), drift with the current (`drift`), swell and fade over `life` s - trails in the
  // water. Touching the liquid poisons you for `poison` s (CONFIG.poison effects). Barrels echo orange on sonar.
  toxic: { chance: 0.05, minDistFromStart: 6000, barrels: [3, 7], leakChance: 0.7, leakEvery: [0.2, 0.5], life: 22,
           rise: 14, drift: 9, size: [22, 44], grow: 2.2, poison: 14, maxBlobs: 700, color: [120, 255, 90],
           // each barrel's leak is drawn as one continuous brush swipe (bristles = streaks, spatter = droplets)
           bristles: 5, spatter: 0.18,
           // radioactive fish swim around each site (fish per site, within `roam` of it). Eating one poisons you;
           // after glowAfter of them you glow: a small light around you (glowRadius x body scale, growing a little
           // with every further fish up to glowMax x); the glow fades glowTime s (10 min) after the last one
           fish: [6, 10], roam: 520, glowAfter: 1, glowRadius: 95, glowTime: 600, glowPerFish: 0.35, glowMax: 6, glowColor: [60, 255, 40] }, // the glow sits at the whale's nose

  // Poison (from eating a stonefish): for `duration` s you lose damage x max health per s, don't regenerate, and swim
  // at speedMult. A sickly green tint pulses at the screen edges and the HUD says POISONED. Eating one gives `energy`.
  poison: { duration: 18, damage: 0.012, speedMult: 0.65, energy: 10, mass: 3 },

  // Taking damage: a faint red tint at the screen edges (alpha at full flash; `inner` = clear centre radius share).
  damageFx: { alpha: 0.32, inner: 0.42, decay: 1.6 },

  // Speech (Game.think / Game.speak, drawSpeech in render.js): comic-style lines that pop up next to whoever is
  // talking and slowly float up. Inner voice = the whale's own thoughts, spawned at the whale and following it.
  // Creature speech is spawned where the creature was when it spoke (a sound, not a live marker) and stays there.
  // Sizes/offsets are screen pixels, so text reads the same at every zoom.
  speech: {
    font: '"Comic Neue", "Comic Sans MS", "Chalkboard SE", cursive',
    size: 19, lineHeight: 22, maxWidth: 300,  // px
    life: 5, fadeIn: 0.25, fadeOut: 1.2,      // s
    rise: 12,                                 // px/s the text floats up
    typeSpeed: 45,                            // characters per second (typewriter reveal)
    tilt: 0.05,                               // max random tilt (radians) for the hand-lettered look
    gap: 6,                                   // px between stacked lines of the same speaker
    maxPerSpeaker: 3,
    inner: { color: '#fff3d0', outline: '#1a1208' },
    creature: { color: '#bfefff', outline: '#06141e' },
    // Inner thoughts the whale has on its own (one at a time, with a cooldown so they stay rare).
    thoughts: {
      cooldown: 25,
      lowAir: ['I need air...', 'My lungs are burning. Up!', 'Breathe. I have to breathe.'],
      hungry: ['So hungry...', 'I need to eat something.', 'My stomach is empty.'],
    },
    // Friendly giants say hello when you come close (once per animal or pod, `range` x whale size from it).
    greet: {
      range: 520, cooldown: 8, replyChance: 0.6, replyDelay: 1.6,
      lines: {
        bluewhale: ['Hellooooo, little one...', 'Mmmmm... hello there.', 'Greetings, small cousin.'],
        humpback: ['Hello! Hear my song?', 'Oh, hello there!', 'Hoo-hooo! Hello!'],
        dolphin: ['Hi! Hi! Hi!', 'Hello, big guy!', 'Eee-eee! Hello!', 'Wanna race? ...no? Bye!'],
      },
      chorus: { dolphin: ['Hi!', 'Hey!', 'Eee!', 'Hello!'] }, // other pod members chime in
      replies: ['Hello, friend.', 'Hello to you too.', '...hello.', 'Good hunting.'],
    },
  },

  // A kill leaves blobs of blood (blobs = how many; each a few overlapping wobbling lobes) that spread at `spread`,
  // slow down (drag) and sink, swelling and fading over blobLife s. minRadius (x whale size): even a sardine
  // leaves visible blood. In the dark the blood is only seen as sonar echoes (green/yellow like the creature).
  gore: { blobs: [2, 4], blobLife: 6, spread: 28, drag: 1.4, sink: 7, minRadius: 18, echoLife: 0.7, chunkLife: 7 },

  // 3D creature models (models3d.js): ring = segments around each body cross-section; yawRate = how fast an animal
  // turns around (rad/s) - reversing passes through a head-on view; yawWander = how far it drifts toward a
  // three-quarter view so you see it from several angles. enabled false = the old flat polygons.
  // bend: how far the tail swings out when the body bends into a turn (model units at full turn); big animals also
  // turn slower (turnScale in models3d.js: yaw and heading change at sqrt(90 / length), at least 0.3).
  // Weight: big animals (length >= from) turn at most rate x (from / length)^exp rad/s - heading in the screen plane and
  // the 3D yaw (x yawMult) - and their swimming direction follows their heading (align per s), so they carve arcs
  // instead of flipping round. ~2 s for a manta to turn round, ~4 s for a giant squid, ~8 s for a blue whale.
  // Orcas and subs are exempt (agile); small animals (and the Humboldt squid's turn on a dime) are untouched.
  weight: { from: 100, rate: 2.2, exp: 0.7, align: 2.5, yawMult: 1.2 },
  models3d: { enabled: true, waveAmp: 8, ring: 10, yawRate: 2.6, yawWander: 0.45, bend: 14, lowPx: 40, lowRing: 6, minPx: 12 }, // LOD: under lowPx on screen use lowRing segments, under minPx flat (was 30/3 - tiny reef fish as full meshes were slow)

  // Eating zone: a capsule along the lower jaw, from `front` to `back` (whale-local units, body length ~190,
  // snout tip at x 90), `reach` x size around it. Prey whose body touches it can be bitten.
  mouth: { front: [96, 4], back: [20, 14], reach: 30 },

  // Whale body model (render only): tail beat speed and amplitude grow with swim speed; `bend` is how much
  // the body curves into turns.
  // A bigger whale beats its tail slower (beat x size^beatSizeExp) but each beat is a felt surge: thrust and top speed
  // pulse with the beat by pulse[0] (calf) .. pulse[1] (full size), with a deep thump from beatSoundAt size on.
  // Age shows on the body: the narrow lower jaw hangs open more (jawHang, radians), more and bigger teeth, more
  // scars (squid sucker rings and scratches) on the head (scars[0]..scars[1]).
  whaleLook: { beatIdle: 1.4, beatPerSpeed: 4.5, ampIdle: 0.25, ampPerSpeed: 1.0, tailSwing: 13, bend: 20,
               beatSizeExp: -0.7, pulse: [0.1, 0.4], beatSoundAt: 1.6, jawHang: [0.03, 0.16], teeth: [6, 16], scars: [2, 22],
               // skin: a WHITE whale. body = gradient stops [at, alive, dead] from the back (top) to the belly
               skin: { body: [[0, '#b9c3cc', '#5a5e63'], [0.45, '#dde3e8', '#6c7075'], [0.8, '#eef2f5', '#7a7e83'], [1, '#fafcfd', '#84888d']],
                 fin: '#c4cdd5', finDead: '#55595e', jaw: '#cfd7de', wrinkle: 'rgba(90,105,120,0.28)', scar: '120,132,145' } },

  // Testing only. noDeath: dying heals you and puts you back at the surface above where you died
  // (respawnInvuln s of invulnerability). Set noDeath to false for the real game.
  // tools: show the TESTING block in the pause menu (Unstuck + start from one of the stage presets).
  // stages: how far through the game each preset is (0 = new game, 1 = everything): size, diet, eaten counts,
  // upgrade levels, species scans and kraken scan all use this fraction. Stage 5 stops at the oarfish, so the
  // giant squid is still the next fight.
  debug: { noDeath: true, respawnInvuln: 3, tools: true, stages: [0, 0.25, 0.5, 0.75, 1], unstuckInvuln: 2 },

  // Sound menu (pause screen). Volumes 0..1, saved per browser under storageKey.
  audio: {
    storageKey: 'deepEcho.volume',
    defaults: { master: 0.8, sonar: 0.8, effects: 0.8, danger: 0.7 },
    channels: [
      { id: 'sonar', name: 'Sonar clicks & echoes' },
      { id: 'effects', name: 'Eating & breathing' },
      { id: 'danger', name: 'Damage & harpoons' },
    ],
  },
};

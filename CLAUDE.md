# Deep Echo — sperm whale echolocation game

## Vision (read this first)

You play a **sperm whale** that starts small and **eats its way up a 12-step food chain** (sardine → … → oarfish),
growing a little with every meal, until it is big enough to fight the **Giant Squid** - a boss, but NOT the end: the food chain continues after it. Each meal
moves you up the food chain (finish a few FAVORITE SNACKS to unlock the next). Upgrades come from scarce upgrade points
and from quests. Orca pods threaten you while you're small; once you
are about half of max size, **whaling ships** start hunting you at the surface. You must keep returning to the surface
to breathe.

As the whale grows, the **camera zooms out** and sonar reaches further, so late game feels like being a huge
creature that "sees" hundreds of meters around itself with sound.

The core mechanic is **echolocation**. In the deep ocean you can't see anything. You emit clicks; the sound travels
outward, and wherever it hits an object you see **only the faces (edges) the sound actually struck** — a flat 2D
silhouette fragment, never the full object and never its back side. The picture fades after a few seconds, so the
player has to keep clicking to build a mental image of the world.

Lighting is depth-based: bright and readable near the surface, fading to near-black in the deep. Down there, sonar
echoes are the only way to see.

**The core loop: be weak, grow strong, go deeper, be weak again.** The ocean has three depth zones - the Shallows,
the Deep and the Abyss. You arrive in each one unadapted and outclassed: slower, a
weaker bite, more damage taken, and that zone's predators hunt you. Surviving and eating there adapts you; at full
adaptation you RULE the zone and its predators fear you and flee (pure predators are never food). Then the next zone
down makes you weak again.

**After the boss - the abyss glimmer chain.** (The cosmic realm and the trench ascension were REMOVED at the user's
request - don't bring them back.) Beating the Giant Squid (a popup + message, the game goes on - no win screen) opens a second food chain of glowing creatures in the
bottomless abyss (3000-7200 m): Star Minnow -> Comet Eel -> Nebula Ray -> Moon Jelly -> Void Squid -> Starfin -> the
Star Serpent boss - beating the Star Serpent opens the Veil at the bottom (see "The Veil and the White"); the neon chain's giant squid is the win. Before that they already swim down there as glowing mysteries you can't eat yet. Only some of
them glow (`CONFIG.glimmerGlow`: `share` 35%, Star Minnows 15%, at `alpha` 0.75) so the abyss isn't cluttered.
(Leftovers: `game.cosmic` is always false; the remaining `cosmic` guards, `CONFIG.cosmic`, the `World` cosmic option
and `drawCosmos` are inert. Trench segments stay as rare extra-deep terrain.)

## Hard design rules

- **Never leak information the whale shouldn't have.** No minimap, no always-visible enemy markers in the dark, no
  full outlines from sonar. If you add a new "sense", it must have a cost or a limitation (cooldown, noise, range).
- **Sonar shows only the hit faces.** Rays stop at the first edge they hit; only that edge fragment is drawn.
  Faces hit head-on echo brighter than faces hit at a grazing angle.
- **Sonar knowledge → 3D hologram.** Every click that hits a creature is one scan of its species (`whale.scans`).
  From `model.minScans` on, a hologram model is drawn over the echo (`drawModels` in render.js): a vague dashed
  blob at first, then an outline + cross-section ribs, and at `model.scansForFull` (200) an exact shaded 3D body.
  Low familiarity means wrong size, angle and position (`maxSizeError` etc.). From `model.full3d` (0.6) the hologram
  is the creature's real 3D model (`drawCreature3D` with `holo`, a glowing wireframe mesh) frozen in the 3D pose it
  had when the sound hit (`pose` on the snapshot); echo-locked ones use the live pose. The model is a **snapshot** from when
  the sound hit (it fades like an echo) and never tracks the creature live — that would leak information. Echoes and holograms are
  still images of where the creature was when the sound hit (no gliding, no swim motion: `sonar.driftMax` 0); only
  an active Echo Lock follows a creature. When a newer echo of that creature arrives the older lines give way.
  Scan % per species is shown in the food chain panel. Once a species is fully learned its hit lines are no longer
  drawn — only the model (`skipEcho` in `Game.fireSonar`).
- **The Kraken is revealed piece by piece (different from fish).** `src/kraken.js`. One gigantic monster roams
  the abyss (never above `kraken.maxY`, 2000 m); it's not food, its arms grab and drag you - ALWAYS, even if you rule
  the Abyss. It is REALLY 3D (`krakenPose`/`kProj`): a slow yaw (`turnRate`) rotates it around its vertical axis, the
  arms fan out in depth too (`armFanZ`, `kArmZ`), and collision, sonar and the drawings all use that one projection
  (`Kraken.xf`). Its body is a shaded lofted mesh (`krakenRings`/`krakenMantleQuads`, back-face culled, lit) with a
  golden eye, the arms shaded tubes with suckers (`drawKrakenBody`); its hologram is the same mesh as a 3D wireframe
  (rings round the mantle, cross-section rings on the arm tubes). It only swims the way it faces. **Tentacle lash** (`updateStrike`): within `strikeRange` it rears its
  two long tentacles back (`windup`, the tips glow - `drawKrakenLash`), shoots them at you (`strikeSpeed`) turning
  toward you only at `strikeTurn` rad/s - so a sharp sideways dodge beats them - then pulls them back; a hit does
  `strikeDamage` and yanks you in. It only lashes at a whale that HANGS AROUND: within `strikeRange` for
  `lingerTime` s (7); the reach is short (`strikeReach`) and the windup long, so passing by is safe. Its body is split into scan cells (every mantle
  edge + every arm segment). Each sonar ray that hits a cell reveals it permanently (`whale.krakenKnown`, via the
  sonar `onRayHit` hook). Its hologram draws ONLY the revealed cells, in the pose it had at the click
  (`drawKrakenModel`). Complete at `kraken.completeAt` (80%: arm roots always hide behind other arms) for a
  one-time reward of upgrade points. Fish, by contrast, are learned per species by click count.
  **Weak spots** (`kraken.weakSpots`: eye, beak, siphon - local 3D points, on the side facing you, `kWeakPos`): once the
  scan is complete its hologram shows them as labelled pulsing crosshairs (`m.done`). Bite one (`Kraken.biteWeak`,
  within `weakReach`, every `biteCooldown` s) for your bite x `perfection.weakMult`, chaining 2x/3x/4x like weak-spot
  bites (`grab.weakChainTime`); you slip off unharmed and it gets furious (lash ready). At `hp` (2400) damage it dies
  for good (`krakenSlain`, `game.krakenSlain`): +`slayPoints` upgrade points, food, half your health. Tested at save 5:
  12 chained bites; the lash first came after 7 s of lingering.
- **Echo Lock is LEARNED, not bought** (no skill): each species unlocks it by being scanned `model.scansForLock`
  (400) times - learning Echo Lock takes as long as all the steps before it (knows nothing -> 200 scans: knows
  everything but Echo Lock -> 400: Echo Lock on that species; `Game.canLock`). The food chain panel shows scan %,
  then ◉ with the lock progress, then ◉L. Once learned: hit the same one with
  the BEAM twice within `sonar.lockWindow` and its model stops being a snapshot and follows the creature live
  (with path arrow and lock brackets) for `stats.lockTime` seconds (`Game.locks`, `lockModels` in `drawModels`).
  The lock TIME is 3 s base + 3 s per Echo Memory level.
  Without the upgrade or for unlearned species, models stay snapshots. Re-locking a creature that is still locked continues the running lock
  seamlessly (no gap showing an old snapshot). When a lock runs out, every echo and hologram of that creature
  from before the end is dropped, so no stale snapshot reappears - you see nothing until you click it again.
- **Creatures commit to their moves.** Steering decisions are held for `creatures.reactionTime` (~1 s), so nothing
  reacts instantly, and a sonar hit locks the current plan for that long (`Creature.lockPlan`). For fully scanned
  species (100%), the sonar also reveals that committed path as a dotted arrow from the nose
  (`Creature.predictPath`, `drawPath`). It is still a snapshot from the moment of the click.
- **Each click resolves only a few creatures** (`stats.sonarTargets`: 4, +2 per Echo Focus level; Echo Memory sits under Rapid Clicks and can
  never have more levels than it - upgrade `requires`, `Whale.upgradeCap`/`canBuy`): the nearest ones
  get echo lines, a hologram and a scan; the rest of the creatures the click hit show nothing (`Game.fireSonar`).
  Terrain, plants and the kraken are not limited. **Off-screen the sonar only picks up the prey you hunt** (green):
  any other creature outside the view gives nothing (`sonar.offscreenOnlyPrey`).
- **Clicking is loud.** Every click can be heard by orcas within the click's `loudness` radius. Sonar must stay a
  trade-off between information and exposure.
- **Swimming is slow, sprinting is fast**: normal swim speed is 65 at size 1 (half of what it was), sprint stays ~208
  (`sprintMultiplier` 3.2). All chase speeds (orcas, attackers, hunters, subs) were halved with it so they stay below
  your swim speed. Health regen is slow (`regenRate` 0.55), but by THIRDS of the bar (`whale.regenThirds`, `regenBoost`): x3 in the lowest third, x2 in the middle, x1 in the top. The HP bar shows the steps (`drawRegenSteps`, `CONFIG.regenHud`): notches at 1/3 and 2/3, and while you heal (`whale.regenOn`) small chevrons drift out of the fill's edge - >>> in the lowest third, >> in the middle, > in the top. The upgrade is called Recovery (id `healing`, +40% a level). Sonar cooldowns: beam 1.45 s, burst 3.5 s. The beam starts narrow (`coneDeg` 23 - Wide Beam widens it) and the burst (right click) is short (`range` 285); Sonar Reach scales both by the same factor.
  The early prey (sardine, mackerel, squid, octopus) swims and flees SLOWER than you (flee 50-58 vs your 65), so the
  first catches are easy; from the Humboldt squid on, prey outruns your swim and you hunt with sprints.
- **Slow and methodical pacing.** The user wants a deliberate game, not an arcade one. Keep speeds low, sonar
  cooldowns meaningful and the sonar wave visibly travelling. Don't raise speeds without asking.
- **Never get stuck on terrain.** Collision pushes bodies out of terrain (`World.resolveCircle`) and removes only
  the velocity going into the surface, so things slide along walls. Never "revert to previous position".
- **The world is endless horizontally.** There are no map edges and nothing may clamp x. Terrain is generated in
  seeded chunks around the whale (`World.ensureAround`). Rocks sit on the deepest floor point under
  them so no thin gaps form. Creatures, pods and ships are kept at a steady number near the whale by
  `Game.managePopulation`, spawn out of sight, and are removed past `despawnRadius` sideways OR past `despawnDepth`
  (~1200 m, `Game.despawnDepth`) above/below you; species whose depth band is out of that window don't spawn
  (`bandNearYou`) and spawns land inside it - so diving down frees the caps for the water around you.
- **The map is stitched from segments** (`CONFIG.segments`, `World.extend`/`segProfile`/`floorRaw`): beach
  (~80-100 m plateau, beach on the horizon, swimmers), shelf (~150-250 m), open sea (~600-1500 m, ridges), deep
  sea (~2200-2600 m, pillars, kraken) and **open ocean** (`pelagic`: the ABYSS HAS NO REACHABLE BOTTOM - the seabed is
  ~9000-9500 m down, far below even a maxed whale's dive limit (~7100 m), flat, no ridges or pillars; the late game
  is mostly open ocean - ~75-89% from mid-game on). The map doesn't have to make geographic sense. Each new segment is rolled
  with weights that slide with `Game.progress()` (average of size and upgrade-level progress): a new whale finds
  mostly shelf/open sea and a developed whale is in deep sea most of the time (weights use progress^`progressCurve`,
  so the deep mix arrives early); beaches are rare. **There is no memory of old places:** segments are decided a
  short `lookahead` ahead at your current progress, and once they are far behind you (`forgetMargin`) they are
  forgotten - coming back rolls new ones. Code that probes far away (e.g. the kraken spawn) must use
  `World.isGenerated` so it doesn't decide segments early. Between segments the seabed slopes inside the deeper one (flat tops stay flat).
  The start (x = 0) is always a small shelf with open sea right next to it on both sides.
- **The Veil and the White** (`src/neon.js`, `CONFIG.neon`, `updateVeil`/`enterNeon`/`leaveNeon`/`drawVeil`/`drawNeonBack`/
  `drawWhiteout`/`drawNeonHalos`; World `opts.neon`). A glowing barrier lies across the open ocean at `barrierY` (4800 m - in
  practice under the bottomless open ocean; elsewhere it is inside the rock). All ocean life stays above it (depth bands
  capped `keepAbove` over it at load, and held there every frame). It is drawn after the darkness so you see it from far
  above: a glitching magenta/cyan/white membrane with light threads rising off it and a WHITE field below. SEALED it throws
  you back (`bounce`, a hexagon ripple, a hint) until you beat the Star Serpent (`unlockBy` - that no longer ends the game:
  `veilUnlocked`). OPEN you swim through into **the White**: its own World (flat white floor at `floorY`, no decor), a white
  sea with a faint cyber grid, blinking neon data motes and glitch bars, and a WHITE-OUT fog instead of darkness (clear
  within `fogFrom` x `sight` x size, milky beyond; sonar still finds things in it - echoes and holograms are drawn with
  `multiply` there, `echoBlend`). It holds the WHOLE FOOD CHAIN AGAIN (sardine .. giant squid) as neon clones ('neo_<id>',
  names like Glitch Sardine / Volt Mackerel, colours from `palette`, a neon halo each), sized for a full-grown whale
  (`lengthMult` 3.2 = the calf-to-adult body growth, so fights feel like the first time; speeds x `speedMult`, energy x
  `energyMult`, attacks x `damageMult`, boss hp x `hpMult`). You start over at the bottom of that chain (Whale.inRealm: the
  diet, top species, tier gaps, quests and the food chain panel are per realm). No air, no pressure, Evolve works anywhere,
  its zone is "the White" (`zones.cosmic` - the old key). Beating the neon Giant Squid is the win. Rise back up through the
  Veil wherever open ocean lies above it ("Solid rock lies above the Veil here" otherwise). The old `game.cosmic` guards now
  mean "beyond the Veil" (`Game.cosmic` is a getter for `game.neon`). Testing: pause menu "Go to the Veil (open)" (`veilTest`).
- **Mythical creatures** (`CONFIG.fauna` entries with `mythic: true`: sea serpent, leviathan, ghost jelly, lantern
  dragon, bone eel; shapes in fauna.js) are rare: only below ~2400 m, at most `CONFIG.mythicMax` (1) near you at once,
  low `spawnChance` per check. Not food, they
  ignore you; seen by their glow and on sonar. They always stay mysterious: their sonar image never gets past
  `model.mythicMaxF` (vague, at least `mythicMinError` wrong), never shows a path and never drops its echo lines
  (`Game.isMythic`). Only the REALLY BIG ones (species length >= `mythicNoLockLength` 800: Sea Serpent, Leviathan) and
  submarines can never be echo-locked (`Game.lockProof`); Ghost Jelly, Lantern Dragon and Bone Eel can, once learned.
- **Submarines** (`src/subs.js`, `CONFIG.subs`, `Game.manageSubs`; a mid-line `//` once switched off their spawnChance/speed
  settings so none spawned - fixed): rare human submarines patrol below 1000 m
  (one at a time, `spawnChance`). While you are WANTED there are `perStar` per star (max `maxSubs`): they hunt you,
  hold a standoff and fire homing torpedoes that turn slowly (dodge with a sharp turn) and run out; speed and reach
  scale with your size, `huntSpeed` stays below your swim speed. On sonar a submarine NEVER resolves: its hologram
  is always a level-1 echo (`subs.echoLevel`, the vague dashed blob), no lock, no path (`Game.isVeiled`, shared
  with the mythical creatures). Drawn as a 3D hull (`MODELS3D.sub`). **Torpedoes are loud**: bigger (`torpedoScale`),
  always visible over the darkness with a hot outline, glow and churning bubble trail (`drawTorpedoNoise`), and an
  edge arrow "TORPEDO" points to any you can hear off-screen (`subs.hearRange`).
- **Balloon outposts** (`src/outpost.js`, `CONFIG.outpost`, `Balloon`/`Diver` classes, `manageOutposts`/`updateOutposts`/
  `drawOutposts`/`drawOutpostEnergy`/`outpostSolids`): rare hot-air-balloon shaped outposts whose envelope looks like the
  old COSMIC REALM - a window into deep space (violet dark, nebulae, stars, a spiral galaxy, a ringed planet) wrapped in
  machinery: big pipes from crown to mouth and round it, flanges and valve wheels where they cross, thin cables routed
  in right angles, junction boxes, pressure tanks and blinking lamps (`CONFIG.outpost.look`; painted ONCE per variant
  into a cached sprite - `balloonSprite`/`balloonTech` - and drawn again after the darkness at `look.glow` with live
  twinkles and lamps, `drawBalloonLights`, so it shows in the deep); conduits instead of ropes down to a wicker basket
  with a generator box (`drawBalloonRig`), and it is ALWAYS anchored at the bottom - ON THE VEIL (the barrier to the cosmic realm),
  and that is where its POWER comes from: the humans HARVEST the barrier. The anchor is a harvester rig standing on the
  membrane (`look.rig`, `drawVeilHarvester`, drawn after the darkness AND after the Veil so it stands dark against it):
  drills piercing the barrier with glowing punctures and magenta/cyan arcs, light threads pulled out of the membrane,
  feeder pipes lying along it each side with glowing taps, a platform and charging collector coils, and the Veil's
  glitch bleeding into it. The anchor line is a tech cable (`look.tether`, `drawBalloonTether`, culled to the view) with
  blinking red lamps and pulses in the Veil's colours rising up into the balloon (all dims once it is drained).
  So outposts only spawn over open ocean where the Veil lies above the seabed (`rig.clear` checked each side;
  `floorMin`/`line` are unused now), anchored to the seabed by a long line (`line`, over floors `floorMin`-`floorMax`,
  at least `minY` deep - below 1000 m, where submarines go), tugging gently at it. Rare: `chance` per `checkEvery` s,
  not before `firstAfter` s, `cooldown` s after the last one, one at a time, never near the start. Around each float
  `divers` small DIVERS in very heavy suits (brass helmet with a porthole, lead boots) on air hoses to the basket. They
  notice you within `sense` + `sensePerSize` x size, back away from your jaws (`keepAway`), and fire harpoons from
  spearguns (`fireRange` x sqrt(size), `harpoonSpeed`/`harpoonDamage`/`harpoonCooldown`, a line back to the diver -
  `Harpoon.damage`/`reason`/`from`). Divers are EDIBLE (blue on sonar like swimmers; `diverEnergy`/`diverMass`, no
  wanted star). Fight them for `callSubAfter` (15) s and a SUBMARINE comes to help them (`callOutpostSub`; `sub.helper`
  hunts you for `subHelpTime` s, wanted or not, and doesn't count toward the patrol subs). The balloon has a WEAK POINT
  (its mouth, `harvest.weakAt`, a pulsing ring - `balloonWeakPoint`): bite and hold it for `harvest.time` (6) s - it
  never hurts you, though the divers keep shooting - to drink its energy: food, `harvest.heal` and `harvest.mystery`
  MYSTERY POINT(s) (`whale.mystery`, shown bottom right as ◆), spent on the Sentient mystery upgrades. The
  envelope holds COSMIC ENERGY - glowing rings rising from the mouth to the crown (`energy`: period, colours, sparkles,
  a soft halo), drawn after the darkness so you see it in the deep; it drains while you harvest and is gone after.
  Both the balloon and the divers can be ECHO-LOCKED, learned quickly (`scans`: full image 30, lock 60 -
  `Game.scanNeed`). The anchor line is a terrain solid (echoes cyan).
- **Warships** (`src/warships.js`, `CONFIG.warship`, `Warship`/`DepthMine`, `updateWarships`/`drawWarships`/`drawWarLights`/
  `warshipSolids`; `raiseWarAlert` in outpost.js): once you ATTACK your first balloon outpost (eat a diver or bite its
  weak point) `game.warAlert` is set for good and `count` (2) grey warships hunt you - bigger than the whalers, with gun
  turrets. They sail to where they think you are and, when roughly above you, drop DEPTH MINES that sink, blink red and
  explode when you come close (or at the bottom / after `mineLife`): blast damage and a push, a bright flash after the
  darkness. At the surface their CANNONS shell you (ballistic shells, `cannonDamage` 45 vs a whaler harpoon's 28; edge
  arrow "SHELL"). Tested: ~15 mines in 80 s; about 20 shells a minute between two ships at the surface.
- **Zones** (`CONFIG.zones`, `Game.zoneAt`/`updateZone`/`gainAdapt`/`soakZone`, `whale.adapt`, `whale.apex`): the
  Shallows (0-600 m), the Deep (600-2000 m) and the Abyss (2000 m+). In a zone you
  don't rule, stats are cut by `penalty` x (1 - adaptation) (speed, accel, bite down; damage taken, air use up -
  applied in `recomputeStats` via `zonePenalty`). Adaptation grows by surviving there (full after `soak` s) and by
  meals there (1/`meals` each; fights x`fightMult`, killing a zone predator x`predatorMult`). At 1 you rule it:
  +`apexPoints`, and its predators fear you - Frilled Hunters
  (Deep) and Abyssal Sharks (Abyss) flee - but ORCAS never stop hunting you (`Whale.rules`), the Kraken still fights you. **Pure predators
  (hunters, orcas) are NEVER food** (`Whale.canEat` excludes them): you can fight and kill a hunter, never eat it. The HUD
  shows a ZONE bar (green while adapting, gold when ruled) with the zone name. Saves preset adaptation per stage.
  `tools/flow-bot.js` last run (slow swim, no power bites): squid 1.8 min, toothfish 14 min, swordfish 27 min.
- **The Goblin Shark echolocates you** (hunter with `tracker: true`, `CONFIG.tracker`, `trackerHeard`/`trackerKnow`/
  `trackerGuess`/`trackerPing`/`trackerUpdate`/`updateEnemyPings`/`drawEnemyPings` in life.js, hooked in `Game.fireSonar`
  before the target limit). Unaware it roams. A ping of YOURS that hits it makes it AWARE (a "!") and tells it where you
  are. From then on it pings YOU: every `pingEvery` (2.5) s (the first one `pingBackDelay` after your ping) it fires a
  NARROW beam like your left click (`coneDeg` 14, orange `pingColor`, a travelling arc with faint cone edges, drawn after
  the darkness, `Sfx.enemyPing`) at where it PREDICTS you are: your last known position moved on by your last known
  velocity, including the beam's travel time (`predictMax`). If the beam reaches you, you are LOCATED: your outline
  lights up in the ping colour (`whale.pingLitT`, `litTime`) and its memory refreshes. Located (within `fresh` s) it
  chases at `speedLocated` (1.15) x your speed - it gains on you, even when you sprint. When its pings miss it ALWAYS heads for the spot it is
  trying to scan (its guess) at `speedSearch` x your swim, slowing as it gets there; `memory` (8) s after it last located you it gives up ("?").
  **The lunge**: if `lungeAfter` (3) of its pings hit you IN A ROW (a miss resets the streak, `o.hitStreak`) while you are
  within `lungeRange` (6) x your body, it LAUNCHES at you ("LUNGE!"): `lungeSpeed` (1.25) x your sprint speed, homing
  only `lungeTurn` rad/s, for `lungeTime` s (longer if it needs it to reach you); it always launches from at least `lungeMinRange` (2)
  body lengths away - if it is closer when its streak is ready it first peels off to `lungeBackOff` (2.6) for a run-up
  (tested: launches at 2.6-3.8 body lengths); a hit does `lungeDamage` (32) and knocks you back; then `lungeCooldown` s.
  Tested 30 s: swimming straight 4 lunges (2 hit), zigzagging 2 (1 hit).
  **How to lose it: stop pinging it and break your line** - turn, zigzag, stop or dive so its predicted ping misses
  (tested: swimming straight gets caught, a 2 s zigzag loses it in ~11 s). It is ALWAYS hostile - ruling the Abyss
  doesn't scare it - bites when it touches you, and while aware it follows you up to `chaseUpTo` (2000 m). It always
  shows the ANGRY eye: with Echo Hunter on every hologram, and without it on an echo-locked one (any echo-locked hostile
  prey shows the angry eye). Look (shape `goblinShark` in `SHAPES` + `MODELS3D`): a long flat blade of a snout, the pink
  jaw thrust out below it full of pale teeth, small dorsals set far back, a long upper tail lobe. It doesn't glow and is
  exempt from the big-animal home depth band; its wake parts the algae haze (`algaeWake` 1.6).
- **Hunters** (`CONFIG.hunters`): zone predators that are not food-chain species (`hunter: true`, `zone`): Frilled
  Hunter in the Deep, Abyssal Shark in the Abyss. They live where you are while you're in their zone, chase you below
  your swim speed and give up after `chaseTime`. You can fight back (a struggle `fightGap` tiers up, extra `hp`) and
  kill one (`Game.finishPrey`: adaptation, no meal); once you rule their zone they flee from you. Never edible.
- **Few reachable bottoms** (the user hit the floor too often): the bottomless open ocean (`pelagic`) is in the mix FROM
  THE START (weight 0.40 for a new whale), open/deep sea and shelves are rarer, and ridges are lower (`ridgeHeight` 1300,
  was 2600). Share of the map where the seabed is above your dive limit: ~16-24% at saves 1-4 (was 30-47%).
- **Little shallow water**: shelves and beaches are rare segment rolls (~11% of the map is shallower than ~280 m for a
  new whale, ~3% later) - open and deep sea are the rule.
- **Open water.** The ocean is mostly deep (`abyssDepth` 6500, ~70% deeper than 2000 m) with few rocks and rare,
  tall pillars. Keep it open; don't add clutter without asking.
- **Growth drives everything — bigger means slower, heavier and more zoomed out.** `whale.size` goes from 1 to
  `growth.maxSize`. Top speed, acceleration and turning go DOWN with size (negative `speedExp`/`accelExp`/`turnExp`),
  while the body, lungs, sonar range and the camera view (zoom = `1 / size`) go up, so the ocean feels vaster and the
  whale feels huge and deliberate. Never make growth increase speed. Prey notices a big whale from further away
  (`growth.preyNoticePerSize`), so small fast fish escape big whales easily — you outgrow them.
- **First catch bonus.** The first time you eat a species you get `growth.firstCatchBonus` (5x) its score.
- **The diet grows by eating your FAVORITE SNACK, not by buying** (`CONFIG.snack`, `Whale.snack`/`snackState`/
  `rollSnack`/`snackEat`/`snackSpecies`/`checkDiet`). Sardines and mackerel are edible at first (`diet.start`); the
  very first quest asks for the first squid. The game shows ONE favorite snack (bottom left): a species and a small
  count (`count` 2-4; `higherCount` 1-2 for a fight). Eat that many and a new snack is rolled at once. The snack is
  usually your tier (the top of your diet - the centre of the band), sometimes lower (easy) or one tier HIGHER (a hard
  fight): `offsets`/`weights`. A finished snack adds steps (`worth`: higher = 2); every `unlockNeed()` steps
  (`perTier` 1, 2, 2, 2, 2, then `perTierAfter` 3) the next species joins your diet. The first snack is sardines. A
  snack untouched for `patience` (180) s is replaced. It is per realm (ocean / neon). Its echoes are the GREEN ones.
  The HUD shows "FAVORITE SNACK <species> · got/need" and "TIER n/12 · ●○ TO <next>". The meal director brings your
  snack first `spawnChance` (40%) of the time and the top supply always brings it. Eating anything else still feeds
  you. The player can NOT buy diet. Use `whale.canEat(sp)`, `topSpecies()` (your tier), `nextSpecies()`,
  `snackSpecies()`. flow-bot (hunts the snack): squid 0.2 min, Humboldt 1.5, tuna 6.3, swordfish 13 min.
- **Breach tutorial**: your very first upgrade point comes with `points.firstBonus` (1) extra and a message: surface, press
  U, buy Breach Strike rank 2 (forced - the tree's root), then leap. While you are in the air from a breach the EVOLVE [U] button shows
  (even when you can't afford anything) and PRESSES ITSELF - it sinks and glows gold on a beat - to teach the shortcut.
- **Upgrade points are scarce.** Evolve (U): every bought rank costs 1 more than the last (`upgradeCost`: base 1 + perRank 1
  x ranks already bought - rank 1 costs 1, rank 2 costs 2; `Whale.costOf`, shown on each choice card). Points only come from diet steps
  (`points.perDietStep`, +`squidBonus` when the new prey is any squid), the FIRST catch of every species
  (`points.perNewSpecies`: 1 point per new species - it was 2, which flooded the mid-game), quest rewards and the kraken.
- **Quests supplement upgrades** (`src/quests.js`, `CONFIG.quests`). Always some active: 3 early, at least 5 in the
  midgame. Types: eat N of a species, eat N of tier T or higher, fully scan a species, dive to X m, swim X km,
  win a struggle, breach. Rewards are free stat levels (`whale.bonusLevels`, the quest-only levels of a skill) or
  an upgrade point. Shown in the top-right panel. **Quests are easy to finish** so points flow: small counts
  (`eatBase`, `tierNeed`), scan quests ask for `learnScans` (80) scans, short swims (`travelKm`), a 45% chance
  the reward is a point (`pointChance`), new quests after `newQuestDelay` s.
- **Surfacing is risky.** Near the surface the whale moves at `surfaceSpeedMult` (30%) of its speed (except when you
  swim DOWN - diving is never held back), and whalers can
  lob harpoons over the water from long range at a surfaced whale (`ship.lobRange`).
- **Orcas sprint** briefly (`orca.sprintMult`) when far from their ring slot, to get into a better position.
- **Whalers always come for your blow**: a ship sails to your last known surfacing point (`whaleIntel`) from the
  start, not only once the heat rises, and new ships spawn within ~2-3 km. The manta's sonar outline includes its
  spread wings (its 3D model is tilted toward you).
- **Whalers have minds of their own** (`ship.rethink`/`guessError`/`speedVar`/`hunchChance`): each ship re-plans
  only every few seconds, with its own guess error, its own speed and sometimes a wrong hunch, so they spread out
  and don't trail you perfectly.
- **Whalers have a dead space** (`ship.deadZone`): close-range harpoons reach `harpoonRange` (x size), lobs only fly
  at a whale further than deadZone x that, so in between neither weapon hits you. Lobs reach a band beyond it.
  Lobbed harpoons are big (`lobScale`) and leave a glowing streak drawn over the darkness (`drawLobs`), and a
  "HARPOON" edge arrow points to any in flight off-screen.
- **Whalers fire out of step**: every ship's harpoon cooldown is jittered (`ship.cooldownJitter`) and starts random.
- **Whalers escalate and track you.** From `humansAtSize` a heat value rises 0 -> 1 over `ship.heatRampTime`:
  more ships, faster, longer and more frequent harpoons. Ships sail to where they *predict* you will surface,
  from intel gathered when you spout, are spotted near the surface, or are heard clicking (`Game.reportWhale`,
  `Ship.update`). The hint is: don't surface where they expect you.
- **Orcas are always a threat.** They hunt you at any size and even when you rule the Shallows: every pod within
  `orca.huntRange` (x size) comes for you, seen or not (they echolocate too), down to their natural dive limit
  (`orca.depthMax` 1925 units, ~770 m; pods spawn anywhere in that band). From afar they close in fast
  (`approachSpeed`); within `approachDist` x size they hunt at `huntSpeed` (below your swim speed). Only the close
  chase counts toward `maxChase`; then they rest `giveUpCooldown` s and come again. Dive below ~770 m to shake them.
  They grow **bolder over the game** (`Game.orcaAggression`, `orca.aggression`: game progress + play time): longer
  chases, shorter rests, more frequent sprints - and once YOU have Sprint Muscles levels they sprint after you while
  you sprint, faster per level (`sprintPerLevel`).
- **Orcas surround.** Pods hunt whales of any size by taking slots on a ring around you; once the ring is closed
  (everyone near and spread around you) they rush in (`Pod.updateTactics`). Keep moving and they can't close it.
- **Seafloor cables** (`CONFIG.cables`, built per chunk in `World.buildChunk`) shock you on contact, throw you off,
  and can kill. They echo purple on sonar.
- **Stealth.** Prey that could notice you rolls `Whale.detectChance()`: always in light; in the dark Quiet Clicks
  can make you go unnoticed. Sprinting always gets you noticed. Quiet Clicks also shrink the distance at which prey
  notices you at all (`stealth.quietNotice`: ~0.6x at level 3), so you can creep closer.
- **Swordfish are an ambush catch - only an ambush**: their flee speed follows YOUR speed every frame
  (`fleeVsYou` 1.12 x the faster of your swim speed and your CURRENT speed - sprint, momentum, everything; `Game.update`),
  they never tire (`noTire`), and while fleeing their swerves stay within `swordFlee.swerveMax` of straight away from you
  (velocity eased to the flee speed at `swordFlee.accel`), so they always keep their lead - no chase ever catches one.
  Get your jaw on one while it cruises slowly (`speed` 28) before it notices you. Skittish (it calms down after a few
  s, so you can stalk it again), `agile` (no weight cap on turning), zigzags while cruising (move `sword`).
- **Tuna are skittish sprinters** (species `skittish`): they flee far faster than you can sprint (`fleeSpeed` 280),
  so only an ambush catches one - but they only run `skittish.run` s, then calm down and ignore you for
  `skittish.calm` s, so you stalk them again instead of chasing forever. (An intended exception to "prey flee speeds
  stay below your sprint".)
- **The small fish are plentiful**: the first four tiers spawn more (sardine and mackerel 5 schools, squid 10, octopus
  14) so there's always something easy to eat.
- **Lively fish.** Solitary fish cruise, forage (stop-and-go pecking) and rest; schools cruise, mill and rest
  (`CONFIG.fishLife`).
- **The deep is alive all the way down** (to ~7200 m, below any dive limit): rattails, gulper eels, atolla jellies,
  dumbo octopuses, sixgill sharks, the deep prey tiers (sleeper shark, oarfish, giant squid), the Abyssal Shark and
  the mythical creatures reach 7200 m+, and the bottomless abyss has its own life: black dragonfish, barreleyes,
  giant siphonophores, ghost sharks and the Goblin Shark (an Abyss hunter, 3600 m+; `count` 1 - half as many as before). **The deep crowd**
  (`CONFIG.deepCrowd`, `Game.depthNearYou`): below 2500 m, 75% of spawns land within 500 m of YOUR depth, so the
  water around you is alive instead of spread over kilometres.
- **Bigger animals bite** (`CONFIG.aggression`): any prey with an attack that is longer than you (`biggerRatio`)
  attacks you even if it is in your diet - everything with an ANGRY eye really comes for you. Humboldt squid and
  swordfish have attacks too. Attackers notice you from `attack.range` x `rangeMult` (2.2), chase at least
  `chaseVsSwim` (0.85) x YOUR swim speed (so swimming straight away still escapes them, but a whale that hunts, turns or
  dawdles gets caught) and keep at it `chaseTime` x `chaseTimeMult` (2.5) s - at least `minChase` (14) s - before resting.
  Once one goes for you it PURSUES (`Prey.pursuing`): it keeps following you out to `followMult` (3) x the range it
  noticed you at, so swimming away doesn't shake it at once (tested: 14-25 s of pursuit behind a whale at full swim).
  While pursuing, a big animal LEAVES its home depth band and follows you up and down (`keepDepth`: only its hard
  depthMin/depthMax still hold; it settles where the chase ended) - a giant squid climbs ~450 units after you. The big
  squids' bursts use their chase speed while attacking.
- **Scan bonuses** (`sonar.model.eatScans`/`soloMult`): eating or killing a creature counts as 5 scans of its species,
  and species that live alone (no `group`, e.g. squid, octopus, hunters, the big tiers) learn 2x per scan.
- **Learning is not linear** (`Game.learnRate`/`chainOf`, `model.learnTier`): each scan (and `eatScans`) counts
  2x for the first tier of a food chain and 0.5x for the last (geometric in between; ocean chain, glimmer chain and neon
  chain each on their own; non-chain creatures 1x), x **Quick Learner** (upgrade `learner` under Echo Focus, +12.5% a
  level, stat `scanMult`). Scan counts can be fractional.
- **Learning a species: fast picture, slow mastery.** The hologram's accuracy is learned over `model.scansForModel`
  (60 clicks: 3D image from 60% of that); from `scansForPath` (60) the snapshot also shows the direction arrow - an
  accurate but OUTDATED image. Full mastery (no echo lines, Echo Lock, off-screen indicator, "learn" quests) still
  takes `scansForFull` (200).
- **Depth is a hard limit** (`Creature.keepDepth`, `CONFIG.depthKeep`): no prey or ambient animal is ever above its
  `depthMin` (or below `depthMax`) - not even fleeing, pushed or flung - and big animals (length >= `bigLength`) stay
  within a band (12% of their spawn depth, 120-280 m) of the depth they spawned at - except while they pursue you. Breathing whales and basking
  sunfish are exempt (they come up on purpose).
- **Deeper = more and bigger prey.** Species depth bands step down with tier (gameplay over realism) and deep tiers
  have higher counts. The deep tiers reach down into the open ocean (the giant squid to ~3500 m), so there is always
  prey below 2000 m. Keep this progression when adding species.
- **Don't let the player starve.** Energy per meal grows with tier; the meal director spawns something within
  `graceTime` (10 s, 4 s when hungry), favouring the top tiers of the diet. A swimming bot survived 8 minutes with
  meals ~2 s apart (longest gap 41 s) - re-run that kind of check after touching energy/spawn numbers.
- **Growth** (`growth.massForMax` 6000): with the top-species supply a hunting bot reaches ~size 1.5 at 10 min, ~2.2 at 15-20 min
  and ~2.9 by the oarfish (~30 min).
- **Coasts, swimmers and the WANTED level** (`src/fauna.js`, `CONFIG.swimmers/wanted`). Coasts are the beach
  segments (`World.coastNear`/`beachesIn`): shallow plateaus (~80-100 m) with a beach on the horizon. Human swimmers there
  are edible, but each one adds a GTA-style wanted star (max 5): +2 ships per star, higher whaler heat, and from
  3 stars they track you even underwater. A star always drops every `decayTime` s (eating another swimmer resets
  the timer; a bar under the stars shows it); swimmers stay out of the water while you are wanted. Beaches are
  short (`segments.types.beach.width`).
- **Ambient life (not food)** (`CONFIG.fauna`, `Fauna` class): blue whales and humpbacks (rare giants that dive to
  ~600 / 400 m and come up to blow - `breathes`, `Fauna.breathe`: when their air runs out they swim up, blow a few
  times along the surface, then make a long steep dive deep down (`diveY`) before cruising again), the ocean sunfish (big and flat, floats about and
  now and then basks on its side near the surface - `basks`, `Fauna.bask`), dolphin
  pods, turtles, coastal seals, and glowing deep-sea life (anglerfish lures, firefly/vampire squid, comb jellies,
  lanternfish schools), plus seabed crabs. Glow is drawn AFTER the darkness (`drawGlows`), so glowing animals are
  visible in the deep without sonar - they emit their own light. Keep glow sizes readable at every zoom.
- **Seabed life** (`buildDecor`/`drawDecor`): per chunk, kelp/reefs/anemones in the shallows, sponges/sea fans/
  cold-water coral mid-depth, glowing sea pens/tube worms/glass sponges/rare whale falls in the deep. Nothing
  (rocks, pillars, plants) may reach the surface - shallow coasts clamp heights.
- **The food chain keeps flowing** (`Game.updateTopSupply`, `mealDirector.topGrace`): if none of your TOP species
  (the one that unlocks the next step) has been near for `topGrace` s, some are brought in inside sonar reach.
  Seabed-dwellers spawn mid-water in their depth band when no shallow seabed is around. Meals brought to you (meal
  director, top supply) spawn above your dive limit, and only reachable prey counts as "near" (`Game.reachable`).
  Check the flow with `node tools/flow-bot.js 30` (a hunting bot; runs vary - last runs: manta ray to sleeper shark
  at 30 min, steps 1-6 min).
- **The whale starts small and its body grows a lot** (`growth.bodyStart` 0.6 -> `bodyEnd` 1.9, `Whale.bodyScale()`):
  drawing, collision and the mouth go from a small calf to 3.2x that size, so you feel the growth, while the fish stay
  big next to you; stats, sonar and everything else still use `size`. The camera starts close (`growth.zoomStart`)
  and eases out to `zoomEnd`/maxSize (1.3: a bit closer than 1/maxSize at full size).
- **There is always something to hunt.** `Game.updateMealDirector`: if no edible prey worth >= `minWorth` has
  been within `huntRange` x size for `graceTime` (20 s), a random unlocked species (not necessarily the best) is
  spawned out of sight but inside sonar beam reach. Sparse is fine; empty is not.
- **Struggle-eating - any tier.** Anything above your diet can be attacked (`whale.struggleFor(sp)`): it adds
  round(baseBites + bitesPerTier x gap) bites, each costing damageBase x damageGrowth^(gap-1) of max health (steep:
  small gaps are cheap, only really big fish hurt). 1 up ~4%, 2 up ~12%, 3 up ~32%, 4 up ~80%, 5+ up is fatal
  without health/skin/jaws upgrades. Quests only ask for fights up to 2 tiers up.
- **Grabbing - eating is a fight, and SIZE decides** (`src/life.js`: `grabNeed`/`startGrab`/`updateGrab`/`biteGrabbed`/
  `breakFree`/`bootOff`/`powerBite`, `CONFIG.grab`). ratio = prey length / your body length:
  - ratio <= `instantRatio` (you are 3x its size): eaten instantly (a higher tier still costs its struggle damage once).
  - ~0.5: a short grab, it barely struggles. ~1 (your size): a real struggle - and `openings`: each bite has a
    `stats.biteDown` chance (15%, +12% per Crushing Jaws level) that your teeth find a hold and the prey sags for
    `openingTime` s: a gold ring shrinks around it to nothing, with a dashed sweet spot (`sweetSpot`). Space / click
    while the ring is inside the sweet spot is a PERFECT power bite (`powerBite` x bite, resets its escape); earlier
    is a weak one (`earlyMult`); once the ring is gone the chance has passed. Pressing outside an opening is a miss (+`missPenalty` escape). While you hold prey, Space /
    click is the power bite, not sonar. **Crushing Bite chains** (`chainMult`/`resetChain`, `grab.chainMax`): perfect
    power bites IN A ROW multiply EVERY bite on the prey in your jaws - 2 in a row = 2x, 3 = 3x, 4 = 4x (the cap). A
    miss, an early bite, an opening that runs out or the prey breaking free resets it. Openings come for any prey of
    strength >= `openingMinStrength` (0.3), but never when `skipOpeningBites` (3) bites would finish it anyway - you only
    see one when it makes a difference. Fights are long (`grab.hpMult` 2.2 x the hp - balanced assuming every opening
    is hit perfectly). Fight bot (`t61`-style sim, size 2, prey your length): ~21 s without power bites, ~11 s with
    perfect chains, ~4.5 s with perfect chains and Crushing Bite maxed.
  - ratio >= `bootRatio` (clearly bigger; not the final boss): only its WEAK SPOT can be hurt - a bite there wounds it
    and you slip off unharmed; anywhere else it throws you off (`throwOff`), costing `bootPerRatio` x (ratio - 0.8) of
    max health, and it takes no damage (see Echo Hunter). Biting a MYTHICAL creature costs
    `mythicBoot` (85%) of your max health (`checkMythicBite`) - it almost kills you.
  Grabbed prey is held crosswise in your jaw while you bite it every `biteInterval` (Shift = shake it: faster bites,
  costs energy). Size bites = max(2, ceil(`bitesPerBody` x ratio^2)); strength = `ratioStrength` x ratio^1.5 + tier
  gap x `strengthPerTier`. Held prey thrashes - yanks you around, slows you, shakes the view - and its escape meter (the GRIP
  bar under the fight bar) fills by strength (ratio + tier gap); each bite knocks it back. When it breaks free it
  bursts away wounded (hp stays down, `regrabTime` before you can seize it again) and strong animals lash out at you.
  Prey with an attack keeps biting you while held. Each bite tears blood loose and lights the prey up (local echo).
  Only one animal in your jaws at a time.
  **Prey too big to swallow puts up a real fight**: bites = max(`minBites`, ceil(`bitesPerBody` x ratio^`bitesExp`))
  (a prey half your length takes ~3 s), and every bite you land also costs you `biteHurt` x ratio of max health (from
  ratio `biteHurtFrom`) - the Crushing Bite power bites are the way to shorten it. (A slow-motion "follow the thrash
  arrow" mechanic was tried and removed at the user's request - don't bring it back.) Feedback scales with the prey's strength (`biteLoudness`): easy prey
  (below `grab.easyStrength`) is a soft gulp with no screen shake; fights shake the view gently (`grab.shake`). The
  bumps come at half the old rate: thrash jerks `jerkEvery` (2) x slower, the bite thump + shake on every
  `feedbackEvery` (2nd) bite. A perfect power bite (Crushing Bite) plays a jaw animation (`grab.crunch`,
  `whale.crunchT`, `drawWhaleModel`): the lower jaw gapes wide, then slams shut a little past closed.
- **Skill tree + three choices.** BREACH STRIKE is the ROOT of the whole tree (`CONFIG.upgradeRoot`, drawn as a bar
  above the grid): the 7 main skills are nested under it (`requires: 'breach'`), so none of them can have more levels
  than Breach Strike. A new whale STARTS with 1 level of it (`rootStart`, a bought level - it can breach at once) and
  until it has `rootForceTo` (2) levels it is the ONLY Evolve choice: the first point (+ the bonus) buys rank 2 (cost 2). The 7 MAIN skills have skills nested under them (`requires`): Lungs
  (Efficient Lungs, Deep Breath, Pressure Tolerance), Agility (Fluke Power, Sprint Muscles, Sprint Efficiency, Momentum), Blubber (Recovery, Thick Skin, Surface Agility), Big
  Stomach (Slow Metabolism), Jaws (Crushing Bite), Rapid Clicks (Sonar Reach, Wide Beam, Quiet Clicks, Echo Memory), Echo Focus
  (Echo Intention, Quick Learner, Echo Hunter), plus the Sentient
  category (mystery upgrades, paid in ◆: Second Chance). A nested skill can never have more
  levels than its main skill (`Whale.upgradeCap`/`canBuy`). A whole category you have NO levels in is forced into
  the three Evolve choices first. (`requiresFull` - "needs X maxed first" - still works for any upgrade, but none
  uses it now.) The Evolve screen opens anywhere (U / Tab) so you can READ the skills -
  hover any skill in the tree for a tooltip (`drawSkillTip`: what it does, level, parent, what it opens) - but you can
  only BUY at the surface (`Game.canEvolve`; underwater the header says READ ONLY). It offers THREE random
  choices from what you can level now (`evolveChoices`, rerolled after every pick; keys 1/2/3 or click).
  **The Evolve screen is "whale at the centre"** (`drawUpgradeMenu`, `CONFIG.evolveUI`): your whale's real faint
  outline (`drawWhaleModel` 'outline', swimming in place) in the middle of sonar rings; BREACH STRIKE sits in the middle
  of the whale and its gold pulse rings stay INSIDE the body (clipped to the outline); the 7 main skills + Sentient sit
  on an inner ring (`angle`), each with a dotted leader line aimed at its body part (`anchor`) that ends at the whale's skin (outside any Blubber layers, no dot; `toSkin`), nested skills on the
  outer ring. Levels show as tight RINGS around a skill's circle, one per level (`levelRing`: gold bought, blue from
  quests) - a maxed skill has 4 rings; no level squares. BLUBBER is the skin: each of its levels also adds an outline layer
  around the whale's body (`skin`, an offset of the body outline, gold/blue), and while it is a choice or hovered the next
  layer shows as a dashed pulsing preview. The three choices are big numbered DOTS at the bottom (the "cards": name + price); while you can buy,
  every skill that is not one of them is dimmed to `dim` (0.14) and the chosen ones pulse with a 1/2/3 badge. Hovering
  a dot draws a line to its node and rings it; clicking a dot, its node, or 1/2/3 buys it. SPACE buys the DEFAULT choice (a small SPACE tag above it): the dot
  under the mouse, else choice 1 (`game.evoDefault`); Space doesn't fire sonar while the menu is open. A level going up sends a gold
  ping from its node (`game.evoPings`). Underwater (read only) nothing is dimmed.
- **Sprint has no cooldown, it costs food**: hold Shift to sprint while FOOD is above `sprintMinEnergy` (the white
  mark on the bar). It burns `sprintEnergyDrain` 11.25/s (it was 22.5 - too punishing early) - ~6 s from a full bar at
  size 1. Sprint Efficiency (under Agility, id `sprintdist`) cuts that by only 12% per level (was 25% - late game the
  food bar meant nothing); Slow Metabolism helps too. Sprint Muscles
  is +0.36 sprint multiplier per level. (Upgrades can still use `also` / `atMax` fields in `Whale.recomputeStats`.)
- **Momentum** (upgrade under Agility, `CONFIG.momentum`): swimming straight for 5 / 3.5 / 2 s (per level) gives +60% / +80% / +100% speed
  (swim and sprint). It is forgiving: small turns don't break it - only turning more than 45 deg (`resetAngle`) within
  `turnWindow` s, or stopping, resets it (a MOMENTUM tag shows under the bars, and a stream of small bubbles trails from your tail).
- **Air refills slowly** (`oxygenRefill` 9/s, half of before): Deep Breath (+60% per level) matters.
- **Echo Hunter** (upgrade id `hunter` under Echo Focus, 4 levels: +10% speed each, `stats.hunterBoost`, `CONFIG.echoHunter`,
  `Game.updateEchoHunter`): while your MOUSE is on the echo/hologram of a creature whose species you know FULLY (its
  full-image scans) and you swim toward it, you swim/sprint faster (a green ECHO HUNTER tag shows). Only the sonar
  picture counts (the newest snapshot, or the live model of an Echo-Locked one), so it leaks nothing.
- **Echo Intention** (formerly called Echo Hunter; upgrade id `perfection` under Echo Focus, 1 level, `CONFIG.perfection`, `isHunterTarget`/`drawPerfection`/
  `drawHunterEye`/`isHostile`/`weakPointOf`/`weakHit` in life.js) works ONLY on prey you have to FIGHT: anything you can't eat
  without taking damage (`grabNeed` is not a free single gulp: prey above your diet = a struggle, prey big enough to
  grab and bite, prey that throws you off, the bosses). Hunters you fight (Goblin Shark, Abyssal Shark, Frilled Hunter) get the ANGRY eye too (unless you rule their zone - the Goblin Shark always). Even without Echo Hunter, an ECHO-LOCKED creature that will attack you shows the angry eye. Free gulps and mythical creatures get nothing. Their echo-located hologram shows an EYE where its
  eye is (`eyeLocal`: front of the head of its shape), about the size of a real eye: sized from the shape's body
  height/length at the hologram's scale (`eyeOfHeight`/`eyeOfLength`, at least `eyeMinPx` on screen, never more than
  `eyeMaxOfHeight` of the body - it can never be bigger than the model). The eyes are the USER'S OWN ART
  (`assets/Echo_Lock_Eye.png` / `Echo_Lock_Angry_Eye.png`, exported from the .psd files next to them; black silhouettes
  tinted in-game by `hunterEyeImage`, `perfection.eyeImages`/`eyeFrame`; the art faces left so it is mirrored): calm in
  the Echo Lock colour, or ANGRY (orange, brow pushed down toward the nose) if that prey will attack you. It is drawn
  with the snapshot, so it shows nothing the echo didn't. **Weak spots - only on REALLY big prey** (too big to grab:
  ratio >= `grab.bootRatio`, boot mode; not the giant squid boss, which you grab): its hide is too tough, so a bite
  ANYWHERE ELSE does nothing to it and throws you off, hurting you; the WEAK SPOT (`weakAt`, mid-flank) is the only place
  a bite wounds it (`weakMult` 3 x your bite), and a bite on or just about on it (`weakReach` x its length) costs you
  NOTHING - you slip off (`weakPush`). The weak spot always exists (`weakHit`, `bootOff`); Echo Hunter shows it as a
  pulsing crosshair on the hologram (Echo Intention). A first-time hint explains it. Weak-spot bites CHAIN like Crushing
  Bites: hits within `grab.weakChainTime` (6 s) of each other do 2x, 3x, then 4x (a bite off the spot breaks it).
- **Sentient + Second Chance** (`CONFIG.upgrades` entries with `mystery: true`; `CONFIG.secondChance`, `secondChance`/
  `secondChanceLeft` in life.js). SENTIENT is a new skill-tree category (`category: true`, max 0: a heading, not a skill -
  it caps nothing) holding ALL mystery upgrades. They cost MYSTERY POINTS (◆, `mysteryCost`; `Whale.wallet`/`canAfford`),
  never come from quests (`canQuestGive`), and are left out of `Game.progress` and the save presets. They show up in the
  three Evolve choices like any skill (lilac, price in ◆). **Second Chance** (id `secondchance`, 1 level, 1 ◆): an extra
  life - a blow that would kill you (after Last Chance is spent) revives you at full health with air/food topped up,
  venom cleared and a short invulnerability; it recharges `cooldown` (600 s = 10 min) after use. The HUD shows SECOND
  CHANCE READY or the countdown under the bars.
- **Last chance** (`CONFIG.lastChance`, `lastChance` in life.js, called from `Whale.damage`): a blow that would kill
  you instead boots you away from the nearest danger (orcas, attackers, subs, torpedoes, mines, kraken; else back the
  way you came) with 15% health, some air/food, venom cleared and a short invulnerability. At most once every 2 min.
- **Sea mines** (`CONFIG.mines`, `buildMines`/`updateMines`/`drawMine`/`drawMineLights` in life.js, `world.mines`):
  rare minefields (never near the start) of spiked mines chained to the seabed at different heights. Touching one
  blows it up for 80% of your max health NO MATTER WHAT (no Thick Skin, ignores invulnerability) and knocks you away.
  They echo orange (`hazard`) and blink a faint red light in the dark - you really have to avoid them.
- **Pilot fish** (`CONFIG.pilots`, `updatePilots`/`drawPilots` in life.js): most big animals (length >= `minHost`:
  manta, sleeper shark, oarfish, giant squid, whales, sunfish...) have a crowd of small striped fish streaming along
  their flank (a few, `count` 2-5), following every turn with a little lag. They echo on sonar (kind `pilot`, seafloor
  blue) and you can snap one up as a small snack (`energy`/`mass`).
- **Echo colours never crash**: an echo/hologram kind missing from `sonar.colors` falls back to terrain cyan (a
  kraken blood echo of kind 'predator' once crashed the game when clicked). Gore kinds must be `sonar.colors` keys.
- **Health can never become NaN** (`Whale.damage` ignores non-finite amounts). Beware comments in config.js: a `//`
  in the middle of a line silently comments out every setting after it on that line (this broke harpoon damage once).
- **Upgrades are few but strong - 2 bought + 2 from quests.** Every multi-level upgrade has `max` 4 levels with a big
  effect per level (e.g. +40% health): the first `upgradeSplit.buy` (2) are BOUGHT with points, the last
  `upgradeSplit.quest` (2) ONLY come from quest rewards (`Whale.buyMax`/`questMax`/`canBuy`/`canQuestGive`). One-level
  upgrades (Echo Hunter) come from either. The Evolve screen shows bought levels gold and quest levels blue (outlined
  while still open); the saves deal out bought and quest levels alternately.
- **The giant squid trails two very long tentacles** (`trailTentacles` on the species, `updateTrailTentacles`/
  `drawTrailTentacles` in life.js): its path is recorded and the tentacles (2.6 body lengths, clubs at the ends) lie
  along it, following every turn it made. They are sonar solids owned by the squid (`Prey.trailSolids`).
- **Dead fish** (`Carcass` in fauna.js, `CONFIG.carcass`). Carcasses of random species (up to 3 tiers above your
  diet) sink belly-up and rest on the seabed. You can eat any of them (energy + some growth, no diet progress);
  scavengers (octopus, toothfish, sleeper shark, crabs) smell them and eat them too. They rot after `life` s.
- **How animals move** (`CONFIG.moves`, species `move`, `setupMove`/`preyFleeSteer`/`preyMoveExtras` in life.js),
  from their natural behaviour: sardines and mackerel (`darter`) flash-turn in zigzags when they flee; squids and the
  octopus (`jet`, `jetPulse` in life.js - also the ambient firefly/vampire squid and dumbo octopus by shape) NEVER cruise
  evenly: each jet sets their speed to a peak that glides down to almost nothing (`glide`), only turning slowly between
  jets (`glideTurn`), sized so the average speed is their normal speed; when startled they jet off extra hard (`startle`) and squirt ink (a dark cloud that echoes on
  sonar in their colour - a decoy); tuna and swordfish (`burst`) make sudden sprints with sharp swerves; the manta
  (`glide`) turns in wide slow banks; the sleeper shark (`stalk`) weaves in S-curves and lunges; the oarfish hangs
  vertically, head up, while resting. `turnK` sets how fast a body swings to its new heading. **The big squids**
  (Humboldt, giant squid, void squid: move `bigsquid`) move in BURSTS - each jet sets their speed outright, then they
  glide - and turn on a dime (only the Humboldt really does: the giant and void squid are big enough that `weight` caps their turning) (`dime`: exempt from the big-animal turn slowdown `turnScale`; they only snap round while
  moving fast, so a slow glide doesn't jitter). Fleeing, they juke sharply sideways when you get close
  (`evadeRange`/`evadeAngle`/`evadeBurst`); attacking, they brace (`strikeWind`) and shoot straight at where you are
  (`strikeSpeed` x their chase speed for `strikeTime`), then whip round and strike again - dodge sideways.
- **Glowing algae haze** (`CONFIG.algae`, `updateAlgae`/`drawAlgae`): from ~1000 m down a haze of faint glowing specks
  fills the view - density by depth from `levels`: fades in by 1100 m, 1.5x as many at 2000 m, 2x at 3000 m - and wraps around the camera so it always surrounds you (a speck whose home leaves the box moves its home exactly
  one box over - keeping the density even - but restarts AT its home with no push, so your own wake never loops back in
  front of you; after a big jump specks are spread anywhere; when the camera zooms the haze is stretched with the box).
  Each speck has a home spot: you AND every moving creature (prey, fauna, orcas, subs, reef fish, the kraken - with a
  radius of `fishRadius` x its length, at least `fishMinRadius`) part the haze and the specks drift slowly back
  (`springBack`), leaving a wake. **Negative imprint**: every creature in view, STILL OR MOVING, keeps an ellipse of its body clear
  (`imprintPad`/`imprintMin`, specks pushed out to its edge at `imprintSnap`), so the haze shows a dark silhouette with
  a rim of piled-up specks where each animal is - and the haze is dense (`countMult` 3.5 x the levels) so the holes read.
  They never flash, swell or bloom - the haze must not light up creatures. Drawn after the darkness, batched by alpha buckets (up to ~7700 specks; ~1.5 ms per frame for update + draw).
- **The call from below** (`CONFIG.deepCall`, `updateDeepCall`/`drawDeepCall` in life.js, `Sfx.whaleCall`): near your
  dive limit (deeper than `nearLimit` 85% of it) you sometimes (every 25-55 s) hear something from deeper than you can
  swim: a long low whale call, then a train of clicks whose pale sonar arcs rise up past you from far below - your
  outline lights faintly as they wash over you. Atmosphere only: nothing follows and it never shows what called.
- **Below 3000 m** (`CONFIG.deepSun`, `CONFIG.deepLightning`, life.js): a big glowing particle - a small dim SUN -
  appears near you and drifts in slow swirls with motes circling it; it is a real light (`collectLights`) and parts
  the algae (`updateDeepSun`/`drawDeepSun`). Far in the background, ominous lightning flickers now and then: a very
  dim, hazy glow and a blurred bolt (`drawDeepLightning`, screen space after the darkness, never bright enough to
  light anything).
- **Gobble** (`CONFIG.gobble`, `updateGobble`/`drawGobble`): ONLY when you have been AFK (no key or mouse input,
  `game.lastInputT`) for `afkAfter` (30) s, a small round big-eyed fish adopts you (at most once per `every` s) and
  follows you around for a few minutes, hovering above and behind your head and keeping up even when you
  sprint. It keeps further away the bigger you are (`gobble.radius` body lengths x (1 + `radiusGrow` x (size - 1)): ~1 body
  length at full size). It glows faintly. Turn carelessly and your jaw can gobble it up (a tiny snack, and it's gone).
  Lead it to a CORAL REEF (within `reefRange`) and it settles there for good: +`reefMystery` (1) MYSTERY POINT.
- **Stonefish** (fauna `venom`, `CONFIG.poison`): camouflaged stone-coloured fish lying still on shallow seabeds
  (60-700 units floors). Edible (green on sonar), but eating one POISONS you: health drains, no regen, slower swim,
  a green pulse at the screen edges and the HP bar becomes a blinking VENOM bar (`whale.poisonT`).
- **Radioactive dump sites** (`CONFIG.toxic`, `buildToxicZone`/`updateToxic`/`drawToxic`/`drawBarrel` in life.js): rare
  (`chance` per chunk, never near the start) clusters of hazard barrels on the seabed at any depth. Leaking barrels
  release blobs of glowing green liquid that rise and drift with the current as trails (drawn after the darkness, so
  you see them in the deep). Touching the liquid poisons you (`toxic.poison` s, same effects as stonefish venom,
  `whale.poisonReason`). Barrels are sonar solids of kind `hazard` (echo orange). Each barrel's leak is drawn as ONE
  continuous brush swipe (`drawToxic`: a body that swells and tapers, bristle streaks, spatter droplets).
  **Radioactive fish** (fauna `radioactive`, `manageRadFish`/`radFishUpdate`) glow green and loop around each site;
  edible but poisonous. From the FIRST one you GLOW NEON GREEN (`drawRadGlow`: an aura + glowing outline after the
  darkness, and a real light - `collectLights`); the radius grows with every radioactive fish (`glowRadius` 95 x body scale
  x (1 + `glowPerFish` per extra fish), up to `glowMax` x - `radGlowK`, `whale.radEaten`). The glow lasts `glowTime`
  (600 s = 10 min) after the last one (`whale.radGlowT`, `radGlowing`), then it is gone.
- **Kelp strands** (`CONFIG.kelp`, `updateKelp`/`drawKelp`/`kelpSolids`/`stonefishHide` in life.js): long kelp in the
  upper ocean - small forests growing up from shallow seabeds (floors under `anchorFloor`), single SMALL strands (`floatLen` 70-160, `floatWidth` 14 -
  they were far too big) with a float bulb drifting in open water - mostly at the stonefish's depths (`floatDepth` 60-700 units; only `deepShare` drift down
  to `deepDepth`). They ECHO on sonar (solid kind `flora`, pale blue) and block the rays behind them. (They used to
  swallow sonar - kind `absorb`, still supported in sonar.js but unused.) Stonefish slip into the nearest strand when you
  come close and are out of reach (`hidden`) until you have been gone `calmTime` s, then settle back on the seabed.
- **Drifting leaves** (`CONFIG.drift`): small torn-off kelp leaves (1-3 flat blades, 22-50 long - they were too big, `leaves`/`leafLen`/`leafWidth`) float
  in the upper water, rippling and tumbling out of your way.
- **Kelp is flat leaves** (`drawLeaf` in life.js, `kelp.leafWidth`/`wave`/`bob`/`floatTurn`/`colors`): every strand is one
  long flat blade (thin stem, broad middle, pointed tip, ruffled edge, a midrib) that TWISTS as it waves - narrowing and
  darkening where it turns edge-on. Seabed ones rise and wave like flags (a wave runs to the tip); floating ones lie at a
  slowly turning angle, bobbing and rippling as they drift.
- **The seabed's skin** (`CONFIG.seabed`, `drawSeabedSkin`/`seabedPattern` in render.js): a sediment texture inside all
  terrain, a sand/growth rim along the surface that wraps round rocks and pillars, and encrusting life on every edge that
  faces up - coral crust, staghorn nubs, tube clusters, tall swaying branching corals and sea fans in the shallows
  (above `shallow`, denser: `shallowStep`), sponges mid-depth, silt and shells deeper. Rock edges buried under the
  seabed get none.
  Calmer now (the user found them out of hand): `shallowDensity`, `tallChance`, `crustScale`, wider `step`/`shallowStep`,
  fewer reef pieces (`reefs.pieces` 9-15). **Their size is in WORLD units**: zooming out (a bigger whale) only THINS
  them (`stride`) - it used to also enlarge them, so corals grew with the whale (bug, fixed).
- **Shallow water is green and alive** (`CONFIG.shallows`, `shallowK`/`drawShallowTint`/`drawShallowBubbles` in render.js):
  over a seabed shallower than `full` (fading out by `none`) the water turns a rich green (a horizontal gradient sampled
  from the floor across the view, plus a sunlit glow near the surface) and bubbles rise everywhere - streams from the
  seabed and loose drifting bubbles (procedural, no state). `shallows.bubbles` switches them off (they are on).
- **Seagrass meadows and coral reefs** (`buildShallowLife`, `CONFIG.reefs`/`decor`): shallow floors get swaying
  seagrass meadows and colourful coral reefs (brain, staghorn, table, pillar, tube, fan, barrel corals) full of reef
  fish (clownfish, tangs, butterflyfish, damselfish, wrasse - `reef: true` fauna, `manageReefFish`/`reefFishUpdate`)
  that dart about and hide down in the coral when you come close. Ambient, not food.
- **Plants and corals grow in natural clusters** (`CONFIG.cluster`, `clusterLayout` in util.js): a design rule - one or
  more BIG items in the middle, then on each side its own random number of MEDIUM ones and, outside those, SMALL ones
  (e.g. 2 medium + 1 small left, 1 medium + 3 small right), so every group tapers big -> small toward its edges and is
  never symmetric. Used by seabed decor (`buildDecor`: `decor.clusters` [1, 2] groups of one kind per chunk), coral reefs
  (`reefs.clusters`/`bigSize`/`spacing`) and the seabed kelp forests (`updateKelp`, `kelp.forestWidth`). Seabed kelp
  was too big: forests `kelp.anchoredLen` 110-240 with `leafWidth` 18, decor kelp `decor.kelpH` 90-220.
- **Plants echo in detail** (`decorSolids`): every decoration has a detailed sonar outline (kelp stalk + leaves, coral
  branches, fan edges, sponge bumps, seagrass blades, whale-fall ribs) of kind `flora`, which echoes pale blue
  (`sonar.colors.flora`) - not a creature colour.
- **Cable echoes are volatile** (`drawCableEcho`, `sonar.cableFx`): their echo lines jitter and flicker every frame
  with a white-hot core now and then and sparks forking off, as if current runs through them.
- **Anglerfish** (fauna `lure`, `anglerUpdate`, `CONFIG.angler`): rare (at most one near you, low `spawnChance`), swims slowly, and its lure is a real light - it is cut
  out of the darkness (`collectLights`/`drawLitDarkness`) and creatures inside it are drawn lit (`drawLitCreatures`).
  Smaller fish and squid (incl. food-chain prey and hatchetfish) within `lureRange` are drawn toward the lure; one that
  reaches its mouth is struck with a fast lunge and swallowed, then it digests for a while. Fear of you breaks the lure.
- **Creature colors: green, blue and yellow.** Echoes, holograms and indicators for creatures are GREEN only for your
  current FAVORITE SNACK - ALWAYS, also when the snack is a fight one tier above your diet (it used to show yellow then;
  `Game.echoClass` checks the snack first, by species id), the seafloor's BLUE (`sonar.colors.old`) for food you have outgrown plus carcasses,
  swimmers and stonefish, and YELLOW for everything else (`Game.echoClass`). Terrain is cyan. Never make creatures red.
- **No ship arrow**: the old orange 'propellers' edge arrow for ships you could hear was removed at the user's request.
- **Learned creatures off-screen.** When a 100%-scanned creature is pinged outside the screen, an edge arrow with a
  small silhouette points to it (`drawLearnedIndicators`), like the propeller indicator.
- **Fish keep to open water and schools stay together.** Free swimmers look ahead and steer away from terrain
  (`Creature.avoidTerrain`, `CONFIG.terrainAvoid`), and their waypoints/spawns keep `waypointClearance` above the
  seabed. Schooling fish hold formation (`groupSpread`), flee together, and only break formation when the whale
  is very close.
- **It's a hunt, not a buffet.** Prey is spread out (few, loose schools: `population.groupSpread`). Prey has
  stamina (`preyStamina`): it bolts at full speed for a few seconds, then tires and slows down, so the loop is
  stalk → make it bolt → wear it out → close in. Sprinting is a short, very expensive burst
  (`sprintEnergyDrain` 22.5/s, ~75x normal) and only possible above `sprintMinEnergy` (1/3 of max, marked on the energy
  bar), so a full bar gives ~3 s of sprint. Never a way to travel.
- **Bigger needs more meat.** Energy use and stomach size grow with size^1.5 while each species' energy is fixed,
  so small prey becomes a snack that barely registers. Prey you've outgrown also gives less growth and score
  (`Whale.nutrition`: falls over `nutritionFalloff` size units to `minNutrition`). The food chain panel shows
  "worth N%". This pushes the player to always hunt the biggest thing they can eat.
- **Open water is close to the start.** The shallow start shelf is small (`segments.start.halfWidth`) and its
  neighbours are always open sea, so deeper water is ~5–15 s away.
- **Everything must be escapable or catchable.** Attackers chase at max(`attack.chaseSpeed`, 0.85 x your swim
  speed), which stays below the whale's normal swim speed at every size, and give up after `chaseTime`. Prey flee speeds stay below the whale's
  sprint at the size where they unlock (intended exceptions: tuna and swordfish - ambush catches). Check both when tuning speeds.
- Size also scales sonar wave speed and the spawn/despawn radius. When you add
  something size-dependent, scale it from `whale.size`, not a fixed number.
- **No natural light below 1000 m** (`light.blackBelow`): the darkness overlay is fully opaque there - only echoes,
  glows and lights (anglerfish, radioactive glow) show anything.
- **Darkness is real.** All world drawing happens *before* the darkness overlay. Only sonar echoes, bioluminescent
  specks, the player's faint self-outline and the HUD are drawn after it.
- Side view: x is horizontal, y increases **downward**, the water surface is y = 0, the sky is y < 0.
- **Real-world scales.** Depth: 1 unit = `metersPerUnit` (0.4 m); reachable seabeds go to ~2600 m (deep sea); the
  open ocean and trenches are bottomless (floors ~9-10 km, never reachable). Bodies use `bodyMetersPerUnit` (0.026 m), so the whale is a 4.7 m calf at size 1 and a 14 m
  adult at size 3, and every species has its real length and real depth range (see comments in `CONFIG.species`;
  the food chain is ordered by real size). Max dive depth grows with size (1000 m -> 2200 m: `growth.depthPerSize` 0.6, so you hit it early) and Pressure
  Tolerance (+30% a level) is what takes you deeper; below it the pressure hurts.

## Performance notes

The late game (a big, zoomed-out whale sees a lot more world) near the shallow start ran slow. Fixed by cutting draw
calls (~5100 -> ~1500 per frame there): the Kraken is only drawn when in view (`krakenInView` - it used to be drawn
every frame from kilometres away); clouds are painted once into cached sprites (`CLOUD_CACHE`); bubbles are batched into
a few paths by alpha bucket; background plant silhouettes are batched into one stroke + one fill path per layer; each
backdrop layer is only filled down to where the nearer layer covers it; leaves (kelp, drifting leaves) have a level of
detail (`CONFIG.leafLod`); 3D creatures under `models3d.minPx` (12) px are drawn flat (tiny reef fish were full meshes);
decor clusters per chunk `decor.clusters` [1, 2]. Measure with Playwright: count canvas calls per draw function per
frame, and compare rAF fps against the previous commit served on another port (software rendering is noisy - repeat).

## How to run

No build step, no dependencies. Open `index.html` in a browser, or serve the folder:

```
python -m http.server 8123
```

then open http://localhost:8123 (the `deep-echo` entry in `.claude/launch.json` does the same).

## Tech + conventions

- Plain JavaScript, HTML5 Canvas 2D, classic `<script>` tags (no ES modules, so it also works from `file://`).
  Files share globals; load order is set in `index.html` and matters.
- **All tunable numbers live in `src/config.js`.** Don't hard-code gameplay values in other files.
- `whale.stats` is built by `Whale.recomputeStats()` = `CONFIG.whale` → bought upgrades (`CONFIG.upgrades`) →
  size scaling. Gameplay code must read `whale.stats`, never `CONFIG.whale`. Every whale stat should have an upgrade;
  when adding a stat, add an upgrade for it too.
- Species are pure data in `CONFIG.species` (shape, length, minSize, mass, ep, depth band, group size, attack, hp).
  Add a new animal by adding an entry (and a shape in `SHAPES` if needed); `Prey` handles behaviour generically.
- Shapes are local polygons facing +x (`SHAPES` in `entities.js`). `transformShape` rotates them and mirrors them
  when facing left so the dorsal side stays up.
- Anything sonar can hit is a **solid**: `{ kind, poly, bx, by, br, owner }` (see `makeSolid` in `util.js`).
  `kind` is one of `terrain | prey | predator | human` and controls echo color when `CONFIG.sonar.colorCode` is on.
- Keep it dependency-free unless the user agrees otherwise.

## File map

| File | What it does |
|---|---|
| `index.html` | Canvas + script load order |
| `src/config.js` | Every tunable value (world, growth, whale stats, upgrades, sonar, species, orcas, ships) |
| `src/util.js` | Math helpers, `lightAt(y)`, ray/segment intersection, polygons, solids |
| `src/world.js` | Endless seabed from progress-weighted segments (beach/shelf/open/deep), chunks, rocks, pillars, collision |
| `src/sonar.js` | Click emission, ray casting, face extraction, echo lifetime |
| `src/fauna.js` | Ambient + mythical fauna, coast swimmers, beach scenery, seabed decor, glow pass |
| `src/quests.js` | Quest generation, tracking, rewards, quest panel |
| `src/life.js` | Grabbing/fighting prey, movement styles + ink, glowing algae, drifting seagrass, coral reefs + reef fish, seagrass meadows, detailed plant sonar outlines, anglerfish lure light |
| `src/models3d.js` | 3D creature models (`MODELS3D`), per-creature 3D orientation/animation, mesh renderer, LOD |
| `src/talk.js` | Talking: the pitch-following "say it back" game, the talker dolphin, the whistle voice, the talk test |
| `src/subs.js` | Submarines (patrol, hunt while wanted or called by balloon divers) and their homing torpedoes |
| `src/outpost.js` | Balloon outposts: anchored hot-air balloons with cosmic energy, harpoon-shooting divers, the energy harvest |
| `src/kraken.js` | The Kraken: behaviour, scan cells, partial-reveal hologram |
| `src/entities.js` | `SHAPES`, `Whale` (growth, upgrades), `Prey` (all species), `Pod` + `Orca`, `Ship` + `Harpoon` |
| `src/audio.js` | Procedural WebAudio sounds (clicks, echoes, hurt, harpoon, breath), volume channels + saved volumes |
| `src/render.js` | Zoomed world drawing, water shading, whale body model, darkness overlay, echoes, HUD, food chain panel, menus |
| `src/warships.js` | Warships (after you attack a balloon): depth mines and surface cannons |
| `src/pixel.js` | Pixel-art look: a WebGL post-process (blocks, glow, OKLCH colour bands, hue-shifted ramps, outlines/rims, navy blacks) |
| `src/neon.js` | The Veil (barrier at the bottom) and the White beyond it: the neon food chain clones, realm switch, drawing |
| `assets/` | The user's art (.psd sources + exported .png): Echo Hunter calm/angry eyes |
| `docs/creature-sheet.png` | Snapshot sheet of all creature models (regenerate with `tools/model-sheet.js`) |
| `tools/model-sheet.js` | Renders every 3D creature model from five angles into `docs/creature-sheet.png` (Playwright) |
| `tools/flow-bot.js` | Balance check: a hunting bot plays N minutes and reports the food-chain flow (Playwright) |
| `src/main.js` | `Game` class: input, spawning/despawning around the whale, update loop, state machine |

## Current gameplay (v0.2)

- WASD/arrows swim, Shift sprint (burns more air + energy).
- Left click: narrow long-range sonar beam toward the mouse. Right click / E: short 360° burst.
- **Space opens the Evolve menu** (U / Tab too). In the menu Space buys the default choice; when there is nothing to buy
  (underwater, or no affordable choice) Space closes it. With prey in your jaws Space is still the power bite.
- Space / U / Tab: evolve menu - opens anywhere to read (hover skills for tooltips); spending points works **only at the
  surface** (`Game.canEvolve`): an EVOLVE button shows bottom right while you are up for air. Quests are shown top right. F: full food chain panel.
- **HUD style "Sonar Instrument"** (`HUD` palette + helpers in render.js, Space Mono / Space Grotesk from Google Fonts in
  `index.html`): thin cyan stat lines without numbers (AIR, HP, FOOD, SIZE) top left; big depth readout + dive limit
  top right with all active quests under it; a depth thread down the right edge (glowing marker = you, warm tick =
  dive limit); bottom left only "HUNTING <species> · n/10 to <next>" (F opens the full food chain); upgrade points
  bottom right only when you have some. Keep the screen this quiet: show numbers only where they matter.
- **Whale model** (`drawWhaleModel`, `CONFIG.whaleLook`): a WHITE (`whaleLook.skin`) shaded sperm whale drawn along a bending spine; the tail
  beats faster/wider with speed and the body curves into turns (`swimPhase`/`swimAmp`/`bend` set in `Whale.update`).
  It's only the picture - collision and sonar still use `w.poly`. **Age shows**: the narrow lower jaw hangs open
  more with size (`whaleLook.jawHang`, gaping while you hold prey - `whale.jawOpen`) with more and bigger teeth
  (`teeth`), and the head gathers squid-sucker rings and scratches (`scars`). **A big whale is heavy**: its tail beats
  slower (`beatSizeExp`) and every beat is a felt surge - thrust and top speed pulse with the beat (`pulse`, about
  +-20% speed at full size) with a deep thump (`Sfx.beat`, from `beatSoundAt` size).
- **3D creature models** (`src/models3d.js`, `MODELS3D`, `drawCreature3D`, `CONFIG.models3d`): every prey, orca,
  ambient/mythical animal and carcass is drawn as a small lit 3D mesh (body lofted from cross-sections + flat fins +
  waving strands for arms/tentacles), sorted back to front. Each keeps a 3D orientation from how it moves
  (`anim3d`): it yaws toward its facing (reversing turns through a head-on view, no flip), drifts between side and
  three-quarter views (`yawWander`), banks into turns and pitches with its path; bodies undulate (fish side to side,
  whales up and down, rays/turtles flap) with the wave running head -> tail. **Big animals turn slowly and bend**:
  heading and yaw change at `turnScale` (sqrt(90 / length), at least 0.3) and the body curves into a turn with the
  tail lagging (`models3d.bend`, `v3.bend`). **Weight** (`CONFIG.weight`, `weightRate` in models3d.js, used in `Creature.integrate`
  and `anim3d`): anything at least `from` (100) long can turn at most `rate` x (from/length)^`exp` rad/s - its heading
  in the screen plane AND its 3D yaw - and its swimming direction follows its heading (`align`), so big animals carve
  arcs instead of flipping round: ~2 s for a swordfish, ~3 s for a manta, ~4 s for an oarfish/giant squid, ~7 s for a
  blue whale. Orcas and subs are `agile` (exempt); smaller animals (and the Humboldt squid's turn on a dime) aren't capped. The Leviathan has a dropped jaw full of fangs and a dark red maw. Flat animals (manta, turtle) get a `viewRoll` so you see their backs.
  Carcasses float belly up. Glows follow the 3D pose (`project3d`). Collision, sonar and holograms still use the
  flat `SHAPES`. Tiny on-screen creatures use fewer segments or the flat polygon (LOD). A new shape needs a
  `MODELS3D` entry in the same coordinates as its `SHAPES` entry, else it falls back to flat.
- **Eating zone** (`CONFIG.mouth`, `Whale.canReach`): a capsule along the lower jaw, not just the snout tip.
- **Kills leave blood blobs** (`Game.spawnGore`/`updateGore`, `drawGore`, `CONFIG.gore`): a few soft, wobbling blobs
  of blood (clusters of lobes) that spread, slow, sink and fade - no particle explosions. Lit world drawing, so in the
  deep it's only seen on sonar (each click echoes the blobs it reaches, `Game.echoGore`). Ship wreckage uses
  `gore.chunks`.
- **Death removes echoes instantly**: echoes and holograms remember their `owner`; when it dies they vanish at once.
- **Damage lights up the target** (`Game.localEcho`): every bite you land and every Breach Strike hit makes a local
  echo on the target - its faces toward you (unless fully learned) plus a hologram at your current familiarity,
  like a sonar hit, but no scan is counted and no noise is made.
- Holograms keep a frozen position and pose but keep their swim cycle (they swim in place).
- **Breach Strike** (stat `breachPower`, upgrade `breach`, `CONFIG.breach`, `Game.updateBreach`): crossing the surface
  going up launches you out of the water to a SET height (`breach.heightM` 5/6.3/7.6/9 m per rank on the body scale, x your
  body size - a full-size whale at rank 4 clears ~10 m, about one body length; the old leaps went several lengths up).
  In the air you can steer a little (`airControl`, horizontal only), the whole game runs in SLOW MOTION (`slowMo` 0.4,
  eased by `slowEase`, `Game.timeScale`) and the camera follows you up; and you breathe in +`airBonus` (50%) faster PER RANK while airborne
  (at most +`airBonusMax` 200%; `whale.breachAir`) at most once per `cooldown`. While
  breaching, hitting a whaling ship damages it (ships have `ship.hp`; a hull bar shows damage); at 0 hp it lists over
  and sinks, leaving wreckage, and raises your WANTED level. Level 3 sinks a ship in about three leaps. Without the
  upgrade you only bump off ships.
- **Talking** (`src/talk.js`, `CONFIG.talk`, `game.talk`): a pitch-following "say it back" game. A talker (so far only
  the test dolphin, `f.talker`) says hello when you come close; then the word ("hallo") is spelled out above your head
  as a SUBTITLE under the lane in a sea-chart font (`talk.font`, Pirata One, no backing box); the lane shows the line
  to follow - a thick bright pitch line, dimmed where the pulse has passed - with a faint wave texture (pitch contour, wiggling faster where the pitch is higher). A count-in follows: metronome clicks on
  beats 1-3 while the pulse already runs up a dotted track left of the word, reaching the first letter (GO) exactly
  on beat 4. Each letter is a jittery sound-wave scribble until you hold the pitch close while the pulse is over it
  (`revealNeed` of its time): then it pops into its real letter with a chime; saying the word reveals the rest.
  A pulse with a trailing light then sweeps the word and the MOUSE HEIGHT is your pitch: keep the big dot on the wave (you hear your
  whistle, WebAudio). Average closeness >= `pass` and the whale says the word and the dolphin answers; otherwise it
  asks you to try again. After a talk, swim out of range (`rearmMult` x range) and back to talk again: it greets you
  with `talk.again` and what YOU say moves on along `talk.sequence` (hallo, then "Nice talking to you, friend!"; words
  can have their own `sweepTime`, lane `width` and `success` replies). Test: pause menu "Talk to a dolphin" (`talkTest`: fresh game, calm water - `game.calm`
  stops orcas and subs). Direct launchers: `?test=talk` (or `#talk`) on the game URL, and the separate
  "Deep Echo – Talk test" artifact (https://claude.ai/artifact/EFY66E6A1RJny6ztUxC5qT, page `artifact/talk-test.html`, sets `window.DEEP_ECHO_TEST = 'talk'`; same files as the game).
- **Beach ball** (`CONFIG.beachBall`, fauna.js `spawnBeachBall`/`updateBeachBall`/`drawBeachBall`/`beachPeople`): now and
  then a ball floats off a beach. Touching it bumps it into the air in the direction the whale is looking. People stand
  on the sand (drawn in `drawCoastLand`, gone while you are wanted); one catches it if it comes down near them after a
  real lob, cheers (speech) and the first catch of each ball gives +1 mystery point. They throw it back after a while.
- **Splashes** (`CONFIG.splash`, `Game.surfaceSplash`): every fast surface crossing (leaping out, landing back) throws a
  crown of droplets plus spray, leaves foam spreading on the waves and, on landing, bubbles under the water.
- **The water the whale pushes** (`CONFIG.flow`, life.js `whaleFlowAt`/`pushKelp`): near its body the water is
  carried along and pushed out sideways. These are invisible movement vectors (never drawn) used only to move the
  kelp: strands are dragged by the water and spring back slowly and a little past rest, so they float; shallow seabed
  kelp (`drawDecor`) leans with it too.
- **Speech** (`CONFIG.speech`, `Game.think`/`speak`/`updateSpeech`, `drawSpeech` in render.js): comic-style lines
  (Comic Neue, outlined, pop-in + typewriter) that float slowly up. **Inner voice** (`think`, cream with thought
  bubbles) spawns at the whale and follows it: story moments (zones, whalers, kraken, ascension, new diet) plus rare
  low-air/hunger thoughts (`thoughts.cooldown`). **Creature speech** (`speak`, pale blue with a speech tick) spawns
  where the creature was when it spoke and stays there (a sound, not a live marker). Blue whales, humpbacks and
  dolphin pods say hello once when you come within `greet.range` x size (pod mates chime in, the whale may reply).
  The top-centre box (`Game.say`) is kept for game info: points, WANTED, warnings, test tools.
- **Pixel-art look - OFF for now, kept as a backup** (`CONFIG.pixelArt.on: false` at the user's request; V turns it on
  in-game, set `on: true` to bring it back) (`src/pixel.js`, `CONFIG.pixelArt`, `pixelPass` called in `drawGame` just before `drawModels`; V
  toggles it): the world picture (darkness and glows included; the LINE renders - self-outline, holograms, sonar echo
  lines - are drawn after it at full resolution so they stay sharp) goes through a WebGL shader built from
  the usual pixel-art tricks (the steps are listed at the top of pixel.js): blocks of `size` (2) screen px (block average;
  flat areas take a wider average - `smooth` - so no speckle; a much brighter sample wins - `keepBright`); a GLOW that
  only spills from something brighter onto darker neighbours (`glow`/`glowFrom`/`glowRadius`, never washes out the sky);
  colour snapped in OKLCH (`lightSteps` 12 - few, wide light bands down from the surface, `chromaSteps`, `hueSteps` - perceptual, so dark areas never jitter); HUE-SHIFTED
  RAMPS (`hueShift`: shadows lean blue-violet, lights warm); dark OUTLINES and top RIM highlights on strong edges (`edge`,
  `outline`, `rim`); blacks lifted to navy (`navy`, `lift`). No dither (the user found it messy). History: a plain
  HSV/brightness posterize looked like a contour map and was replaced. Speech, the talk lane and the HUD are drawn after
  it and stay crisp. Without WebGL (or if the shader fails) it silently does nothing.
  **No bands round things:** `smooth`, `glow`, `outline`/`rim` and `lineGlow` are set to 0 - the user found that they
  put a blurry band of colour around things (wide averaging smeared thin coral/kelp, halos, edge bands). Keep them off
  unless asked; each art pixel should show only what is in it.
  **Speed:** features set to 0 cost nothing (their texture reads are skipped in the shader), blocks take 2x2 samples,
  the line pass reads one texel per pixel and returns early on empty ones, no preserveDrawingBuffer - together ~4x
  cheaper than the first version (measured in software GL: ~310 -> ~72 ms of shader time per frame).
  **Layers:** the light on the water (sun shafts + caustic net, `drawSurfaceLight`) is drawn INSIDE the pixel pipeline
  again, in its old place before the darkness (the user wanted it back in the shader); `pixelArt.lightOver: true` puts
  it over the pixel art instead, faded by `lightAt(depth)`. The LINE renders (self-outline, holograms, sonar echo lines) draw into their own transparent layer
  (`pixelLineLayer`) that gets its own FINER pass (`pixelLinePass`: `lineSize` 1 px, OKLCH bands, the fade in
  `lineAlphaSteps`, a stepped glow `lineGlow`) - pixel art at a higher pixel count, so thin lines stay readable.
  **Darker, not greyer:** the darkness overlay drains colour, so the shader gives chroma back as the light drops
  (`darkChroma`), keeps at least `deepChroma` in dark bands (pulled toward the deep-sea hue `deepHue`), and its chroma
  steps are relative to lightness - the water goes blue -> indigo -> navy instead of grey bands.
  **Colour shifts between bands from the surface down** (`bandHue`, `bandTop`): every darker band of a cool (water)
  colour turns its hue a little further, cyan -> teal-blue -> blue -> indigo (1.1 was too purple by 200 m; 0.6 is it).
- **Underwater parallax** (`CONFIG.backdrop`, `drawBackdrop` in render.js): SIX close layers of seabed ridges behind
  the real terrain like a landscape (you can't see far underwater, so they are near and many), each following the camera at `par` (0.45 .. 0.9 - low par made the far bumps look glued to the screen, moving 1:1 with you) sideways but barely up and down (`vertical` 0.12 -
  at 0.55 the ranges rode up to the surface with you, which looked wrong), never shallower than `minDepth` (~170 m) - OPAQUE silhouettes
  (no see-through overlaps - the user disliked them): each layer is the water's own colour at its depth (`waterRGB`)
  darkened toward `color` by `alpha` (rising with nearness), and farther layers sit higher (`depth`) so each peeks over
  the next, craggy tops (`crag`), a faint lit
  ridge line (`rim`) and a tiny soft halo above each ridge (`glow`, drawn before the layer's fill so only its upper half shows) that lifts it off the layer behind. Works with or without the pixel look. It reads as SEABED, not mountains: hills eased into soft
  ledges (`terraces`/`terrace`), rare rock outcrops (`outcropFrom`), and silhouettes of kelp, sea fans, sponges and
  SMALL boulders/plants on the ridges (`life`, `drawBackdropLife`; size 14) - all in the layer's ONE colour (the user wants few colours). Pure scenery: its own noise (never the real seabed ahead), no collision, no sonar,
  drawn before the darkness (gone in the deep) - it leaks nothing.
- **Seabed colour overlay** (`CONFIG.seabed.overlay`, `drawSeabedGlow` in render.js): bands that follow the floor -
  warm coral light in the water just above it, rose then violet into the ground - blended `soft-light` over terrain,
  seabed skin, reef fish and reef decor (drawn now BEFORE the prey), fading with depth (`fullTo`/`fadeOver`/`minK`).
- **Coloured lights in the deep** (`CONFIG.lightTint`, `drawLitDarkness`): every light cut out of the darkness has a
  `color` and paints what it lights in it (`color` blend, `tint`) plus a haze (`haze`) - intense, not a grey hole. The
  anglerfish light is teal-blue (`angler.color`, lure glow too); the radioactive glow sits at the whale's NOSE
  (`whaleNose`: the jaw tip) and is pure green (`toxic.glowColor`).
- **Golden kelp**: kelp strands, drifting leaves (`kelp.colors`) and the seabed kelp decor are yellow-gold to answer the
  blue water. **Few, deep sun shafts** (`surface.shafts`: wide spacing, half the slots skipped, reaching ~1800-2300 units).
- **Taking damage** shows only a faint red tint at the screen edges (`CONFIG.damageFx`), never a full-screen flash.
- **Always day** (`CONFIG.dayNight.fixed`: the clock stays at `start`; the day/night cycle code is still there
  behind that flag). **The sky** (`CONFIG.sky`, `drawSky`): a pastel periwinkle-lilac-pearl gradient, a big soft
  glowing sun, three parallax layers of real-looking cumulus clouds (overlapping puffs on a flat base, sunlit white
  tops over a shaded lilac body), a little mist over the horizon, and seagulls gliding and flapping across the sky
  (`gulls`). No glittering specks or sun rays - the user didn't like them.
- **Stat bars**: 8 px rounded bars with a soft glow, bold labels and a dark backing panel (no numbers), in classic
  readable colours (`BARS` in render.js): red health (yellow-green VENOM while poisoned), blue air, amber food,
  violet size, green zone (gold when ruled).
- **Water shading** (`drawWaterShading`): a moving caustic net under the surface (two layers of a tileable wavy-Voronoi
  texture, `causticPattern`, sliding across each other and fading with depth - `surface.caustics`), slow parallax
  haze, marine snow and a screen vignette - all drawn before the darkness, so the deep stays black.
- **The sea surface has waves** (`CONFIG.surface`, `waveY`/`waveSlope`/`waveMax` in util.js): a few travelling swells
  summed with sharp crests and flat troughs (`steep`). The water body's top follows them (the sky shows in the troughs),
  `drawSeaSurface` draws the wave line, a silvery underside sheen and white foam on the highest crests (`foam`), and
  whaling ships and warships ride and roll with them. It is only the picture: physics still treats y = 0 as the
  surface. **Sun shafts** (`drawLightShafts`, `surface.shafts`): light hangs from the wave surface in two layers (a far
  parallax one and a near one), widening and fading with depth, leaning away from the sun, drifting slowly and
  flickering as passing crests focus the light.
  P / Esc: pause, which also shows the sound menu (sliders for master, sonar, eating/breathing and damage/harpoons;
  saved in `localStorage`, defaults in `CONFIG.audio`). M: mute.
- Sounds route through channel gains in `Sfx` (`sonar`, `effects`, `danger`) into a master gain. Damage and harpoon
  shots are deliberately soft, muffled thumps; harpoon shots get quieter the further away the ship is.
- Air drains underwater, refills at the surface (spout effect). Out of air → health drains.
- Energy drains over time (faster when bigger). Eating refills it. Out of energy → health drains.
- **Food chain** (`CONFIG.species`, sardine and mackerel edible from the start): sardine, mackerel, squid, octopus, grouper, tuna, manta ray, swordfish,
  humboldt squid, sleeper shark, oarfish, giant squid - then the glowing abyss chain (star minnow, comet eel, nebula
  ray, moon jelly, void squid, starfin, Star Serpent boss): beating the giant squid adds the star minnow at once
  (`Game.finishPrey`: a boss never respawns, so it can't be eaten 10 times), then the favorite snack rule. They
  glow (`sp.glow`, `drawGlows`) and the saves don't include them. You can only eat a species once `size >= minSize`; edible prey
  flees, inedible prey ignores you. Sleeper sharks attack you while you're too small for them. The giant squid has
  hp, needs several bites (`stats.bite`) and fights back; beating it does NOT end the game - the glimmer chain opens.
- Size = `1 + (maxSize-1) * sqrt(mass / massForMax)`; early growth is fast, late growth slow.
- Orca pods roam 0–770 m and always come for you (see "Orcas are always a threat"); sight and your clicks alert them
  from even further. A pod gives up after `maxChase` s of close chase, rests `giveUpCooldown` s, and never hunts
  outside its (large) `territory`.
- Whaling ships appear once `size >= growth.humansAtSize` (~half of max) and harpoon whales near the surface.
- Returning echoes from creatures also play a faint audio tick.
- Upgrades are per run (lost on death).
- **Test mode is ON** (`CONFIG.debug.noDeath`): instead of dying you're healed and put back at the surface above
  where you died (`Game.respawnAtSurface`), keeping your progress. Set it to `false` before a real release.
- **Testing block in the pause menu** (`CONFIG.debug.tools`): *Unstuck* (`Game.unstuck`) moves the whale to the
  nearest open water its body fits in. *Start from save 1-5* (`Game.loadStage` / `applyStage`) starts a fresh run at
  a stage preset (`CONFIG.debug.stages`: 0, 25, 50, 75, 100 % through the game). One fraction drives size, diet
  (save 5 stops at the oarfish), eaten counts, upgrade levels (that share of all levels), scans and the kraken scan.
  Upgrade levels are dealt ALTERNATING bought and quest levels, parents first, and a nested skill stays one below the
  skill above it (unless that is maxed) - so a save always leaves skills you can still buy with points (saves 2-4).

## Roadmap / later

1. Decide whether upgrades/progress should persist between runs (`localStorage`).
2. Orcas using their own echolocation (the player could *hear* their clicks as a directional warning).
3. Sound-based "stun click" for hunting.
4. More human threats: nets, submarines with active sonar, ship noise masking your echoes.
5. Pod/calf mechanics, day/night cycle affecting surface light.

## Working agreements for Claude

- **Context budget: 300k tokens, not 1 million.** Keep a session's context under ~300k tokens: when a conversation
  gets near that, it should be compacted (`/compact`) or continued in a fresh session. (A note in this file can't
  change the model's context window itself - that is the model/session setting; this is the working rule.)
- Keep changes small and playable; after a change, run the game in the browser and check the console for errors.
- When adding a feature, put its numbers in `config.js` and update this file's file map / gameplay section.
- Respect the hard design rules above; if a request conflicts with them, point it out and ask.
- **Every answer that changes the game must end with a direct launcher**: in cloud sessions, republish the
  "Deep Echo" artifact (https://claude.ai/artifact/QKE6aFZHAj1dFnr6GvJPyf: the page is `artifact/deep-echo.html` - canvas +
  fonts + the `src/*.js` scripts in `index.html` order - published with `files` mapping `src/*.js`) and end with a ▶ link to it. Also give the local play button:
  a ▶ link to http://localhost:8123 (the
  `deep-echo` server in `.claude/launch.json`; start it with the preview tool first) plus a one-line
  `powershell` block `Start-Process "http://localhost:8123"`, which the app shows with a Run button.

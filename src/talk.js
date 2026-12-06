// Talking (CONFIG.talk): a pitch-following "say it back" game. A creature says a word; the word is spelled out
// above your head with its sound drawn over it as a wave (its pitch contour, wiggling faster where the pitch is
// higher). A pulse with a trailing light sweeps across the word and you move the mouse up and down to keep the big
// pitch dot on the wave - you hear the whistle you make. Close enough over the whole word and you said it.
// Test it from the pause menu: "Talk to a dolphin" (talkTest).

// The target pitch (0 low .. 1 high) of a word at u (0..1 through the word).
function talkContour(word, u) {
  const C = CONFIG.talk.words[word].contour;
  for (let i = 1; i < C.length; i++) if (u <= C[i][0]) {
    const [u0, p0] = C[i - 1], [u1, p1] = C[i], k = (u - u0) / ((u1 - u0) || 1);
    return lerp(p0, p1, k * k * (3 - 2 * k)); // smooth between control points
  }
  return C[C.length - 1][1];
}
// The letters of a word (what is spelled out) and a fresh try: every letter starts as a sound-wave scribble.
// Per-word timing and lane width (a long phrase gets more time and a wider lane).
function talkSweep(word) { return CONFIG.talk.words[word].sweepTime || CONFIG.talk.sweepTime; }
function talkWidth(word) { return CONFIG.talk.words[word].width || CONFIG.talk.box.w; }
// What is shown as the subtitle (letters, spaces, apostrophes).
function talkSubtitle(word) { return CONFIG.talk.words[word].say.replace(/[^a-z' ]/gi, '').trim(); }
function talkLetters(word) { return CONFIG.talk.words[word].say.replace(/[^a-z]/gi, '').toLowerCase(); }
function beginTry(tk) {
  const n = talkLetters(tk.word).length;
  tk.phase = 'spell'; tk.t = 0; tk.tries++;
  tk.trace = []; tk.acc = 0; // (your pitch trail from the last try is wiped)
  tk.good = new Array(n).fill(0);     // seconds on pitch while the pulse was over each letter
  tk.revealAt = new Array(n).fill(-1); // game time each letter turned from scribble into its real letter
}
// The pitch you are making: the mouse height on screen.
function talkPitch(game) {
  const T = CONFIG.talk, H = game.ch, my = game.input.my ?? H / 2;
  return clamp(1 - (my - H * T.pitchBand[0]) / (H * (T.pitchBand[1] - T.pitchBand[0])), 0, 1);
}

function updateTalk(game, dt) {
  const T = CONFIG.talk, w = game.whale, tk = game.talk;
  if (!tk) return;
  if (!tk.dolphin || tk.dolphin.dead || !game.fauna.includes(tk.dolphin)) { stopVoice(game); game.talk = null; return; }
  const d = dist(w.x, w.y, tk.dolphin.x, tk.dolphin.y), R = T.range * w.size;
  tk.t += dt;
  if (tk.phase !== 'idle' && tk.phase !== 'done' && (d > R * T.leaveMult || !w.alive)) { // swam off: the talk breaks off
    stopVoice(game); tk.phase = 'idle'; tk.t = 0; return;
  }
  switch (tk.phase) {
    case 'idle':
      if (w.alive && d < R) { // it greets you; what you say back moves on along T.sequence with every talk you finished
        tk.talked = tk.talked || 0; tk.word = T.sequence[Math.min(tk.talked, T.sequence.length - 1)];
        tk.phase = 'hello'; tk.t = 0; game.speak(tk.dolphin, tk.talked ? pick(T.again) : pick(T.hello));
      }
      break;
    case 'hello':
      if (tk.t >= T.helloDelay) {
        beginTry(tk);
        if (tk.tries === 1) game.say('Say it back: move the mouse up and down to keep the dot on the wave', 5, '#bfefff');
      }
      break;
    case 'spell': // the letters appear...
      if (tk.t >= T.spellTime) { tk.phase = 'count'; tk.t = 0; tk.beat = -1; }
      break;
    case 'count': { // ...then a count-in: a click on beats 1-3, and the pulse starts ON beat 4
      const b = Math.floor(tk.t / T.beat);
      if (b !== tk.beat && b < T.countIn) { tk.beat = b; countClick(game, false); }
      if (tk.t >= T.countIn * T.beat) {
        countClick(game, true);
        tk.phase = 'sweep'; tk.t = 0; tk.trace = []; tk.sum = 0; tk.n = 0; startVoice(game);
      }
      break;
    }
    case 'sweep': {
      const u = Math.min(1, tk.t / talkSweep(tk.word)), p = talkPitch(game), target = talkContour(tk.word, u);
      const err = Math.abs(p - target), s = clamp(1 - (err - T.tolerance) / T.falloff, 0, 1);
      tk.sum += s * dt; tk.n += dt; tk.trace.push([u, p, s]);
      // the letter under the pulse comes clear while you are close to its pitch; enough and it is revealed
      const n = tk.good.length, li = Math.min(n - 1, Math.floor(u * n)), need = talkSweep(tk.word) / n * T.revealNeed;
      tk.good[li] += s * dt;
      if (tk.revealAt[li] < 0 && tk.good[li] >= need) { tk.revealAt[li] = game.time; revealPing(game, li / (n - 1 || 1)); }
      setVoice(game, p);
      if (u >= 1) {
        stopVoice(game);
        tk.acc = tk.n ? tk.sum / tk.n : 0; tk.phase = 'result'; tk.t = 0;
        if (tk.acc >= T.pass) { // said it: any letters still scribbled come clear one after another
          tk.revealAt.forEach((r, i) => { if (r < 0) tk.revealAt[i] = game.time + 0.12 * i; });
          tk.ok = true; tk.talked = (tk.talked || 0) + 1; game.speak(w, T.words[tk.word].say);
          game.speak(tk.dolphin, pick(T.words[tk.word].success || T.success), { delay: 1.1 });
          game.think(pick(T.proud), 2.6);
        } else {
          tk.ok = false; game.speak(tk.dolphin, pick(tk.acc > T.pass * 0.6 ? T.close : T.fail), { delay: 0.5 });
        }
      }
      break;
    }
    case 'result':
      if (tk.t >= T.resultTime) {
        if (tk.ok) { tk.phase = 'done'; tk.t = 0; }
        else beginTry(tk); // try again
      }
      break;
    case 'done': // swim out of talk range (a little past it) and come back to talk again
      if (d > R * T.rearmMult) { tk.phase = 'idle'; tk.t = 0; tk.tries = 0; }
      break;
  }
}

// The friendly dolphin in the test: it hovers in place, faces you and bobs (it never flees).
function talkerUpdate(f, dt, game) {
  const w = game.whale, t = game.time;
  f.home = f.home || { x: f.x, y: f.y };
  const tx = f.home.x + Math.sin(t * 0.4) * 25, ty = f.home.y + Math.sin(t * 0.9 + 1) * 10;
  f.x += (tx - f.x) * Math.min(1, dt * 1.5); f.y += (ty - f.y) * Math.min(1, dt * 1.5);
  f.vx = (tx - f.x) * 1.5; f.vy = (ty - f.y) * 1.5;
  const want = w.x < f.x ? Math.PI : 0, talking = game.talk && game.talk.phase !== 'idle';
  f.angle = want + Math.sin(t * (talking ? 3 : 1.2)) * (talking ? 0.12 : 0.05);
  f.updatePoly();
}

// A little chime when a letter is revealed (higher for later letters).
function revealPing(game, k) { game.sfx.tone(880 + 500 * k, 1320 + 600 * k, 0.12, 0.05, 'sine'); }
// A letter that has not been said yet: a jittery scribble of sound wave in the letter's place.
function drawScribble(ctx, i, lw, h, t, clarity) {
  const steps = 24, amp = h * 0.5 * (1 - 0.55 * clarity), frame = Math.floor(t * 12); // redrawn 12x a second, like a hand-drawn loop
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, x = (f - 0.5) * lw, env = Math.sin(f * Math.PI);
      const n = hash(i * 31 + k + pass * 7, frame) - 0.5;
      const y = (Math.sin(f * (9 + i % 3 * 2) + t * 7 + i + pass * 1.7) * 0.7 + n * 0.9) * amp * env;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.lineWidth = pass ? 2.2 : 3.5; ctx.strokeStyle = pass ? `rgba(170,240,255,${(0.75 + 0.25 * clarity).toFixed(2)})` : 'rgba(3,22,40,0.55)';
    if (pass) { ctx.shadowColor = 'rgba(120,220,255,0.9)'; ctx.shadowBlur = 6; }
    ctx.stroke(); ctx.shadowBlur = 0;
  }
}

// A metronome click for the count-in (the 4th, accented, starts the sweep).
function countClick(game, accent) {
  const s = game.sfx; s.ensure();
  s.tone(accent ? 1900 : 1250, accent ? 1700 : 1150, 0.06, accent ? 0.11 : 0.08, 'triangle');
  s.noise(0.02, 0.004, accent ? 3000 : 2200, 1.2, 0.35, 0, 'bandpass', 'effects');
}

// ---- the whistle you make (WebAudio): a sine with a little vibrato, following your pitch
function startVoice(game) {
  const s = game.sfx; s.ensure();
  if (!s.ctx || s.muted || game.talkVoice) return;
  const c = s.ctx, o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
  o.type = 'sine'; lfo.frequency.value = 6; lg.gain.value = 12; lfo.connect(lg); lg.connect(o.frequency);
  g.gain.value = 0; g.gain.setTargetAtTime(CONFIG.talk.voiceGain, c.currentTime, 0.05);
  o.connect(g); g.connect(s.out('effects')); o.start(); lfo.start();
  game.talkVoice = { o, g, lfo };
}
function setVoice(game, p) {
  const v = game.talkVoice; if (!v) return;
  const F = CONFIG.talk.freq; v.o.frequency.setTargetAtTime(F[0] * Math.pow(F[1] / F[0], p), game.sfx.ctx.currentTime, 0.03);
}
function stopVoice(game) {
  const v = game.talkVoice; if (!v) return;
  const t = game.sfx.ctx.currentTime;
  v.g.gain.setTargetAtTime(0, t, 0.05); v.o.stop(t + 0.3); v.lfo.stop(t + 0.3);
  game.talkVoice = null;
}

// ---- drawing (screen space, above the whale's head)
function drawTalk(ctx, game, W, H) {
  const T = CONFIG.talk, tk = game.talk;
  if (!tk || !['spell', 'count', 'sweep', 'result'].includes(tk.phase)) return;
  const w = game.whale, z = game.cam.z, B = T.box, word = talkLetters(tk.word), SW = talkSweep(tk.word), LW = talkWidth(tk.word);
  const hx = (w.x - game.cam.x) * z, hy = (w.y - game.cam.y) * z - 34 * w.bodyScale() * z;
  const runUp = T.countIn * T.beat / SW * LW; // (room on the left for the run-up)
  const x0 = clamp(hx - LW / 2 + runUp / 2, 16 + runUp, W - LW - 16), y0 = clamp(hy - B.above - B.h, 70, H - B.h - B.subGap - 30);
  const X = u => x0 + u * LW, Y = p => y0 + (1 - p) * B.h;
  const fade = tk.phase === 'result' ? clamp(1 - (tk.t - (T.resultTime - 0.6)) / 0.6, 0, 1) : 1;
  const u = tk.phase === 'sweep' ? Math.min(1, tk.t / SW) : tk.phase === 'result' ? 1 : 0;
  // the run-up: during the count-in the pulse already moves (same speed) from left of the word, so that it reaches
  // the word's first letter exactly on beat 4. lead = how far left of the word it starts (in word widths)
  const lead = T.countIn * T.beat / SW, beatU = i => -(T.countIn - i) * T.beat / SW;
  const pu = tk.phase === 'count' ? -(T.countIn * T.beat - tk.t) / SW : tk.phase === 'spell' ? -lead : u; // where the pulse / dot is
  ctx.save(); ctx.globalAlpha = fade;
  // the words, as a subtitle under the lane: every letter is a sound-wave scribble until you sing it right
  const sub = talkSubtitle(tk.word), need = SW / word.length * T.revealNeed, cur = Math.min(word.length - 1, Math.floor(u * word.length));
  ctx.font = `${B.sub}px ${T.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const adv = [...sub].map(ch => ctx.measureText(ch).width + (ch === ' ' ? B.sub * 0.15 : 1));
  const subW = adv.reduce((a, b) => a + b, 0), sy = y0 + B.h + B.subGap;
  const shownChars = tk.phase === 'spell' ? Math.floor(tk.t / T.spellTime * sub.length) + 1 : sub.length;
  let cx = X(0.5) - subW / 2, k = -1;
  for (let i = 0; i < sub.length && i < shownChars; i++) {
    const ch = sub[i], aw = adv[i], mx = cx + aw / 2; cx += aw;
    if (ch === ' ') continue;
    k++; // the k-th letter of the word (scored while the pulse is over u in [k/n, (k+1)/n])
    const bob = Math.sin(game.time * 2.2 + k * 0.9) * B.bob * 0.6, now = tk.phase === 'sweep' && k === cur;
    const ra = tk.revealAt ? tk.revealAt[k] : -1, rv = ra >= 0 ? clamp((game.time - ra) / T.revealTime, 0, 1) : 0;
    const clarity = tk.good ? Math.min(1, tk.good[k] / need) : 0;
    ctx.save(); ctx.translate(mx, sy + bob - (now ? 3 : 0));
    if (rv < 1) { ctx.save(); ctx.globalAlpha *= (1 - rv) * (now ? 1 : 0.8); drawScribble(ctx, k, Math.max(aw, B.sub * 0.45), B.sub * 0.5, game.time, clarity); ctx.restore(); }
    if (rv > 0) {
      const sc = 1 + Math.sin(rv * Math.PI) * 0.35; // it pops into its real shape
      ctx.save(); ctx.globalAlpha *= rv; ctx.scale(sc, sc);
      const g = ctx.createLinearGradient(0, -B.sub * 0.5, 0, B.sub * 0.5);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#c9f6ff'); g.addColorStop(1, '#4fd0e0');
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(3,22,40,0.95)'; ctx.strokeText(ch, 0, 0);
      ctx.fillStyle = g; ctx.fillText(ch, 0, 0);
      ctx.restore();
      if (rv < 1) { ctx.strokeStyle = `rgba(200,250,255,${(0.8 * (1 - rv)).toFixed(2)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, B.sub * (0.25 + 0.5 * rv), 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
  }
  // the run-up track: a dotted line from where the pulse starts to the word, at the word's first pitch, with the four
  // beats on it - three clicks on the way, and beat 4 sits on the first letter: that's where you start singing
  if (tk.phase === 'spell' || tk.phase === 'count' || (tk.phase === 'sweep' && tk.t < 0.5)) {
    const ty = Y(talkContour(tk.word, 0)), fadeT = tk.phase === 'sweep' ? 1 - tk.t / 0.5 : 1;
    ctx.save(); ctx.globalAlpha *= fadeT;
    ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(190,235,250,0.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(X(-lead), ty); ctx.lineTo(X(0), ty); ctx.stroke(); ctx.setLineDash([]);
    const cb = tk.phase === 'count' ? Math.floor(tk.t / T.beat) : tk.phase === 'sweep' ? T.countIn : -1;
    const since = tk.phase === 'count' ? tk.t - cb * T.beat : tk.t;
    for (let i = 0; i <= T.countIn; i++) {
      const bx = X(beatU(i)), on = i <= cb, now = i === cb, go = i === T.countIn;
      const r = (go ? 7 : 5) + (now ? 5 * Math.max(0, 1 - since / 0.25) : 0);
      ctx.fillStyle = on ? (go ? '#ffd666' : '#bfefff') : 'rgba(190,230,245,0.28)';
      ctx.strokeStyle = 'rgba(3,22,40,0.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx, ty, r, 0, TAU); ctx.stroke(); ctx.fill();
      if (now) { ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.8 - since * 2).toFixed(2)})`; ctx.beginPath(); ctx.arc(bx, ty, r + since * 40, 0, TAU); ctx.stroke(); }
      ctx.font = `bold 13px ${CONFIG.speech.font}`; ctx.fillStyle = on ? (go ? '#ffd666' : '#e8f8ff') : 'rgba(190,230,245,0.4)';
      ctx.textBaseline = 'alphabetic'; ctx.fillText(go ? 'GO' : `${i + 1}`, bx, ty - r - 6);
    }
    ctx.restore();
    ctx.font = `${B.sub}px ${T.font}`; ctx.textBaseline = 'middle';
  }
  // THE LINE TO FOLLOW: a thick, bright pitch line (dark-edged so it reads over any water), dimmed where the pulse
  // has passed; around it a faint "close enough" band and a thin wave texture (faster wiggle = higher pitch)
  const C = T.words[tk.word], steps = Math.round(LW / 2.5);
  const path = (a0, a1) => { ctx.beginPath(); for (let i = 0; i <= steps; i++) { const uu = a0 + (a1 - a0) * i / steps; i ? ctx.lineTo(X(uu), Y(talkContour(tk.word, uu))) : ctx.moveTo(X(uu), Y(talkContour(tk.word, uu))); } };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  path(0, 1); ctx.strokeStyle = 'rgba(120,220,255,0.10)'; ctx.lineWidth = (T.tolerance * 2) * B.h; ctx.stroke(); // the band
  let ph = 0; ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const uu = i / steps, c = talkContour(tk.word, uu);
    ph += (C.cycles[0] + (C.cycles[1] - C.cycles[0]) * c) * TAU / steps;
    const y = Y(c) + Math.sin(ph + game.time * 4) * B.amp * (0.6 + 0.4 * c);
    i ? ctx.lineTo(X(uu), y) : ctx.moveTo(X(uu), y);
  }
  ctx.strokeStyle = 'rgba(140,230,255,0.35)'; ctx.lineWidth = 1.2; ctx.stroke(); // the wave texture
  const cutU = clamp(u, 0, 1);
  if (cutU > 0) { path(0, cutU); ctx.strokeStyle = 'rgba(3,22,40,0.5)'; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = 'rgba(150,225,245,0.35)'; ctx.lineWidth = 3; ctx.stroke(); }
  if (cutU < 1) {
    path(cutU, 1); ctx.strokeStyle = 'rgba(3,22,40,0.85)'; ctx.lineWidth = B.line + 4; ctx.stroke();
    ctx.shadowColor = 'rgba(120,230,255,0.9)'; ctx.shadowBlur = 10; ctx.strokeStyle = '#bff4ff'; ctx.lineWidth = B.line; ctx.stroke(); ctx.shadowBlur = 0;
  }
  // the pulse: a bright line sweeping across, with light trailing behind it
  if (tk.phase === 'sweep' || tk.phase === 'count') { // (dimmer during the run-up)
    if (tk.phase === 'count') { ctx.save(); ctx.globalAlpha *= 0.55; }
    const px = X(pu), tl = ctx.createLinearGradient(px - B.trail, 0, px, 0);
    tl.addColorStop(0, 'rgba(255,240,190,0)'); tl.addColorStop(1, 'rgba(255,240,190,0.28)');
    ctx.fillStyle = tl; ctx.beginPath(); ctx.ellipse(px - B.trail / 2, y0 + B.h / 2, B.trail / 2, B.h / 2 + 14, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,248,220,0.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, y0 - 16); ctx.lineTo(px, y0 + B.h + 16); ctx.stroke();
    if (tk.phase === 'count') ctx.restore();
  }
  // your trace so far: bright where you were on the wave, dim where you were off
  const tr = tk.trace || [];
  for (let i = 1; i < tr.length; i++) {
    const [ua, pa] = tr[i - 1], [ub, pb, s] = tr[i];
    ctx.strokeStyle = `rgba(${lerp(110, 255, s) | 0},${lerp(130, 214, s) | 0},${lerp(150, 102, s) | 0},${(0.45 + 0.5 * s).toFixed(2)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(X(ua), Y(pa)); ctx.lineTo(X(ub), Y(pb)); ctx.stroke();
  }
  // the big pitch dot (you): at the pulse while singing, waiting at the start before
  if (tk.phase !== 'result') {
    const p = talkPitch(game), dx = X(pu), dy = Y(p), good = tk.phase === 'sweep' && tr.length ? tr[tr.length - 1][2] : 0.5;
    const beatPop = tk.phase === 'count' ? 1 + 0.35 * Math.max(0, 1 - (tk.t % T.beat) / 0.2) : 1; // the dot throbs on the beat
    const glow = ctx.createRadialGradient(dx, dy, 2, dx, dy, B.dot * 2.6);
    glow.addColorStop(0, `rgba(255,214,102,${(0.35 + 0.4 * good).toFixed(2)})`); glow.addColorStop(1, 'rgba(255,214,102,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(dx, dy, B.dot * 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd666'; ctx.strokeStyle = 'rgba(20,14,4,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(dx, dy, B.dot * beatPop, 0, TAU); ctx.fill(); ctx.stroke();
  }
  // ready... / the result
  ctx.font = `bold 15px ${CONFIG.speech.font}`; ctx.textBaseline = 'alphabetic';
  if (tk.phase === 'result') {
    ctx.font = `bold 22px ${CONFIG.speech.font}`; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(4,14,24,0.9)';
    const txt = `${tk.ok ? '✓ ' : ''}${Math.round(tk.acc * 100)}%`;
    ctx.strokeText(txt, X(0.5), y0 - 14); ctx.fillStyle = tk.ok ? '#ffd666' : '#bfd4e4'; ctx.fillText(txt, X(0.5), y0 - 14);
  }
  ctx.restore();
}

// Testing (pause menu / ?test=talk): a fresh game in calm open water with a friendly dolphin waiting to talk. The
// game remembers it is in the test (game.testMode), so every restart (R, clicking after dying) sets it up again;
// starting another save or the Veil test leaves it.
function talkTest(game) {
  game.testMode = 'talk';
  game.loadStage(1); // -> reset() -> setupTalkScene
  game.say('Test: a friendly dolphin is waiting to the right. Swim up to it.', 5, '#bfefff');
}
function setupTalkScene(game) {
  if (game.talkVoice) stopVoice(game);
  const w = game.whale;
  let x = w.x;
  for (let k = 1; k < 200 && !(game.world.floorAt(x) > 900); k++) x = w.x + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 400;
  w.x = x; w.y = 160; w.vx = 0; w.vy = 0; w.angle = 0; w.updatePoly();
  game.calm = true; // no orcas or submarines in the test
  game.pods = []; game.orcas = []; game.subs = []; game.torpedoes = [];
  game.speech = []; game.speechQueue = [];
  game.world.ensureAround(w.x, game.despawnRadius());
  game.fauna = game.fauna.filter(f => !f.talker);
  const def = CONFIG.fauna.find(f => f.id === 'dolphin'), f = new Fauna(def, w.x + 700, 200);
  f.talker = true; f.greeted = true; // (the talk does its own hello)
  game.fauna.push(f);
  game.talk = { dolphin: f, word: 'hallo', phase: 'idle', t: 0, tries: 0 };
  game.updateCamera(1, true);
  game.state = 'playing';
}

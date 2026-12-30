'use strict';
/* Granite & Ice — an original, fully offline curling game.
   Physics model: constant ice friction, late-shot curl from handle rotation,
   elastic stone-to-stone collisions, sweeping that lowers friction. */

const W = 1000, H = 560;
const SHEET = { x: 36, y: 44, w: 928, h: 472 };
const HACK = { x: 128, y: 280 };
const HOUSE = { x: 806, y: 280, r: 112 };
const STONE_R = 16;
const FRICTION = 78;          // px/s^2 on untouched ice
const SWEEP_FRICTION = 40;    // px/s^2 in front of the brooms
const STONES_PER_TEAM = 4;
const ENDS = 4;
const TEAM = {
  red:    { name: 'Red',    handle: '#c62f3b', dark: '#8e1f29', label: 'You' },
  yellow: { name: 'Yellow', handle: '#e9a90c', dark: '#a97608', label: 'Rival' },
};

const canvas = document.getElementById('ice');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const els = {
  turn: $('turn'), status: $('status'), stones: $('stones'),
  powerFill: $('power-fill'), powerValue: $('power-value'),
  spinMarker: $('spin-marker'), spinValue: $('spin-value'),
  scoreRed: $('score-red'), scoreYellow: $('score-yellow'),
  endLabel: $('end-label'), banner: $('banner'), lastShot: $('last-shot'),
  throwBtn: $('throw'),
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const other = (t) => (t === 'red' ? 'yellow' : 'red');
let seed = 20261230;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

const game = {
  phase: 'aim',           // aim | sliding | aiAim | scoring | over
  end: 1,
  firstTeam: 'red',
  throwIndex: 0,          // 0..7 within the end
  stones: [],
  movingStone: null,
  aimAngle: 0,
  power: 58,
  spin: 1,
  charging: false,
  chargeDir: 1,
  sweeping: false,
  aiTimer: 0,
  aiPlan: null,
  endScores: [],          // [{red, yellow}]
  totals: { red: 0, yellow: 0 },
  message: '',
  sweepPhase: 0,
  spray: [],
  lastThrowTeam: 'red',
};

function currentTeam() {
  return game.throwIndex % 2 === 0 ? game.firstTeam : other(game.firstTeam);
}
function stonesThrown(team) {
  return game.stones.filter((s) => s.team === team && s.thrown).length;
}

/* ---------- ice texture (pre-rendered, deterministic) ---------- */
const iceLayer = document.createElement('canvas');
iceLayer.width = W; iceLayer.height = H;
(function paintIce() {
  const c = iceLayer.getContext('2d');
  const g = c.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#e8f2f6'); g.addColorStop(0.55, '#f2f8fa'); g.addColorStop(1, '#e2eef4');
  c.fillStyle = '#7a5a3d'; c.fillRect(0, 0, W, H);                    // wooden surround
  const wood = c.createLinearGradient(0, 0, 0, H);
  wood.addColorStop(0, '#8a6847'); wood.addColorStop(1, '#6d4f33');
  c.fillStyle = wood; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(60,38,20,.35)';
  for (let i = 0; i < 26; i++) { const y = rand() * H; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y + (rand() - .5) * 8); c.stroke(); }
  c.fillStyle = g;
  c.beginPath(); c.roundRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h, 14); c.fill();
  // pebbled ice speckle
  for (let i = 0; i < 2600; i++) {
    const x = SHEET.x + rand() * SHEET.w, y = SHEET.y + rand() * SHEET.h;
    c.fillStyle = rand() > .5 ? 'rgba(255,255,255,.5)' : 'rgba(150,180,198,.28)';
    c.fillRect(x, y, 1.6, 1.6);
  }
  // skate / broom sheen bands
  for (let i = 0; i < 7; i++) {
    const y = SHEET.y + 30 + i * 58 + rand() * 14;
    const lg = c.createLinearGradient(SHEET.x, 0, SHEET.x + SHEET.w, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(.5, 'rgba(255,255,255,.20)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = lg; c.fillRect(SHEET.x, y, SHEET.w, 16);
  }
  const line = (x1, y1, x2, y2, color, w) => {
    c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  };
  line(SHEET.x, HOUSE.y, SHEET.x + SHEET.w, HOUSE.y, 'rgba(29,95,138,.30)', 2);       // centre line
  line(HACK.x, SHEET.y + 8, HACK.x, SHEET.y + SHEET.h - 8, 'rgba(29,95,138,.22)', 2); // hack line
  line(392, SHEET.y + 8, 392, SHEET.y + SHEET.h - 8, 'rgba(198,47,59,.55)', 5);       // hog line
  line(HOUSE.x, SHEET.y + 8, HOUSE.x, SHEET.y + SHEET.h - 8, 'rgba(29,95,138,.35)', 2); // tee line
  line(942, SHEET.y + 8, 942, SHEET.y + SHEET.h - 8, 'rgba(198,47,59,.45)', 4);       // back line
  // house rings
  const ring = (r, color) => { c.fillStyle = color; c.beginPath(); c.arc(HOUSE.x, HOUSE.y, r, 0, Math.PI * 2); c.fill(); };
  ring(HOUSE.r, '#2b6ea3'); ring(74, '#f7fbfd'); ring(38, '#c62f3b'); ring(13, '#f7fbfd');
  c.strokeStyle = 'rgba(16,34,46,.18)'; c.lineWidth = 1.5;
  [HOUSE.r, 74, 38, 13].forEach((r) => { c.beginPath(); c.arc(HOUSE.x, HOUSE.y, r, 0, Math.PI * 2); c.stroke(); });
  // hack
  c.fillStyle = '#33424d';
  c.beginPath(); c.roundRect(HACK.x - 26, HACK.y - 20, 10, 40, 4); c.fill();
  c.fillStyle = 'rgba(16,34,46,.55)';
  c.font = 'italic 15px Georgia'; c.textAlign = 'center';
  c.fillText('hog line', 392, SHEET.y + 26);
  c.fillText('the house', HOUSE.x, HOUSE.y + HOUSE.r + 28);
})();

/* ---------- physics ---------- */
function curlAccel(speed, spin, sweeping) {
  const late = clamp(1 - speed / 420, 0, 1);          // bend grows as the stone slows
  return spin * (3.2 + 8.5 * late) * (sweeping ? 0.42 : 1);
}
function stepStone(s, dt, sweeping) {
  const speed = Math.hypot(s.vx, s.vy);
  if (speed <= 0) return;
  const ux = s.vx / speed, uy = s.vy / speed;
  const aCurl = curlAccel(speed, s.spin, sweeping);
  // right-hand perpendicular in screen space: facing east, right is south
  s.vx += (-uy * aCurl) * dt;
  s.vy += (ux * aCurl) * dt;
  const fric = sweeping ? SWEEP_FRICTION : FRICTION;
  const ns = Math.hypot(s.vx, s.vy);
  const slowed = Math.max(0, ns - fric * dt);
  if (slowed < 7) { s.vx = 0; s.vy = 0; }
  else { s.vx *= slowed / ns; s.vy *= slowed / ns; }
  s.x += s.vx * dt; s.y += s.vy * dt;
  s.angle += s.spin * dt * (0.25 + speed / 260);
}
function collide(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy), min = STONE_R * 2;
  if (d === 0 || d >= min) return false;
  const nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
  const along = rvx * nx + rvy * ny;
  if (along < 0) {
    const impulse = -(1 + 0.93) * along / 2;   // equal masses, lively granite
    a.vx -= impulse * nx; a.vy -= impulse * ny;
    b.vx += impulse * nx; b.vy += impulse * ny;
    a.spin *= 0.55; b.spin = a.spin * 0.4;
    game.spray.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: 0, n: 10 });
    return true;
  }
  return false;
}
function isOut(s) {
  return s.x > 942 + STONE_R || s.x < SHEET.x + 4 ||
    s.y < SHEET.y + STONE_R - 4 || s.y > SHEET.y + SHEET.h - STONE_R + 4;
}
function anyMoving() {
  return game.stones.some((s) => s.active && (s.vx !== 0 || s.vy !== 0));
}
function simulateShot(angle, power, spin) {
  const v = 190 + power * 2.2;
  const ghost = { x: HACK.x, y: HACK.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, spin, angle: 0 };
  const pts = [];
  for (let i = 0; i < 900; i++) {
    stepStone(ghost, 1 / 60, false);
    if (i % 7 === 0) pts.push({ x: ghost.x, y: ghost.y });
    if (ghost.vx === 0 && ghost.vy === 0) break;
    if (isOut(ghost)) break;
    if (game.stones.some((s) => s.active && dist(s, ghost) < STONE_R * 2)) {
      pts.push({ x: ghost.x, y: ghost.y, hit: true }); break;
    }
  }
  return { pts, end: { x: ghost.x, y: ghost.y } };
}

/* ---------- game flow ---------- */
function freshStone(team) {
  return { x: HACK.x, y: HACK.y, vx: 0, vy: 0, team, spin: 0, angle: -Math.PI / 2,
           active: true, thrown: false, out: false };
}
function newMatch() {
  game.end = 1; game.firstTeam = 'red'; game.endScores = [];
  game.totals = { red: 0, yellow: 0 };
  startEnd();
  els.lastShot.textContent = 'New match. You have the first stone of end 1 — draw one to the button.';
}
function startEnd() {
  game.stones = []; game.throwIndex = 0; game.movingStone = null;
  game.aimAngle = 0; game.power = 58; game.spin = 1; game.sweeping = false;
  els.banner.hidden = true;
  beginThrow();
}
function beginThrow() {
  const team = currentTeam();
  game.lastThrowTeam = team;
  if (team === 'red') {
    game.phase = 'aim';
    setStatus('Aim with the mouse. Hold <b>Throw</b> (or Space) to charge, release to deliver.');
  } else {
    game.phase = 'aiAim';
    game.aiPlan = planAiShot();
    game.aimAngle = game.aiPlan.angle; game.power = game.aiPlan.power; game.spin = game.aiPlan.spin;
    game.aiTimer = 1.15;
    setStatus('Yellow is reading the ice…');
  }
  refreshUi();
}
function deliver(team, angle, power, spin) {
  const s = freshStone(team);
  const v = 190 + power * 2.2;
  s.vx = Math.cos(angle) * v; s.vy = Math.sin(angle) * v;
  s.spin = spin; s.thrown = true;
  game.stones.push(s);
  game.movingStone = s;
  game.phase = 'sliding';
  game.sweeping = false;
  setStatus(team === 'red'
    ? 'Stone away! <b>Hold mouse or Space to sweep</b> it farther and straighter.'
    : 'Yellow delivers. Watch the line…');
  refreshUi();
  return s;
}
function finishThrow() {
  game.stones.forEach((s) => { if (s.active && isOut(s)) { s.active = false; s.out = true; s.vx = s.vy = 0; } });
  game.movingStone = null; game.sweeping = false;
  const thrown = game.stones[game.stones.length - 1];
  if (thrown && thrown.out) {
    els.lastShot.textContent = `${TEAM[thrown.team].name}'s stone slides out of play.`;
  } else if (thrown) {
    const d = Math.round(dist(thrown, HOUSE));
    els.lastShot.textContent = d <= HOUSE.r
      ? `${TEAM[thrown.team].name} sits ${d}px from the button, inside the house.`
      : `${TEAM[thrown.team].name} stops short of the house — a guard, perhaps.`;
  }
  game.throwIndex += 1;
  if (game.throwIndex >= STONES_PER_TEAM * 2) scoreEnd();
  else beginThrow();
}
function scoreEnd() {
  game.phase = 'scoring';
  const inHouse = game.stones.filter((s) => s.active && dist(s, HOUSE) <= HOUSE.r + STONE_R)
    .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE));
  let red = 0, yellow = 0, note = 'A blank end — nobody counts.';
  if (inHouse.length) {
    const winner = inHouse[0].team;
    const rivalBest = inHouse.find((s) => s.team !== winner);
    const limit = rivalBest ? dist(rivalBest, HOUSE) : Infinity;
    const points = inHouse.filter((s) => s.team === winner && dist(s, HOUSE) < limit).length;
    if (winner === 'red') red = points; else yellow = points;
    note = `${TEAM[winner].name} takes ${points} point${points > 1 ? 's' : ''} in end ${game.end}.`;
  }
  game.endScores.push({ red, yellow });
  game.totals.red += red; game.totals.yellow += yellow;
  els.lastShot.textContent = note;
  refreshUi();
  if (game.end >= ENDS) {
    game.phase = 'over';
    const verdict = game.totals.red > game.totals.yellow ? 'You win the match! 🏆'
      : game.totals.red < game.totals.yellow ? 'Yellow takes the match.'
      : 'All square — an honourable draw.';
    showBanner(`${verdict}<br><small>Red ${game.totals.red} · Yellow ${game.totals.yellow}</small>`);
    setStatus('Press <b>New match</b> to play again.');
  } else {
    showBanner(`End ${game.end}: Red ${red} · Yellow ${yellow}`);
    setTimeout(() => {
      game.end += 1;
      game.firstTeam = other(game.firstTeam);
      startEnd();
    }, 2600);
  }
  refreshUi();
}
function showBanner(html) { els.banner.innerHTML = html; els.banner.hidden = false; }
function setStatus(html) { els.status.innerHTML = html; }

/* ---------- rival AI ---------- */
function planAiShot() {
  const mine = game.stones.filter((s) => s.active && s.team === 'yellow');
  const theirs = game.stones.filter((s) => s.active && s.team === 'red')
    .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE));
  const myBest = mine.length ? Math.min(...mine.map((s) => dist(s, HOUSE))) : Infinity;
  const err = () => (rand() + rand() - 1) * 0.011;         // human-ish scatter
  const spin = rand() > 0.5 ? 1 : -1;
  // Takeout: red is shot stone and hittable.
  if (theirs.length && dist(theirs[0], HOUSE) < myBest && dist(theirs[0], HOUSE) <= HOUSE.r + 10) {
    const t = theirs[0];
    const aimAt = { x: t.x - 6, y: t.y - spin * 26 };      // allow for curl
    return { angle: Math.atan2(aimAt.y - HACK.y, aimAt.x - HACK.x) + err(),
             power: clamp(88 + rand() * 8, 0, 100), spin, kind: 'takeout' };
  }
  // Draw: aim at the button, offset to the open side.
  const guards = theirs.filter((s) => s.x > 560 && s.x < HOUSE.x - HOUSE.r && Math.abs(s.y - HOUSE.y) < 46);
  const side = guards.length ? (guards[0].y >= HOUSE.y ? -1 : 1) : (rand() > .5 ? 1 : -1);
  const target = { x: HOUSE.x - 8, y: HOUSE.y + side * (14 + rand() * 26) };
  const aimAt = { x: target.x, y: target.y - spin * 44 };
  // Solve weight by simulating a few candidate powers.
  let best = { power: 62, cost: Infinity };
  for (let p = 48; p <= 82; p += 2) {
    const sim = simulateShot(Math.atan2(aimAt.y - HACK.y, aimAt.x - HACK.x), p, spin);
    const cost = dist(sim.end, target);
    if (cost < best.cost) best = { power: p, cost };
  }
  return { angle: Math.atan2(aimAt.y - HACK.y, aimAt.x - HACK.x) + err(),
           power: clamp(best.power + (rand() - .5) * 3, 0, 100), spin, kind: 'draw' };
}

/* ---------- update ---------- */
function update(dt) {
  if (game.charging && game.phase === 'aim') {
    game.power += game.chargeDir * dt * 62;
    if (game.power >= 100) { game.power = 100; game.chargeDir = -1; }
    if (game.power <= 18) { game.power = 18; game.chargeDir = 1; }
    refreshMeters();
  }
  if (game.phase === 'aiAim') {
    game.aiTimer -= dt;
    if (game.aiTimer <= 0) deliver('yellow', game.aiPlan.angle, game.aiPlan.power, game.aiPlan.spin);
  }
  if (game.phase === 'sliding') {
    const steps = 4, sdt = dt / steps;
    for (let k = 0; k < steps; k++) {
      const lead = game.movingStone;
      const aiSweep = lead && lead.team === 'yellow' && game.aiPlan && game.aiPlan.kind === 'draw'
        && Math.hypot(lead.vx, lead.vy) < 175 && lead.x < HOUSE.x - 90;
      game.sweeping = game.sweeping || aiSweep;
      game.stones.forEach((s) => { if (s.active) stepStone(s, sdt, game.sweeping && s === lead); });
      for (let i = 0; i < game.stones.length; i++)
        for (let j = i + 1; j < game.stones.length; j++)
          if (game.stones[i].active && game.stones[j].active) collide(game.stones[i], game.stones[j]);
    }
    if (game.sweeping) {
      game.sweepPhase += dt * 16;
      const s = game.movingStone;
      if (s && Math.hypot(s.vx, s.vy) > 30)
        game.spray.push({ x: s.x + 26, y: s.y + Math.sin(game.sweepPhase) * 22, t: 0, n: 3 });
    }
    if (!anyMoving()) finishThrow();
  }
  game.spray = game.spray.filter((p) => (p.t += dt) < 0.55);
}

/* ---------- rendering ---------- */
function drawStone(c, s, ghost) {
  c.save();
  c.globalAlpha = ghost ? 0.55 : 1;
  c.fillStyle = 'rgba(20,45,60,.28)';
  c.beginPath(); c.ellipse(s.x + 4, s.y + 6, STONE_R, STONE_R * 0.82, 0, 0, Math.PI * 2); c.fill();
  const g = c.createRadialGradient(s.x - 6, s.y - 7, 3, s.x, s.y, STONE_R + 2);
  g.addColorStop(0, '#c9d4da'); g.addColorStop(0.55, '#8fa3ad'); g.addColorStop(1, '#5d707b');
  c.fillStyle = g;
  c.beginPath(); c.arc(s.x, s.y, STONE_R, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(30,48,58,.55)'; c.lineWidth = 1.4; c.stroke();
  // running band + granite flecks
  c.strokeStyle = 'rgba(240,248,250,.65)'; c.lineWidth = 2.4;
  c.beginPath(); c.arc(s.x, s.y, STONE_R - 3.4, 0, Math.PI * 2); c.stroke();
  c.fillStyle = 'rgba(40,58,68,.5)';
  for (let i = 0; i < 7; i++) {
    const a = s.angle * 2 + i * 2.4, r = 6 + (i % 3) * 3.4;
    c.fillRect(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 1.7, 1.7);
  }
  // handle, rotating with the stone so the curl is visible
  c.translate(s.x, s.y); c.rotate(s.angle);
  c.fillStyle = TEAM[s.team].dark;
  c.beginPath(); c.roundRect(-11, -3.4, 22, 6.8, 3.4); c.fill();
  c.fillStyle = TEAM[s.team].handle;
  c.beginPath(); c.roundRect(-11, -3.4, 22, 4.6, 2.3); c.fill();
  c.fillStyle = 'rgba(255,255,255,.85)';
  c.beginPath(); c.arc(0, 0, 2.6, 0, Math.PI * 2); c.fill();
  c.restore();
}
function drawBrooms(c, s) {
  const sway = Math.sin(game.sweepPhase) * 20;
  [-1, 1].forEach((side) => {
    const bx = s.x + 34, by = s.y + side * 20 + sway * side;
    c.strokeStyle = '#7a5a3d'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(bx + 34, by - side * 30); c.lineTo(bx, by); c.stroke();
    c.fillStyle = TEAM[s.team].handle;
    c.save(); c.translate(bx, by); c.rotate(side * 0.5 + Math.sin(game.sweepPhase) * 0.22);
    c.beginPath(); c.roundRect(-15, -4.5, 30, 9, 4); c.fill(); c.restore();
  });
}
function draw() {
  ctx.drawImage(iceLayer, 0, 0);
  // aim preview
  if (game.phase === 'aim' || game.phase === 'aiAim') {
    const team = currentTeam();
    const sim = simulateShot(game.aimAngle, game.power, game.spin);
    ctx.save();
    sim.pts.forEach((p, i) => {
      ctx.fillStyle = p.hit ? '#c62f3b' : `rgba(16,34,46,${0.55 - i * 0.012})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.hit ? 6 : 3.4, 0, Math.PI * 2); ctx.fill();
    });
    ctx.strokeStyle = 'rgba(16,34,46,.5)'; ctx.setLineDash([5, 6]); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(sim.end.x, sim.end.y, STONE_R, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    drawStone(ctx, { x: HACK.x, y: HACK.y, team, angle: -Math.PI / 2 + game.spin * 0.35 }, false);
  }
  // shot-stone marker
  const inHouse = game.stones.filter((s) => s.active && dist(s, HOUSE) <= HOUSE.r + STONE_R)
    .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE));
  if (inHouse.length && game.phase !== 'sliding') {
    const s = inHouse[0];
    ctx.save();
    ctx.strokeStyle = TEAM[s.team].handle; ctx.lineWidth = 2.4; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(s.x, s.y, STONE_R + 6, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  game.stones.filter((s) => s.active).forEach((s) => drawStone(ctx, s, false));
  if (game.phase === 'sliding' && game.sweeping && game.movingStone) drawBrooms(ctx, game.movingStone);
  // ice spray
  game.spray.forEach((p) => {
    for (let i = 0; i < p.n; i++) {
      const a = (i / p.n) * Math.PI * 2 + p.t * 4, r = p.t * 34;
      ctx.fillStyle = `rgba(255,255,255,${0.85 - p.t * 1.4})`;
      ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.6, 2.1, 0, Math.PI * 2); ctx.fill();
    }
  });
  // speed readout while sliding
  if (game.phase === 'sliding' && game.movingStone) {
    const v = Math.hypot(game.movingStone.vx, game.movingStone.vy);
    ctx.save();
    ctx.fillStyle = 'rgba(10,28,40,.72)';
    ctx.beginPath(); ctx.roundRect(44, 76, 168, 30, 8); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '15px Georgia'; ctx.textAlign = 'left';
    ctx.fillText(`${TEAM[game.movingStone.team].name} · ${(v / 46).toFixed(1)} m/s${game.sweeping ? ' · sweeping!' : ''}`, 56, 96);
    ctx.restore();
  }
}

/* ---------- UI ---------- */
function refreshMeters() {
  els.powerFill.style.width = `${game.power}%`;
  els.powerValue.textContent = Math.round(game.power);
  els.spinMarker.style.left = `${((game.spin + 2) / 4) * 100}%`;
  els.spinValue.textContent = game.spin === 0 ? 'no handle'
    : `${game.spin > 0 ? 'in-turn' : 'out-turn'} · ${Math.abs(game.spin).toFixed(1)}`;
}
function refreshUi() {
  refreshMeters();
  els.scoreRed.textContent = game.totals.red;
  els.scoreYellow.textContent = game.totals.yellow;
  els.endLabel.textContent = `End ${Math.min(game.end, ENDS)} of ${ENDS}`;
  const team = currentTeam();
  els.turn.textContent = game.phase === 'over' ? 'Match complete'
    : game.phase === 'scoring' ? `End ${game.end} scored`
    : team === 'red' ? 'Your throw' : "Rival's throw";
  const pips = (t) => '●'.repeat(STONES_PER_TEAM - stonesThrown(t)) + '○'.repeat(stonesThrown(t));
  els.stones.innerHTML =
    `<span><span style="color:#c62f3b" class="pips">${pips('red')}</span> red</span>` +
    `<span><span style="color:#e9a90c" class="pips">${pips('yellow')}</span> yellow</span>`;
  for (let e = 1; e <= ENDS; e++) {
    const s = game.endScores[e - 1];
    $(`r${e}`).textContent = s ? s.red : '–';
    $(`y${e}`).textContent = s ? s.yellow : '–';
  }
  $('rt').textContent = game.totals.red;
  $('yt').textContent = game.totals.yellow;
  els.throwBtn.disabled = game.phase !== 'aim';
}

/* ---------- input ---------- */
function canvasPos(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * (W / r.width), y: (ev.clientY - r.top) * (H / r.height) };
}
canvas.addEventListener('mousemove', (ev) => {
  if (game.phase !== 'aim') return;
  const p = canvasPos(ev);
  game.aimAngle = clamp(Math.atan2(p.y - HACK.y, Math.max(p.x, HACK.x + 40) - HACK.x), -0.34, 0.34);
});
canvas.addEventListener('mousedown', () => { if (game.phase === 'sliding') game.sweeping = true; });
window.addEventListener('mouseup', () => { if (game.phase === 'sliding' && game.movingStone?.team === 'red') game.sweeping = false; });
canvas.addEventListener('wheel', (ev) => {
  if (game.phase !== 'aim') return;
  ev.preventDefault();
  game.power = clamp(game.power - Math.sign(ev.deltaY) * 2, 18, 100);
  refreshMeters();
}, { passive: false });

function startCharge() {
  if (game.phase !== 'aim' || game.charging) return;
  game.charging = true; game.chargeDir = 1;
}
function releaseThrow() {
  if (!game.charging || game.phase !== 'aim') return;
  game.charging = false;
  deliver('red', game.aimAngle, game.power, game.spin);
}
els.throwBtn.addEventListener('pointerdown', startCharge);
els.throwBtn.addEventListener('pointerup', releaseThrow);
els.throwBtn.addEventListener('pointerleave', () => { if (game.charging) releaseThrow(); });
$('spin-left').addEventListener('click', () => { game.spin = clamp(game.spin - 0.5, -2, 2); refreshMeters(); });
$('spin-right').addEventListener('click', () => { game.spin = clamp(game.spin + 0.5, -2, 2); refreshMeters(); });
$('new-game').addEventListener('click', newMatch);

window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (k === ' ') {
    ev.preventDefault();
    if (game.phase === 'aim') startCharge();
    else if (game.phase === 'sliding') game.sweeping = true;
  } else if (game.phase === 'aim') {
    if (k === 'a' || k === 'arrowleft') game.aimAngle = clamp(game.aimAngle - 0.008, -0.34, 0.34);
    if (k === 'd' || k === 'arrowright') game.aimAngle = clamp(game.aimAngle + 0.008, -0.34, 0.34);
    if (k === 'w' || k === 'arrowup') game.power = clamp(game.power + 1.5, 18, 100);
    if (k === 's' || k === 'arrowdown') game.power = clamp(game.power - 1.5, 18, 100);
    if (k === 'q') game.spin = clamp(game.spin - 0.5, -2, 2);
    if (k === 'e') game.spin = clamp(game.spin + 0.5, -2, 2);
    refreshMeters();
  }
});
window.addEventListener('keyup', (ev) => {
  if (ev.key === ' ') {
    if (game.charging) releaseThrow();
    else if (game.movingStone?.team === 'red') game.sweeping = false;
  }
});

/* ---------- demo scenes (for screenshots) & self-test ---------- */
function placeStone(team, x, y, angle) {
  const s = freshStone(team);
  s.x = x; s.y = y; s.thrown = true; s.angle = angle || 0.6;
  game.stones.push(s); return s;
}
function demoScene(name) {
  game.stones = []; game.throwIndex = 2; game.phase = 'aim';
  if (name === 'aim') {
    placeStone('yellow', 742, 238); placeStone('red', 640, 322);
    game.aimAngle = -0.045; game.power = 64; game.spin = 1;
  } else if (name === 'house') {
    placeStone('red', 792, 268); placeStone('yellow', 838, 306);
    placeStone('red', 756, 330); placeStone('yellow', 690, 252);
    placeStone('red', 612, 300);
    game.firstTeam = 'yellow'; game.throwIndex = 5; game.phase = 'aim'; game.aimAngle = 0.03; game.power = 88; game.spin = -1;
    els.lastShot.textContent = 'Red is shot stone. Takeout weight is on — clear the yellow guard.';
  } else if (name === 'sweep') {
    placeStone('yellow', 800, 292); placeStone('red', 748, 246);
    const s = placeStone('red', 560, 262);
    s.vx = 210; s.vy = 6; s.spin = 1;
    game.movingStone = s; game.phase = 'sliding'; game.sweeping = true; game.sweepPhase = 2.2;
    setStatus('Stone away! <b>Hold mouse or Space to sweep</b> it farther and straighter.');
  } else if (name === 'score') {
    placeStone('red', 798, 272); placeStone('red', 826, 300);
    placeStone('yellow', 852, 258); placeStone('yellow', 742, 322);
    game.endScores = [{ red: 2, yellow: 0 }, { red: 0, yellow: 1 }];
    game.totals = { red: 2, yellow: 1 }; game.end = 3;
    showBanner('End 2: Red 0 · Yellow 1');
    els.lastShot.textContent = 'Yellow steals one. Red leads the match 2–1 heading into end 3.';
  }
  refreshUi();
}
function selfTest() {
  const results = {};
  // 1. A draw-weight stone travels and stops near the house.
  const sim = simulateShot(-0.055, 64, 1);
  results.drawEnd = { x: Math.round(sim.end.x), y: Math.round(sim.end.y) };
  results.drawReachesHouse = dist(sim.end, HOUSE) < HOUSE.r + 40;
  // 2. Sweeping carries a stone farther than untouched ice.
  const run = (sweep) => {
    const s = { x: HACK.x, y: HACK.y, vx: 300, vy: 0, spin: 0, angle: 0 };
    for (let i = 0; i < 1200 && (s.vx || s.vy); i++) stepStone(s, 1 / 60, sweep);
    return Math.round(s.x);
  };
  results.sweepFarther = run(true) > run(false) + 80;
  // 3. Collision transfers momentum.
  const a = { x: 0, y: 0, vx: 200, vy: 0, spin: 1 }, b = { x: 30, y: 2, vx: 0, vy: 0, spin: 0 };
  collide(a, b);
  results.collision = b.vx > 120 && a.vx < 80;
  // 4. Scoring: two reds closer than the best yellow = 2 points.
  game.stones = [];
  placeStone('red', 800, 274); placeStone('red', 822, 298); placeStone('yellow', 856, 262);
  game.throwIndex = 8; game.end = 1; game.endScores = []; game.totals = { red: 0, yellow: 0 };
  scoreEnd();
  results.scoring = game.totals.red === 2 && game.totals.yellow === 0;
  results.pass = Object.values(results).every((v) => v === true || typeof v === 'object');
  document.title = `AUTOTEST ${JSON.stringify(results)}`;
  els.status.textContent = `Self-test: ${JSON.stringify(results)}`;
  return results;
}

const params = new URLSearchParams(location.search);
newMatch();
if (params.get('demo')) demoScene(params.get('demo'));
if (params.get('autotest')) selfTest();

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!params.get('demo')) update(dt);   // demo scenes stay frozen for screenshots
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.CurlingGame = { game, newMatch, deliver, simulateShot, selfTest, update, HOUSE, HACK };

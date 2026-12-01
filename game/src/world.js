// World state and simulation: terrain scatter, the day/night clock, player
// survival stats, gathering, building, wolf packs and scoring.
import { WORLD, PHASES, PLAYER, BUILDS, WOLF, CAMPFIRE, FOOD, SCORE } from './config.js';
import { makeRng } from './rng.js';
import { sfx } from './audio.js';

let nextId = 1;

export function createWorld(seed) {
  const rng = makeRng(seed);
  const world = {
    rng,
    seed,
    time: 0,
    day: 1,
    phaseIndex: 0,
    phaseTime: 0,
    mode: 'title',
    paused: false,
    player: {
      x: WORLD.width / 2,
      y: WORLD.height / 2,
      vx: 0,
      vy: 0,
      facing: 1,
      health: PLAYER.maxHealth,
      hunger: PLAYER.maxHunger,
      gatherTimer: 0,
      hurtFlash: 0,
      walkCycle: 0,
    },
    inventory: { wood: 0, stone: 0, berry: 0, meat: 0 },
    buildMode: null,
    trees: [],
    rocks: [],
    bushes: [],
    structures: [],
    wolves: [],
    drops: [],
    particles: [],
    floaters: [],
    decor: [],
    score: 0,
    stats: { gathered: 0, built: 0, wolfKills: 0, nightsSurvived: 0 },
    message: '',
    messageTimer: 0,
    nightSpawned: 0,
    wolvesToSpawn: 0,
    spawnTimer: 0,
    camera: { x: 0, y: 0 },
    shake: 0,
  };
  scatterWorld(world);
  return world;
}

function scatterWorld(world) {
  const { rng } = world;
  const cx = WORLD.width / 2;
  const cy = WORLD.height / 2;
  const farFromSpawn = (x, y, d) => Math.hypot(x - cx, y - cy) > d;
  const place = (minDist) => {
    for (let i = 0; i < 40; i++) {
      const x = rng.range(70, WORLD.width - 70);
      const y = rng.range(70, WORLD.height - 70);
      if (farFromSpawn(x, y, minDist)) return { x, y };
    }
    return { x: rng.range(70, WORLD.width - 70), y: rng.range(70, WORLD.height - 70) };
  };
  // A starter grove near spawn so the first minute always has work to do.
  world.trees.push(makeTree(cx + 90, cy - 40, rng));
  world.trees.push(makeTree(cx - 110, cy + 30, rng));
  world.rocks.push(makeRock(cx + 40, cy + 110, rng));
  world.bushes.push(makeBush(cx - 60, cy - 105, rng));
  for (let i = 0; i < 130; i++) {
    const p = place(150);
    world.trees.push(makeTree(p.x, p.y, rng));
  }
  for (let i = 0; i < 55; i++) {
    const p = place(140);
    world.rocks.push(makeRock(p.x, p.y, rng));
  }
  for (let i = 0; i < 42; i++) {
    const p = place(130);
    world.bushes.push(makeBush(p.x, p.y, rng));
  }
  for (let i = 0; i < 260; i++) {
    world.decor.push({
      kind: rng.pick(['grass', 'grass', 'grass', 'flower', 'pebble', 'tuft']),
      x: rng.range(20, WORLD.width - 20),
      y: rng.range(20, WORLD.height - 20),
      s: rng.range(0.7, 1.5),
      hue: rng.next(),
    });
  }
  // A pond in the north-west gives the map a landmark.
  world.pond = { x: WORLD.width * 0.22, y: WORLD.height * 0.24, rx: 190, ry: 110 };
}

function makeTree(x, y, rng) {
  return { id: nextId++, kind: 'tree', x, y, hp: 4, maxHp: 4, r: 17, sway: rng.range(0, Math.PI * 2), shake: 0 };
}
function makeRock(x, y, rng) {
  return { id: nextId++, kind: 'rock', x, y, hp: 4, maxHp: 4, r: 16, seed: rng.range(0, 10), shake: 0 };
}
function makeBush(x, y, rng) {
  return { id: nextId++, kind: 'bush', x, y, hp: 2, maxHp: 2, r: 15, berries: rng.int(2, 3), sway: rng.range(0, Math.PI * 2), shake: 0 };
}

export function currentPhase(world) {
  return PHASES[world.phaseIndex];
}

// 0 at midday, 1 at deep night; dusk/dawn interpolate for smooth lighting.
export function darkness(world) {
  const phase = currentPhase(world);
  const t = world.phaseTime / phase.seconds;
  if (phase.name === 'day') return 0;
  if (phase.name === 'night') return 1;
  if (phase.name === 'dusk') return t;
  return 1 - t;
}

export function setMessage(world, text, seconds = 3.2) {
  world.message = text;
  world.messageTimer = seconds;
}

export function startGame(world) {
  world.mode = 'playing';
  setMessage(world, 'Gather wood and stone before dark. Build with 1-3.', 5);
}

function advanceClock(world, dt) {
  world.phaseTime += dt;
  const phase = currentPhase(world);
  if (world.phaseTime < phase.seconds) return;
  world.phaseTime = 0;
  world.phaseIndex = (world.phaseIndex + 1) % PHASES.length;
  const next = currentPhase(world);
  if (next.name === 'night') {
    world.wolvesToSpawn = 2 + world.day * 2;
    world.nightSpawned = 0;
    world.spawnTimer = 0;
    setMessage(world, `Night ${world.day} — the pack is coming. Stay by the fire.`, 4.5);
    sfx.nightSting();
    sfx.growl();
  } else if (next.name === 'dawn') {
    world.stats.nightsSurvived++;
    world.score += SCORE.perNightSurvived;
    world.wolves.length = 0;
    setMessage(world, 'Dawn. You survived the night.', 4);
    sfx.dawnSting();
  } else if (next.name === 'day') {
    world.day++;
    setMessage(world, `Day ${world.day}. Gather, build, eat.`, 4);
  } else if (next.name === 'dusk') {
    setMessage(world, 'Dusk. Finish your walls.', 3.5);
  }
}

function spawnWolves(world, dt) {
  if (currentPhase(world).name !== 'night' || world.wolvesToSpawn <= 0) return;
  world.spawnTimer -= dt;
  if (world.spawnTimer > 0) return;
  world.spawnTimer = 2.4;
  const pack = Math.min(world.wolvesToSpawn, world.rng.int(1, 3));
  const angle = world.rng.range(0, Math.PI * 2);
  const dist = world.rng.range(520, 640);
  for (let i = 0; i < pack; i++) {
    const x = clamp(world.player.x + Math.cos(angle) * dist + world.rng.range(-50, 50), 30, WORLD.width - 30);
    const y = clamp(world.player.y + Math.sin(angle) * dist + world.rng.range(-50, 50), 30, WORLD.height - 30);
    world.wolves.push({
      id: nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      hp: WOLF.hp + world.day * 3,
      maxHp: WOLF.hp + world.day * 3,
      biteTimer: 0,
      legCycle: world.rng.range(0, 6),
      flash: 0,
      facing: 1,
    });
    world.wolvesToSpawn--;
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function movePlayer(world, input, dt) {
  const p = world.player;
  let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx !== 0 && dy !== 0) {
    dx *= Math.SQRT1_2;
    dy *= Math.SQRT1_2;
  }
  p.vx = dx * PLAYER.speed;
  p.vy = dy * PLAYER.speed;
  if (dx !== 0) p.facing = dx > 0 ? 1 : -1;
  p.x = clamp(p.x + p.vx * dt, PLAYER.radius, WORLD.width - PLAYER.radius);
  p.y = clamp(p.y + p.vy * dt, PLAYER.radius, WORLD.height - PLAYER.radius);
  if (dx !== 0 || dy !== 0) p.walkCycle += dt * 11;
  // Solid structures and trees push the player out.
  for (const s of world.structures) {
    if (s.kind === 'trap') continue;
    pushOut(p, s.x, s.y, PLAYER.radius + s.r * 0.8);
  }
  for (const t of world.trees) pushOut(p, t.x, t.y, PLAYER.radius + 9);
  for (const r of world.rocks) pushOut(p, r.x, r.y, PLAYER.radius + 10);
}

function pushOut(body, x, y, minDist) {
  const dx = body.x - x;
  const dy = body.y - y;
  const d = Math.hypot(dx, dy);
  if (d > 0.001 && d < minDist) {
    body.x = x + (dx / d) * minDist;
    body.y = y + (dy / d) * minDist;
  }
}

function survivalStats(world, dt) {
  const p = world.player;
  p.hunger = Math.max(0, p.hunger - PLAYER.hungerPerSecond * dt);
  if (p.hunger <= 0) p.health -= PLAYER.starveDamagePerSecond * dt;
  let nearFire = false;
  for (const s of world.structures) {
    if (s.kind !== 'campfire') continue;
    if (Math.hypot(p.x - s.x, p.y - s.y) < CAMPFIRE.healRadius) nearFire = true;
  }
  if (nearFire && p.hunger > 15) p.health = Math.min(PLAYER.maxHealth, p.health + CAMPFIRE.healPerSecond * dt);
  p.hurtFlash = Math.max(0, p.hurtFlash - dt * 3);
  p.gatherTimer = Math.max(0, p.gatherTimer - dt);
  if (p.health <= 0) {
    p.health = 0;
    world.mode = 'over';
    sfx.gameOver();
  }
}

function updateWolves(world, dt) {
  const p = world.player;
  for (const wolf of world.wolves) {
    const dx = p.x - wolf.x;
    const dy = p.y - wolf.y;
    const dist = Math.hypot(dx, dy) || 1;
    wolf.facing = dx > 0 ? 1 : -1;
    wolf.vx = (dx / dist) * WOLF.speed;
    wolf.vy = (dy / dist) * WOLF.speed;
    wolf.x += wolf.vx * dt;
    wolf.y += wolf.vy * dt;
    wolf.legCycle += dt * 13;
    wolf.biteTimer = Math.max(0, wolf.biteTimer - dt);
    wolf.flash = Math.max(0, wolf.flash - dt * 4);
    for (const s of world.structures) {
      if (s.kind === 'wall') pushOut(wolf, s.x, s.y, WOLF.radius + s.r * 0.85);
      if (s.kind === 'campfire') {
        const d = Math.hypot(wolf.x - s.x, wolf.y - s.y);
        if (d < CAMPFIRE.burnRadius) hurtWolf(world, wolf, WOLF.fireDamagePerSecond * dt, true);
      }
      if (s.kind === 'trap') {
        const d = Math.hypot(wolf.x - s.x, wolf.y - s.y);
        if (d < s.r + WOLF.radius * 0.5) hurtWolf(world, wolf, WOLF.trapDamagePerSecond * dt, false);
      }
    }
    if (dist < WOLF.radius + PLAYER.radius + 4 && wolf.biteTimer <= 0) {
      wolf.biteTimer = WOLF.biteCooldown;
      p.health -= WOLF.biteDamage;
      p.hurtFlash = 1;
      world.shake = Math.min(8, world.shake + 4);
      addFloater(world, p.x, p.y - 26, `-${WOLF.biteDamage}`, '#ff7a6b');
      sfx.hurt();
    }
  }
  world.wolves = world.wolves.filter((w) => w.hp > 0);
}

function hurtWolf(world, wolf, amount, byFire) {
  if (wolf.hp <= 0) return;
  wolf.hp -= amount;
  wolf.flash = 1;
  if (byFire && world.rng.next() < 0.3) {
    world.particles.push({
      kind: 'spark', x: wolf.x + world.rng.range(-8, 8), y: wolf.y + world.rng.range(-8, 8),
      vx: world.rng.range(-15, 15), vy: world.rng.range(-45, -15), life: 0.4, maxLife: 0.4,
    });
  }
  if (wolf.hp <= 0) {
    world.stats.wolfKills++;
    world.score += SCORE.perWolfKill;
    world.drops.push({ id: nextId++, kind: 'meat', x: wolf.x, y: wolf.y, bob: world.rng.range(0, 6) });
    addFloater(world, wolf.x, wolf.y - 20, 'Wolf down', '#ffd76a');
    sfx.wolfDie();
  }
}

function updateDrops(world) {
  const p = world.player;
  world.drops = world.drops.filter((d) => {
    if (Math.hypot(p.x - d.x, p.y - d.y) < PLAYER.radius + 16) {
      world.inventory[d.kind]++;
      addFloater(world, p.x, p.y - 24, `+1 ${d.kind}`, '#bfe8a8');
      sfx.pick();
      return false;
    }
    return true;
  });
}

function updateFx(world, dt) {
  for (const pt of world.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += (pt.kind === 'leaf' ? 60 : -30) * dt;
  }
  world.particles = world.particles.filter((pt) => pt.life > 0);
  for (const f of world.floaters) {
    f.life -= dt;
    f.y -= 26 * dt;
  }
  world.floaters = world.floaters.filter((f) => f.life > 0);
  for (const t of world.trees) t.shake = Math.max(0, t.shake - dt * 5);
  for (const r of world.rocks) r.shake = Math.max(0, r.shake - dt * 5);
  for (const b of world.bushes) b.shake = Math.max(0, b.shake - dt * 5);
  world.messageTimer = Math.max(0, world.messageTimer - dt);
  world.shake = Math.max(0, world.shake - dt * 18);
  // Campfire embers drift up constantly.
  for (const s of world.structures) {
    if (s.kind === 'campfire' && world.rng.next() < 0.35) {
      world.particles.push({
        kind: 'ember', x: s.x + world.rng.range(-7, 7), y: s.y - 6,
        vx: world.rng.range(-8, 8), vy: world.rng.range(-38, -18), life: world.rng.range(0.5, 1.1), maxLife: 1.1,
      });
    }
  }
}

export function addFloater(world, x, y, text, color) {
  world.floaters.push({ x, y, text, color, life: 1.15 });
}

export function burst(world, x, y, kind, count) {
  for (let i = 0; i < count; i++) {
    world.particles.push({
      kind, x, y,
      vx: world.rng.range(-70, 70), vy: world.rng.range(-90, -10),
      life: world.rng.range(0.35, 0.8), maxLife: 0.8,
    });
  }
}

export function updateWorld(world, input, dt) {
  if (world.mode !== 'playing' || world.paused) return;
  world.time += dt;
  world.score += SCORE.perSecondAlive * dt;
  advanceClock(world, dt);
  spawnWolves(world, dt);
  movePlayer(world, input, dt);
  survivalStats(world, dt);
  updateWolves(world, dt);
  updateDrops(world);
  updateFx(world, dt);
}

// ---- player actions ----

export function gatherAt(world, wx, wy) {
  const p = world.player;
  if (p.gatherTimer > 0) return false;
  const targets = [...world.trees, ...world.rocks, ...world.bushes]
    .filter((t) => Math.hypot(t.x - wx, t.y - wy) < t.r + 14)
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  const target = targets[0];
  if (!target) return false;
  if (Math.hypot(target.x - p.x, target.y - p.y) > PLAYER.reach) {
    setMessage(world, 'Too far — walk closer.', 1.6);
    return false;
  }
  p.gatherTimer = PLAYER.gatherCooldown;
  p.facing = target.x >= p.x ? 1 : -1;
  target.shake = 1;
  target.hp--;
  if (target.kind === 'tree') {
    sfx.chop();
    burst(world, target.x, target.y - 14, 'leaf', 5);
    grant(world, 'wood', 1, target);
    if (target.hp <= 0) {
      grant(world, 'wood', 2, target);
      world.trees = world.trees.filter((t) => t !== target);
    }
  } else if (target.kind === 'rock') {
    sfx.mine();
    burst(world, target.x, target.y - 6, 'chip', 5);
    grant(world, 'stone', 1, target);
    if (target.hp <= 0) {
      grant(world, 'stone', 1, target);
      world.rocks = world.rocks.filter((r) => r !== target);
    }
  } else {
    sfx.pick();
    burst(world, target.x, target.y - 8, 'leaf', 3);
    grant(world, 'berry', 1, target);
    if (target.hp <= 0) {
      target.hp = target.maxHp;
      target.berries = 0;
      setMessage(world, 'The bush needs time to regrow berries.', 2);
    }
  }
  return true;
}

function grant(world, kind, amount, at) {
  world.inventory[kind] += amount;
  world.stats.gathered += amount;
  world.score += SCORE.perGather * amount;
  addFloater(world, at.x, at.y - 30, `+${amount} ${kind}`, '#ffe9a8');
}

export function canAfford(world, kind) {
  const cost = BUILDS[kind].cost;
  return Object.entries(cost).every(([res, n]) => world.inventory[res] >= n);
}

export function costText(kind) {
  return Object.entries(BUILDS[kind].cost)
    .map(([res, n]) => `${n} ${res}`)
    .join(' + ');
}

export function placeBuild(world, wx, wy) {
  const kind = world.buildMode;
  if (!kind) return false;
  const spec = BUILDS[kind];
  if (!canAfford(world, kind)) {
    setMessage(world, `Need ${costText(kind)} for a ${spec.name}.`, 2.4);
    sfx.deny();
    return false;
  }
  if (Math.hypot(wx - world.player.x, wy - world.player.y) > PLAYER.reach + 40) {
    setMessage(world, 'Build closer to you.', 1.8);
    return false;
  }
  const blocked = [...world.structures, ...world.trees, ...world.rocks]
    .some((s) => Math.hypot(s.x - wx, s.y - wy) < s.r + spec.radius * 0.7);
  if (blocked) {
    setMessage(world, 'Blocked there.', 1.6);
    sfx.deny();
    return false;
  }
  for (const [res, n] of Object.entries(spec.cost)) world.inventory[res] -= n;
  world.structures.push({
    id: nextId++, kind, x: wx, y: wy, r: spec.radius, hp: spec.hp, maxHp: spec.hp,
    flicker: world.rng.range(0, 6),
  });
  world.stats.built++;
  world.score += SCORE.perBuild;
  addFloater(world, wx, wy - 26, spec.name, '#ffd76a');
  burst(world, wx, wy, 'chip', 6);
  sfx.build();
  if (!canAfford(world, kind)) world.buildMode = null;
  return true;
}

export function eatFood(world) {
  const p = world.player;
  const kind = world.inventory.meat > 0 ? 'meat' : world.inventory.berry > 0 ? 'berry' : null;
  if (!kind) {
    setMessage(world, 'No food. Pick berries or hunt wolves.', 2.2);
    sfx.deny();
    return false;
  }
  world.inventory[kind]--;
  p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD[kind].hunger);
  p.health = Math.min(PLAYER.maxHealth, p.health + FOOD[kind].health);
  addFloater(world, p.x, p.y - 26, `Ate ${kind}`, '#bfe8a8');
  sfx.eat();
  return true;
}

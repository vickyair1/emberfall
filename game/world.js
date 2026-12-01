// EMBERFALL — the simulation. Everything that decides what happens lives here:
// the seeded layout of the wilds, the survivor's movement and axe work, hunger
// and healing, building, and the wolf packs that come with the dark. The
// renderer only paints state; input only reports intent. One step() call
// advances the world by a fixed slice of time and hands back a bitmask of
// events so the loop can play the matching sounds.
//
// Determinism: the layout comes from createRandom(seed), and every later
// random choice (where a wolf slips in, where meat lands) draws from a second
// stream derived from the same seed. Same seed plus same inputs therefore
// replays the same game, which is what the screenshot scenes rely on.
import {
  BUILD,
  CYCLE_SECONDS,
  DAY_CYCLE,
  FOOD,
  PLAYER,
  RESOURCE,
  SCORE,
  WOLF,
  WORLD,
} from './config.js';
import { createRandom, range } from './random.js';

// Event flags returned by step(). The loop maps each bit to a sound; keeping
// them as a mask lets one step report a swing, a gather and a kill together.
export const EVENT_SWING = 1;
export const EVENT_GATHER = 2;
export const EVENT_EAT = 4;
export const EVENT_HURT = 8;
export const EVENT_KILL = 16;
export const EVENT_BUILD = 32;
export const EVENT_NIGHT = 64;
export const EVENT_OVER = 128;

/**
 * The pond in the north-west of the wilds: an ellipse nothing spawns in,
 * nothing is built in, and neither survivor nor wolf wades through.
 */
export const POND = { x: 470, y: 360, rx: 225, ry: 135 };

// ---- tuning that belongs to the simulation rather than the shared config ----

/** Where the survivor wakes up: the dirt clearing at the world's centre. */
const SPAWN = { x: WORLD.width / 2, y: WORLD.height / 2 };

/** Nothing solid is placed closer than this to the spawn clearing's heart. */
const CLEARING_RADIUS = 150;

/** Light level at the darkest point of the night (1 is full daylight). */
const NIGHT_LIGHT = 0.15;

/** Collision radii for the things that block a walking body. */
const TREE_RADIUS = 15;
const ROCK_RADIUS_FACTOR = 0.75;
const FIRE_RADIUS = 22;
const WALL_HALF = { x: 32, y: 12 };

/** Extra reach the axe gets from the target's own bulk when testing a hit. */
const TREE_REACH = 14;
const BUSH_REACH = 16;

/** How far from the survivor a structure may be placed, and how close. */
const PLACE_MAX_RANGE = 240;
const PLACE_MIN_RANGE = 34;

/** Minimum centre-to-centre gaps when placing a structure. */
const PLACE_GAP = { tree: 42, rock: 42, bush: 36, structure: 56 };

/** Wolf pack pacing: first wolf this long after nightfall, then one per gap. */
const FIRST_WOLF_DELAY = 1;
const WOLF_SPAWN_GAP = 5;
/** A fresh wolf never materialises closer than this to the survivor. */
const WOLF_SPAWN_MIN_DIST = 450;

/** Meat is picked up by walking over it; this is the grab distance. */
const DROP_GRAB = PLAYER.radius + 14;

/** Floating text lives this long and drifts upward as it fades. */
const FLOAT_LIFE = 1.1;
const FLOAT_RISE = 30;

/** Banner text (nightfall, daybreak) stays up for this many seconds. */
const BANNER_SECONDS = 3;

/** Shake and flash decays, per second. */
const SHAKE_DECAY = 3;
const FLASH_SECONDS = 0.15;

/** Walk-cycle speed: radians of bob per second while moving. */
const WALK_RATE = 11;

/** How hard a landed axe hit shoves a wolf back. */
const WOLF_KNOCKBACK = 26;

/** A wolf bites a wall it is pressed against; this is the contact slack. */
const WALL_BITE_SLACK = 6;

/** Spike traps only bite wolves standing on them: their footprint radius. */
const SPIKE_RADIUS = 26;

// ---- small geometry helpers ----

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/** Smallest signed angle from `from` to `to`, in (-PI, PI]. */
function angleGap(from, to) {
  let gap = (to - from) % (Math.PI * 2);
  if (gap > Math.PI) gap -= Math.PI * 2;
  if (gap < -Math.PI) gap += Math.PI * 2;
  return gap;
}

/** Ellipse test for the pond, scaled: 1 is the shoreline itself. */
function pondFactor(x, y) {
  const dx = (x - POND.x) / POND.rx;
  const dy = (y - POND.y) / POND.ry;
  return dx * dx + dy * dy;
}

function inPond(x, y, scale = 1) {
  return pondFactor(x, y) < scale * scale;
}

/**
 * Push a circle of `radius` centred at (x, y) out of the pond ellipse.
 * Returns the corrected position; used for both survivor and wolves.
 */
function pushOutOfPond(x, y, radius) {
  const grow = 1 + radius / Math.min(POND.rx, POND.ry);
  if (!inPond(x, y, grow)) return { x, y };
  // Walk from the pond's centre through the point out to the shoreline.
  let dx = x - POND.x;
  let dy = y - POND.y;
  if (dx === 0 && dy === 0) dx = 1;
  const f = Math.sqrt(pondFactor(x, y)) || 0.001;
  const target = grow / f;
  return { x: POND.x + dx * target, y: POND.y + dy * target };
}

/** Push a circle out of another circle; returns the corrected position. */
function pushOutOfCircle(x, y, radius, cx, cy, cr) {
  const d = dist(x, y, cx, cy);
  const min = radius + cr;
  if (d >= min) return { x, y };
  if (d === 0) return { x: cx + min, y };
  const push = min / d;
  return { x: cx + (x - cx) * push, y: cy + (y - cy) * push };
}

/** Push a circle out of an axis-aligned box (the wooden wall's footprint). */
function pushOutOfBox(x, y, radius, cx, cy, halfX, halfY) {
  const nearX = clamp(x, cx - halfX, cx + halfX);
  const nearY = clamp(y, cy - halfY, cy + halfY);
  const d = dist(x, y, nearX, nearY);
  if (d >= radius) return { x, y };
  if (d > 0) {
    const push = radius / d;
    return { x: nearX + (x - nearX) * push, y: nearY + (y - nearY) * push };
  }
  // Centre inside the box: leave by the shallowest side.
  const left = x - (cx - halfX);
  const right = cx + halfX - x;
  const top = y - (cy - halfY);
  const bottom = cy + halfY - y;
  const shallow = Math.min(left, right, top, bottom);
  if (shallow === left) return { x: cx - halfX - radius, y };
  if (shallow === right) return { x: cx + halfX + radius, y };
  if (shallow === top) return { x, y: cy - halfY - radius };
  return { x, y: cy + halfY + radius };
}

// ---- world generation ----

/**
 * Scatter `count` points over the world with rejection sampling: each point
 * keeps `gap` from the points already in `placed` (and from its own kind),
 * stays out of the pond and the spawn clearing, and keeps a margin from the
 * world's edge. Deterministic for a given random stream.
 */
function scatter(random, count, gap, margin, placed) {
  const points = [];
  let guard = count * 60;
  while (points.length < count && guard > 0) {
    guard -= 1;
    const x = range(random, margin, WORLD.width - margin);
    const y = range(random, margin, WORLD.height - margin);
    if (inPond(x, y, 1.12)) continue;
    if (dist(x, y, SPAWN.x, SPAWN.y) < CLEARING_RADIUS) continue;
    let clear = true;
    for (const p of points) {
      if (dist(x, y, p.x, p.y) < gap) { clear = false; break; }
    }
    if (clear) {
      for (const p of placed) {
        if (dist(x, y, p.x, p.y) < gap * 0.8) { clear = false; break; }
      }
    }
    if (clear) points.push({ x, y });
  }
  return points;
}

/**
 * Build the static layout for a seed: ground decoration first (it may sit
 * anywhere, including under trees), then the harvestable things, each kind
 * keeping its distance from the kinds placed before it.
 */
function generateLayout(seed) {
  const random = createRandom(seed);

  // Ground decoration: broad grass patches, grass tufts, and flowers. These
  // are pure scenery, so they only avoid the pond and the dirt clearing.
  const patches = [];
  for (let i = 0; i < 46; i += 1) {
    patches.push({
      x: range(random, 0, WORLD.width),
      y: range(random, 0, WORLD.height),
      r: range(random, 90, 210),
      dark: random() < 0.5,
    });
  }
  const tufts = [];
  for (let i = 0; i < 110; i += 1) {
    const x = range(random, 12, WORLD.width - 12);
    const y = range(random, 12, WORLD.height - 12);
    if (inPond(x, y, 1.02)) continue;
    tufts.push({ x, y });
  }
  const flowers = [];
  for (let i = 0; i < 60; i += 1) {
    const x = range(random, 12, WORLD.width - 12);
    const y = range(random, 12, WORLD.height - 12);
    if (inPond(x, y, 1.02)) continue;
    flowers.push({ x, y, hue: random() });
  }

  // Harvestables. Trees are the staple (walls and fires eat wood), rocks
  // next, berry bushes sparsest because they regrow.
  const trees = scatter(random, 54, 104, 46, []).map((p) => ({
    x: p.x,
    y: p.y,
    hp: RESOURCE.treeHp,
    sway: range(random, 0, Math.PI * 2),
    shake: 0,
  }));
  const rocks = scatter(random, 36, 92, 46, trees).map((p) => ({
    x: p.x,
    y: p.y,
    hp: RESOURCE.rockHp,
    size: range(random, 14, 24),
    shake: 0,
  }));
  const bushes = scatter(random, 15, 72, 46, [...trees, ...rocks]).map((p) => ({
    x: p.x,
    y: p.y,
    berries: RESOURCE.bushBerries,
    regrow: 0,
  }));

  return { patches, tufts, flowers, trees, rocks, bushes };
}

// ---- the clock ----

/** Which named stretch of the cycle a moment belongs to. */
function phaseAt(dayTime) {
  if (dayTime < DAY_CYCLE.day) return 'day';
  if (dayTime < DAY_CYCLE.day + DAY_CYCLE.dusk) return 'dusk';
  if (dayTime < DAY_CYCLE.day + DAY_CYCLE.dusk + DAY_CYCLE.night) return 'night';
  return 'dawn';
}

/** Ambient light for a moment: full by day, NIGHT_LIGHT by night, eased between. */
function lightAt(dayTime) {
  const phase = phaseAt(dayTime);
  if (phase === 'day') return 1;
  if (phase === 'night') return NIGHT_LIGHT;
  if (phase === 'dusk') {
    const t = (dayTime - DAY_CYCLE.day) / DAY_CYCLE.dusk;
    return 1 - (1 - NIGHT_LIGHT) * t;
  }
  const dawnStart = DAY_CYCLE.day + DAY_CYCLE.dusk + DAY_CYCLE.night;
  const t = (dayTime - dawnStart) / DAY_CYCLE.dawn;
  return NIGHT_LIGHT + (1 - NIGHT_LIGHT) * t;
}

/** How many wolves tonight's pack holds for the given day number. */
function packSize(day) {
  return Math.min(WOLF.packCap, WOLF.packBase + day);
}

/** A wolf's pace on the given night: faster every night, to a ceiling. */
function wolfSpeed(day) {
  return Math.min(WOLF.maxSpeed, WOLF.speed + WOLF.speedPerNight * (day - 1));
}

// ---- the world object ----

/**
 * Create a world for `seed`. The returned object exposes the live `state`
 * (read by the renderer and the screenshot autopilot), `step(dt, input)`
 * to advance the simulation, `reset()` to start over on the same seed, and
 * `canPlace(kind, x, y)` for the build ghost. Input fields: mx/my movement,
 * aimX/aimY world-space aim, swing/eat/place/cancel one-shots, selectBuild
 * (a BUILD kind or null), placeX/placeY. Missing fields default to idle.
 */
export function createWorld(seed) {
  // Runtime randomness (wolf arrivals, meat scatter) draws from its own
  // stream so the layout stream above is never perturbed mid-game.
  let simRandom = createRandom((seed ^ 0x9e3779b9) | 0);
  let spawnTimer = 0;

  const state = {
    time: 0,
    day: 1,
    dayTime: 0,
    phase: 'day',
    light: 1,
    score: 0,
    kills: 0,
    gathered: 0,
    built: 0,
    over: false,
    banner: null,
    blueprint: null,
    inv: { wood: 0, stone: 0, berry: 0, meat: 0 },
    player: {
      x: SPAWN.x,
      y: SPAWN.y,
      hp: PLAYER.maxHp,
      hunger: PLAYER.maxHunger,
      facing: -Math.PI / 2,
      moving: false,
      walkPhase: 0,
      swingT: 0,
      invuln: 0,
    },
    patches: [],
    tufts: [],
    flowers: [],
    trees: [],
    rocks: [],
    bushes: [],
    structures: [],
    wolves: [],
    drops: [],
    floats: [],
    wolvesTonight: 0,
    wolvesSpawned: 0,
  };

  /** Restore the opening position: same seed, same layout, fresh survivor. */
  function reset() {
    const layout = generateLayout(seed);
    state.patches = layout.patches;
    state.tufts = layout.tufts;
    state.flowers = layout.flowers;
    state.trees = layout.trees;
    state.rocks = layout.rocks;
    state.bushes = layout.bushes;
    state.structures = [];
    state.wolves = [];
    state.drops = [];
    state.floats = [];
    state.time = 0;
    state.day = 1;
    state.dayTime = 0;
    state.phase = 'day';
    state.light = 1;
    state.score = 0;
    state.kills = 0;
    state.gathered = 0;
    state.built = 0;
    state.over = false;
    state.blueprint = null;
    state.inv = { wood: 0, stone: 0, berry: 0, meat: 0 };
    state.player = {
      x: SPAWN.x,
      y: SPAWN.y,
      hp: PLAYER.maxHp,
      hunger: PLAYER.maxHunger,
      facing: -Math.PI / 2,
      moving: false,
      walkPhase: 0,
      swingT: 0,
      invuln: 0,
    };
    state.wolvesTonight = 0;
    state.wolvesSpawned = 0;
    spawnTimer = 0;
    simRandom = createRandom((seed ^ 0x9e3779b9) | 0);
    showBanner('Day 1', 'Gather wood, stone and berries before dark.');
  }

  /** Put a banner up: big line, small line, gone after BANNER_SECONDS. */
  function showBanner(text, sub) {
    state.banner = { text, sub, t: BANNER_SECONDS };
  }

  /** A little rising label: "+1" over a felled tree, "+25" over a wolf. */
  function spawnFloat(x, y, text, color) {
    state.floats.push({ x, y, text, color, life: FLOAT_LIFE });
  }

  /**
   * Whether `kind` may be built at (x, y): inside the world with a margin,
   * within reach of the survivor but not under their feet, clear of the
   * pond, and not overlapping anything already standing there. Affordability
   * is the caller's check (the ghost shows it separately).
   */
  function canPlace(kind, x, y) {
    if (!BUILD[kind]) return false;
    if (x < 36 || x > WORLD.width - 36 || y < 36 || y > WORLD.height - 36) return false;
    const reach = dist(x, y, state.player.x, state.player.y);
    if (reach > PLACE_MAX_RANGE || reach < PLACE_MIN_RANGE) return false;
    if (inPond(x, y, 1.08)) return false;
    for (const t of state.trees) if (dist(x, y, t.x, t.y) < PLACE_GAP.tree) return false;
    for (const r of state.rocks) if (dist(x, y, r.x, r.y) < PLACE_GAP.rock) return false;
    for (const b of state.bushes) if (dist(x, y, b.x, b.y) < PLACE_GAP.bush) return false;
    for (const s of state.structures) if (dist(x, y, s.x, s.y) < PLACE_GAP.structure) return false;
    return true;
  }

  /**
   * Resolve a walking body's collisions: world bounds, the pond, trees,
   * rocks, campfires and walls all push the body out. Bushes and spike
   * traps are walked through. Mutates and returns the body.
   */
  function collide(body, radius) {
    body.x = clamp(body.x, radius, WORLD.width - radius);
    body.y = clamp(body.y, radius, WORLD.height - radius);
    const pond = pushOutOfPond(body.x, body.y, radius);
    body.x = pond.x;
    body.y = pond.y;
    for (const t of state.trees) {
      const p = pushOutOfCircle(body.x, body.y, radius, t.x, t.y, TREE_RADIUS);
      body.x = p.x;
      body.y = p.y;
    }
    for (const r of state.rocks) {
      const p = pushOutOfCircle(body.x, body.y, radius, r.x, r.y, r.size * ROCK_RADIUS_FACTOR);
      body.x = p.x;
      body.y = p.y;
    }
    for (const s of state.structures) {
      if (s.kind === 'fire') {
        const p = pushOutOfCircle(body.x, body.y, radius, s.x, s.y, FIRE_RADIUS);
        body.x = p.x;
        body.y = p.y;
      } else if (s.kind === 'wall') {
        const p = pushOutOfBox(body.x, body.y, radius, s.x, s.y, WALL_HALF.x, WALL_HALF.y);
        body.x = p.x;
        body.y = p.y;
      }
    }
    return body;
  }

  /** The nearest lit campfire to a point, or null when none is built. */
  function nearestFire(x, y) {
    let best = null;
    let bestDist = Infinity;
    for (const s of state.structures) {
      if (s.kind !== 'fire') continue;
      const d = dist(x, y, s.x, s.y);
      if (d < bestDist) { bestDist = d; best = s; }
    }
    return best;
  }

  // ---- the survivor ----

  /** Hurt the survivor, honouring the brief invulnerability after a bite. */
  function hurtPlayer(amount, events) {
    const p = state.player;
    if (p.invuln > 0 || state.over) return events;
    p.hp -= amount;
    p.invuln = PLAYER.invulnerable;
    spawnFloat(p.x, p.y - 26, `-${amount}`, '#e5484d');
    return events | EVENT_HURT;
  }

  /**
   * Resolve one axe swing. The blade sweeps an arc: every wolf caught in it
   * takes the blow (the swing is as much defence as labour), and the nearest
   * harvestable thing in reach sheds its resource — a tree or rock a point
   * of health and a yield, a bush a berry. Returns the events produced.
   */
  function resolveSwing(events) {
    const p = state.player;

    function inArc(target, reach) {
      const d = dist(p.x, p.y, target.x, target.y);
      if (d > PLAYER.axeRange + reach) return -1;
      const ang = Math.atan2(target.y - p.y, target.x - p.x);
      if (Math.abs(angleGap(p.facing, ang)) > PLAYER.axeArc) return -1;
      return d;
    }

    for (const w of [...state.wolves]) {
      const d = inArc(w, WOLF.radius);
      if (d < 0) continue;
      w.hp -= PLAYER.axeDamage;
      w.flash = FLASH_SECONDS;
      // The blow shoves the wolf back along the swing's line.
      const push = d || 1;
      w.x += ((w.x - p.x) / push) * WOLF_KNOCKBACK;
      w.y += ((w.y - p.y) / push) * WOLF_KNOCKBACK;
      collide(w, WOLF.radius);
      if (w.hp <= 0) events |= killWolf(w);
    }

    let best = null;
    let bestDist = Infinity;
    let bestKind = null;
    function consider(kind, target, reach) {
      const d = inArc(target, reach);
      if (d >= 0 && d < bestDist) { bestDist = d; best = target; bestKind = kind; }
    }
    for (const t of state.trees) consider('tree', t, TREE_REACH);
    for (const r of state.rocks) consider('rock', r, r.size * ROCK_RADIUS_FACTOR);
    for (const b of state.bushes) if (b.berries > 0) consider('bush', b, BUSH_REACH);
    if (!best) return events;
    if (bestKind === 'tree') {
      best.hp -= 1;
      best.shake = 1;
      state.inv.wood += 1;
      if (best.hp <= 0) {
        state.inv.wood += RESOURCE.fellBonus;
        state.trees.splice(state.trees.indexOf(best), 1);
      }
      spawnFloat(best.x, best.y - 34, '+1', '#d9a05b');
    } else if (bestKind === 'rock') {
      best.hp -= 1;
      best.shake = 1;
      state.inv.stone += 1;
      if (best.hp <= 0) {
        state.inv.stone += RESOURCE.fellBonus;
        state.rocks.splice(state.rocks.indexOf(best), 1);
      }
      spawnFloat(best.x, best.y - 26, '+1', '#c9c9cf');
    } else {
      best.berries -= 1;
      state.inv.berry += 1;
      spawnFloat(best.x, best.y - 22, '+1', '#e5484d');
    }
    state.gathered += 1;
    state.score += SCORE.gather;
    return events | EVENT_GATHER;
  }

  /** A wolf dies: score, a float, and meat left where it fell. */
  function killWolf(wolf) {
    const at = state.wolves.indexOf(wolf);
    if (at >= 0) state.wolves.splice(at, 1);
    state.kills += 1;
    state.score += SCORE.kill;
    spawnFloat(wolf.x, wolf.y - 24, `+${SCORE.kill}`, '#ffd166');
    // Two cuts of meat, scattered a little so both read as separate pickups.
    state.drops.push({ x: wolf.x - 10, y: wolf.y + 4 });
    state.drops.push({ x: wolf.x + 11, y: wolf.y - 3 });
    return EVENT_KILL;
  }

  /** Eat the best food for the current hunger: meat when low, else a berry. */
  function eatFood(events) {
    const p = state.player;
    const inv = state.inv;
    let kind = null;
    if (p.hunger < 60 && inv.meat > 0) kind = 'meat';
    else if (inv.berry > 0) kind = 'berry';
    else if (inv.meat > 0) kind = 'meat';
    if (!kind) return events;
    inv[kind] -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD[kind].hunger);
    p.hp = Math.min(PLAYER.maxHp, p.hp + FOOD[kind].hp);
    spawnFloat(p.x, p.y - 26, `+${FOOD[kind].hunger}`, '#f2a33c');
    return events | EVENT_EAT;
  }

  /** Place the selected blueprint if the spot is legal and affordable. */
  function placeStructure(input, events) {
    const kind = state.blueprint;
    if (!kind) return events;
    const cost = BUILD[kind];
    if (state.inv.wood < cost.wood || state.inv.stone < cost.stone) return events;
    if (!canPlace(kind, input.placeX, input.placeY)) return events;
    state.inv.wood -= cost.wood;
    state.inv.stone -= cost.stone;
    state.structures.push({
      kind,
      x: input.placeX,
      y: input.placeY,
      hp: cost.hp,
      maxHp: cost.hp,
    });
    state.built += 1;
    state.score += SCORE.build;
    spawnFloat(input.placeX, input.placeY - 30, `+${SCORE.build}`, '#8fd0ff');
    return events | EVENT_BUILD;
  }

  /** Advance the survivor: aim, walk, swing, eat, build. */
  function updatePlayer(dt, input, events) {
    const p = state.player;

    if (input.aimX !== undefined && input.aimY !== undefined) {
      p.facing = Math.atan2(input.aimY - p.y, input.aimX - p.x);
    }

    const mx = input.mx || 0;
    const my = input.my || 0;
    p.moving = mx !== 0 || my !== 0;
    if (p.moving) {
      p.x += mx * PLAYER.speed * dt;
      p.y += my * PLAYER.speed * dt;
      p.walkPhase += dt * WALK_RATE;
      collide(p, PLAYER.radius);
    }

    if (p.swingT > 0) p.swingT -= dt;
    if (p.invuln > 0) p.invuln -= dt;

    if (input.swing && p.swingT <= 0) {
      p.swingT = PLAYER.swingSeconds;
      events |= EVENT_SWING;
      events = resolveSwing(events);
    }
    if (input.eat) events = eatFood(events);
    if (input.selectBuild) state.blueprint = input.selectBuild;
    if (input.cancel) state.blueprint = null;
    if (input.place) events = placeStructure(input, events);

    // Hunger drains steadily; an empty stomach starts eating health.
    p.hunger -= (PLAYER.maxHunger / PLAYER.hungerSeconds) * dt;
    if (p.hunger <= 0) {
      p.hunger = 0;
      p.hp -= PLAYER.starveDps * dt;
    }

    // Resting by a campfire knits wounds.
    const fire = nearestFire(p.x, p.y);
    if (fire && dist(p.x, p.y, fire.x, fire.y) <= BUILD.fire.healRadius) {
      p.hp = Math.min(PLAYER.maxHp, p.hp + BUILD.fire.healPerSecond * dt);
    }
    return events;
  }

  // ---- the wolves ----

  /**
   * A spawn point on a ring around the survivor: far enough to arrive as a
   * threat out of the dark, near enough that the pack actually reaches the
   * fight. Points are clamped into the world and retried when the clamp
   * would drop the wolf too close.
   */
  function wolfSpawnPoint() {
    const p = state.player;
    let fallback = { x: 40, y: 40 };
    let fallbackDist = -1;
    for (let tries = 0; tries < 16; tries += 1) {
      const ang = range(simRandom, 0, Math.PI * 2);
      const radius = range(simRandom, WOLF_SPAWN_MIN_DIST + 50, WOLF_SPAWN_MIN_DIST + 170);
      const x = clamp(p.x + Math.cos(ang) * radius, 40, WORLD.width - 40);
      const y = clamp(p.y + Math.sin(ang) * radius, 40, WORLD.height - 40);
      const d = dist(x, y, p.x, p.y);
      if (d > fallbackDist) { fallbackDist = d; fallback = { x, y }; }
      if (d >= WOLF_SPAWN_MIN_DIST && !inPond(x, y, 1.05)) return { x, y };
    }
    return fallback;
  }

  /** Let the night's pack in, one wolf at a time, until it is complete. */
  function updateSpawning(dt) {
    if (state.phase !== 'night') return;
    if (state.wolvesSpawned >= state.wolvesTonight) return;
    spawnTimer -= dt;
    if (spawnTimer > 0) return;
    spawnTimer = WOLF_SPAWN_GAP;
    const at = wolfSpawnPoint();
    state.wolves.push({
      x: at.x,
      y: at.y,
      hp: WOLF.hp,
      flash: 0,
      bite: 0,
    });
    state.wolvesSpawned += 1;
  }

  /**
   * One wolf's step: run at the survivor, keep out of campfire light the
   * survivor is not sheltering in, burn when the light catches it, suffer
   * spike traps, and bite whatever it is pressed against — survivor first,
   * then a wall in the way.
   */
  function updateWolf(dt, wolf, events) {
    const p = state.player;
    if (wolf.flash > 0) wolf.flash -= dt;
    if (wolf.bite > 0) wolf.bite -= dt;

    // Firelight burns, and a wolf will not cross a fire's keep-out ring
    // unless the survivor is sheltering inside it too.
    const fire = nearestFire(wolf.x, wolf.y);
    if (fire && dist(wolf.x, wolf.y, fire.x, fire.y) <= BUILD.fire.light) {
      wolf.hp -= WOLF.burnDps * dt;
      if (wolf.hp <= 0) return killWolf(wolf);
    }
    for (const s of state.structures) {
      if (s.kind !== 'spikes') continue;
      if (dist(wolf.x, wolf.y, s.x, s.y) <= SPIKE_RADIUS) {
        wolf.hp -= BUILD.spikes.dps * dt;
        if (wolf.hp <= 0) return killWolf(wolf);
      }
    }

    const toPlayer = dist(wolf.x, wolf.y, p.x, p.y);
    const speed = wolfSpeed(state.day);
    let vx = ((p.x - wolf.x) / (toPlayer || 1)) * speed;
    let vy = ((p.y - wolf.y) / (toPlayer || 1)) * speed;

    // Separation: pack-mates shove each other aside instead of stacking.
    for (const other of state.wolves) {
      if (other === wolf) continue;
      const d = dist(wolf.x, wolf.y, other.x, other.y);
      if (d > 0 && d < WOLF.radius * 2) {
        vx += ((wolf.x - other.x) / d) * speed * 0.5;
        vy += ((wolf.y - other.y) / d) * speed * 0.5;
      }
    }

    const beforeDist = dist(wolf.x, wolf.y, p.x, p.y);
    wolf.x += vx * dt;
    wolf.y += vy * dt;
    collide(wolf, WOLF.radius);

    // A wall the wolf cannot slide around gets bitten through: if it is
    // pressed against one and this step bought it no ground on the prey,
    // it turns its teeth on the timber instead.
    let pressedWall = null;
    for (const s of state.structures) {
      if (s.kind !== 'wall') continue;
      const nearX = clamp(wolf.x, s.x - WALL_HALF.x, s.x + WALL_HALF.x);
      const nearY = clamp(wolf.y, s.y - WALL_HALF.y, s.y + WALL_HALF.y);
      if (dist(wolf.x, wolf.y, nearX, nearY) <= WOLF.radius + WALL_BITE_SLACK) {
        pressedWall = s;
        break;
      }
    }
    if (pressedWall && dist(wolf.x, wolf.y, p.x, p.y) >= beforeDist - 0.5) {
      if (wolf.bite <= 0) {
        wolf.bite = WOLF.biteCooldown;
        pressedWall.hp -= WOLF.damage;
        if (pressedWall.hp <= 0) {
          state.structures.splice(state.structures.indexOf(pressedWall), 1);
        }
      }
      return events;
    }

    // The keep-out ring: pushed back out of a fire's guard zone unless the
    // survivor is inside that zone as well.
    if (fire) {
      const wolfToFire = dist(wolf.x, wolf.y, fire.x, fire.y);
      const playerToFire = dist(p.x, p.y, fire.x, fire.y);
      if (wolfToFire < WOLF.fireKeepOut && playerToFire >= WOLF.fireKeepOut) {
        const pushed = pushOutOfCircle(wolf.x, wolf.y, 0, fire.x, fire.y, WOLF.fireKeepOut);
        wolf.x = pushed.x;
        wolf.y = pushed.y;
      }
    }
    collide(wolf, WOLF.radius);

    // Bite the survivor when in reach.
    if (dist(wolf.x, wolf.y, p.x, p.y) <= WOLF.radius + PLAYER.radius) {
      if (wolf.bite <= 0) {
        wolf.bite = WOLF.biteCooldown;
        events = hurtPlayer(WOLF.damage, events);
      }
    }
    return events;
  }

  /** Advance the whole pack; wolves killed mid-pass are already removed. */
  function updateWolves(dt, events) {
    updateSpawning(dt);
    // Iterate a copy: killWolf splices the live array.
    for (const wolf of [...state.wolves]) {
      if (!state.wolves.includes(wolf)) continue;
      events |= updateWolf(dt, wolf, events);
      if (state.over) break;
    }
    return events;
  }

  // ---- the quiet machinery ----

  /** Berries creep back, hit things stop shaking, meat gets picked up. */
  function updateEnvironment(dt, events) {
    for (const b of state.bushes) {
      if (b.berries < RESOURCE.bushBerries) {
        b.regrow += dt;
        if (b.regrow >= RESOURCE.bushRegrowSeconds) {
          b.berries += 1;
          b.regrow = 0;
        }
      }
    }
    for (const t of state.trees) if (t.shake > 0) t.shake = Math.max(0, t.shake - dt * SHAKE_DECAY);
    for (const r of state.rocks) if (r.shake > 0) r.shake = Math.max(0, r.shake - dt * SHAKE_DECAY);

    const p = state.player;
    for (let i = state.drops.length - 1; i >= 0; i -= 1) {
      const d = state.drops[i];
      if (dist(d.x, d.y, p.x, p.y) <= DROP_GRAB) {
        state.drops.splice(i, 1);
        state.inv.meat += 1;
        spawnFloat(d.x, d.y - 14, '+1', '#c96a5a');
        events |= EVENT_GATHER;
      }
    }

    for (let i = state.floats.length - 1; i >= 0; i -= 1) {
      const f = state.floats[i];
      f.life -= dt;
      f.y -= FLOAT_RISE * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
    if (state.banner) {
      state.banner.t -= dt;
      if (state.banner.t <= 0) state.banner = null;
    }
    return events;
  }

  /**
   * Advance the clock: roll the day over at the cycle's end (surviving a
   * night pays its bonus), open the night's hunt when darkness falls, and
   * keep phase and light in step with the hour.
   */
  function updateClock(dt, events) {
    state.time += dt;
    state.dayTime += dt;
    if (state.dayTime >= CYCLE_SECONDS) {
      state.dayTime -= CYCLE_SECONDS;
      state.day += 1;
      state.score += SCORE.day;
      state.wolvesTonight = 0;
      state.wolvesSpawned = 0;
      showBanner(`Day ${state.day}`, 'You survived the night.');
    }
    const phase = phaseAt(state.dayTime);
    if (phase === 'night' && state.phase !== 'night') {
      state.wolvesTonight = packSize(state.day);
      state.wolvesSpawned = 0;
      spawnTimer = FIRST_WOLF_DELAY;
      showBanner(`Night ${state.day}`, 'The wolves come.');
      events |= EVENT_NIGHT;
    }
    state.phase = phase;
    state.light = lightAt(state.dayTime);
    return events;
  }

  /**
   * Advance the world by dt seconds under `input`, returning the events
   * that fired. Once the survivor is dead the world holds still: the game
   * over screen is a portrait, not a simulation.
   */
  function step(dt, input) {
    if (state.over) return 0;
    const safeInput = input || {};
    let events = 0;
    events = updateClock(dt, events);
    events = updatePlayer(dt, safeInput, events);
    events = updateWolves(dt, events);
    events = updateEnvironment(dt, events);

    // Sunrise ends the hunt: any wolf still standing when full day arrives
    // slips away. (It gets this step's bite first — dawn is not safety.)
    if (state.phase === 'day' && state.wolves.length > 0) {
      state.wolves = [];
    }

    if (state.player.hp <= 0) {
      state.player.hp = 0;
      state.over = true;
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, step, reset, canPlace };
}

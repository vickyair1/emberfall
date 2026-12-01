// EMBERFALL world: generation, the day/night cycle, gathering, building, wolves and
// scoring. Pure simulation — no canvas, no DOM — stepped in fixed 1/60 s steps, so a
// screenshot scene can play the real rules forward from a fresh world and always land
// on the same frame for the same seed.
import { BUILD, CYCLE_SECONDS, DAY_CYCLE, FOOD, PLAYER, RESOURCE, SCORE, WOLF, WORLD } from './config.js';
import { createRandom, range } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_GATHER = 4;
export const EVENT_KILL = 8;
export const EVENT_BUILD = 16;
export const EVENT_NIGHT = 32;
export const EVENT_DAY = 64;
export const EVENT_EAT = 128;
export const EVENT_SWING = 256;
export const EVENT_HURT = 512;

const SPAWN = { x: WORLD.width / 2, y: WORLD.height / 2 };
export const POND = { x: 430, y: 330, rx: 250, ry: 140 };

function inPond(x, y) {
  const dx = (x - POND.x) / POND.rx;
  const dy = (y - POND.y) / POND.ry;
  return dx * dx + dy * dy < 1;
}

function farFromSpawn(x, y, min) {
  return Math.hypot(x - SPAWN.x, y - SPAWN.y) > min;
}

function scatter(random, count, minSpawn, margin, avoidPond) {
  const points = [];
  let guard = 0;
  while (points.length < count && guard < count * 40) {
    guard += 1;
    const x = range(random, margin, WORLD.width - margin);
    const y = range(random, margin, WORLD.height - margin);
    if (!farFromSpawn(x, y, minSpawn)) continue;
    if (avoidPond && inPond(x, y)) continue;
    let clear = true;
    for (let i = 0; i < points.length; i += 1) {
      if (Math.hypot(points[i].x - x, points[i].y - y) < 52) { clear = false; break; }
    }
    if (clear) points.push({ x, y });
  }
  return points;
}

function circleHitsRect(cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

export function createWorld(seed) {
  const state = {
    seed,
    time: 0,
    day: 1,
    dayTime: 0,
    phase: 'day',
    light: 1,
    over: false,
    score: 0,
    kills: 0,
    gathered: 0,
    built: 0,
    nightsSurvived: 0,
    wolvesTonight: 0,
    wolvesSpawned: 0,
    spawnTimer: 0,
    middayWolfDone: false,
    player: {
      x: SPAWN.x, y: SPAWN.y, hp: PLAYER.maxHp, hunger: PLAYER.maxHunger,
      facing: -Math.PI / 2, swingT: 0, swingCd: 0, invuln: 0, moving: false,
      walkPhase: 0,
    },
    inv: { wood: 0, stone: 0, berry: 0, meat: 0 },
    blueprint: null,
    trees: [],
    rocks: [],
    bushes: [],
    flowers: [],
    tufts: [],
    patches: [],
    wolves: [],
    structures: [],
    drops: [],
    floats: [],
    banner: null,
    stats: { treesFelled: 0, rocksMined: 0, berriesPicked: 0, wolvesSlain: 0, structuresBuilt: 0 },
  };

  function reset() {
    const random = createRandom(seed);
    state.time = 0;
    state.day = 1;
    state.dayTime = 0;
    state.phase = 'day';
    state.light = 1;
    state.over = false;
    state.score = 0;
    state.kills = 0;
    state.gathered = 0;
    state.built = 0;
    state.nightsSurvived = 0;
    state.wolvesTonight = 0;
    state.wolvesSpawned = 0;
    state.spawnTimer = 0;
    state.middayWolfDone = false;
    state.player = {
      x: SPAWN.x, y: SPAWN.y, hp: PLAYER.maxHp, hunger: PLAYER.maxHunger,
      facing: -Math.PI / 2, swingT: 0, swingCd: 0, invuln: 0, moving: false, walkPhase: 0,
    };
    state.inv = { wood: 0, stone: 0, berry: 0, meat: 0 };
    state.blueprint = null;
    state.trees = scatter(random, 48, 130, 70, true).map((p) => ({ ...p, hp: RESOURCE.treeHp, maxHp: RESOURCE.treeHp, shake: 0, sway: random() * Math.PI * 2 }));
    state.rocks = scatter(random, 26, 130, 70, true).map((p) => ({ ...p, hp: RESOURCE.rockHp, maxHp: RESOURCE.rockHp, shake: 0, size: range(random, 15, 23) }));
    state.bushes = scatter(random, 18, 130, 70, true).map((p) => ({ ...p, berries: RESOURCE.bushBerries, regrow: 0 }));
    state.flowers = scatter(random, 70, 60, 50, true).map((p) => ({ ...p, hue: random() }));
    state.tufts = scatter(random, 150, 40, 40, false);
    state.patches = scatter(random, 42, 0, 90, false).map((p) => ({ ...p, r: range(random, 50, 130), dark: random() < 0.5 }));
    state.wolves = [];
    state.structures = [];
    state.drops = [];
    state.floats = [];
    state.banner = { text: 'DAY 1 — GATHER BEFORE DARK', sub: 'Chop wood, mine stone, pick berries. Build a campfire before night.', t: 4 };
  }

  function phaseAt(dayTime) {
    if (dayTime < DAY_CYCLE.day) return 'day';
    if (dayTime < DAY_CYCLE.day + DAY_CYCLE.dusk) return 'dusk';
    if (dayTime < DAY_CYCLE.day + DAY_CYCLE.dusk + DAY_CYCLE.night) return 'night';
    return 'dawn';
  }

  function lightAt(dayTime) {
    const duskStart = DAY_CYCLE.day;
    const nightStart = duskStart + DAY_CYCLE.dusk;
    const dawnStart = nightStart + DAY_CYCLE.night;
    if (dayTime < duskStart) return 1;
    if (dayTime < nightStart) return 1 - ((dayTime - duskStart) / DAY_CYCLE.dusk) * 0.78;
    if (dayTime < dawnStart) return 0.22;
    return 0.22 + ((dayTime - dawnStart) / DAY_CYCLE.dawn) * 0.78;
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x, y, text, life: 1.1, color });
  }

  function addScore(points) {
    state.score += points;
  }

  function solidAt(x, y, radius) {
    // Trees and rocks are solid circles; walls are solid rectangles.
    for (const tree of state.trees) {
      if (Math.hypot(tree.x - x, tree.y - y) < 16 + radius) return { kind: 'circle', x: tree.x, y: tree.y, r: 16 };
    }
    for (const rock of state.rocks) {
      if (Math.hypot(rock.x - x, rock.y - y) < rock.size * 0.8 + radius) return { kind: 'circle', x: rock.x, y: rock.y, r: rock.size * 0.8 };
    }
    for (const s of state.structures) {
      if (s.kind !== 'wall') continue;
      const rect = { x: s.x - 32, y: s.y - 9, w: 64, h: 18 };
      if (circleHitsRect(x, y, radius, rect)) return { kind: 'rect', ...rect };
    }
    return null;
  }

  function resolveMove(entity, nx, ny, radius) {
    // Axis-separated movement so the player slides along obstacles instead of sticking.
    const hitX = solidAt(nx, entity.y, radius);
    if (!hitX) entity.x = nx;
    else if (hitX.kind === 'circle') {
      const d = Math.hypot(entity.x - hitX.x, entity.y - hitX.y) || 1;
      entity.x = hitX.x + ((entity.x - hitX.x) / d) * (hitX.r + radius);
    }
    const hitY = solidAt(entity.x, ny, radius);
    if (!hitY) entity.y = ny;
    else if (hitY.kind === 'circle') {
      const d = Math.hypot(entity.x - hitY.x, entity.y - hitY.y) || 1;
      entity.y = hitY.y + ((entity.y - hitY.y) / d) * (hitY.r + radius);
    }
    entity.x = Math.max(24, Math.min(WORLD.width - 24, entity.x));
    entity.y = Math.max(24, Math.min(WORLD.height - 24, entity.y));
  }

  function nearestTarget(px, py, aimX, aimY) {
    const aimDx = aimX - px;
    const aimDy = aimY - py;
    const aimLen = Math.hypot(aimDx, aimDy) || 1;
    const aimNx = aimDx / aimLen;
    const aimNy = aimDy / aimLen;
    let best = null;
    let bestScore = Infinity;
    function consider(kind, x, y, ref) {
      const dx = x - px;
      const dy = y - py;
      const dist = Math.hypot(dx, dy);
      if (dist > PLAYER.axeRange + 20) return;
      const dot = (dx * aimNx + dy * aimNy) / (dist || 1);
      if (dot < 0.1 && dist > 30) return;
      const s = dist - dot * 30 + (kind === 'wolf' ? -12 : 0);
      if (s < bestScore) { bestScore = s; best = { kind, x, y, ref }; }
    }
    for (const w of state.wolves) consider('wolf', w.x, w.y, w);
    for (const t of state.trees) consider('tree', t.x, t.y, t);
    for (const r of state.rocks) consider('rock', r.x, r.y, r);
    for (const b of state.bushes) if (b.berries > 0) consider('bush', b.x, b.y, b);
    return best;
  }

  function swingAt(aimX, aimY) {
    const p = state.player;
    p.swingT = PLAYER.swingSeconds;
    p.swingCd = PLAYER.swingSeconds;
    p.facing = Math.atan2(aimY - p.y, aimX - p.x);
    const target = nearestTarget(p.x, p.y, aimX, aimY);
    if (!target) return EVENT_SWING;
    let events = EVENT_SWING;
    if (target.kind === 'wolf') {
      const w = target.ref;
      w.hp -= PLAYER.axeDamage;
      w.flash = 0.15;
      addFloat(w.x, w.y - 24, `-${PLAYER.axeDamage}`, '#ffd166');
      if (w.hp <= 0) {
        state.wolves = state.wolves.filter((o) => o !== w);
        state.kills += 1;
        state.stats.wolvesSlain += 1;
        addScore(SCORE.kill);
        addFloat(w.x, w.y - 24, `+${SCORE.kill}  WOLF SLAIN`, '#ffd166');
        const random = createRandom((state.seed ^ Math.floor(state.time * 60) ^ state.kills) >>> 0);
        for (let i = 0; i < 2; i += 1) {
          state.drops.push({ x: w.x, y: w.y, kind: 'meat', vx: range(random, -40, 40), vy: range(random, -40, 40), life: 25 });
        }
        events |= EVENT_KILL;
      }
      return events;
    }
    if (target.kind === 'tree') {
      const t = target.ref;
      t.hp -= 1;
      t.shake = 0.25;
      state.inv.wood += 1;
      state.gathered += 1;
      addScore(SCORE.gather);
      addFloat(t.x, t.y - 40, '+1 🪵', '#c9a86a');
      events |= EVENT_GATHER;
      if (t.hp <= 0) {
        state.trees = state.trees.filter((o) => o !== t);
        state.stats.treesFelled += 1;
        state.inv.wood += RESOURCE.fellBonus;
        addFloat(t.x, t.y - 40, `+${RESOURCE.fellBonus} 🪵 FELLED`, '#c9a86a');
      }
      return events;
    }
    if (target.kind === 'rock') {
      const r = target.ref;
      r.hp -= 1;
      r.shake = 0.25;
      state.inv.stone += 1;
      state.gathered += 1;
      addScore(SCORE.gather);
      addFloat(r.x, r.y - 30, '+1 🪨', '#b8b8c0');
      events |= EVENT_GATHER;
      if (r.hp <= 0) {
        state.rocks = state.rocks.filter((o) => o !== r);
        state.stats.rocksMined += 1;
        state.inv.stone += RESOURCE.fellBonus;
        addFloat(r.x, r.y - 30, `+${RESOURCE.fellBonus} 🪨 MINED`, '#b8b8c0');
      }
      return events;
    }
    const b = target.ref;
    b.berries -= 1;
    state.inv.berry += 1;
    state.gathered += 1;
    addScore(SCORE.gather);
    addFloat(b.x, b.y - 30, '+1 🫐', '#e5484d');
    events |= EVENT_GATHER;
    if (b.berries <= 0) {
      b.regrow = RESOURCE.bushRegrowSeconds;
      state.stats.berriesPicked += 1;
    }
    return events;
  }

  function canPlace(kind, x, y) {
    if (x < 50 || x > WORLD.width - 50 || y < 50 || y > WORLD.height - 50) return false;
    if (inPond(x, y)) return false;
    for (const s of state.structures) if (Math.hypot(s.x - x, s.y - y) < 70) return false;
    for (const t of state.trees) if (Math.hypot(t.x - x, t.y - y) < 48) return false;
    for (const r of state.rocks) if (Math.hypot(r.x - x, r.y - y) < 48) return false;
    if (Math.hypot(state.player.x - x, state.player.y - y) < 40) return false;
    return true;
  }

  function placeBlueprint(x, y) {
    const kind = state.blueprint;
    if (!kind) return 0;
    const cost = BUILD[kind];
    if (state.inv.wood < cost.wood || state.inv.stone < cost.stone) return 0;
    if (!canPlace(kind, x, y)) return 0;
    state.inv.wood -= cost.wood;
    state.inv.stone -= cost.stone;
    state.structures.push({ kind, x, y, hp: cost.hp, maxHp: cost.hp, lit: kind === 'fire' });
    state.built += 1;
    state.stats.structuresBuilt += 1;
    addScore(SCORE.build);
    addFloat(x, y - 30, `${cost.name.toUpperCase()} BUILT  +${SCORE.build}`, '#8fd0ff');
    return EVENT_BUILD;
  }

  function eatFood() {
    const p = state.player;
    if (state.inv.berry > 0) {
      state.inv.berry -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.berry.hunger);
      p.hp = Math.min(PLAYER.maxHp, p.hp + FOOD.berry.hp);
      addFloat(p.x, p.y - 30, 'ATE 🫐 +18', '#f2a33c');
      return EVENT_EAT;
    }
    if (state.inv.meat > 0) {
      state.inv.meat -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.meat.hunger);
      p.hp = Math.min(PLAYER.maxHp, p.hp + FOOD.meat.hp);
      addFloat(p.x, p.y - 30, 'ATE 🍖 +32', '#f2a33c');
      return EVENT_EAT;
    }
    return 0;
  }

  function spawnWolf() {
    const random = createRandom((state.seed ^ Math.floor(state.time * 997) ^ state.wolvesSpawned * 131) >>> 0);
    const angle = random() * Math.PI * 2;
    const dist = range(random, 520, 700);
    const x = Math.max(40, Math.min(WORLD.width - 40, state.player.x + Math.cos(angle) * dist));
    const y = Math.max(40, Math.min(WORLD.height - 40, state.player.y + Math.sin(angle) * dist));
    const speed = Math.min(WOLF.maxSpeed, WOLF.speed + (state.day - 1) * WOLF.speedPerNight);
    state.wolves.push({ x, y, hp: WOLF.hp, speed, attackCd: 0, flash: 0, howl: 0, blocked: 0 });
    state.wolvesSpawned += 1;
  }

  function step(dt, input) {
    if (state.over) return 0;
    let events = 0;
    const p = state.player;
    state.time += dt;
    state.dayTime = state.time % CYCLE_SECONDS;
    state.day = Math.floor(state.time / CYCLE_SECONDS) + 1;
    const phase = phaseAt(state.dayTime);
    if (phase !== state.phase) {
      const was = state.phase;
      state.phase = phase;
      if (phase === 'night') {
        state.wolvesTonight = Math.min(WOLF.packBase + state.day, WOLF.packCap);
        state.wolvesSpawned = 0;
        state.spawnTimer = 1.5;
        state.banner = { text: `NIGHT ${state.day} — THE WOLVES COME`, sub: `${state.wolvesTonight} wolves hunt tonight. Stay near the fire.`, t: 4 };
        events |= EVENT_NIGHT;
      } else if (phase === 'dawn') {
        state.nightsSurvived += 1;
        addScore(SCORE.day);
        state.banner = { text: `DAY ${state.day} — YOU SURVIVED`, sub: `+${SCORE.day} for surviving the night`, t: 4 };
        events |= EVENT_DAY;
      } else if (phase === 'day' && was === 'dawn') {
        state.banner = null;
      }
    }
    state.light = lightAt(state.dayTime);

    // Midday lone wolf from day 2 on: the wilds grow bolder.
    if (state.phase === 'day' && state.day >= 2 && !state.middayWolfDone && state.dayTime > DAY_CYCLE.day / 2) {
      state.middayWolfDone = true;
      spawnWolf();
    }
    if (state.phase === 'dawn') state.middayWolfDone = false;

    // Night pack, staggered in.
    if (state.phase === 'night' && state.wolvesSpawned < state.wolvesTonight) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnWolf();
        state.spawnTimer = 6;
      }
    }

    // --- player ---
    p.swingT = Math.max(0, p.swingT - dt);
    p.swingCd = Math.max(0, p.swingCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    const mx = input.mx || 0;
    const my = input.my || 0;
    p.moving = mx !== 0 || my !== 0;
    if (p.moving) {
      p.walkPhase += dt * 11;
      const nx = p.x + mx * PLAYER.speed * dt;
      const ny = p.y + my * PLAYER.speed * dt;
      resolveMove(p, nx, ny, PLAYER.radius);
    }
    if (input.aimX !== undefined && input.aimY !== undefined) {
      const dx = input.aimX - p.x;
      const dy = input.aimY - p.y;
      if (Math.hypot(dx, dy) > 12) p.facing = Math.atan2(dy, dx);
    }
    if (input.cancel) state.blueprint = null;
    if (input.selectBuild) {
      state.blueprint = state.blueprint === input.selectBuild ? null : input.selectBuild;
    }
    if (input.place && state.blueprint) events |= placeBlueprint(input.placeX, input.placeY);
    if (input.swing && p.swingCd <= 0) events |= swingAt(input.aimX ?? p.x + Math.cos(p.facing) * 60, input.aimY ?? p.y + Math.sin(p.facing) * 60);
    if (input.eat) events |= eatFood();

    // Hunger, starvation, campfire healing.
    p.hunger = Math.max(0, p.hunger - (PLAYER.maxHunger / PLAYER.hungerSeconds) * dt);
    if (p.hunger <= 0) p.hp -= PLAYER.starveDps * dt;
    for (const s of state.structures) {
      if (s.kind === 'fire' && Math.hypot(s.x - p.x, s.y - p.y) < BUILD.fire.healRadius) {
        p.hp = Math.min(PLAYER.maxHp, p.hp + BUILD.fire.healPerSecond * dt);
      }
    }

    // --- wolves ---
    for (const w of state.wolves) {
      w.flash = Math.max(0, (w.flash || 0) - dt);
      w.attackCd = Math.max(0, w.attackCd - dt);
      const dx = p.x - w.x;
      const dy = p.y - w.y;
      const dist = Math.hypot(dx, dy) || 1;
      let vx = dx / dist;
      let vy = dy / dist;
      // Fires push wolves back — unless the player shelters beside one.
      for (const s of state.structures) {
        if (s.kind !== 'fire') continue;
        const fdx = w.x - s.x;
        const fdy = w.y - s.y;
        const fd = Math.hypot(fdx, fdy) || 1;
        const playerNearFire = Math.hypot(p.x - s.x, p.y - s.y) < 220;
        if (fd < WOLF.fireKeepOut + 60 && !playerNearFire) {
          const push = (1 - fd / (WOLF.fireKeepOut + 60)) * 1.6;
          vx += (fdx / fd) * push;
          vy += (fdy / fd) * push;
        }
        if (fd < BUILD.fire.light * 0.6) {
          w.hp -= WOLF.burnDps * dt;
        }
      }
      const vl = Math.hypot(vx, vy) || 1;
      const beforeX = w.x;
      const beforeY = w.y;
      resolveMove(w, w.x + (vx / vl) * w.speed * dt, w.y + (vy / vl) * w.speed * dt, WOLF.radius);
      const moved = Math.hypot(w.x - beforeX, w.y - beforeY);
      // Blocked by a wall: chew through it.
      if (moved < w.speed * dt * 0.25 && dist > PLAYER.radius + WOLF.radius + 10) {
        w.blocked += dt;
        if (w.blocked > 0.6 && w.attackCd <= 0) {
          for (const s of state.structures) {
            if (s.kind !== 'wall') continue;
            if (circleHitsRect(w.x, w.y, WOLF.radius + 14, { x: s.x - 32, y: s.y - 9, w: 64, h: 18 })) {
              s.hp -= 6;
              w.attackCd = 0.9;
              addFloat(s.x, s.y - 24, '-6', '#e5484d');
              if (s.hp <= 0) state.structures = state.structures.filter((o) => o !== s);
              break;
            }
          }
          w.blocked = 0;
        }
      } else {
        w.blocked = 0;
      }
      // Spike traps.
      for (const s of state.structures) {
        if (s.kind === 'spikes' && Math.hypot(s.x - w.x, s.y - w.y) < 30) {
          w.hp -= BUILD.spikes.dps * dt;
        }
      }
      // Bite.
      if (dist < PLAYER.radius + WOLF.radius + 8 && w.attackCd <= 0 && p.invuln <= 0) {
        p.hp -= WOLF.damage;
        p.invuln = PLAYER.invulnerable;
        w.attackCd = WOLF.biteCooldown;
        addFloat(p.x, p.y - 30, `-${WOLF.damage}`, '#e5484d');
        events |= EVENT_HURT;
      }
      if (w.hp <= 0) {
        state.wolves = state.wolves.filter((o) => o !== w);
        state.kills += 1;
        state.stats.wolvesSlain += 1;
        addScore(SCORE.kill);
        addFloat(w.x, w.y - 24, `+${SCORE.kill}  WOLF SLAIN`, '#ffd166');
        const random = createRandom((state.seed ^ Math.floor(state.time * 60) ^ state.kills) >>> 0);
        for (let i = 0; i < 2; i += 1) {
          state.drops.push({ x: w.x, y: w.y, kind: 'meat', vx: range(random, -40, 40), vy: range(random, -40, 40), life: 25 });
        }
        events |= EVENT_KILL;
      }
    }

    // --- bushes regrow, drops magnet in, floats fade ---
    for (const b of state.bushes) {
      if (b.berries <= 0) {
        b.regrow -= dt;
        if (b.regrow <= 0) b.berries = RESOURCE.bushBerries;
      }
    }
    for (const d of state.drops) {
      d.life -= dt;
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 110) {
        d.x += (dx / dist) * 260 * dt;
        d.y += (dy / dist) * 260 * dt;
      } else {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vx *= 0.96;
        d.vy *= 0.96;
      }
      if (dist < 28) {
        if (d.kind === 'meat') state.inv.meat += 1;
        addFloat(p.x, p.y - 30, '+1 🍖', '#c96a5a');
        events |= EVENT_GATHER;
        d.life = 0;
      }
    }
    state.drops = state.drops.filter((d) => d.life > 0);
    for (const f of state.floats) { f.life -= dt; f.y -= 26 * dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    for (const t of state.trees) t.shake = Math.max(0, t.shake - dt);
    for (const r of state.rocks) r.shake = Math.max(0, r.shake - dt);
    if (state.banner) {
      state.banner.t -= dt;
      if (state.banner.t <= 0) state.banner = null;
    }

    if (p.hp <= 0) {
      p.hp = 0;
      state.over = true;
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, reset, step, phaseAt, lightAt, canPlace: (kind, x, y) => canPlace(kind, x, y) };
}

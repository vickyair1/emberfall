// The screenshot scenes behind ?shot=start|day|night|end. Each one plays the real rules
// forward from a fresh world for a fixed stretch, steered by a simple autopilot (gather
// the nearest resource, build a fire before dark, stand by it and fight at night), so
// the frame is what a real game looks like and the same seed always gives the same frame.
import { BUILD, STEP, WORLD } from './config.js';
import { EVENT_OVER, POND } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;
const SPAWN = { x: WORLD.width / 2, y: WORLD.height / 2 };
/** Stand-off from a build spot: the player cannot place a structure under their own feet. */
const STANDOFF = 55;

/** A build spot with no tree, rock or structure within 70 px and clear of the pond. */
function findClearSpot(state, cx, cy) {
  for (let r = 0; r <= 260; r += 40) {
    for (let a = 0; a < 8; a += 1) {
      const ang = (a / 8) * Math.PI * 2 + r * 0.7;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      if (x < 70 || x > WORLD.width - 70 || y < 70 || y > WORLD.height - 70) continue;
      const pdx = (x - POND.x) / POND.rx;
      const pdy = (y - POND.y) / POND.ry;
      if (pdx * pdx + pdy * pdy < 1.3) continue;
      let clear = true;
      for (const t of state.trees) if (Math.hypot(t.x - x, t.y - y) < 70) { clear = false; break; }
      if (clear) for (const rk of state.rocks) if (Math.hypot(rk.x - x, rk.y - y) < 70) { clear = false; break; }
      if (clear) for (const s of state.structures) if (Math.hypot(s.x - x, s.y - y) < 80) { clear = false; break; }
      if (clear) return { x: Math.round(x), y: Math.round(y) };
    }
  }
  return { x: cx, y: cy };
}

function moveToward(state, x, y) {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 12) return { mx: 0, my: 0, arrived: true };
  return { mx: dx / dist, my: dy / dist, arrived: false };
}

function nearest(state, list, maxDist) {
  let best = null;
  let bestDist = maxDist;
  for (const item of list) {
    const d = Math.hypot(item.x - state.player.x, item.y - state.player.y);
    if (d < bestDist) { bestDist = d; best = item; }
  }
  return best;
}

function nearestWolf(state, maxDist) {
  let best = null;
  let bestDist = maxDist;
  for (const w of state.wolves) {
    const d = Math.hypot(w.x - state.player.x, w.y - state.player.y);
    if (d < bestDist) { bestDist = d; best = w; }
  }
  return best;
}

/**
 * One autopilot step. `opts` tunes how well it plays: gather resources, build a fire
 * and walls before dark, eat when hungry, fight wolves — or, for the end scene, none
 * of that, so the night takes it.
 */
function autopilotRaw(state, opts, memory) {
  const p = state.player;
  const input = { mx: 0, my: 0, aimX: p.x, aimY: p.y - 60, swing: false, eat: false, selectBuild: null, place: false, placeX: 0, placeY: 0, cancel: false };
  const wolf = nearestWolf(state, 200);
  const inv = state.inv;

  if (opts.eat && p.hunger < 35 && (inv.berry > 0 || inv.meat > 0)) input.eat = true;

  // Night: stand by the fire and fight whatever comes in.
  if (opts.build && state.phase === 'night' && state.structures.some((s) => s.kind === 'fire')) {
    const fire = state.structures.find((s) => s.kind === 'fire');
    const near = nearestWolf(state, 110);
    if (near) {
      input.aimX = near.x;
      input.aimY = near.y;
      input.swing = true;
      return input;
    }
    const move = moveToward(state, fire.x, fire.y + 60);
    input.mx = move.mx;
    input.my = move.my;
    input.aimX = p.x + (wolf ? wolf.x - p.x : 0);
    input.aimY = p.y + (wolf ? wolf.y - p.y : -60);
    return input;
  }

  // Build phase: gather the fire's price, then place it, then two walls. Spots are
  // picked once, on clear ground, and cached — they must not jump as trees fall.
  if (opts.build) {
    const hasFire = state.structures.some((s) => s.kind === 'fire');
    const walls = state.structures.filter((s) => s.kind === 'wall').length;
    if (!hasFire && inv.wood >= BUILD.fire.wood && inv.stone >= BUILD.fire.stone) {
      if (!memory.fireSpot) memory.fireSpot = findClearSpot(state, SPAWN.x + 90, SPAWN.y + 40);
      const spot = memory.fireSpot;
      if (state.blueprint !== 'fire') { input.selectBuild = 'fire'; return input; }
      const move = moveToward(state, spot.x, spot.y + STANDOFF);
      input.mx = move.mx;
      input.my = move.my;
      if (move.arrived) { input.place = true; input.placeX = spot.x; input.placeY = spot.y; }
      return input;
    }
    if (hasFire && walls < 2 && inv.wood >= BUILD.wall.wood) {
      if (!memory.wallSpots) {
        const fire = state.structures.find((s) => s.kind === 'fire');
        memory.wallSpots = [
          findClearSpot(state, fire.x - 80, fire.y - 80),
          findClearSpot(state, fire.x + 80, fire.y - 80),
        ];
      }
      const spot = memory.wallSpots[walls];
      if (state.blueprint !== 'wall') { input.selectBuild = 'wall'; return input; }
      const move = moveToward(state, spot.x, spot.y + STANDOFF);
      input.mx = move.mx;
      input.my = move.my;
      if (move.arrived) { input.place = true; input.placeX = spot.x; input.placeY = spot.y; }
      return input;
    }
  }

  // Gathering: rotate through tree, rock and bush so the pack fills evenly.
  const needWood = !opts.build || !state.structures.some((s) => s.kind === 'fire') || state.structures.filter((s) => s.kind === 'wall').length < 2;
  let target = null;
  if (opts.gather) {
    if (needWood && inv.wood < 8) target = nearest(state, state.trees, 900);
    if (!target && inv.stone < 4) target = nearest(state, state.rocks, 900);
    if (!target && inv.berry < 3) target = nearest(state, state.bushes.filter((b) => b.berries > 0), 900);
    if (!target && needWood && inv.wood < 13) target = nearest(state, state.trees, 900);
    if (!target && inv.stone < 6) target = nearest(state, state.rocks, 900);
    // Stocked and built: wait by the fire instead of stockpiling forever.
    if (!target && !needWood && inv.wood >= 13 && inv.stone >= 6) {
      const fire = state.structures.find((s) => s.kind === 'fire');
      if (fire) {
        const move = moveToward(state, fire.x, fire.y + 60);
        input.mx = move.mx;
        input.my = move.my;
        return input;
      }
    }
    if (!target) target = nearest(state, state.trees, 900) || nearest(state, state.rocks, 900);
  }
  if (!target) {
    // Nothing to gather: idle near spawn, swinging at any wolf that closes in.
    const near = nearestWolf(state, 100);
    if (near && opts.fight) {
      input.aimX = near.x;
      input.aimY = near.y;
      input.swing = true;
    }
    return input;
  }
  const dist = Math.hypot(target.x - p.x, target.y - p.y);
  input.aimX = target.x;
  input.aimY = target.y;
  if (dist > 70) {
    const move = moveToward(state, target.x, target.y);
    input.mx = move.mx;
    input.my = move.my;
  } else {
    input.swing = true;
  }
  // A wolf on top of the player gets the axe first.
  const close = nearestWolf(state, 85);
  if (close && opts.fight) {
    input.aimX = close.x;
    input.aimY = close.y;
    input.swing = true;
  }
  return input;
}

/**
 * The autopilot, with stuck detection: walking straight into a tree or rock holds the
 * player in place, so after 25 blocked steps it sidesteps around the obstacle for 30
 * steps, alternating side each time it gets stuck.
 */
function autopilot(state, opts, memory) {
  const p = state.player;
  const input = autopilotRaw(state, opts, memory);
  if (memory.detourLeft > 0) {
    memory.detourLeft -= 1;
    if (input.mx !== 0 || input.my !== 0) {
      const px = -input.my * memory.detourDir;
      const py = input.mx * memory.detourDir;
      input.mx = px;
      input.my = py;
    }
    memory.lastX = p.x;
    memory.lastY = p.y;
    return input;
  }
  const moved = Math.hypot(p.x - (memory.lastX ?? p.x), p.y - (memory.lastY ?? p.y));
  memory.lastX = p.x;
  memory.lastY = p.y;
  if (input.mx !== 0 || input.my !== 0) {
    if (moved < 1.2) {
      memory.stuck = (memory.stuck ?? 0) + 1;
      if (memory.stuck > 25) {
        memory.stuck = 0;
        memory.detourLeft = 30;
        memory.detourDir = (memory.detourDir ?? 1) * -1;
      }
    } else {
      memory.stuck = 0;
    }
  } else {
    memory.stuck = 0;
  }
  return input;
}

function runSteps(world, seconds, pilot, memory) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(SAMPLE, pilot ? autopilot(world.state, pilot, memory) : { mx: 0, my: 0 });
    if (events & EVENT_OVER) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, day, night or end; any other name is start)
 * and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'day' && name !== 'night' && name !== 'end') {
    runSteps(world, 5, null, {});
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'day') {
    // Gather a modest pack, then stop: the frame should show a working survivor,
    // not a warehouse.
    const memory = {};
    for (let t = 0; t < 58; t += SAMPLE) {
      world.step(SAMPLE, autopilot(world.state, { gather: true, eat: true, fight: true }, memory));
      const inv = world.state.inv;
      if (inv.wood >= 10 && inv.stone >= 5 && inv.berry >= 3) break;
      if (world.state.over) break;
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'night') {
    // Gather, build a fire and two walls, then hold the fire into night 1. Stop as
    // soon as the pack closes in, so a threat is on screen.
    const memory = {};
    const limit = 300;
    for (let t = 0; t < limit; t += SAMPLE) {
      world.step(SAMPLE, autopilot(world.state, { gather: true, build: true, eat: true, fight: true }, memory));
      const s = world.state;
      if (s.over) break;
      if (s.phase === 'night' && s.wolvesSpawned >= 2) {
        // A wolf inside the camera frame (1280x480 around the player), so the
        // threat is actually on screen.
        const close = s.wolves.some((w) => Math.abs(w.x - s.player.x) < 420 && Math.abs(w.y - s.player.y) < 150);
        if (close) break;
      }
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  // End: a careless survivor — gathers, never eats, never builds, never fights.
  runSteps(world, 600, { gather: true, eat: false, fight: false }, {});
  return { screen: SCREEN_OVER, best: world.state.score };
}

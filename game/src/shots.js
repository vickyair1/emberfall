// Deterministic screenshot scenes for ?shot=night|day|start|end. Each scene
// builds a fixed world state from the seeded RNG, steps the simulation a
// fixed number of ticks, then freezes so every render is identical.
import { WORLD } from './config.js';
import { addFloater, burst, setMessage, updateWorld } from './world.js';

let shotId = 9000;

function addStructure(world, kind, x, y) {
  const spec = { campfire: 16, wall: 20, trap: 18 }[kind];
  world.structures.push({ id: shotId++, kind, x, y, r: spec, hp: 60, maxHp: 60, flicker: 1.7 });
}

function addWolf(world, x, y, hpFrac = 1) {
  world.wolves.push({
    id: shotId++, x, y, vx: 0, vy: 0,
    hp: 40 * hpFrac, maxHp: 40, biteTimer: 0, legCycle: 2.1, flash: 0, facing: x < world.player.x ? 1 : -1,
  });
}

function setClock(world, day, phaseIndex, phaseTime) {
  world.day = day;
  world.phaseIndex = phaseIndex;
  world.phaseTime = phaseTime;
}

function sceneStart(world) {
  const cx = WORLD.width / 2;
  const cy = WORLD.height / 2;
  world.mode = 'title';
  setClock(world, 1, 0, 20);
  addStructure(world, 'campfire', cx + 130, cy + 70);
  addStructure(world, 'wall', cx + 200, cy + 20);
  addStructure(world, 'wall', cx + 200, cy + 70);
  world.time = 4.2;
}

function sceneDay(world) {
  const cx = WORLD.width / 2;
  const cy = WORLD.height / 2;
  world.mode = 'playing';
  setClock(world, 2, 0, 34);
  world.player.x = cx + 42;
  world.player.y = cy - 16;
  world.player.facing = 1;
  world.player.health = 86;
  world.player.hunger = 64;
  world.inventory = { wood: 7, stone: 4, berry: 3, meat: 1 };
  world.score = 412;
  world.stats = { gathered: 21, built: 1, wolfKills: 0, nightsSurvived: 1 };
  addStructure(world, 'campfire', cx - 90, cy + 90);
  const tree = world.trees[0];
  tree.hp = 2;
  tree.shake = 1;
  burst(world, tree.x, tree.y - 16, 'leaf', 6);
  addFloater(world, tree.x, tree.y - 44, '+1 wood', '#ffe9a8');
  addFloater(world, cx - 60, cy - 130, '+1 berry', '#ffe9a8');
  setMessage(world, 'Day 2. Gather, build, eat.', 5);
  world.time = 96;
}

function sceneNight(world) {
  const cx = WORLD.width / 2;
  const cy = WORLD.height / 2;
  world.mode = 'playing';
  setClock(world, 3, 2, 19);
  world.player.x = cx - 30;
  world.player.y = cy + 10;
  world.player.facing = -1;
  world.player.health = 72;
  world.player.hunger = 48;
  world.inventory = { wood: 3, stone: 2, berry: 2, meat: 2 };
  world.score = 1180;
  world.stats = { gathered: 44, built: 6, wolfKills: 4, nightsSurvived: 2 };
  addStructure(world, 'campfire', cx + 55, cy + 45);
  addStructure(world, 'wall', cx + 150, cy - 30);
  addStructure(world, 'wall', cx + 165, cy + 25);
  addStructure(world, 'wall', cx + 150, cy + 85);
  addStructure(world, 'wall', cx + 90, cy - 80);
  addStructure(world, 'trap', cx - 150, cy + 55);
  addWolf(world, cx - 215, cy - 35);
  addWolf(world, cx - 255, cy + 95, 0.6);
  addWolf(world, cx + 250, cy - 120);
  addWolf(world, cx + 290, cy + 60, 0.85);
  setMessage(world, 'Night 3 — the pack is coming. Stay by the fire.', 5);
  world.time = 402;
}

function sceneEnd(world) {
  const cx = WORLD.width / 2;
  const cy = WORLD.height / 2;
  world.mode = 'over';
  setClock(world, 4, 2, 31);
  world.player.x = cx - 20;
  world.player.y = cy + 20;
  world.player.health = 0;
  world.player.hunger = 12;
  world.inventory = { wood: 1, stone: 0, berry: 0, meat: 1 };
  world.score = 2340;
  world.bestScore = 2340;
  world.stats = { gathered: 58, built: 9, wolfKills: 11, nightsSurvived: 3 };
  addStructure(world, 'campfire', cx + 70, cy + 60);
  addStructure(world, 'wall', cx + 150, cy + 10);
  addStructure(world, 'wall', cx + 150, cy + 65);
  addStructure(world, 'trap', cx - 120, cy + 80);
  addWolf(world, cx - 180, cy - 20);
  addWolf(world, cx + 230, cy - 90, 0.5);
  world.time = 640;
}

const SCENES = { start: sceneStart, day: sceneDay, night: sceneNight, end: sceneEnd };

export function setupShot(world, name) {
  const scene = SCENES[name] || SCENES.night;
  scene(world);
  const idle = { up: false, down: false, left: false, right: false };
  for (let i = 0; i < 24; i++) updateWorld(world, idle, 1 / 60);
  if (name === 'day') {
    const tree = world.trees[0];
    if (tree) tree.shake = 1;
  }
  return name;
}

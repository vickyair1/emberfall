// Emberfall entry point: input wiring, the fixed-step game loop, best-score
// storage and the ?shot= screenshot mode.
import { createWorld, updateWorld, gatherAt, placeBuild, eatFood, startGame, setMessage } from './world.js';
import { renderGame, fitCanvas } from './render.js';
import { setupShot } from './shots.js';
import { seedFromQuery } from './rng.js';
import { unlockAudio, sfx } from './audio.js';
import { WORLD } from './config.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const baseSeed = seedFromQuery(params, shotName ? 7 : Math.floor(Math.random() * 1e9) + 1);

let world = createWorld(baseSeed);
world.bestScore = loadBest();

const input = { up: false, down: false, left: false, right: false };
const mouse = { x: 0, y: 0, inside: false };
let view = { width: window.innerWidth, height: window.innerHeight };
let dpr = 1;

function loadBest() {
  try {
    return Number(window.localStorage.getItem('emberfall-best')) || 0;
  } catch {
    return 0;
  }
}

function saveBest() {
  try {
    window.localStorage.setItem('emberfall-best', String(Math.floor(world.bestScore)));
  } catch {
    // Storage may be unavailable; the in-memory best still shows.
  }
}

function resize() {
  dpr = fitCanvas(canvas);
  view = { width: window.innerWidth, height: window.innerHeight };
}

function restart() {
  world = createWorld(shotName ? baseSeed : Math.floor(Math.random() * 1e9) + 1);
  world.bestScore = loadBest();
  startGame(world);
}

function announce(text) {
  if (status) status.textContent = text;
}

function onKeyDown(event) {
  unlockAudio();
  const key = event.key.toLowerCase();
  if (key === ' ' || key === 'arrowup' || key === 'arrowdown') event.preventDefault();
  if (key === 'w' || key === 'arrowup') input.up = true;
  if (key === 's' || key === 'arrowdown') input.down = true;
  if (key === 'a' || key === 'arrowleft') input.left = true;
  if (key === 'd' || key === 'arrowright') input.right = true;
  if (key === ' ') {
    if (world.mode === 'title') {
      startGame(world);
      announce('Emberfall started. Gather wood and stone before dark.');
    } else if (world.mode === 'over') {
      restart();
      announce('New run started.');
    }
  }
  if (world.mode !== 'playing') return;
  if (key === 'p') {
    world.paused = !world.paused;
    announce(world.paused ? 'Paused.' : 'Resumed.');
  }
  if (world.paused) return;
  if (key === '1' || key === '2' || key === '3') {
    const kind = { 1: 'campfire', 2: 'wall', 3: 'trap' }[key];
    world.buildMode = world.buildMode === kind ? null : kind;
    if (world.buildMode) {
      setMessage(world, `Placing ${kind}: click to build, Esc to cancel.`, 2.4);
      sfx.pick();
    }
  }
  if (key === 'escape') world.buildMode = null;
  if (key === 'q') eatFood(world);
}

function onKeyUp(event) {
  const key = event.key.toLowerCase();
  if (key === 'w' || key === 'arrowup') input.up = false;
  if (key === 's' || key === 'arrowdown') input.down = false;
  if (key === 'a' || key === 'arrowleft') input.left = false;
  if (key === 'd' || key === 'arrowright') input.right = false;
}

function onMouseMove(event) {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  mouse.inside = true;
}

function onMouseDown(event) {
  unlockAudio();
  if (world.mode !== 'playing' || world.paused) return;
  const wx = event.clientX + world.camera.x;
  const wy = event.clientY + world.camera.y;
  if (world.buildMode) placeBuild(world, wx, wy);
  else gatherAt(world, wx, wy);
}

window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);
window.addEventListener('mousemove', onMouseMove);
window.addEventListener('mousedown', onMouseDown);
window.addEventListener('resize', resize);
canvas.addEventListener('mouseleave', () => {
  mouse.inside = false;
});

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderGame(ctx, world, view, mouse);
}

function trackBest() {
  if (world.score > world.bestScore) {
    world.bestScore = world.score;
    if (world.mode === 'over') saveBest();
  }
}

// A small read-only handle so automated playtests can assert on game state.
window.__emberfall = {
  snapshot() {
    const p = world.player;
    const nearestTree = world.trees
      .map((t) => ({ t, d: Math.hypot(t.x - p.x, t.y - p.y) }))
      .sort((a, b) => a.d - b.d)[0];
    return {
      mode: world.mode,
      paused: world.paused,
      day: world.day,
      phase: ['day', 'dusk', 'night', 'dawn'][world.phaseIndex],
      health: Math.round(p.health),
      hunger: Math.round(p.hunger),
      x: Math.round(p.x),
      y: Math.round(p.y),
      wood: world.inventory.wood,
      stone: world.inventory.stone,
      berry: world.inventory.berry,
      meat: world.inventory.meat,
      buildMode: world.buildMode,
      wolves: world.wolves.length,
      structures: world.structures.length,
      score: Math.floor(world.score),
      treeScreen: nearestTree
        ? { x: Math.round(nearestTree.t.x - world.camera.x), y: Math.round(nearestTree.t.y - world.camera.y), dist: Math.round(nearestTree.d) }
        : null,
      worldSize: WORLD,
    };
  },
};

resize();
if (shotName) {
  setupShot(world, shotName);
  draw();
  window.__shotReady = true;
} else {
  announce('Emberfall. Press Space to start.');
  let last = performance.now();
  let accumulator = 0;
  const step = 1 / 60;
  const frame = (now) => {
    accumulator += Math.min(0.25, (now - last) / 1000);
    last = now;
    while (accumulator >= step) {
      updateWorld(world, input, step);
      accumulator -= step;
    }
    trackBest();
    draw();
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

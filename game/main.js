// EMBERFALL — boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused and
// game over.
//
// ?seed=N fixes the world. ?shot=start|day|night|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, BUILD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BUILD, EVENT_EAT, EVENT_GATHER, EVENT_HURT, EVENT_KILL, EVENT_NIGHT, EVENT_OVER, EVENT_SWING } from './world.js';
import { ACTION_CANCEL, ACTION_CONFIRM, ACTION_EAT, ACTION_PAUSE, createInput } from './input.js';
import { createSoundBank } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const sounds = createSoundBank();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  window.__game = { world, screen: scene.screen, state: world.state };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let eatQueued = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Gather wood, stone and berries before dark.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    sounds.gameover();
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function playSounds(events) {
    if (events & EVENT_SWING) sounds.swing();
    if (events & EVENT_GATHER) sounds.pickup();
    if (events & EVENT_EAT) sounds.eat();
    if (events & EVENT_HURT) sounds.hurt();
    if (events & EVENT_KILL) sounds.wolfDie();
    if (events & EVENT_BUILD) sounds.build();
    if (events & EVENT_NIGHT) sounds.howl();
  }

  function buildKeyToKind(code) {
    if (code === 'Digit1') return 'fire';
    if (code === 'Digit2') return 'wall';
    if (code === 'Digit3') return 'spikes';
    return null;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (input.takeMute()) {
      const muted = sounds.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    const buildCode = input.takeBuildKey();
    if (buildCode && screen === SCREEN_PLAY) {
      const kind = buildKeyToKind(buildCode);
      if (kind) {
        world.state.blueprint = world.state.blueprint === kind ? null : kind;
        sounds.click();
      }
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      sounds.unlock();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_CANCEL && screen === SCREEN_PLAY) {
      world.state.blueprint = null;
    }
    if (actions & ACTION_EAT && screen === SCREEN_PLAY) eatQueued = true;
  }

  function stepWorld() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0 });
      return;
    }
    const move = input.move();
    const mouse = input.mouse();
    const aim = renderer.toWorld(mouse.x, mouse.y);
    const clicked = input.takeSwing();
    const placing = clicked && world.state.blueprint;
    const stepInput = {
      mx: move.x,
      my: move.y,
      aimX: aim.x,
      aimY: aim.y,
      swing: clicked && !placing,
      eat: eatQueued,
      selectBuild: null,
      place: placing,
      placeX: aim.x,
      placeY: aim.y,
      cancel: false,
    };
    eatQueued = false;
    const events = world.step(STEP, stepInput);
    playSounds(events);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_NIGHT) announce(`Night ${world.state.day}. The wolves come.`);
  }

  function ghost() {
    if (screen !== SCREEN_PLAY) return null;
    const kind = world.state.blueprint;
    if (!kind) return null;
    const mouse = input.mouse();
    if (!mouse.inside) return null;
    const aim = renderer.toWorld(mouse.x, mouse.y);
    const cost = BUILD[kind];
    const afford = world.state.inv.wood >= cost.wood && world.state.inv.stone >= cost.stone;
    return { kind, x: aim.x, y: aim.y, valid: afford && world.canPlace(kind, aim.x, aim.y) };
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        stepWorld();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, ghost());
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  window.__game = { world, get screen() { return screen; }, state: world.state };
  announce('Emberfall. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

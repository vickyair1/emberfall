// EMBERFALL — tuning numbers and colours in one place.
// The world is 2400x1600; the camera shows a window of it sized to the browser.
// The simulation runs in fixed 1/60 s steps, so no rule depends on the frame rate.

export const STEP = 1 / 60;

export const WORLD = { width: 2400, height: 1600 };

/** One full day: 80 s of daylight, 10 s of dusk, 50 s of night, 10 s of dawn. */
export const DAY_CYCLE = { day: 80, dusk: 10, night: 50, dawn: 10 };
export const CYCLE_SECONDS = DAY_CYCLE.day + DAY_CYCLE.dusk + DAY_CYCLE.night + DAY_CYCLE.dawn;

export const PLAYER = {
  radius: 16,
  speed: 230,
  maxHp: 100,
  maxHunger: 100,
  /** Hunger drains from full to empty in this many seconds. */
  hungerSeconds: 300,
  /** Health lost per second while starving. */
  starveDps: 2,
  axeDamage: 12,
  axeRange: 86,
  axeArc: 1.15,
  swingSeconds: 0.4,
  invulnerable: 0.7,
};

export const WOLF = {
  radius: 15,
  hp: 30,
  speed: 165,
  speedPerNight: 9,
  maxSpeed: 235,
  damage: 9,
  biteCooldown: 0.9,
  /** Wolves in the night's pack: 2 + night, capped. */
  packBase: 2,
  packCap: 10,
  /** A wolf burns this fast inside a campfire's light. */
  burnDps: 4,
  /** Wolves keep this far from a lit fire unless the player is close to it. */
  fireKeepOut: 150,
};

export const RESOURCE = {
  treeHp: 3,
  rockHp: 3,
  bushBerries: 3,
  bushRegrowSeconds: 60,
  /** Bonus wood/stone when a tree/rock is felled. */
  fellBonus: 1,
};

export const BUILD = {
  fire: { wood: 5, stone: 3, name: 'Campfire', key: '1', hp: 80, light: 260, healRadius: 230, healPerSecond: 1.5 },
  wall: { wood: 4, stone: 0, name: 'Wooden Wall', key: '2', hp: 60, light: 0 },
  spikes: { wood: 3, stone: 2, name: 'Spike Trap', key: '3', hp: 40, light: 0, dps: 10 },
};

export const FOOD = {
  berry: { hunger: 18, hp: 2 },
  meat: { hunger: 32, hp: 6 },
};

export const SCORE = { kill: 25, gather: 2, build: 15, day: 100 };

export const PALETTE = {
  backdrop: '#0a0e14',
  grass: '#4a7c3a',
  grassDark: '#3e6b31',
  grassLight: '#578a44',
  dirt: '#8a6b45',
  dirtDark: '#77593a',
  pond: '#3f7fa8',
  pondDeep: '#2f6488',
  treeTrunk: '#6b4a2b',
  treeLeaf: '#2f6b2a',
  treeLeafLight: '#3f8540',
  rock: '#8d8d94',
  rockDark: '#6e6e75',
  bush: '#2a5d33',
  berry: '#e5484d',
  flower: '#f2c94c',
  wall: '#8a6238',
  wallDark: '#6b4a2b',
  spike: '#c9c9cf',
  fireStone: '#7a7a82',
  fireGlow: '#ff9a3c',
  flame: '#ffb347',
  flameHot: '#ffe08a',
  wolf: '#6e6e7c',
  wolfDark: '#4a4a58',
  wolfEye: '#ff5a4d',
  playerCloak: '#3f6fb5',
  playerCloakDark: '#2c4f85',
  playerSkin: '#e8b98a',
  playerHood: '#2c4f85',
  axeHandle: '#7a5230',
  axeHead: '#c9c9cf',
  meat: '#c96a5a',
  text: '#f2efe6',
  muted: '#b8b2a4',
  panel: 'rgba(12, 16, 22, 0.88)',
  panelBorder: '#5a5346',
  barBg: 'rgba(0, 0, 0, 0.55)',
  hp: '#e5484d',
  hunger: '#f2a33c',
  night: '#060a1e',
  dusk: '#b35c2e',
  dawn: '#e8a35c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'emberfall.best';

// Emberfall tuning constants: world size, the day/night clock, build costs,
// creature stats and the palette the renderer paints with.
export const WORLD = { width: 2600, height: 1800 };

export const PHASES = [
  { name: 'day', seconds: 80, label: 'Day' },
  { name: 'dusk', seconds: 10, label: 'Dusk' },
  { name: 'night', seconds: 50, label: 'Night' },
  { name: 'dawn', seconds: 10, label: 'Dawn' },
];

export const PLAYER = {
  radius: 14,
  speed: 215,
  maxHealth: 100,
  maxHunger: 100,
  hungerPerSecond: 0.55,
  starveDamagePerSecond: 2.2,
  reach: 105,
  gatherCooldown: 0.28,
};

export const BUILDS = {
  campfire: { key: '1', name: 'Campfire', cost: { wood: 5, stone: 3 }, radius: 16, hp: 60 },
  wall: { key: '2', name: 'Wall', cost: { wood: 4 }, radius: 20, hp: 90 },
  trap: { key: '3', name: 'Spike Trap', cost: { wood: 3, stone: 2 }, radius: 18, hp: 40 },
};

export const WOLF = {
  radius: 13,
  speed: 118,
  hp: 34,
  biteDamage: 9,
  biteCooldown: 0.9,
  fireDamagePerSecond: 14,
  trapDamagePerSecond: 22,
};

export const CAMPFIRE = { lightRadius: 235, healRadius: 120, healPerSecond: 4.5, burnRadius: 95 };

export const FOOD = {
  berry: { hunger: 16, health: 2 },
  meat: { hunger: 34, health: 8 },
};

export const SCORE = { perSecondAlive: 2, perGather: 3, perBuild: 15, perWolfKill: 40, perNightSurvived: 120 };

export const PALETTE = {
  grassDay: '#4a7c3a',
  grassNight: '#22301f',
  dirt: '#7a5c38',
  treeTrunk: '#6b4423',
  treeLeaf: '#2f6b2e',
  treeLeafDark: '#245423',
  rock: '#8d9299',
  rockDark: '#6d7278',
  berry: '#c73e5d',
  bush: '#356b33',
  player: '#e8b25a',
  playerCoat: '#b5533c',
  wolf: '#4b4f57',
  wolfDark: '#33373e',
  fire: '#ff9c3a',
  fireCore: '#ffd76a',
  wall: '#8a6238',
  hudPanel: 'rgba(12,14,10,0.72)',
  hudText: '#f3ead2',
  health: '#d9534f',
  hunger: '#e8a13a',
};

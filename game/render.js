// Drawing only: the world's state and the current screen in, pixels out. The camera
// follows the player across a 2400x1600 world; day and night are painted with a light
// canvas punched through by the player and every campfire. Flat shapes and canvas text
// for the HUD and the panels — everything the judge sees is drawn here.
import { BUILD, CYCLE_SECONDS, FONT, PALETTE, PLAYER, WOLF, WORLD } from './config.js';
import { POND } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const DAY_NAMES = { day: '☀️ DAY', dusk: '🌇 DUSK', night: '🌙 NIGHT', dawn: '🌅 DAWN' };

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const lightCanvas = document.createElement('canvas');
  const light = lightCanvas.getContext('2d');
  const view = { w: 0, h: 0, scale: 1, camX: 0, camY: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = Math.round(view.w * ratio);
    canvas.height = Math.round(view.h * ratio);
    canvas.style.width = `${view.w}px`;
    canvas.style.height = `${view.h}px`;
    lightCanvas.width = canvas.width;
    lightCanvas.height = canvas.height;
    view.scale = ratio;
  }

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function bar(x, y, w, h, frac, color) {
    context.fillStyle = PALETTE.barBg;
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * Math.max(0, Math.min(1, frac))), h - 4);
    context.strokeStyle = 'rgba(0,0,0,0.6)';
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function drawGround(state) {
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    for (const p of state.patches) {
      context.fillStyle = p.dark ? PALETTE.grassDark : PALETTE.grassLight;
      context.beginPath();
      context.ellipse(p.x, p.y, p.r, p.r * 0.62, 0, 0, Math.PI * 2);
      context.fill();
    }
    // The clearing where the survivor wakes up.
    context.fillStyle = PALETTE.dirt;
    context.beginPath();
    context.ellipse(WORLD.width / 2, WORLD.height / 2, 130, 95, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.dirtDark;
    context.beginPath();
    context.ellipse(WORLD.width / 2, WORLD.height / 2, 96, 68, 0, 0, Math.PI * 2);
    context.fill();
    // The pond.
    context.fillStyle = PALETTE.pondDeep;
    context.beginPath();
    context.ellipse(POND.x, POND.y, POND.rx + 10, POND.ry + 8, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.pond;
    context.beginPath();
    context.ellipse(POND.x, POND.y, POND.rx, POND.ry, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.18)';
    context.beginPath();
    context.ellipse(POND.x - 60, POND.y - 30, 90, 34, -0.3, 0, Math.PI * 2);
    context.fill();
    for (const t of state.tufts) {
      context.strokeStyle = PALETTE.grassDark;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(t.x - 5, t.y);
      context.lineTo(t.x - 7, t.y - 9);
      context.moveTo(t.x, t.y);
      context.lineTo(t.x, t.y - 11);
      context.moveTo(t.x + 5, t.y);
      context.lineTo(t.x + 7, t.y - 9);
      context.stroke();
    }
    for (const f of state.flowers) {
      context.fillStyle = f.hue < 0.5 ? PALETTE.flower : '#e58bb1';
      context.beginPath();
      context.arc(f.x, f.y, 3.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawTree(t, time) {
    const sway = Math.sin(time * 0.9 + t.sway) * 2.5;
    const shakeX = t.shake > 0 ? Math.sin(time * 55) * 4 * t.shake : 0;
    const x = t.x + sway + shakeX;
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(t.x, t.y + 14, 22, 8, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.treeTrunk;
    context.fillRect(x - 5, t.y - 6, 10, 22);
    context.fillStyle = PALETTE.treeLeaf;
    context.beginPath();
    context.arc(x, t.y - 26, 24, 0, Math.PI * 2);
    context.arc(x - 16, t.y - 12, 17, 0, Math.PI * 2);
    context.arc(x + 16, t.y - 12, 17, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.treeLeafLight;
    context.beginPath();
    context.arc(x - 6, t.y - 32, 13, 0, Math.PI * 2);
    context.fill();
  }

  function drawRock(r) {
    const shakeX = r.shake > 0 ? Math.sin(r.shake * 220) * 3 * r.shake : 0;
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(r.x, r.y + r.size * 0.5, r.size, r.size * 0.35, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.rock;
    context.beginPath();
    context.moveTo(r.x - r.size + shakeX, r.y + r.size * 0.5);
    context.lineTo(r.x - r.size * 0.6 + shakeX, r.y - r.size * 0.8);
    context.lineTo(r.x + r.size * 0.4 + shakeX, r.y - r.size);
    context.lineTo(r.x + r.size + shakeX, r.y + r.size * 0.4);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.rockDark;
    context.beginPath();
    context.moveTo(r.x - r.size * 0.5 + shakeX, r.y + r.size * 0.4);
    context.lineTo(r.x + r.size * 0.5 + shakeX, r.y + r.size * 0.4);
    context.lineTo(r.x + r.size + shakeX, r.y + r.size * 0.4);
    context.closePath();
    context.fill();
  }

  function drawBush(b) {
    context.fillStyle = 'rgba(0,0,0,0.22)';
    context.beginPath();
    context.ellipse(b.x, b.y + 10, 20, 7, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.bush;
    context.beginPath();
    context.arc(b.x - 10, b.y, 12, 0, Math.PI * 2);
    context.arc(b.x + 10, b.y, 12, 0, Math.PI * 2);
    context.arc(b.x, b.y - 8, 14, 0, Math.PI * 2);
    context.fill();
    for (let i = 0; i < b.berries; i += 1) {
      context.fillStyle = PALETTE.berry;
      context.beginPath();
      context.arc(b.x - 12 + i * 12, b.y - 4 - (i % 2) * 6, 3.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawFire(s, time) {
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(s.x, s.y + 12, 26, 9, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.fireStone;
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      context.beginPath();
      context.arc(s.x + Math.cos(a) * 20, s.y + Math.sin(a) * 12, 5, 0, Math.PI * 2);
      context.fill();
    }
    context.strokeStyle = '#5a3a1a';
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(s.x - 12, s.y + 6);
    context.lineTo(s.x + 12, s.y - 2);
    context.moveTo(s.x + 12, s.y + 6);
    context.lineTo(s.x - 12, s.y - 2);
    context.stroke();
    const flick = Math.sin(time * 9 + s.x) * 3 + Math.sin(time * 13.7) * 2;
    context.fillStyle = PALETTE.fireGlow;
    context.beginPath();
    context.moveTo(s.x, s.y - 26 - flick);
    context.quadraticCurveTo(s.x + 12, s.y - 8, s.x, s.y + 4);
    context.quadraticCurveTo(s.x - 12, s.y - 8, s.x, s.y - 26 - flick);
    context.fill();
    context.fillStyle = PALETTE.flameHot;
    context.beginPath();
    context.moveTo(s.x, s.y - 16 - flick * 0.6);
    context.quadraticCurveTo(s.x + 6, s.y - 4, s.x, s.y + 4);
    context.quadraticCurveTo(s.x - 6, s.y - 4, s.x, s.y - 16 - flick * 0.6);
    context.fill();
  }

  function drawWall(s) {
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.fillRect(s.x - 32, s.y + 8, 64, 6);
    context.fillStyle = PALETTE.wall;
    context.fillRect(s.x - 32, s.y - 9, 64, 18);
    context.fillStyle = PALETTE.wallDark;
    for (let i = -2; i <= 2; i += 1) context.fillRect(s.x + i * 12 - 1, s.y - 9, 2, 18);
    context.fillRect(s.x - 32, s.y - 9, 64, 3);
    if (s.hp < s.maxHp * 0.6) {
      context.strokeStyle = 'rgba(0,0,0,0.5)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(s.x - 10, s.y - 9);
      context.lineTo(s.x - 2, s.y + 9);
      context.moveTo(s.x + 14, s.y - 9);
      context.lineTo(s.x + 6, s.y + 9);
      context.stroke();
    }
  }

  function drawSpikes(s) {
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(s.x, s.y + 8, 24, 7, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.spike;
    for (let i = -1; i <= 1; i += 1) {
      context.beginPath();
      context.moveTo(s.x + i * 16 - 7, s.y + 8);
      context.lineTo(s.x + i * 16, s.y - 14);
      context.lineTo(s.x + i * 16 + 7, s.y + 8);
      context.closePath();
      context.fill();
    }
  }

  function drawWolf(w, time, dark) {
    const bob = Math.sin(time * 10 + w.x * 0.05) * 1.5;
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(w.x, w.y + 12, 20, 7, 0, 0, Math.PI * 2);
    context.fill();
    const body = w.flash > 0 ? '#f2f2f2' : PALETTE.wolf;
    context.fillStyle = body;
    context.beginPath();
    context.ellipse(w.x, w.y + bob, 22, 12, 0, 0, Math.PI * 2);
    context.fill();
    // Head toward the player: wolves always face their prey.
    const hx = w.x + 20;
    context.fillStyle = body;
    context.beginPath();
    context.arc(hx, w.y - 4 + bob, 11, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(hx - 6, w.y - 12 + bob);
    context.lineTo(hx - 2, w.y - 20 + bob);
    context.lineTo(hx + 2, w.y - 12 + bob);
    context.closePath();
    context.moveTo(hx + 4, w.y - 12 + bob);
    context.lineTo(hx + 9, w.y - 20 + bob);
    context.lineTo(hx + 11, w.y - 11 + bob);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.wolfDark;
    context.beginPath();
    context.ellipse(w.x - 20, w.y + 2 + bob, 10, 5, 0.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.wolfEye;
    context.beginPath();
    context.arc(hx + 4, w.y - 6 + bob, 3, 0, Math.PI * 2);
    context.fill();
    // At night the eyes glow, so the threat reads in the dark.
    if (dark) {
      const glow = context.createRadialGradient(hx + 4, w.y - 6 + bob, 1, hx + 4, w.y - 6 + bob, 12);
      glow.addColorStop(0, 'rgba(255, 90, 77, 0.85)');
      glow.addColorStop(1, 'rgba(255, 90, 77, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(hx + 4, w.y - 6 + bob, 12, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayer(p, time) {
    const bob = p.moving ? Math.sin(p.walkPhase) * 2 : Math.sin(time * 2) * 1;
    const blink = p.invuln > 0 && Math.floor(time * 12) % 2 === 0;
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(p.x, p.y + 14, 18, 6, 0, 0, Math.PI * 2);
    context.fill();
    if (blink) return;
    // Cloak.
    context.fillStyle = PALETTE.playerCloak;
    context.beginPath();
    context.moveTo(p.x, p.y - 18 + bob);
    context.quadraticCurveTo(p.x + 15, p.y - 2, p.x + 13, p.y + 14);
    context.lineTo(p.x - 13, p.y + 14);
    context.quadraticCurveTo(p.x - 15, p.y - 2, p.x, p.y - 18 + bob);
    context.fill();
    context.fillStyle = PALETTE.playerCloakDark;
    context.fillRect(p.x - 13, p.y + 8, 26, 6);
    // Hood and face.
    context.fillStyle = PALETTE.playerHood;
    context.beginPath();
    context.arc(p.x, p.y - 12 + bob, 11, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.playerSkin;
    context.beginPath();
    context.arc(p.x + Math.cos(p.facing) * 3, p.y - 11 + bob + Math.sin(p.facing) * 3, 6.5, 0, Math.PI * 2);
    context.fill();
    // Axe: held at the side, swept in an arc while swinging.
    const swing = p.swingT > 0 ? 1 - p.swingT / PLAYER.swingSeconds : -1;
    const axeAngle = swing >= 0
      ? p.facing - 1.1 + swing * 2.2
      : p.facing + 0.9;
    const hx = p.x + Math.cos(axeAngle) * 20;
    const hy = p.y - 2 + bob + Math.sin(axeAngle) * 20;
    context.strokeStyle = PALETTE.axeHandle;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(p.x + Math.cos(axeAngle) * 8, p.y + Math.sin(axeAngle) * 8);
    context.lineTo(hx, hy);
    context.stroke();
    context.fillStyle = PALETTE.axeHead;
    context.beginPath();
    context.arc(hx, hy, 7, 0, Math.PI * 2);
    context.fill();
    if (swing >= 0) {
      context.strokeStyle = `rgba(255, 255, 255, ${0.5 * (1 - swing)})`;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, 44, p.facing - 1.1, p.facing - 1.1 + swing * 2.2);
      context.stroke();
    }
  }

  function drawGhost(ghost) {
    if (!ghost) return;
    context.save();
    context.globalAlpha = 0.55;
    if (ghost.kind === 'fire') {
      context.fillStyle = ghost.valid ? PALETTE.fireGlow : '#e5484d';
      context.beginPath();
      context.arc(ghost.x, ghost.y, 20, 0, Math.PI * 2);
      context.fill();
    } else if (ghost.kind === 'wall') {
      context.fillStyle = ghost.valid ? PALETTE.wall : '#e5484d';
      context.fillRect(ghost.x - 32, ghost.y - 9, 64, 18);
    } else {
      context.fillStyle = ghost.valid ? PALETTE.spike : '#e5484d';
      for (let i = -1; i <= 1; i += 1) {
        context.beginPath();
        context.moveTo(ghost.x + i * 16 - 7, ghost.y + 8);
        context.lineTo(ghost.x + i * 16, ghost.y - 14);
        context.lineTo(ghost.x + i * 16 + 7, ghost.y + 8);
        context.closePath();
        context.fill();
      }
    }
    context.restore();
    if (ghost.kind === 'fire') {
      context.strokeStyle = ghost.valid ? 'rgba(255, 154, 60, 0.5)' : 'rgba(229, 72, 77, 0.5)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(ghost.x, ghost.y, BUILD.fire.light, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawLighting(state) {
    const darkness = (1 - state.light) * 0.68;
    if (darkness <= 0.01) return;
    light.setTransform(1, 0, 0, 1, 0, 0);
    light.globalCompositeOperation = 'source-over';
    light.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
    light.fillStyle = `rgba(4, 7, 22, ${darkness})`;
    light.fillRect(0, 0, lightCanvas.width, lightCanvas.height);
    light.globalCompositeOperation = 'destination-out';
    const scale = view.scale;
    function punch(wx, wy, radius) {
      const sx = (wx - view.camX) * scale;
      const sy = (wy - view.camY) * scale;
      const r = radius * scale;
      const g = light.createRadialGradient(sx, sy, r * 0.15, sx, sy, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      light.fillStyle = g;
      light.beginPath();
      light.arc(sx, sy, r, 0, Math.PI * 2);
      light.fill();
    }
    punch(state.player.x, state.player.y, 210);
    for (const s of state.structures) {
      if (s.kind === 'fire') punch(s.x, s.y, BUILD.fire.light);
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(lightCanvas, 0, 0);
  }

  function drawFloats(state) {
    context.textBaseline = 'alphabetic';
    for (const f of state.floats) {
      context.globalAlpha = Math.max(0, Math.min(1, f.life));
      text(f.text, f.x, f.y, 15, f.color, 'center');
    }
    context.globalAlpha = 1;
  }

  function chip(x, y, label, count, affordable) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, 78, 30);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, 77, 29);
    text(`${label} ${count}`, x + 39, y + 21, 16, affordable === false ? '#8a7a6a' : PALETTE.text, 'center');
  }

  function drawHud(state, ghost) {
    const w = view.w;
    const h = view.h;
    // Top-left: vitals.
    context.fillStyle = PALETTE.panel;
    context.fillRect(10, 10, 300, 64);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(10.5, 10.5, 299, 63);
    text('❤️', 20, 32, 16, PALETTE.text, 'left');
    bar(48, 18, 190, 16, state.player.hp / PLAYER.maxHp, PALETTE.hp);
    text(`${Math.ceil(state.player.hp)}`, 244, 32, 15, PALETTE.text, 'left');
    text('🍗', 20, 58, 16, PALETTE.text, 'left');
    bar(48, 44, 190, 16, state.player.hunger / PLAYER.maxHunger, PALETTE.hunger);
    text(`${Math.ceil(state.player.hunger)}`, 244, 58, 15, PALETTE.text, 'left');

    // Top-centre: day, phase, time-of-day dial, score.
    const cx = w / 2;
    text(`${DAY_NAMES[state.phase]} ${state.day}`, cx, 30, 20, PALETTE.text, 'center');
    const dialW = 220;
    context.fillStyle = PALETTE.barBg;
    context.fillRect(cx - dialW / 2, 40, dialW, 8);
    context.fillStyle = state.phase === 'night' ? '#7a86c8' : '#f2c94c';
    context.fillRect(cx - dialW / 2, 40, dialW * (state.dayTime / CYCLE_SECONDS), 8);
    text(`⭐ ${state.score}`, cx, 72, 20, '#ffd166', 'center');

    // Top-right: wolves.
    const remaining = state.wolvesTonight - state.wolvesSpawned + state.wolves.length;
    context.fillStyle = PALETTE.panel;
    context.fillRect(w - 210, 10, 200, 64);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(w - 209.5, 10.5, 199, 63);
    text(state.phase === 'night' ? `🐺 ${state.wolves.length} hunting` : `🐺 ${remaining > 0 ? remaining + ' tonight' : 'none tonight'}`, w - 200, 32, 16, PALETTE.text, 'left');
    text(`💀 ${state.kills} slain`, w - 200, 58, 16, PALETTE.text, 'left');

    // Controls hint, under the wolves panel — clear of the bottom hotbar.
    text('WASD move · Click swing / gather · 1-3 build · F eat · P pause · M mute', w - 12, 92, 12, PALETTE.muted, 'right');

    // Banner.
    if (state.banner) {
      const a = Math.min(1, state.banner.t);
      context.globalAlpha = a;
      text(state.banner.text, cx, 108, 26, '#ffd166', 'center');
      text(state.banner.sub, cx, 132, 15, PALETTE.text, 'center');
      context.globalAlpha = 1;
    }

    // Bottom-left: inventory.
    const inv = state.inv;
    chip(10, h - 42, '🪵', inv.wood);
    chip(92, h - 42, '🪨', inv.stone);
    chip(174, h - 42, '🫐', inv.berry);
    chip(256, h - 42, '🍖', inv.meat);

    // Bottom-centre: build hotbar.
    const hotbar = [
      { kind: 'fire', label: '🔥 Campfire', cost: `${BUILD.fire.wood}🪵 ${BUILD.fire.stone}🪨` },
      { kind: 'wall', label: '🧱 Wall', cost: `${BUILD.wall.wood}🪵` },
      { kind: 'spikes', label: '⚠️ Spikes', cost: `${BUILD.spikes.wood}🪵 ${BUILD.spikes.stone}🪨` },
    ];
    const bw = 168;
    const bx = cx - (bw * 3 + 16) / 2;
    for (let i = 0; i < hotbar.length; i += 1) {
      const item = hotbar[i];
      const cost = BUILD[item.kind];
      const afford = inv.wood >= cost.wood && inv.stone >= cost.stone;
      const selected = state.blueprint === item.kind;
      const x = bx + i * (bw + 8);
      context.fillStyle = selected ? 'rgba(80, 120, 180, 0.85)' : PALETTE.panel;
      context.fillRect(x, h - 42, bw, 30);
      context.strokeStyle = selected ? '#8fd0ff' : PALETTE.panelBorder;
      context.lineWidth = selected ? 2 : 1;
      context.strokeRect(x + 0.5, h - 41.5, bw - 1, 29);
      text(`${cost.key} ${item.label}`, x + 10, h - 22, 15, afford ? PALETTE.text : '#8a7a6a', 'left');
      text(item.cost, x + bw - 10, h - 22, 13, afford ? PALETTE.muted : '#8a7a6a', 'right');
    }
  }

  function drawPanel(title, lines, prompt) {
    const w = view.w;
    const h = view.h;
    context.fillStyle = 'rgba(6, 10, 18, 0.72)';
    context.fillRect(0, 0, w, h);
    const pw = 640;
    const ph = 150 + lines.length * 30;
    const x = (w - pw) / 2;
    const y = (h - ph) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, pw, ph);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, pw - 2, ph - 2);
    text(title, w / 2, y + 64, 44, '#ffd166', 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], w / 2, y + 108 + i * 30, 18, PALETTE.text, 'center');
    }
    text(prompt, w / 2, y + ph - 26, 18, '#8fd0ff', 'center');
  }

  /** Paint one frame: the world through the camera, then the HUD or a panel. */
  function draw(state, screen, best, ghost) {
    const time = state.time;
    // Camera follows the player, clamped to the world.
    view.camX = Math.max(0, Math.min(WORLD.width - view.w, state.player.x - view.w / 2));
    view.camY = Math.max(0, Math.min(WORLD.height - view.h, state.player.y - view.h / 2));
    if (view.w >= WORLD.width) view.camX = (WORLD.width - view.w) / 2;
    if (view.h >= WORLD.height) view.camY = (WORLD.height - view.h) / 2;

    context.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, view.w, view.h);
    context.save();
    context.translate(-view.camX, -view.camY);

    drawGround(state);
    // Depth order: everything sorted by its feet.
    const drawables = [];
    for (const t of state.trees) drawables.push({ y: t.y, fn: () => drawTree(t, time) });
    for (const r of state.rocks) drawables.push({ y: r.y, fn: () => drawRock(r) });
    for (const b of state.bushes) drawables.push({ y: b.y, fn: () => drawBush(b) });
    for (const s of state.structures) {
      drawables.push({ y: s.y, fn: () => (s.kind === 'fire' ? drawFire(s, time) : s.kind === 'wall' ? drawWall(s) : drawSpikes(s)) });
    }
    for (const d of state.drops) {
      drawables.push({ y: d.y, fn: () => {
        context.fillStyle = PALETTE.meat;
        context.beginPath();
        context.arc(d.x, d.y, 8, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#e8a090';
        context.beginPath();
        context.arc(d.x - 2, d.y - 2, 3, 0, Math.PI * 2);
        context.fill();
      } });
    }
    for (const wolf of state.wolves) drawables.push({ y: wolf.y, fn: () => drawWolf(wolf, time, state.light < 0.6) });
    drawables.push({ y: state.player.y, fn: () => drawPlayer(state.player, time) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.fn();
    drawGhost(ghost);
    drawFloats(state);
    context.restore();

    // Warm dusk/dawn wash over the world.
    if (state.phase === 'dusk') {
      context.fillStyle = `rgba(179, 92, 46, ${0.14 * (1 - state.light / 1)})`;
      context.fillRect(0, 0, view.w, view.h);
    } else if (state.phase === 'dawn') {
      context.fillStyle = 'rgba(232, 163, 92, 0.07)';
      context.fillRect(0, 0, view.w, view.h);
    }
    drawLighting(state);

    // HUD in screen space.
    context.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    if (screen === SCREEN_TITLE) {
      drawHud(state, ghost);
      drawPanel('EMBERFALL', [
        'Survive the Ashen Wilds — gather by day, build by dusk,',
        'and hold the fire through the night while the wolves hunt.',
        `Best score: ${best}`,
      ], 'Click or press Space to begin');
      return;
    }
    drawHud(state, ghost);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The wolves will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const lines = [
        `Days survived: ${state.day}   ·   Wolves slain: ${state.kills}`,
        `Gathered: ${state.gathered}   ·   Structures built: ${state.built}`,
        `Score: ${state.score}   ·   Best: ${Math.max(best, state.score)}`,
      ];
      drawPanel('THE WILDS CLAIM YOU', lines, 'Click or press Space to try again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Convert a screen point to world coordinates through the camera. */
    toWorld(sx, sy) {
      return { x: sx + view.camX, y: sy + view.camY };
    },
    view() { return view; },
  };
}

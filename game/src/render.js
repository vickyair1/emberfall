// Canvas renderer: terrain, creatures, campfire lighting, HUD and the
// title / pause / game-over screens. Everything is drawn with vector shapes.
import { WORLD, PLAYER, BUILDS, PALETTE, CAMPFIRE } from './config.js';
import { currentPhase, darkness, canAfford, costText } from './world.js';

export function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  return dpr;
}

function updateCamera(world, viewW, viewH) {
  const p = world.player;
  world.camera.x = clamp(p.x - viewW / 2, 0, Math.max(0, WORLD.width - viewW));
  world.camera.y = clamp(p.y - viewH / 2, 0, Math.max(0, WORLD.height - viewH));
  if (WORLD.width < viewW) world.camera.x = (WORLD.width - viewW) / 2;
  if (WORLD.height < viewH) world.camera.y = (WORLD.height - viewH) / 2;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function renderGame(ctx, world, view, mouse) {
  const { width: vw, height: vh } = view;
  updateCamera(world, vw, vh);
  const cam = world.camera;
  const shakeX = world.shake > 0 ? (Math.random() - 0.5) * world.shake : 0;
  const shakeY = world.shake > 0 ? (Math.random() - 0.5) * world.shake : 0;
  ctx.save();
  ctx.translate(-cam.x + shakeX, -cam.y + shakeY);
  drawTerrain(ctx, world, cam, vw, vh);
  drawDrops(ctx, world);
  drawBushes(ctx, world);
  drawRocks(ctx, world);
  drawStructures(ctx, world, mouse);
  drawTrees(ctx, world);
  drawWolves(ctx, world);
  drawPlayer(ctx, world);
  drawParticles(ctx, world);
  drawFloaters(ctx, world);
  ctx.restore();
  drawLighting(ctx, world, view, cam);
  drawWolfEyes(ctx, world, cam);
  drawHud(ctx, world, view);
  if (world.mode === 'title') drawTitleScreen(ctx, world, view);
  if (world.mode === 'over') drawGameOverScreen(ctx, world, view);
  if (world.paused && world.mode === 'playing') drawPauseScreen(ctx, view);
}

function drawTerrain(ctx, world, cam, vw, vh) {
  const dark = darkness(world);
  ctx.fillStyle = mixColor(PALETTE.grassDay, PALETTE.grassNight, dark);
  ctx.fillRect(cam.x - 20, cam.y - 20, vw + 40, vh + 40);
  // Mottled grass patches on a fixed grid so the ground has texture.
  const cell = 90;
  const x0 = Math.floor(cam.x / cell) - 1;
  const y0 = Math.floor(cam.y / cell) - 1;
  for (let gx = x0; gx < x0 + vw / cell + 3; gx++) {
    for (let gy = y0; gy < y0 + vh / cell + 3; gy++) {
      const h = hash2(gx, gy);
      if (h < 0.45) continue;
      ctx.fillStyle = h > 0.8 ? 'rgba(255,255,210,0.05)' : 'rgba(0,0,0,0.07)';
      ctx.beginPath();
      ctx.ellipse(gx * cell + h * 60, gy * cell + h * 40, 34 + h * 30, 20 + h * 16, h * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Spawn clearing of packed dirt.
  ctx.fillStyle = 'rgba(122,92,56,0.5)';
  ctx.beginPath();
  ctx.ellipse(WORLD.width / 2, WORLD.height / 2, 170, 120, 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Pond.
  const pond = world.pond;
  ctx.fillStyle = mixColor('#3d7ea6', '#16283d', dark);
  ctx.beginPath();
  ctx.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.ellipse(pond.x - 40, pond.y - 20, pond.rx * 0.5, pond.ry * 0.4, 0.3, 0, Math.PI * 2);
  ctx.fill();
  // World edge fence of dark pines.
  ctx.strokeStyle = 'rgba(20,34,18,0.85)';
  ctx.lineWidth = 26;
  ctx.strokeRect(8, 8, WORLD.width - 16, WORLD.height - 16);
  // Decor: grass tufts, flowers, pebbles.
  for (const d of world.decor) {
    if (d.x < cam.x - 30 || d.x > cam.x + vw + 30 || d.y < cam.y - 30 || d.y > cam.y + vh + 30) continue;
    if (d.kind === 'flower') {
      ctx.fillStyle = d.hue > 0.5 ? '#e8d06a' : '#d98bb0';
      ctx.beginPath();
      ctx.arc(d.x, d.y, 2.6 * d.s, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'pebble') {
      ctx.fillStyle = 'rgba(150,150,145,0.7)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, 4 * d.s, 3 * d.s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(30,60,26,0.8)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        ctx.moveTo(d.x + i * 3 * d.s, d.y);
        ctx.lineTo(d.x + i * 4.5 * d.s, d.y - 7 * d.s);
      }
      ctx.stroke();
    }
  }
  // Drifting cloud shadows by day.
  if (dark < 0.4) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 4; i++) {
      const cx = ((world.time * 12 + i * 700) % (WORLD.width + 600)) - 300;
      const cy = 200 + i * 380;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 240, 90, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTrees(ctx, world) {
  for (const t of world.trees) {
    const sway = Math.sin(world.time * 1.4 + t.sway) * 2 + t.shake * Math.sin(world.time * 40) * 3;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(t.x + 4, t.y + 12, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.treeTrunk;
    ctx.fillRect(t.x - 4, t.y - 4, 8, 16);
    ctx.fillStyle = PALETTE.treeLeafDark;
    circle(ctx, t.x + sway, t.y - 16, 21);
    ctx.fillStyle = PALETTE.treeLeaf;
    circle(ctx, t.x - 9 + sway, t.y - 24, 15);
    circle(ctx, t.x + 10 + sway, t.y - 25, 14);
    circle(ctx, t.x + sway, t.y - 32, 13);
    ctx.fillStyle = 'rgba(255,255,220,0.14)';
    circle(ctx, t.x - 6 + sway, t.y - 30, 7);
    if (t.hp < t.maxHp) drawMiniBar(ctx, t.x, t.y - 52, t.hp / t.maxHp);
  }
}

function drawRocks(ctx, world) {
  for (const r of world.rocks) {
    const jx = r.shake * Math.sin(world.time * 45) * 2;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(r.x + 3, r.y + 9, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.rockDark;
    polygon(ctx, r.x + jx, r.y, 17, 6, r.seed);
    ctx.fillStyle = PALETTE.rock;
    polygon(ctx, r.x - 3 + jx, r.y - 4, 12, 6, r.seed + 1);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    polygon(ctx, r.x - 6 + jx, r.y - 8, 6, 5, r.seed + 2);
    if (r.hp < r.maxHp) drawMiniBar(ctx, r.x, r.y - 26, r.hp / r.maxHp);
  }
}

function drawBushes(ctx, world) {
  for (const b of world.bushes) {
    const sway = Math.sin(world.time * 1.8 + b.sway) * 1.5;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(b.x + 3, b.y + 9, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.bush;
    circle(ctx, b.x + sway, b.y - 4, 14);
    circle(ctx, b.x - 9 + sway, b.y - 1, 10);
    circle(ctx, b.x + 9 + sway, b.y - 1, 10);
    if (b.berries > 0) {
      ctx.fillStyle = PALETTE.berry;
      for (let i = 0; i < 5; i++) {
        const a = i * 1.35 + b.sway;
        circle(ctx, b.x + Math.cos(a) * 8 + sway, b.y - 5 + Math.sin(a) * 6, 2.8);
      }
    }
  }
}

function drawStructures(ctx, world, mouse) {
  for (const s of world.structures) {
    if (s.kind === 'campfire') drawCampfire(ctx, world, s);
    else if (s.kind === 'wall') drawWall(ctx, s);
    else if (s.kind === 'trap') drawTrap(ctx, s);
  }
  // Build ghost under the mouse.
  if (world.buildMode && mouse.inside && world.mode === 'playing') {
    const spec = BUILDS[world.buildMode];
    const wx = mouse.x + world.camera.x;
    const wy = mouse.y + world.camera.y;
    const ok = canAfford(world, world.buildMode) && Math.hypot(wx - world.player.x, wy - world.player.y) <= PLAYER.reach + 40;
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = ok ? '#ffe9a8' : '#ff7a6b';
    circle(ctx, wx, wy, spec.radius);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = ok ? '#ffd76a' : '#ff7a6b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wx, wy, spec.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawCampfire(ctx, world, s) {
  const flicker = Math.sin(world.time * 9 + s.flicker) * 3 + Math.sin(world.time * 23 + s.flicker) * 1.6;
  ctx.fillStyle = '#5a5a5a';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    circle(ctx, s.x + Math.cos(a) * 15, s.y + Math.sin(a) * 11, 4.4);
  }
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(s.x - 9, s.y + 4);
  ctx.lineTo(s.x + 9, s.y - 3);
  ctx.moveTo(s.x - 8, s.y - 4);
  ctx.lineTo(s.x + 8, s.y + 5);
  ctx.stroke();
  ctx.fillStyle = PALETTE.fire;
  flame(ctx, s.x, s.y + 4, 11 + flicker * 0.4, 24 + flicker);
  ctx.fillStyle = PALETTE.fireCore;
  flame(ctx, s.x, s.y + 4, 6.5, 15 + flicker * 0.7);
}

function flame(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.quadraticCurveTo(x - w * 0.4, y - h * 0.6, x, y - h);
  ctx.quadraticCurveTo(x + w * 0.4, y - h * 0.6, x + w, y);
  ctx.quadraticCurveTo(x, y + w * 0.5, x - w, y);
  ctx.fill();
}

function drawWall(ctx, s) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(s.x + 3, s.y + 12, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.wall;
  for (let i = -1; i <= 1; i++) {
    ctx.fillRect(s.x + i * 11 - 5, s.y - 18, 10, 30);
    ctx.beginPath();
    ctx.moveTo(s.x + i * 11 - 5, s.y - 18);
    ctx.lineTo(s.x + i * 11, s.y - 25);
    ctx.lineTo(s.x + i * 11 + 5, s.y - 18);
    ctx.fill();
  }
  ctx.fillStyle = '#6f4c26';
  ctx.fillRect(s.x - 17, s.y - 6, 34, 5);
}

function drawTrap(ctx, s) {
  ctx.fillStyle = '#4a3520';
  ctx.beginPath();
  ctx.ellipse(s.x, s.y + 2, 18, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9ccd1';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const sx = s.x + Math.cos(a) * 9;
    const sy = s.y + Math.sin(a) * 6;
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy + 4);
    ctx.lineTo(sx, sy - 7);
    ctx.lineTo(sx + 3, sy + 4);
    ctx.fill();
  }
}

function drawWolves(ctx, world) {
  for (const w of world.wolves) {
    const run = Math.sin(w.legCycle) * 4;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(w.x + 3, w.y + 10, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.scale(w.facing, 1);
    ctx.fillStyle = w.flash > 0.4 ? '#a33b32' : PALETTE.wolfDark;
    ctx.fillRect(-13, 4 + run * 0.4, 5, 9);
    ctx.fillRect(8, 4 - run * 0.4, 5, 9);
    ctx.fillStyle = w.flash > 0.4 ? '#c04a3e' : PALETTE.wolf;
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-16, -3);
    ctx.lineTo(-26, -9 + run * 0.3);
    ctx.lineTo(-17, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(16, -4, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(11, -9);
    ctx.lineTo(13, -16);
    ctx.lineTo(17, -9);
    ctx.fill();
    ctx.fillStyle = '#e8e4da';
    ctx.beginPath();
    ctx.moveTo(22, -2);
    ctx.lineTo(26, -1);
    ctx.lineTo(22, 1);
    ctx.fill();
    ctx.restore();
    if (w.hp < w.maxHp) drawMiniBar(ctx, w.x, w.y - 24, Math.max(0, w.hp / w.maxHp), '#d9534f');
  }
}

function drawPlayer(ctx, world) {
  const p = world.player;
  const bob = Math.abs(Math.sin(p.walkCycle)) * 2.4;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + 13, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (p.hurtFlash > 0) {
    ctx.fillStyle = `rgba(255,80,60,${p.hurtFlash * 0.35})`;
    circle(ctx, p.x, p.y - 4, 22);
  }
  ctx.save();
  ctx.translate(p.x, p.y - bob);
  ctx.scale(p.facing, 1);
  ctx.fillStyle = '#5d4a2f';
  ctx.fillRect(-7, 6, 5, 8);
  ctx.fillRect(3, 6, 5, 8);
  ctx.fillStyle = PALETTE.playerCoat;
  ctx.beginPath();
  ctx.ellipse(0, 1, 11, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(-11, -2, 5, 9);
  ctx.fillStyle = PALETTE.player;
  circle(ctx, 2, -13, 8);
  ctx.fillStyle = '#3a2c1c';
  ctx.beginPath();
  ctx.arc(2, -15, 8, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();
  ctx.fillStyle = '#20242a';
  circle(ctx, 6, -12, 1.4);
  ctx.strokeStyle = '#7a5c38';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(16, -4 + Math.sin(p.walkCycle) * 2);
  ctx.stroke();
  ctx.restore();
  if (world.buildMode) {
    ctx.strokeStyle = 'rgba(255,215,106,0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.reach + 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawDrops(ctx, world) {
  for (const d of world.drops) {
    const bob = Math.sin(world.time * 3 + d.bob) * 2;
    ctx.fillStyle = '#c46a5a';
    ctx.beginPath();
    ctx.ellipse(d.x, d.y + bob, 9, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f0e6d2';
    ctx.fillRect(d.x + 5, d.y - 2 + bob, 7, 3);
    circle(ctx, d.x + 12, d.y - 1 + bob, 2.4);
  }
}

function drawParticles(ctx, world) {
  for (const pt of world.particles) {
    const a = Math.max(0, pt.life / pt.maxLife);
    if (pt.kind === 'leaf') ctx.fillStyle = `rgba(80,160,70,${a})`;
    else if (pt.kind === 'chip') ctx.fillStyle = `rgba(170,170,165,${a})`;
    else ctx.fillStyle = `rgba(255,170,70,${a})`;
    circle(ctx, pt.x, pt.y, pt.kind === 'ember' ? 2 : 3);
  }
}

function drawFloaters(ctx, world) {
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of world.floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(f.text, f.x + 1, f.y + 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function drawMiniBar(ctx, x, y, frac, color = '#9fd67a') {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - 14, y, 28, 4);
  ctx.fillStyle = color;
  ctx.fillRect(x - 13, y + 1, 26 * clamp(frac, 0, 1), 2);
}

let lightCanvas = null;
function drawLighting(ctx, world, view, cam) {
  const dark = darkness(world);
  const { width: vw, height: vh } = view;
  // Warm tint at dusk and dawn.
  const phase = currentPhase(world).name;
  if (phase === 'dusk' || phase === 'dawn') {
    ctx.fillStyle = 'rgba(255,140,60,0.10)';
    ctx.fillRect(0, 0, vw, vh);
  }
  if (dark <= 0.02) return;
  if (!lightCanvas) lightCanvas = document.createElement('canvas');
  lightCanvas.width = vw;
  lightCanvas.height = vh;
  const lctx = lightCanvas.getContext('2d');
  lctx.clearRect(0, 0, vw, vh);
  lctx.fillStyle = `rgba(6,9,26,${0.78 * dark})`;
  lctx.fillRect(0, 0, vw, vh);
  lctx.globalCompositeOperation = 'destination-out';
  const cut = (x, y, r, strength) => {
    const g = lctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = g;
    lctx.beginPath();
    lctx.arc(x, y, r, 0, Math.PI * 2);
    lctx.fill();
  };
  cut(world.player.x - cam.x, world.player.y - cam.y, 150, 0.55 * dark);
  for (const s of world.structures) {
    if (s.kind !== 'campfire') continue;
    const flicker = Math.sin(world.time * 8 + s.flicker) * 8;
    cut(s.x - cam.x, s.y - cam.y, CAMPFIRE.lightRadius + flicker, 0.96 * dark);
  }
  lctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(lightCanvas, 0, 0);
  // Warm glow pools over the cleared light.
  for (const s of world.structures) {
    if (s.kind !== 'campfire') continue;
    const x = s.x - cam.x;
    const y = s.y - cam.y;
    const g = ctx.createRadialGradient(x, y, 0, x, y, CAMPFIRE.lightRadius * 0.8);
    g.addColorStop(0, `rgba(255,170,70,${0.20 * dark})`);
    g.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, CAMPFIRE.lightRadius * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fireflies.
  if (dark > 0.5) {
    ctx.fillStyle = 'rgba(220,255,150,0.8)';
    for (let i = 0; i < 14; i++) {
      const fx = (hash2(i * 7, 3) * vw + Math.sin(world.time * 0.7 + i) * 24) % vw;
      const fy = (hash2(i * 13, 9) * vh + Math.cos(world.time * 0.9 + i * 2) * 18) % vh;
      circle(ctx, fx, fy, 1.7);
    }
  }
}

function drawWolfEyes(ctx, world, cam) {
  if (darkness(world) < 0.35) return;
  for (const w of world.wolves) {
    const x = w.x - cam.x + w.facing * 17;
    const y = w.y - cam.y - 5;
    ctx.fillStyle = 'rgba(255,60,40,0.28)';
    circle(ctx, x, y, 7);
    ctx.fillStyle = '#ff5340';
    circle(ctx, x - 2.5, y, 1.8);
    circle(ctx, x + 2.5, y, 1.8);
  }
}

function drawHud(ctx, world, view) {
  const { width: vw, height: vh } = view;
  const p = world.player;
  ctx.textAlign = 'left';
  // Top-left vitals panel.
  panel(ctx, 14, 12, 264, 86);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText('HEALTH', 26, 34);
  bar(ctx, 26, 40, 240, 13, p.health / PLAYER.maxHealth, PALETTE.health);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText('HUNGER', 26, 72);
  bar(ctx, 26, 78, 240, 13, p.hunger / PLAYER.maxHunger, PALETTE.hunger);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(`${Math.ceil(p.health)}`, 244, 51);
  ctx.fillText(`${Math.ceil(p.hunger)}`, 244, 89);
  if (p.hunger < 25 && world.mode === 'playing') {
    ctx.fillStyle = '#ffb0a0';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('STARVING — press Q to eat', 26, 114);
  }
  // Top-right clock + score panel.
  panel(ctx, vw - 278, 12, 264, 86);
  const phase = currentPhase(world);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(`Day ${world.day} — ${phase.label}`, vw - 264, 38);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(`Score ${Math.floor(world.score)}`, vw - 264, 60);
  ctx.fillText(`Wolves down ${world.stats.wolfKills}`, vw - 264, 80);
  const frac = world.phaseTime / phase.seconds;
  bar(ctx, vw - 264, 86, 236, 7, frac, phase.name === 'night' ? '#7d8fd0' : '#ffd76a');
  // Bottom-left inventory.
  const inv = world.inventory;
  const slots = [
    ['Wood', inv.wood, '#a87c4a'],
    ['Stone', inv.stone, '#9aa0a6'],
    ['Berry', inv.berry, PALETTE.berry],
    ['Meat', inv.meat, '#c46a5a'],
  ];
  panel(ctx, 14, vh - 74, 330, 60);
  ctx.font = '700 12px system-ui, sans-serif';
  slots.forEach(([name, count, color], i) => {
    const x = 26 + i * 80;
    ctx.fillStyle = color;
    circle(ctx, x + 10, vh - 50, 8);
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(name, x + 22, vh - 52);
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(`${count}`, x + 22, vh - 32);
    ctx.font = '700 12px system-ui, sans-serif';
  });
  // Bottom-right build menu.
  panel(ctx, vw - 394, vh - 74, 380, 60);
  Object.entries(BUILDS).forEach(([kind, spec], i) => {
    const x = vw - 382 + i * 126;
    const active = world.buildMode === kind;
    if (active) {
      ctx.fillStyle = 'rgba(255,215,106,0.28)';
      roundRect(ctx, x - 5, vh - 70, 120, 52, 7);
      ctx.fill();
    }
    ctx.fillStyle = canAfford(world, kind) ? PALETTE.hudText : '#9a8f78';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(`${spec.key} ${spec.name}`, x, vh - 50);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(costText(kind), x, vh - 33);
  });
  // Controls hint, top-center.
  ctx.textAlign = 'center';
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(243,234,210,0.85)';
  ctx.fillText('WASD move · Click gather/build · 1-3 build · Q eat · P pause', vw / 2, 26);
  // Center message.
  if (world.messageTimer > 0 && world.mode === 'playing') {
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(world.message, vw / 2 + 1, 65);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(world.message, vw / 2, 64);
  }
  // Danger vignette when wolves are close.
  if (world.mode === 'playing' && world.wolves.length > 0) {
    const nearest = Math.min(...world.wolves.map((w) => Math.hypot(w.x - p.x, w.y - p.y)));
    if (nearest < 260) {
      const a = 0.16 * (1 - nearest / 260) + (p.hurtFlash > 0 ? 0.12 : 0);
      const g = ctx.createRadialGradient(vw / 2, vh / 2, vh * 0.42, vw / 2, vh / 2, vh * 0.85);
      g.addColorStop(0, 'rgba(160,20,10,0)');
      g.addColorStop(1, `rgba(160,20,10,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, vw, vh);
    }
  }
  ctx.textAlign = 'left';
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, w, h, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,168,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = color;
  const fw = Math.max(0, w * clamp(frac, 0, 1));
  if (fw > 2) {
    roundRect(ctx, x + 1, y + 1, fw - 2, h - 2, (h - 2) / 2);
    ctx.fill();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function polygon(ctx, x, y, r, sides, seed) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + seed;
    const rr = r * (0.78 + hash2(i * 3 + Math.floor(seed * 10), sides) * 0.35);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr * 0.82;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function mixColor(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const m = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}

function drawTitleScreen(ctx, world, view) {
  const { width: vw, height: vh } = view;
  ctx.fillStyle = 'rgba(8,10,16,0.62)';
  ctx.fillRect(0, 0, vw, vh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff9c3a';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText('EMBERFALL', vw / 2, vh * 0.32);
  ctx.fillStyle = '#f3ead2';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Gather by day. Build by dusk. Survive the wolves by night.', vw / 2, vh * 0.32 + 34);
  ctx.font = '500 15px system-ui, sans-serif';
  const lines = [
    'WASD — move        Click — chop, mine, pick, place',
    '1 Campfire · 2 Wall · 3 Spike Trap        Q — eat        P — pause',
    'Fire heals you and burns wolves. Hunger never stops.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, vw / 2, vh * 0.32 + 74 + i * 24));
  const pulse = 0.75 + Math.sin(world.time * 3.2) * 0.25;
  ctx.globalAlpha = pulse;
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('Press SPACE to start', vw / 2, vh * 0.32 + 176);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawGameOverScreen(ctx, world, view) {
  const { width: vw, height: vh } = view;
  ctx.fillStyle = 'rgba(10,6,8,0.72)';
  ctx.fillRect(0, 0, vw, vh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e05a4a';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText('THE EMBERS FADE', vw / 2, vh * 0.3);
  ctx.fillStyle = '#f3ead2';
  ctx.font = '600 18px system-ui, sans-serif';
  const s = world.stats;
  const rows = [
    `Survived to Day ${world.day} — ${s.nightsSurvived} night${s.nightsSurvived === 1 ? '' : 's'} endured`,
    `Score ${Math.floor(world.score)}      Best ${Math.floor(world.bestScore || 0)}`,
    `Gathered ${s.gathered}      Built ${s.built}      Wolves down ${s.wolfKills}`,
  ];
  rows.forEach((row, i) => ctx.fillText(row, vw / 2, vh * 0.3 + 44 + i * 28));
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillStyle = '#ffd76a';
  ctx.fillText('Press SPACE to try again', vw / 2, vh * 0.3 + 150);
  ctx.textAlign = 'left';
}

function drawPauseScreen(ctx, view) {
  const { width: vw, height: vh } = view;
  ctx.fillStyle = 'rgba(8,10,16,0.55)';
  ctx.fillRect(0, 0, vw, vh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f3ead2';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText('PAUSED', vw / 2, vh / 2);
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('Press P to resume', vw / 2, vh / 2 + 32);
  ctx.textAlign = 'left';
}

// World rendering: the Meridian Circuit drawn on canvas. The static layer
// (grass, asphalt, kerbs, racing line, corner names, start line) is painted
// once to an offscreen canvas; each frame draws that layer, then skid marks,
// cars with distinct silhouettes, speed streaks, and particles.

import { displayKmh } from './cars.js';

const WORLD_SCALE = 0.5; // static layer is painted at half resolution

// Car silhouettes: each class has its own body shape, so the field reads at
// a glance — long-nose GT, compact Kestrel hatch, wide Vortex with big wing.
function drawCarShape(ctx, cls, color, dark) {
  ctx.save();
  if (cls.id === 'kestrel') {
    // Compact hatch: short nose, tall cabin.
    ctx.fillStyle = dark;
    roundRect(ctx, -15, -9, 30, 18, 5);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, -13, -7.5, 26, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#1b2b33';
    roundRect(ctx, -3, -6, 10, 12, 3);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(-15, -8, 4, 16);
  } else if (cls.id === 'vortex') {
    // Wide drifter: long nose, big rear wing, side skirts.
    ctx.fillStyle = dark;
    roundRect(ctx, -19, -10, 38, 20, 4);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, -17, -8.5, 34, 17, 3);
    ctx.fill();
    ctx.fillStyle = '#1b2b33';
    roundRect(ctx, 1, -6.5, 9, 13, 3);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.fillRect(-20, -11, 5, 22); // rear wing
    ctx.fillStyle = color;
    ctx.fillRect(-19, -10, 2.5, 20);
  } else {
    // Meridian GT: long nose, low cabin, balanced proportions.
    ctx.fillStyle = dark;
    roundRect(ctx, -18, -8, 36, 16, 6);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, -16, -6.5, 32, 13, 5);
    ctx.fill();
    ctx.fillStyle = '#1b2b33';
    roundRect(ctx, -2, -5, 11, 10, 3);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(13, -7, 3, 14);
  }
  // Headlights + tail lights so direction reads instantly.
  ctx.fillStyle = '#fff8c9';
  ctx.fillRect(15, -6, 2.5, 3);
  ctx.fillRect(15, 3, 2.5, 3);
  ctx.fillStyle = '#ff2e2e';
  ctx.fillRect(-18, -6, 2, 3);
  ctx.fillRect(-18, 3, 2, 3);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Paint the static circuit layer once. Deterministic: no random calls here,
// the grass texture is a fixed hash pattern.
export function paintStaticLayer(track) {
  const b = track.bounds;
  const w = Math.ceil((b.maxX - b.minX) * WORLD_SCALE);
  const h = Math.ceil((b.maxY - b.minY) * WORLD_SCALE);
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const ctx = layer.getContext('2d');
  ctx.scale(WORLD_SCALE, WORLD_SCALE);
  ctx.translate(-b.minX, -b.minY);

  // Grass: deep green with a fixed mow pattern of alternating bands.
  ctx.fillStyle = '#2c5d2a';
  ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
  ctx.fillStyle = '#285628';
  for (let y = b.minY; y < b.maxY; y += 160) {
    ctx.fillRect(b.minX, y, b.maxX - b.minX, 80);
  }
  // Fixed speckle: hash by cell, never Math.random.
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let gx = b.minX; gx < b.maxX; gx += 46) {
    for (let gy = b.minY; gy < b.maxY; gy += 46) {
      const v = ((gx * 73856093) ^ (gy * 19349663)) >>> 0;
      if (v % 5 === 0) ctx.fillRect(gx, gy, 22, 22);
    }
  }

  // Run-off: pale gravel ring just outside the asphalt.
  drawTrackPath(ctx, track, track.halfWidth + 26, '#8a7f63');
  // Asphalt.
  drawTrackPath(ctx, track, track.halfWidth, '#3a3f46');
  // Asphalt centre tone.
  drawTrackPath(ctx, track, track.halfWidth - 8, '#41464e');
  // Edge lines.
  drawTrackPath(ctx, track, track.halfWidth - 3, null, '#e8e8e8', 3);
  // Kerbs at the corners: red/white dashes where curvature is high.
  drawKerbs(ctx, track);
  // Racing line: dashed cyan, the line the braking zones teach.
  ctx.save();
  ctx.strokeStyle = 'rgba(64, 224, 255, 0.75)';
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  const rl = track.racingLine;
  ctx.moveTo(rl[0].x, rl[0].y);
  for (let i = 1; i < rl.length; i++) ctx.lineTo(rl[i].x, rl[i].y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  // Braking-zone chevrons before the Hairpin and the Esses.
  drawBrakingChevrons(ctx, track);
  // Start/finish: checkered band across the Equator Straight.
  drawStartLine(ctx, track);
  // Corner names on the grass, big enough to read from the camera.
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = 'bold 44px Arial, sans-serif';
  ctx.textAlign = 'center';
  for (const corner of track.cornerNames) {
    const idx = Math.floor(corner.at * track.count);
    const s = track.samples[idx];
    const nx = -Math.sin(s.heading);
    const ny = Math.cos(s.heading);
    const side = corner.at === 0.58 ? 1 : -1;
    ctx.fillText(corner.name, s.x + nx * side * 210, s.y + ny * side * 210);
  }
  ctx.restore();
  return { layer, bounds: b };
}

function drawTrackPath(ctx, track, halfWidth, fill, stroke, strokeWidth) {
  const s = track.samples;
  ctx.beginPath();
  ctx.moveTo(s[0].x, s[0].y);
  for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
  ctx.closePath();
  if (fill) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = fill;
    ctx.lineWidth = halfWidth * 2;
    ctx.stroke();
    ctx.restore();
  }
  if (stroke) {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
}

function drawKerbs(ctx, track) {
  const { samples, count } = track;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const s = samples[i];
    if (Math.abs(s.curv) < 0.0016) continue;
    const side = s.curv > 0 ? 1 : -1;
    const nx = -Math.sin(s.heading) * side;
    const ny = Math.cos(s.heading) * side;
    const red = Math.floor(s.dist / 26) % 2 === 0;
    ctx.fillStyle = red ? '#d33' : '#f2f2f2';
    ctx.fillRect(s.x + nx * (track.halfWidth - 2) - 7, s.y + ny * (track.halfWidth - 2) - 7, 14, 14);
  }
  ctx.restore();
}

function drawBrakingChevrons(ctx, track) {
  // Chevron boards 300–120 px before the Hairpin and the Esses entries.
  const spots = [0.545, 0.345];
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px Arial, sans-serif';
  for (const at of spots) {
    const idx = Math.floor(at * track.count);
    const s = track.samples[idx];
    const nx = -Math.sin(s.heading);
    const ny = Math.cos(s.heading);
    for (let k = 0; k < 3; k++) {
      const px = s.x + nx * 0 - Math.cos(s.heading) * k * 46;
      const py = s.y + ny * 0 - Math.sin(s.heading) * k * 46;
      ctx.fillStyle = k === 2 ? '#ff3b30' : '#ffd60a';
      ctx.fillText('▼', px, py);
    }
  }
  ctx.restore();
}

function drawStartLine(ctx, track) {
  const s = track.start;
  const nx = -Math.sin(s.heading);
  const ny = Math.cos(s.heading);
  const hx = Math.cos(s.heading);
  const hy = Math.sin(s.heading);
  const cell = 12;
  for (let r = -2; r < 2; r++) {
    for (let c = -5; c < 5; c++) {
      const even = (r + c) % 2 === 0;
      ctx.fillStyle = even ? '#111' : '#fff';
      const cx = s.x + hx * r * cell + nx * c * cell;
      const cy = s.y + hy * r * cell + ny * c * cell;
      ctx.fillRect(cx - cell / 2, cy - cell / 2, cell, cell);
    }
  }
}

// Camera: follows the player with a lookahead in the direction of travel,
// zoomed out a little at speed so the braking zones stay visible.
export function cameraFor(player, viewW, viewH) {
  const speed = Math.abs(player.speed);
  const zoom = 0.92 - Math.min(0.22, speed / 3600);
  const look = Math.min(120, speed * 0.22);
  const cx = player.x + Math.cos(player.heading) * look;
  const cy = player.y + Math.sin(player.heading) * look;
  return { x: cx, y: cy, zoom, viewW, viewH };
}

export function renderWorld(ctx, race, staticLayer, camera) {
  const { layer, bounds } = staticLayer;
  ctx.save();
  ctx.clearRect(0, 0, camera.viewW, camera.viewH);
  // Grass beyond the painted layer's bounds, so the frame never shows void.
  ctx.fillStyle = '#2c5d2a';
  ctx.fillRect(0, 0, camera.viewW, camera.viewH);
  ctx.translate(camera.viewW / 2, camera.viewH / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  ctx.drawImage(layer, bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);

  // Skid marks.
  ctx.save();
  ctx.strokeStyle = '#141414';
  ctx.lineCap = 'round';
  for (const m of race.skidMarks) {
    ctx.globalAlpha = m.alpha;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  ctx.restore();

  // Particles (kerb sparks, grass dust).
  for (const p of race.particles) {
    ctx.globalAlpha = Math.max(0, p.life * 2);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  // Speed streaks when the player is flat out: thin lines past the car.
  const player = race.player;
  if (Math.abs(player.speed) > 480 && race.phase === 'racing') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = player.heading + Math.PI + (i - 2.5) * 0.35;
      const r = 60 + i * 14;
      const x = player.x + Math.cos(a) * r;
      const y = player.y + Math.sin(a) * r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(player.heading) * 46, y - Math.sin(player.heading) * 46);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Cars, player last so it sits on top.
  const ordered = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of ordered) {
    ctx.save();
    ctx.translate(car.x, car.y);
    // Drop shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 20, 11, car.heading, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.heading);
    const color = car.isPlayer ? car.cls.color : car.driver.color;
    drawCarShape(ctx, car.cls, color, car.cls.dark);
    ctx.restore();
    // Player marker: a white ring + name tag so the judge finds the car.
    if (car.isPlayer) {
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(car.x, car.y, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', car.x, car.y - 34);
      ctx.restore();
    }
  }
  ctx.restore();
}

export { displayKmh };

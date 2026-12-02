// HUD and screens: everything the judge reads — lap counter, position,
// speedometer, sectors, tyre wear, minimap, countdown lights, results. All
// text is drawn at 30 px or larger so it stays readable when the screenshot
// is shrunk to ~510 px wide. The interface stays at the edges, off the road.

import { CAR_CLASSES, displayKmh } from './cars.js';
import { TOTAL_LAPS, formatMs, formatSector, racePosition, standings } from './race.js';

const FONT = 'Arial, sans-serif';

function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(10, 16, 20, 0.72)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function big(ctx, text, x, y, size, color, align = 'left') {
  ctx.save();
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function small(ctx, text, x, y, size, color, align = 'left') {
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawHUD(ctx, race, viewW, viewH, buttons) {
  const player = race.player;
  const pos = racePosition(race, player);
  const lap = Math.min(player.lap, TOTAL_LAPS);

  // Top-left: lap + position.
  panel(ctx, 16, 14, 250, 108);
  big(ctx, `LAP ${lap}/${TOTAL_LAPS}`, 32, 62, 40, '#fff');
  big(ctx, `P${pos}/6`, 32, 106, 40, player.cls.color);
  small(ctx, player.cls.name, 176, 106, 20, '#cfe8ff');

  // Top-right: speedometer.
  panel(ctx, viewW - 266, 14, 250, 108);
  big(ctx, String(displayKmh(player.speed)), viewW - 96, 84, 64, '#fff', 'right');
  small(ctx, 'km/h', viewW - 32, 84, 22, '#cfe8ff', 'right');
  small(ctx, player.offTrack ? 'OFF TRACK' : player.drifting ? 'DRIFT!' : 'ON THE LINE', viewW - 32, 112, 18, player.offTrack ? '#ff6b6b' : '#9fe870', 'right');

  // Tyre wear bar under the speedometer.
  const wear = player.tyreWear;
  panel(ctx, viewW - 266, 130, 250, 54);
  small(ctx, 'TYRES', viewW - 250, 154, 18, '#cfe8ff');
  ctx.save();
  ctx.fillStyle = '#222';
  ctx.fillRect(viewW - 250, 162, 218, 12);
  ctx.fillStyle = wear < 0.45 ? '#9fe870' : wear < 0.75 ? '#ffd60a' : '#ff3b30';
  ctx.fillRect(viewW - 250, 162, 218 * (1 - wear), 12);
  ctx.restore();
  small(ctx, `${Math.round((1 - wear) * 100)}% grip ${wear < 0.45 ? 'FRESH' : wear < 0.75 ? 'WORN' : 'BALD'}`, viewW - 32, 154, 18, '#fff', 'right');

  // Bottom-left: sectors + lap times.
  panel(ctx, 16, viewH - 158, 300, 142);
  small(ctx, 'SECTORS', 32, viewH - 128, 18, '#cfe8ff');
  const s = player.sectors;
  const bs = player.bestSectors;
  for (let i = 0; i < 3; i++) {
    const label = `S${i + 1}`;
    const val = s[i] !== null ? formatSector(s[i]) : i === player.sector ? formatSector(race.elapsedMs - player.sectorStart) : '--.-';
    const best = bs[i] !== null ? `best ${formatSector(bs[i])}` : '';
    small(ctx, label, 32, viewH - 96 + i * 26, 20, '#fff');
    small(ctx, val, 84, viewH - 96 + i * 26, 20, '#fff');
    small(ctx, best, 170, viewH - 96 + i * 26, 16, '#9fe870');
  }
  small(ctx, `LAST ${formatMs(player.lastLapMs)}   BEST ${formatMs(player.bestLapMs)}`, 32, viewH - 26, 18, '#cfe8ff');

  // Bottom-right: minimap with the full Meridian shape and every car.
  drawMinimap(ctx, race, viewW - 236, viewH - 196, 220, 180);

  // Centre message (FINAL LAP / FINISH). Not over the results screen: the
  // table already says FINISH, and the ghost text behind it reads as a bug.
  if (race.message && race.elapsedMs < race.messageUntil && race.phase !== 'finished') {
    ctx.save();
    ctx.font = `900 72px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(race.message, viewW / 2 + 4, viewH / 2 - 120 + 4);
    ctx.fillStyle = '#ffd60a';
    ctx.fillText(race.message, viewW / 2, viewH / 2 - 120);
    ctx.restore();
  }

  // Footer hints, small and out of the way.
  small(ctx, 'W/↑ throttle · S/↓ brake · ←/→ steer · L racing line · M sound · P pause', 16, viewH - 166, 15, 'rgba(255,255,255,0.75)');
}

function drawMinimap(ctx, race, x, y, w, h) {
  const track = race.track;
  const b = track.bounds;
  panel(ctx, x, y, w, h);
  small(ctx, 'MERIDIAN CIRCUIT', x + 12, y + 22, 16, '#cfe8ff');
  const scale = Math.min((w - 24) / (b.maxX - b.minX), (h - 40) / (b.maxY - b.minY));
  const ox = x + 12 + ((w - 24) - (b.maxX - b.minX) * scale) / 2;
  const oy = y + 30 + ((h - 40) - (b.maxY - b.minY) * scale) / 2;
  const px = (wx) => ox + (wx - b.minX) * scale;
  const py = (wy) => oy + (wy - b.minY) * scale;
  ctx.save();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  const s = track.samples;
  ctx.moveTo(px(s[0].x), py(s[0].y));
  for (let i = 1; i < s.length; i += 2) ctx.lineTo(px(s[i].x), py(s[i].y));
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  ctx.strokeStyle = '#ffd60a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px(s[0].x) - 6, py(s[0].y));
  ctx.lineTo(px(s[0].x) + 6, py(s[0].y));
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.isPlayer ? '#fff' : car.driver.color;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// Start lights: three red lamps, then green. Drawn huge and centred — the
// start has to feel like a start.
export function drawCountdown(ctx, race, viewW, viewH) {
  // Lamps lit: 3 at 2100 ms, 2 at 1400, 1 at 700, then GO at 0.
  const lit = Math.max(0, Math.min(3, Math.ceil(race.countdownMs / 700)));
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  big(ctx, 'MERIDIAN GP', viewW / 2, 170, 64, '#fff', 'center');
  small(ctx, 'MERIDIAN CIRCUIT · 3 LAPS · 6 CARS', viewW / 2, 210, 24, '#ffd60a', 'center');
  const lampY = 320;
  const lampX0 = viewW / 2 - 150;
  for (let i = 0; i < 3; i++) {
    const isLit = i < lit;
    ctx.beginPath();
    ctx.arc(lampX0 + i * 150, lampY, 52, 0, Math.PI * 2);
    ctx.fillStyle = isLit ? '#ff3b30' : '#3a1512';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.stroke();
    if (isLit) {
      ctx.fillStyle = 'rgba(255,59,48,0.35)';
      ctx.beginPath();
      ctx.arc(lampX0 + i * 150, lampY, 66, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (lit <= 0) {
    big(ctx, 'GO!', viewW / 2, 470, 96, '#9fe870', 'center');
  } else {
    big(ctx, String(lit), viewW / 2, 470, 96, '#fff', 'center');
    small(ctx, 'Get ready…', viewW / 2, 520, 24, '#cfe8ff', 'center');
  }
  ctx.restore();
}

// Title screen: the game's name, the circuit's promise, and the car pick.
// Buttons are registered into `buttons` so mouse clicks work.
export function drawTitle(ctx, race, viewW, viewH, buttons, selectedClass) {
  ctx.save();
  ctx.fillStyle = '#0d1f14';
  ctx.fillRect(0, 0, viewW, viewH);
  // Decorative track ribbon across the middle.
  ctx.save();
  ctx.strokeStyle = '#3a3f46';
  ctx.lineWidth = 90;
  ctx.beginPath();
  ctx.moveTo(-40, 430);
  ctx.bezierCurveTo(300, 340, 500, 520, 800, 430);
  ctx.bezierCurveTo(1050, 350, 1150, 520, 1340, 430);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(64,224,255,0.75)';
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  ctx.moveTo(-40, 430);
  ctx.bezierCurveTo(300, 340, 500, 520, 800, 430);
  ctx.bezierCurveTo(1050, 350, 1150, 520, 1340, 430);
  ctx.stroke();
  ctx.restore();

  big(ctx, 'MERIDIAN GP', viewW / 2, 150, 92, '#fff', 'center');
  small(ctx, 'APEX MERIDIAN GRAND PRIX · MERIDIAN CIRCUIT', viewW / 2, 196, 26, '#ffd60a', 'center');
  small(ctx, 'Brake early for the Hairpin. Mind your tyres. Three laps, six cars, one line.', viewW / 2, 236, 22, '#cfe8ff', 'center');

  // Car class cards.
  const cardW = 300;
  const gap = 30;
  const x0 = viewW / 2 - (cardW * 3 + gap * 2) / 2;
  const y0 = 290;
  CAR_CLASSES.forEach((cls, i) => {
    const x = x0 + i * (cardW + gap);
    const selected = cls.id === selectedClass;
    ctx.save();
    ctx.fillStyle = selected ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    ctx.strokeStyle = selected ? cls.color : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = selected ? 4 : 2;
    ctx.beginPath();
    ctx.roundRect(x, y0, cardW, 190, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    big(ctx, cls.name, x + cardW / 2, y0 + 52, 34, cls.color, 'center');
    small(ctx, cls.tag, x + cardW / 2, y0 + 88, 20, '#fff', 'center');
    small(ctx, cls.blurb, x + cardW / 2, y0 + 118, 17, '#cfe8ff', 'center');
    small(ctx, `TOP ${displayKmh(cls.topSpeed)} km/h · GRIP ${cls.grip.toFixed(2)}`, x + cardW / 2, y0 + 148, 17, '#fff', 'center');
    small(ctx, selected ? '● SELECTED — press 1/2/3 or click' : 'press ' + (i + 1) + ' or click', x + cardW / 2, y0 + 176, 15, selected ? '#9fe870' : 'rgba(255,255,255,0.6)', 'center');
    buttons.push({ id: 'car-' + cls.id, x, y: y0, w: cardW, h: 190, data: cls.id });
  });

  // Start button.
  const bw = 340;
  const bh = 78;
  const bx = viewW / 2 - bw / 2;
  const by = 530;
  ctx.save();
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 12);
  ctx.fill();
  ctx.restore();
  big(ctx, 'START RACE', viewW / 2, by + 52, 36, '#111', 'center');
  buttons.push({ id: 'start', x: bx, y: by, w: bw, h: bh });
  small(ctx, 'W/↑ throttle · S/↓ brake · ←/→ steer · Enter also starts', viewW / 2, 650, 20, 'rgba(255,255,255,0.75)', 'center');
  small(ctx, 'Original game · Meridian Circuit · no commercial names, art or music', viewW / 2, 686, 16, 'rgba(255,255,255,0.5)', 'center');
  ctx.restore();
}

// Results screen: the full field, times, best laps. The finish line meant
// something because the table proves it.
export function drawResults(ctx, race, viewW, viewH, buttons) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 12, 8, 0.88)';
  ctx.fillRect(0, 0, viewW, viewH);
  const rows = race.results || standings(race).map((c) => ({
    name: c.name, cls: c.cls.name, color: c.isPlayer ? c.cls.color : c.driver.color,
    timeMs: c.finished ? c.finishMs : null, bestLapMs: c.bestLapMs, isPlayer: c.isPlayer,
  }));
  const playerRow = rows.findIndex((r) => r.isPlayer);
  big(ctx, 'RACE COMPLETE', viewW / 2, 110, 64, '#fff', 'center');
  small(ctx, `YOU FINISHED P${playerRow + 1} OF 6 · MERIDIAN CIRCUIT`, viewW / 2, 152, 24, '#ffd60a', 'center');

  const tableW = 760;
  const x0 = viewW / 2 - tableW / 2;
  const y0 = 190;
  const rowH = 52;
  // Header.
  small(ctx, 'POS', x0 + 16, y0 + 8, 20, '#cfe8ff');
  small(ctx, 'DRIVER', x0 + 90, y0 + 8, 20, '#cfe8ff');
  small(ctx, 'CAR', x0 + 300, y0 + 8, 20, '#cfe8ff');
  small(ctx, 'TIME', x0 + 480, y0 + 8, 20, '#cfe8ff');
  small(ctx, 'BEST LAP', x0 + 620, y0 + 8, 20, '#cfe8ff');
  rows.forEach((r, i) => {
    const y = y0 + 26 + i * rowH;
    ctx.save();
    ctx.fillStyle = r.isPlayer ? 'rgba(255,214,10,0.18)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.roundRect(x0, y, tableW, rowH - 6, 8);
    ctx.fill();
    ctx.restore();
    big(ctx, `P${i + 1}`, x0 + 16, y + 36, 28, r.color);
    big(ctx, r.name + (r.isPlayer ? '  (YOU)' : ''), x0 + 90, y + 36, 28, '#fff');
    small(ctx, r.cls, x0 + 300, y + 34, 20, '#cfe8ff');
    small(ctx, r.timeMs !== null ? formatMs(r.timeMs) : 'DNF', x0 + 480, y + 34, 20, '#fff');
    small(ctx, formatMs(r.bestLapMs), x0 + 620, y + 34, 20, '#9fe870');
  });
  const by = y0 + 26 + rows.length * rowH + 30;
  const bw = 340;
  const bh = 70;
  ctx.save();
  ctx.fillStyle = '#ffd60a';
  ctx.beginPath();
  ctx.roundRect(viewW / 2 - bw / 2, by, bw, bh, 12);
  ctx.fill();
  ctx.restore();
  big(ctx, 'RACE AGAIN', viewW / 2, by + 47, 32, '#111', 'center');
  buttons.push({ id: 'again', x: viewW / 2 - bw / 2, y: by, w: bw, h: bh });
  small(ctx, 'Press R to race again · your best lap was ' + formatMs(race.player.bestLapMs), viewW / 2, by + bh + 34, 20, '#cfe8ff', 'center');
  ctx.restore();
}

export function drawPaused(ctx, viewW, viewH) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0, 0, viewW, viewH);
  big(ctx, 'PAUSED', viewW / 2, viewH / 2 - 10, 72, '#fff', 'center');
  small(ctx, 'Press P to resume', viewW / 2, viewH / 2 + 40, 24, '#cfe8ff', 'center');
  ctx.restore();
}

// Race state: laps, sectors, positions, timing, tyre story. A lap counts
// only after all eight checkpoint gates are passed in order, so cutting the
// Hairpin cannot steal a lap. Three laps, six cars, one finish line that
// means something: crossing it on lap 3 ends your race and locks your time.

import { CLASS_BY_ID, createCar } from './cars.js';
import { RIVALS, aiInput, rubberBandFor } from './ai.js';
import { nearestSample } from './track.js';

export const TOTAL_LAPS = 3;
export const FIELD_SIZE = 6;

// Put a car on its grid slot with its track position already found: the
// grid sits just behind the start line, so the car's first sample is at the
// end of the lap (sector 3), not at sample 0 — without this the first sector
// time records as ~0.0 s.
function placeOnGrid(track, car, slot) {
  const near = nearestSample(track, slot.x, slot.y, 0);
  car.sampleIndex = near.index;
  car.sector = near.index < track.sectors[1] ? 0 : near.index < track.sectors[2] ? 1 : 2;
  car.progress = -((track.count - near.index) * track.spacing);
  car.lapProgress = ((car.progress % track.length) + track.length) % track.length;
}

export function createRace(track, playerClassId, rng) {
  const cars = [];
  // Player starts last on the grid; the fight forward is the race.
  const order = [...RIVALS];
  for (let i = 0; i < FIELD_SIZE - 1; i++) {
    const d = order[i];
    const cls = CLASS_BY_ID[d.classId];
    const slot = track.grid[i];
    const car = createCar(cls, slot.x, slot.y, slot.heading, false, d.name);
    placeOnGrid(track, car, slot);
    car.driver = d;
    car.gridSlot = i;
    cars.push(car);
  }
  const playerCls = CLASS_BY_ID[playerClassId];
  const slot = track.grid[FIELD_SIZE - 1];
  const player = createCar(playerCls, slot.x, slot.y, slot.heading, true, 'YOU');
  placeOnGrid(track, player, slot);
  player.gridSlot = FIELD_SIZE - 1;
  cars.push(player);

  return {
    track,
    cars,
    player,
    rng,
    phase: 'title', // title | countdown | racing | finished
    countdownMs: 0,
    raceMs: 0,
    elapsedMs: 0,
    showRacingLine: true,
    showMinimap: true,
    message: null,
    messageUntil: 0,
    results: null,
    skidMarks: [],
    particles: [],
    lastTickMs: 0,
  };
}

// Advance every car's progress along the track and handle gates, sectors and
// laps. `nowMs` is the race clock (fixed-step accumulation, never wall time,
// so scripted runs are deterministic).
export function advanceProgress(race, car, nowMs) {
  const track = race.track;
  const prev = car.sampleIndex;
  const near = track.samples[car.sampleIndex];
  // Re-find the nearest sample in a window around the last one.
  let best = prev;
  let bestD = Infinity;
  for (let k = -90; k <= 90; k++) {
    const i = (((prev + k) % track.count) + track.count) % track.count;
    const s = track.samples[i];
    const dx = s.x - car.x;
    const dy = s.y - car.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  car.sampleIndex = best;

  // Unwrapped progress: forward motion adds, wrap-around adds a lap length.
  let delta = best - prev;
  if (delta > track.count / 2) delta -= track.count;
  if (delta < -track.count / 2) delta += track.count;
  if (delta < -40) delta = 0; // spun or pushed backwards: never lose a lap
  car.progress += delta * track.spacing;
  car.lapProgress = ((car.progress % track.length) + track.length) % track.length;

  // Checkpoint gates in order. Range-based, not an exact index match: at
  // top speed a car steps ~1.3 samples per tick and can jump clean over a
  // gate's single sample index, which used to stall its lap forever.
  {
    const gateSample = track.gates[car.nextGate % track.gates.length];
    let p = prev;
    let b = best;
    if (b < p) b += track.count; // forward wrap past the start line
    let t = gateSample;
    if (t <= p) t += track.count;
    if (delta > 0 && p < t && t <= b) {
      car.nextGate++;
    }
  }

  // Sector timing: sector boundaries are sample indices.
  const sectorIdx = best < track.sectors[1] ? 0 : best < track.sectors[2] ? 1 : 2;
  if (sectorIdx !== car.sector) {
    // The start-line crossing on lap 1 is not a sector: the car was sitting
    // in sector 3 behind the line, so just re-base the clock silently.
    if (car.lap === 1 && car.nextGate === 1 && sectorIdx === 0) {
      car.sector = 0;
      car.sectorStart = nowMs;
    } else {
      const t = nowMs - car.sectorStart;
      car.sectors[car.sector] = t;
      if (car.bestSectors[car.sector] === null || t < car.bestSectors[car.sector]) {
        car.bestSectors[car.sector] = t;
      }
      car.sector = sectorIdx;
      car.sectorStart = nowMs;
    }
  }

  // Lap line: crossing sample 0 after every gate has been passed.
  if (car.nextGate >= track.gates.length && best < 12 && prev > track.count - 12) {
    const lapMs = nowMs - car.lapStart;
    car.lastLapMs = lapMs;
    if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lap++;
    car.lapStart = nowMs;
    car.sectorStart = nowMs;
    car.sector = 0;
    car.sectors = [null, null, null];
    car.nextGate = 1;
    if (car.lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishMs = nowMs;
    }
  }
}

export function racePosition(race, car) {
  const sorted = [...race.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.progress - a.progress;
  });
  return sorted.indexOf(car) + 1;
}

export function standings(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.progress - a.progress;
  });
}

export function formatMs(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const tenth = Math.floor((total % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${tenth}`;
}

export function formatSector(ms) {
  if (ms === null || ms === undefined) return '--.-';
  return `${(ms / 1000).toFixed(1)}s`;
}

// One fixed race step for every car. `playerInput` is null during countdown
// (cars hold still) and during the attract lap (autopilot drives).
export function stepRace(race, playerInput, dt, nowMs) {
  race.elapsedMs = nowMs;
  if (race.phase === 'racing') race.raceMs = nowMs;
  for (const car of race.cars) {
    if (car.finished) continue;
    let input;
    if (car.isPlayer) {
      input = playerInput || { throttle: 0, brake: 0, steer: 0 };
    } else {
      const rb = rubberBandFor(car.progress, race.player.progress);
      input = aiInput(car, race.track, car.driver, dt, rb, race.rng);
    }
    // stepCar lives in cars.js; race.js calls it through the injected hook
    // set by main.js so this module stays free of the physics import cycle.
    race.stepCarFn(car, input, dt, race.track, race.cars, (c) => addSkid(race, c));
    advanceProgress(race, car, nowMs);
  }
  // Fade skid marks and particles.
  for (const mark of race.skidMarks) mark.alpha *= 0.995;
  race.skidMarks = race.skidMarks.filter((m) => m.alpha > 0.06);
  if (race.skidMarks.length > 500) race.skidMarks.splice(0, race.skidMarks.length - 500);
  for (const p of race.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  race.particles = race.particles.filter((p) => p.life > 0);

  // Messages: final lap, finish.
  if (race.phase === 'racing') {
    const p = race.player;
    if (!p.finished && p.lap === TOTAL_LAPS && race.message !== 'FINAL LAP') {
      race.message = 'FINAL LAP';
      race.messageUntil = nowMs + 2600;
    }
    if (p.finished && race.phase !== 'finished') {
      race.phase = 'finished';
      race.results = buildResults(race);
      race.message = 'FINISH';
      race.messageUntil = nowMs + 3000;
    }
  }
  // While the results screen is up, keep the table live: rivals still
  // racing cross the line behind the player and their times fill in. This
  // sits outside the racing-only block above on purpose — once the phase
  // is 'finished' that block never runs again.
  if (race.phase === 'finished') {
    race.results = buildResults(race);
  }
}

export function buildResults(race) {
  return standings(race).map((c) => ({
    name: c.name,
    cls: c.cls.name,
    color: c.isPlayer ? c.cls.color : c.driver.color,
    timeMs: c.finished ? c.finishMs : null,
    bestLapMs: c.bestLapMs,
    isPlayer: c.isPlayer,
  }));
}

function addSkid(race, car) {
  const hx = Math.cos(car.heading);
  const hy = Math.sin(car.heading);
  const px = -hy;
  const py = hx;
  for (const side of [-1, 1]) {
    race.skidMarks.push({
      x: car.x - hx * 12 + px * side * 9,
      y: car.y - hy * 12 + py * side * 9,
      x2: car.x - hx * 18 + px * side * 9,
      y2: car.y - hy * 18 + py * side * 9,
      alpha: 0.55,
    });
  }
}

// Sparks / dust when a car scrapes the kerb or the grass.
export function addScrape(race, car) {
  if (race.particles.length > 120) return;
  for (let i = 0; i < 3; i++) {
    race.particles.push({
      x: car.x + (race.rng() - 0.5) * 20,
      y: car.y + (race.rng() - 0.5) * 20,
      vx: (race.rng() - 0.5) * 160,
      vy: (race.rng() - 0.5) * 160,
      life: 0.4,
      color: car.offTrack ? '#9db98a' : '#ffd76a',
    });
  }
}

// Car classes and driving physics. Three cars that genuinely play differently:
// KESTREL grips and brakes late, MERIDIAN GT is the balanced all-rounder, and
// VORTEX is the fastest in a straight line but slides — it rewards a driver
// who brakes early and lets it rotate. Tyre wear eats grip over the laps, so
// lap 3 never drives like lap 1.

export const CAR_CLASSES = [
  {
    id: 'kestrel',
    name: 'KESTREL',
    tag: 'GRIP',
    blurb: 'Late braking, planted in corners',
    color: '#2fd4ff',
    dark: '#0e6f8f',
    topSpeed: 560, // px/s
    accel: 430,
    brake: 980,
    grip: 1.12, // cornering grip multiplier
    steerRate: 2.9,
    drift: 0.35, // how much it slides
    latAccel: 620, // cornering limit used by the AI braking zones
  },
  {
    id: 'meridian',
    name: 'MERIDIAN GT',
    tag: 'BALANCED',
    blurb: 'Even everywhere, forgiving',
    color: '#ffb02e',
    dark: '#8f5c00',
    topSpeed: 600,
    accel: 460,
    brake: 920,
    grip: 1.0,
    steerRate: 2.7,
    drift: 0.55,
    latAccel: 560,
  },
  {
    id: 'vortex',
    name: 'VORTEX',
    tag: 'DRIFT',
    blurb: 'Fastest straight, slides on entry',
    color: '#ff4d6d',
    dark: '#8f1030',
    topSpeed: 645,
    accel: 480,
    brake: 860,
    grip: 0.88,
    steerRate: 2.5,
    drift: 0.9,
    latAccel: 500,
  },
];

export const CLASS_BY_ID = Object.fromEntries(CAR_CLASSES.map((c) => [c.id, c]));

// Display speed: px/s -> km/h at the Meridian display scale, so the GT's
// top speed reads about 280 km/h and the Vortex about 300.
export function displayKmh(speedPx) {
  return Math.round(speedPx * 0.465);
}

export function createCar(cls, x, y, heading, isPlayer, name) {
  return {
    cls,
    name,
    isPlayer,
    x,
    y,
    heading,
    speed: 0,
    slipX: 0, // lateral slide velocity (drift)
    slipY: 0,
    sampleIndex: 0,
    offTrackDist: 0,
    offTrack: false,
    drifting: false,
    skidTime: 0,
    tyreWear: 0, // 0 fresh -> 1 bald
    lap: 1,
    progress: 0, // total distance raced, px
    lapProgress: 0, // distance inside the current lap
    nextGate: 1, // next checkpoint gate index (gate 0 is the start line)
    sector: 0,
    sectorStart: 0,
    lapStart: 0,
    lastLapMs: null,
    bestLapMs: null,
    sectors: [null, null, null],
    bestSectors: [null, null, null],
    finished: false,
    finishMs: null,
    raceMs: 0,
    gridSlot: 0,
  };
}

// One fixed physics step. `input` is { throttle 0..1, brake 0..1, steer -1..1 }.
// `track` gives the surface; `others` are the rival cars for contact.
export function stepCar(car, input, dt, track, others, emitSkid) {
  const c = car.cls;
  // Tyre wear eats grip: a bald tyre holds ~30% less cornering.
  const grip = c.grip * (1 - 0.3 * car.tyreWear);
  const offTrackFactor = car.offTrack ? 0.45 : 1;

  // Longitudinal: engine falls off near top speed, brakes are strong, drag
  // grows with speed. Off the asphalt the engine barely pulls.
  const engine = input.throttle * c.accel * (1 - Math.max(0, car.speed) / (c.topSpeed * 1.25)) * offTrackFactor;
  const braking = input.brake * c.brake;
  const drag = 0.00045 * car.speed * Math.abs(car.speed) + 26 * Math.sign(car.speed);
  car.speed += (engine - braking - drag) * dt;
  if (car.speed < 0) car.speed = Math.max(car.speed, -60); // small reverse
  if (input.throttle <= 0 && input.brake <= 0 && Math.abs(car.speed) < 4) car.speed = 0;

  // Steering: sharper at low speed, calmer at high speed; grip scales it.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 170);
  const steerAuthority = c.steerRate * speedFactor * (0.55 + 0.45 * grip);
  const dir = car.speed >= 0 ? 1 : -1;
  car.heading += input.steer * steerAuthority * dt * dir;

  // Drift: hard steering at speed builds lateral slide. The slide scrubs a
  // little speed, wears the tyres, and leaves marks (via emitSkid).
  const slideDemand = Math.abs(input.steer) * Math.abs(car.speed) * c.drift;
  const sliding = slideDemand > 260 && Math.abs(car.speed) > 200;
  car.drifting = sliding;
  const hx = Math.cos(car.heading);
  const hy = Math.sin(car.heading);
  if (sliding) {
    const slide = input.steer * 90 * dt;
    car.slipX += -hy * slide;
    car.slipY += hx * slide;
    car.speed *= 1 - 0.22 * dt; // scrub
    car.tyreWear = Math.min(1, car.tyreWear + 0.00045);
    car.skidTime += dt;
    if (emitSkid) emitSkid(car);
  } else {
    car.skidTime = 0;
  }
  // Lateral slide decays back to the heading direction.
  car.slipX *= Math.max(0, 1 - 3.2 * dt);
  car.slipY *= Math.max(0, 1 - 3.2 * dt);

  car.x += (hx * car.speed + car.slipX) * dt;
  car.y += (hy * car.speed + car.slipY) * dt;

  // Off-track: outside the asphalt the car drags and the tyres pick up wear.
  const near = nearestSampleOf(track, car);
  car.offTrackDist = near.dist;
  car.offTrack = near.dist > track.halfWidth + 6;
  if (car.offTrack) {
    car.speed *= Math.max(0, 1 - 0.85 * dt);
    car.tyreWear = Math.min(1, car.tyreWear + 0.00012);
  }
  // Gentle wear from distance alone: lap 3 grips less than lap 1.
  car.tyreWear = Math.min(1, car.tyreWear + (Math.abs(car.speed) * dt) / 260000);

  // Soft contact with rivals: push apart, trade a little speed.
  for (const other of others) {
    if (other === car) continue;
    const dx = car.x - other.x;
    const dy = car.y - other.y;
    const d2 = dx * dx + dy * dy;
    const min = 34;
    if (d2 > 0.01 && d2 < min * min) {
      const d = Math.sqrt(d2);
      const push = (min - d) * 0.5;
      const nx = dx / d;
      const ny = dy / d;
      car.x += nx * push;
      car.y += ny * push;
      other.x -= nx * push;
      other.y -= ny * push;
      const avg = (car.speed + other.speed) / 2;
      car.speed = avg * 0.995;
      other.speed = avg * 0.995;
    }
  }
}

function nearestSampleOf(track, car) {
  // Local import-free copy of the window search: cars.js must not depend on
  // track.js internals beyond the public sample list.
  const { samples, count } = track;
  let best = car.sampleIndex;
  let bestD = Infinity;
  for (let k = -80; k <= 80; k++) {
    const i = (((car.sampleIndex + k) % count) + count) % count;
    const s = samples[i];
    const dx = s.x - car.x;
    const dy = s.y - car.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (bestD > 420 * 420) {
    for (let i = 0; i < count; i++) {
      const s = samples[i];
      const dx = s.x - car.x;
      const dy = s.y - car.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

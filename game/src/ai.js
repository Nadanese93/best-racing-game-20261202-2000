// Rival drivers and the autopilot. Five rivals with distinct pace and nerve,
// so the field stays close for a whole race: the quickest is fastest in the
// open but brakes earliest into the Hairpin, the steadiest never makes a
// mistake but never attacks either. The autopilot drives the same way — it is
// how the scripted screenshots are taken and how a demo lap runs.

import { cornerSpeed, speedLimitAhead } from './track.js';

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// One driver: name, colour, car class, and a skill profile. Pace is a target
// speed multiplier; nerve is how late they brake; wobble is their steering
// noise. The spread is narrow on purpose — nobody runs away with it.
export const RIVALS = [
  { name: 'SABLE', classId: 'vortex', color: '#ff4d6d', pace: 0.985, nerve: 0.94, wobble: 0.030 },
  { name: 'ORIN', classId: 'meridian', color: '#7ee081', pace: 0.975, nerve: 1.0, wobble: 0.018 },
  { name: 'VESK', classId: 'kestrel', color: '#c9a7ff', pace: 0.965, nerve: 1.06, wobble: 0.026 },
  { name: 'MARLOW', classId: 'meridian', color: '#ff9f5a', pace: 0.955, nerve: 1.02, wobble: 0.022 },
  { name: 'TAMSIN', classId: 'kestrel', color: '#e8e8e8', pace: 0.94, nerve: 1.08, wobble: 0.016 },
];

// Drive a car along the racing line: steer at a point ahead, brake for the
// corner speed the line allows ahead. `rubberBand` nudges a rival toward the
// player's pace so the pack never strings out.
export function aiInput(car, track, driver, dt, rubberBand, rng) {
  const { racingLine, count, spacing } = track;
  const speed = Math.abs(car.speed);
  // Look further ahead the faster we go: 0.35 s of travel plus a base.
  const look = Math.max(14, Math.floor((speed * 0.42) / spacing));
  const target = racingLine[(car.sampleIndex + look) % count];
  const dx = target.x - car.x;
  const dy = target.y - car.y;
  const wantHeading = Math.atan2(dy, dx);
  let steer = angleDiff(wantHeading, car.heading) * 2.4;
  steer += (rng() - 0.5) * driver.wobble * 2;
  steer = Math.max(-1, Math.min(1, steer));

  // Braking zone: the slowest corner in the next stretch sets the target.
  // Nerve shortens the lookahead — a nervous driver brakes earlier.
  const brakeLook = Math.max(20, Math.floor((speed * 0.62 * driver.nerve) / spacing));
  const limit = speedLimitAhead(track, car.sampleIndex, brakeLook, car.cls.latAccel);
  const targetSpeed = Math.min(car.cls.topSpeed, limit * driver.pace * rubberBand);

  let throttle = 1;
  let brake = 0;
  if (speed > targetSpeed + 6) {
    brake = Math.min(1, (speed - targetSpeed) / 90);
    throttle = 0;
  } else if (speed > targetSpeed - 12) {
    throttle = 0.4;
  }
  // Hard steering at speed: lift off rather than plough wide.
  if (Math.abs(steer) > 0.75 && speed > 380) throttle = Math.min(throttle, 0.35);
  return { throttle, brake, steer };
}

// The autopilot: a skilled, smooth driver used for scripted screenshots and
// for the attract/demo lap on the title screen.
export function autopilotInput(car, track, rng) {
  return aiInput(car, track, { pace: 0.99, nerve: 1.0, wobble: 0.004 }, 1 / 60, 1, rng);
}

// Rubber-band factor for a rival relative to the player: a rival 600 px
// behind gains 4% pace, one 600 px ahead loses 4%. The field stays close.
export function rubberBandFor(rivalProgress, playerProgress) {
  const gap = playerProgress - rivalProgress;
  const clamped = Math.max(-700, Math.min(700, gap));
  return 1 + (clamped / 700) * 0.04;
}

// Meridian Circuit — the track. One closed loop with a shape you can remember:
// the long Equator Straight, the Solstice sweeper, the Esses, and the tight
// Meridian Hairpin that rewards braking early. The centreline is a Catmull-Rom
// spline through hand-placed control points; every sample carries its heading,
// curvature and distance, and the racing line is the centreline shifted toward
// the inside of each corner, so the line itself teaches the braking zones.

export const TRACK_WIDTH = 116;
export const HALF_WIDTH = TRACK_WIDTH / 2;

// Control points of the Meridian Circuit (world units, y down). Start/finish
// sits on the Equator Straight at the bottom of the loop.
const CONTROL_POINTS = [
  [420, 1880], // Equator Straight (start/finish)
  [420, 1150],
  [560, 620], // climb to the North Loop
  [1050, 340],
  [1750, 300], // North Straight
  [2350, 420],
  [2750, 760], // Solstice sweeper entry
  [2620, 1180],
  [2980, 1420], // the Esses (left-right flick)
  [3300, 1750],
  [3150, 2080], // dive to the Hairpin
  [2520, 2140],
  [2050, 1960],
  [1780, 1680], // Meridian Hairpin (tight, uphill feel)
  [1420, 1850],
  [950, 2060],
  [560, 2080],
];

export const CORNER_NAMES = [
  { at: 0.045, name: 'NORTH LOOP' },
  { at: 0.26, name: 'SOLSTICE' },
  { at: 0.38, name: 'THE ESSES' },
  { at: 0.58, name: 'MERIDIAN HAIRPIN' },
  { at: 0.72, name: 'EQUATOR STRAIGHT' },
];

const SAMPLE_STEP = 8; // world units between centreline samples

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function smooth(values, passes) {
  const n = values.length;
  let v = values.slice();
  for (let p = 0; p < passes; p++) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = (v[(i - 1 + n) % n] + v[i] * 2 + v[(i + 1) % n]) / 4;
    }
    v = out;
  }
  return v;
}

export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / steps));
    }
  }

  // Resample to even spacing and measure distance / heading / curvature.
  const samples = [];
  let dist = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const seg = Math.hypot(dx, dy);
    samples.push({ x: a[0], y: a[1], heading: Math.atan2(dy, dx), dist, curv: 0 });
    dist += seg;
  }
  const length = dist;
  const count = samples.length;
  const spacing = length / count;

  // Curvature from heading change, smoothed so the racing line is calm.
  let curvs = [];
  for (let i = 0; i < count; i++) {
    const h0 = samples[(i - 2 + count) % count].heading;
    const h1 = samples[(i + 2) % count].heading;
    let dh = h1 - h0;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    curvs.push(dh / (4 * spacing));
  }
  curvs = smooth(curvs, 6);
  for (let i = 0; i < count; i++) samples[i].curv = curvs[i];

  // Racing line: shift toward the inside of each corner, capped at 30 units,
  // then smooth hard so it never jumps across the track.
  let offsets = samples.map((s) => {
    const c = s.curv;
    return -Math.sign(c) * Math.min(30, Math.abs(c) * 1500);
  });
  offsets = smooth(offsets, 10);
  const racingLine = samples.map((s, i) => {
    const nx = -Math.sin(s.heading);
    const ny = Math.cos(s.heading);
    return { x: s.x + nx * offsets[i], y: s.y + ny * offsets[i], heading: s.heading, curv: s.curv, dist: s.dist };
  });

  // Eight checkpoint gates, evenly spaced; a lap only counts after all eight
  // are passed in order, so cutting a corner cannot steal a lap.
  const gates = [];
  for (let g = 0; g < 8; g++) {
    gates.push(Math.floor((g * count) / 8));
  }

  // Sector boundaries at 1/3 and 2/3 of a lap.
  const sectors = [0, Math.floor(count / 3), Math.floor((2 * count) / 3)];

  // Grid slots behind the start line, two abreast.
  const start = samples[0];
  const grid = [];
  for (let row = 0; row < 3; row++) {
    for (let side = 0; side < 2; side++) {
      const back = 46 + row * 62;
      const lat = side === 0 ? -26 : 26;
      const nx = -Math.sin(start.heading);
      const ny = Math.cos(start.heading);
      grid.push({
        x: start.x - Math.cos(start.heading) * back + nx * lat,
        y: start.y - Math.sin(start.heading) * back + ny * lat,
        heading: start.heading,
      });
    }
  }

  return {
    samples,
    racingLine,
    length,
    count,
    spacing,
    gates,
    sectors,
    grid,
    start,
    width: TRACK_WIDTH,
    halfWidth: HALF_WIDTH,
    bounds: { minX: 180, minY: 120, maxX: 3520, maxY: 2320 },
    cornerNames: CORNER_NAMES,
  };
}

// Nearest centreline sample to a point, searching a window around a previous
// index (cars move a few units per step, so the window never loses them).
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  let best = hint;
  let bestD = Infinity;
  const window = 90;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % count) + count) % count;
    const s = samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the window search landed far away, the car left the track area or the
  // hint went stale: fall back to a full scan.
  if (bestD > 420 * 420) {
    for (let i = 0; i < count; i++) {
      const s = samples[i];
      const dx = s.x - x;
      const dy = s.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Fastest speed (px/s) a car can carry through a sample's curvature.
export function cornerSpeed(track, index, latAccel) {
  const c = Math.abs(track.samples[index].curv);
  if (c < 0.0004) return Infinity;
  return Math.sqrt(latAccel / c);
}

// The speed the racing line allows `lookahead` samples ahead of `index`:
// the minimum corner speed on that stretch, so braking starts early.
export function speedLimitAhead(track, index, lookahead, latAccel) {
  let limit = Infinity;
  const { count } = track;
  for (let k = 0; k < lookahead; k++) {
    const v = cornerSpeed(track, (index + k) % count, latAccel);
    if (v < limit) limit = v;
  }
  return limit;
}

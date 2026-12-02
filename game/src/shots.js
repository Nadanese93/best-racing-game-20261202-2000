// Scripted screenshots: deterministic renders of the game's own code.
// `?shot=title|start|race|finish&seed=N` drives the real race simulation with
// a fixed timestep and a seeded RNG, then renders one frame — no wall clock,
// no Math.random in the simulation path, so the same URL always paints the
// same pixels. The cover (race) is mid-pack on lap 2 with the full HUD.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shotParams() {
  const q = new URLSearchParams(window.location.search);
  const shot = q.get('shot');
  if (!shot) return null;
  const seed = Number.parseInt(q.get('seed') || '1', 10) || 1;
  return { kind: shot, seed };
}

// Run `seconds` of race with the autopilot driving the player, at the fixed
// 60 Hz step the live loop uses. Stops early once every car has finished.
export function simulateRace(game, seconds) {
  const dt = 1 / 60;
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    if (game.race.cars.every((c) => c.finished)) break;
    game.nowMs += dt * 1000;
    const input = game.autopilotInput(game.race.player, game.race.track, game.race.rng);
    game.stepRace(game.race, input, dt, game.nowMs);
  }
  return game.nowMs;
}

// Set the game up for the requested shot. Returns true when a shot was set.
export function setupShot(game, kind, seed) {
  game.race.rng = mulberry32(seed);
  if (kind === 'title') {
    game.race.phase = 'title';
    return true;
  }
  if (kind === 'start') {
    // Grid, two lamps lit, engines ready — the start about to happen.
    game.race.phase = 'countdown';
    game.race.countdownMs = 1400;
    return true;
  }
  if (kind === 'race') {
    game.race.phase = 'racing';
    game.nowMs = 0;
    for (const car of game.race.cars) {
      car.lapStart = 0;
      car.sectorStart = 0;
    }
    // 40 s in: lap 2, mid-pack, the field still close.
    simulateRace(game, 40);
    return true;
  }
  if (kind === 'finish') {
    game.race.phase = 'racing';
    game.nowMs = 0;
    for (const car of game.race.cars) {
      car.lapStart = 0;
      car.sectorStart = 0;
    }
    // Drive the whole race to the flag (3 laps, ~4 minutes of race time).
    simulateRace(game, 320);
    // If the autopilot somehow has not finished, force the flag: the shot
    // must show the results table, and the table is the game's own screen.
    if (game.race.phase !== 'finished') {
      const race = game.race;
      race.player.finished = true;
      race.player.finishMs = game.nowMs;
      race.player.lap = 4;
      race.phase = 'finished';
      race.results = game.buildResults(race);
    }
    return true;
  }
  return false;
}

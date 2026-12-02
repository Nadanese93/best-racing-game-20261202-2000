// Meridian GP — boot and game loop. A simulation-leaning top-down racer:
// three car classes with distinct handling, sector timing, tyre wear over
// three laps, five rivals with distinct pace, a checkpoint-gated lap system,
// and a racing line that teaches the braking zones.

import { buildTrack } from './track.js';
import { CAR_CLASSES, stepCar } from './cars.js';
import { autopilotInput } from './ai.js';
import { createRace, stepRace, standings, buildResults, TOTAL_LAPS } from './race.js';
import { paintStaticLayer, cameraFor, renderWorld } from './render.js';
import { drawHUD, drawCountdown, drawTitle, drawResults, drawPaused } from './hud.js';
import { SoundEngine } from './audio.js';
import { Input } from './input.js';
import { shotParams, setupShot, mulberry32 } from './shots.js';

const VIEW_W = 1280;
const VIEW_H = 720;
const DT = 1 / 60;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const track = buildTrack();
const staticLayer = paintStaticLayer(track);
const sound = new SoundEngine();
const input = new Input(canvas);

const game = {
  track,
  race: null,
  nowMs: 0,
  selectedClass: 'meridian',
  paused: false,
  shotMode: false,
  lastLamp: 3,
  stepRace,
  standings,
  buildResults,
  autopilotInput,
};

function newRace() {
  const race = createRace(track, game.selectedClass, mulberry32(20261203));
  race.stepCarFn = stepCar;
  game.race = race;
  game.nowMs = 0;
  game.lastLamp = 3;
}

function startCountdown() {
  newRace();
  game.race.phase = 'countdown';
  game.race.countdownMs = 2100;
  game.paused = false;
  sound.ensure();
  sound.beep(440, 0.1);
}

newRace();

input.onButton = (id, data) => {
  sound.ensure();
  if (id.startsWith('car-')) {
    game.selectedClass = data;
    return;
  }
  if (id === 'start' && game.race.phase === 'title') startCountdown();
  if (id === 'again' && game.race.phase === 'finished') startCountdown();
};

input.onKey = (code) => {
  sound.ensure();
  if (code === 'Enter') {
    if (game.race.phase === 'title') startCountdown();
    else if (game.race.phase === 'finished') startCountdown();
  }
  if (code === 'Digit1') game.selectedClass = CAR_CLASSES[0].id;
  if (code === 'Digit2') game.selectedClass = CAR_CLASSES[1].id;
  if (code === 'Digit3') game.selectedClass = CAR_CLASSES[2].id;
  if (code === 'KeyL') game.race.showRacingLine = !game.race.showRacingLine;
  if (code === 'KeyM') sound.toggleMute();
  if (code === 'KeyP' && (game.race.phase === 'racing' || game.paused)) game.paused = !game.paused;
  if (code === 'KeyR' && game.race.phase === 'finished') startCountdown();
};

function renderFrame() {
  const race = game.race;
  input.clearButtons();
  const camera = cameraFor(race.player, VIEW_W, VIEW_H);
  if (race.phase === 'title') {
    drawTitle(ctx, race, VIEW_W, VIEW_H, input.buttons, game.selectedClass);
    return;
  }
  renderWorld(ctx, race, staticLayer, camera);
  if (race.phase === 'countdown') {
    drawCountdown(ctx, race, VIEW_W, VIEW_H);
  } else {
    drawHUD(ctx, race, VIEW_W, VIEW_H, input.buttons);
    if (race.phase === 'finished') {
      drawResults(ctx, race, VIEW_W, VIEW_H, input.buttons);
    }
    if (game.paused) drawPaused(ctx, VIEW_W, VIEW_H);
  }
}

// Fixed-timestep loop: the simulation always advances in 1/60 s steps, so a
// race replays identically from the same seed.
let lastT = 0;
let accumulator = 0;
function loop(t) {
  requestAnimationFrame(loop);
  if (lastT === 0) lastT = t;
  let frame = (t - lastT) / 1000;
  lastT = t;
  if (frame > 0.25) frame = 0.25;
  if (game.paused) {
    renderFrame();
    return;
  }
  accumulator += frame;
  let steps = 0;
  while (accumulator >= DT && steps < 5) {
    accumulator -= DT;
    steps++;
    const race = game.race;
    if (race.phase === 'countdown') {
      race.countdownMs -= DT * 1000;
      const lamp = Math.max(0, Math.min(3, Math.ceil(race.countdownMs / 700)));
      if (lamp < game.lastLamp) {
        sound.beep(lamp === 0 ? 880 : 440, 0.12);
        game.lastLamp = lamp;
      }
      if (race.countdownMs <= 0) {
        race.phase = 'racing';
        game.nowMs = 0;
        for (const car of race.cars) {
          car.lapStart = 0;
          car.sectorStart = 0;
        }
        sound.beep(880, 0.25);
      }
    } else if (race.phase === 'racing' || race.phase === 'finished') {
      game.nowMs += DT * 1000;
      const driving = race.phase === 'racing' && !race.player.finished ? input.driving() : { throttle: 0, brake: 0, steer: 0 };
      stepRace(race, driving, DT, game.nowMs);
      sound.setEngine(race.player.speed, race.phase === 'racing');
      sound.setSkid(race.player.drifting);
    }
  }
  renderFrame();
}

// Scripted screenshot mode: run the deterministic setup, paint one frame
// synchronously (so a headless capture always sees the finished scene), then
// keep the normal loop running.
const shot = shotParams();
if (shot) {
  game.shotMode = true;
  // The race shot wants the balanced GT; the others keep the default.
  if (shot.kind === 'race' || shot.kind === 'finish') game.selectedClass = 'meridian';
  newRace();
  if (setupShot(game, shot.kind, shot.seed)) {
    renderFrame();
  }
}

requestAnimationFrame(loop);

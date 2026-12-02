// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, countdown,
// race, paused and race over.
//
// ?seed=N fixes the race's pattern. ?shot=start|play|boost|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, BEST_LAP_KEY, LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BOOST, EVENT_COUNT_TICK, EVENT_FINISH, EVENT_GO, EVENT_LAP, EVENT_PAD, EVENT_SCRAPE, EVENT_SPIN, playerCar } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, formatTime } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

/** Seconds the GO! flash stays on screen after the lights go out. */
const GO_FLASH_SECONDS = 0.9;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
// Exposed for play-testing and screenshots: the live world state.
window.__world = world.state;

function readBest() {
  try {
    return {
      raceMs: Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0,
      lapMs: Number.parseInt(window.localStorage.getItem(BEST_LAP_KEY) ?? '0', 10) || 0,
    };
  } catch {
    return { raceMs: 0, lapMs: 0 };
  }
}

function saveBest(best) {
  try {
    window.localStorage.setItem(BEST_KEY, String(best.raceMs));
    window.localStorage.setItem(BEST_LAP_KEY, String(best.lapMs));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let goFlash = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startCountdown() {
    audio.ensure();
    audio.start();
    world.startCountdown();
    screen = SCREEN_COUNTDOWN;
    announce('3, 2, 1... get ready.');
  }

  function finishRace() {
    audio.gameOver();
    screen = SCREEN_OVER;
    const player = playerCar(world.state);
    const raceMs = player.finishTimeMs;
    let isNewBest = false;
    if (raceMs > 0 && (best.raceMs === 0 || raceMs < best.raceMs)) {
      best.raceMs = raceMs;
      isNewBest = true;
    }
    if (player.bestLapMs > 0 && (best.lapMs === 0 || player.bestLapMs < best.lapMs)) best.lapMs = player.bestLapMs;
    world.state.isNewBest = isNewBest;
    saveBest(best);
    const position = world.state.results ? world.state.results.find((r) => r.name === 'YOU') : null;
    announce(`Race over. You finished ${position ? position.position : '?'} of 6 in ${formatTime(raceMs)}. Best ${formatTime(best.raceMs)}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startCountdown();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { steer: 0, throttle: 0, brake: 0, boost: false }, true);
      return;
    }
    const events = world.step(STEP, input.input(), false);
    if (events & EVENT_COUNT_TICK) audio.beep();
    if (events & EVENT_GO) {
      audio.go();
      goFlash = GO_FLASH_SECONDS;
      screen = SCREEN_PLAY;
      announce('GO! Race!');
    }
    if (events & EVENT_LAP) {
      audio.lap();
      const player = playerCar(world.state);
      announce(`Lap ${Math.min(player.lap, LAPS)} of ${LAPS}. Last lap ${formatTime(player.lastLapMs)}.`);
    }
    if (events & EVENT_BOOST) audio.boost();
    if (events & EVENT_PAD) audio.boost();
    if (events & EVENT_SCRAPE) audio.scrape();
    if (events & EVENT_SPIN) {
      audio.spin();
      announce('Oil slick! You spun!');
    }
    if (events & EVENT_FINISH && world.state.status === 'finished') finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dtFrame = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += dtFrame;
    last = now;
    handleActions();
    if (goFlash > 0) goFlash -= dtFrame;
    if (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.engine(playerCar(world.state).speed / 430, screen === SCREEN_PLAY);
    renderer.draw(world.state, screen, best, goFlash > 0 && screen === SCREEN_PLAY);
    // Exposed for play-testing: the current screen.
    window.__screen = screen;
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  world.startDemo();
  announce('Ember Circuit. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

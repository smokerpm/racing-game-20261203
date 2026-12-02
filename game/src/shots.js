// The screenshot scenes behind ?shot=start|play|boost|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot (hold the racing line, brake for corners, boost on straights),
// so the frame is what a real race looks like and the same seed always gives the
// same frame.
import { OIL_SLICKS, STEP } from './config.js';
import { EVENT_FINISH, playerCar } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { curvatureAt, lapLength, wrapDistance } from './track.js';
import { safeSpeedAt } from './world.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;
const BOOST_SECONDS = 34;
const END_LIMIT_SECONDS = 300;

/** The autopilot: steer for the racing line, brake when the corner ahead is
 * too fast, boost on a straight when the meter is full. */
export function autopilot(state) {
  const player = playerCar(state);
  const length = lapLength();
  const ahead = Math.min(420, 90 + player.speed * 0.55);
  let slowest = safeSpeedAt(player.s + ahead, 1.0);
  for (let d = 30; d < ahead; d += 30) slowest = Math.min(slowest, safeSpeedAt(player.s + d, 1.0));
  const target = Math.min(432, slowest);
  const throttle = player.speed < target ? 1 : 0;
  const brake = player.speed > target + 25 ? 1 : 0;
  let targetD = Math.sin(player.s * 0.004) * 0.2;
  // Dodge an oil slick ahead: move to the far side of the road from it.
  for (const slick of OIL_SLICKS) {
    const ds = wrapDistance(slick.at * length - player.s);
    if (ds > 0 && ds < 220) targetD = slick.d > 0 ? -0.6 : 0.6;
  }
  const steer = Math.max(-1, Math.min(1, (targetD - player.d) * 2.4));
  const straight = Math.abs(curvatureAt(player.s + 60)) < 0.002;
  const boost = player.boostMeter > 92 && straight && player.speed > 300;
  return { steer, throttle, brake, boost };
}

/** Run the race forward for `seconds` of autopilot driving (demo cars race too). */
function driveFor(world, seconds) {
  let events = 0;
  for (let i = 0; i < seconds / STEP; i += 1) {
    events = world.step(STEP, autopilot(world.state), false);
    if (events & EVENT_FINISH) break;
  }
  return events;
}

/**
 * Set `world` to the named scene (start, play, boost or end; any other name is
 * start) and return the screen to draw over it and the best times to show.
 */
export function stageShot(name, world) {
  const best = { raceMs: 0, lapMs: 0 };
  if (name === 'start') {
    world.startDemo();
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, autopilot(world.state), true);
    return { screen: SCREEN_TITLE, best };
  }
  if (name === 'play' || name === 'boost') {
    world.startCountdown();
    // Run the countdown out, then drive.
    for (let i = 0; i < 4 / STEP; i += 1) {
      const events = world.step(STEP, autopilot(world.state), false);
      if (world.state.status === 'racing') break;
      void events;
    }
    const seconds = name === 'boost' ? BOOST_SECONDS : PLAY_SECONDS;
    driveFor(world, seconds);
    const player = playerCar(world.state);
    best.raceMs = world.state.raceTimeMs;
    best.lapMs = player.bestLapMs;
    return { screen: SCREEN_PLAY, best };
  }
  // end: drive until the player finishes, however long that takes.
  world.startCountdown();
  for (let i = 0; i < 4 / STEP; i += 1) {
    world.step(STEP, autopilot(world.state), false);
    if (world.state.status === 'racing') break;
  }
  let finished = false;
  for (let i = 0; i < END_LIMIT_SECONDS / STEP; i += 1) {
    const events = world.step(STEP, autopilot(world.state), false);
    if (events & EVENT_FINISH && playerCar(world.state).finished) { finished = true; break; }
    if (world.state.status === 'finished') { finished = true; break; }
  }
  void finished;
  const player = playerCar(world.state);
  best.raceMs = player.finishTimeMs || world.state.raceTimeMs;
  best.lapMs = player.bestLapMs;
  return { screen: SCREEN_OVER, best };
}

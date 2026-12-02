// The race itself: six cars on the circuit, each with a distance along the lap (s),
// a lateral offset from the centreline (d, in track half-widths), a speed and a
// lap. The player steers and throttles; the five rivals drive their own racing
// lines with different speeds and corner skill, and rubber-banding keeps the
// field close. Boost pads, oil slicks, corners that punish late braking and a
// 3-2-1-GO start are all in here. All randomness comes from the seeded generator.
import { BOOST_PADS, DRIVERS, KMH_PER_PX, LAPS, LAT_ACCEL, OIL_SLICKS, RACERS, STEP, TOP_SPEED, TRACK_HALF } from './config.js';
import { curvatureAt, lapLength, normalAt, pointAt, tangentAt, wrapDistance } from './track.js';
import { range } from './random.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_BOOST = 4;
export const EVENT_SCRAPE = 8;
export const EVENT_SPIN = 16;
export const EVENT_PAD = 32;
export const EVENT_COUNT_TICK = 64;
export const EVENT_GO = 128;

/** Grid slots from the front row back; the player starts last, for overtakes. */
const GRID_ORDER = [4, 2, 1, 3, 5, 0];

/** Where a car sits on the road, in pixels, and which way it points. */
export function carPosition(car) {
  const centre = pointAt(car.s);
  const normal = normalAt(car.s);
  const lateral = car.d * TRACK_HALF;
  return {
    x: centre[0] + normal[0] * lateral,
    y: centre[1] + normal[1] * lateral,
    angle: tangentAt(car.s) + car.driftAngle,
  };
}

/** The player's car: the one with driver 0. (Grid order is not driver order:
 * state.cars is in grid-slot order, so the player is not cars[0].) */
export function playerCar(state) {
  return state.cars.find((car) => car.driver === 0);
}

/** The fastest a car may go through the corner at distance s (pixels per second). */
export function safeSpeedAt(s, cornerSkill) {
  const curve = Math.abs(curvatureAt(s));
  if (curve < 0.0004) return TOP_SPEED + 60;
  return Math.max(140, Math.min(TOP_SPEED + 40, Math.sqrt(LAT_ACCEL / curve) * cornerSkill));
}

/** Create the race state from a seeded generator. */
export function createWorld(random) {
  const length = lapLength();
  const state = {
    status: 'grid',
    countdown: 0,
    countdownShown: 4,
    raceTimeMs: 0,
    cars: [],
    particles: [],
    skids: [],
    length,
    over: false,
    results: null,
  };

  /** A fresh car on the grid, driver i in grid slot `slot`. */
  function makeCar(driverIndex, slot) {
    const driver = DRIVERS[driverIndex];
    return {
      driver: driverIndex,
      name: driver.name,
      colour: driver.colour,
      dark: driver.dark,
      top: driver.top,
      accel: driver.accel,
      corner: driver.corner,
      line: driver.line,
      s: -30 - slot * 58,
      d: slot % 2 === 0 ? -0.45 : 0.45,
      speed: 0,
      lap: 1,
      lapStartMs: 0,
      lastLapMs: 0,
      bestLapMs: 0,
      progress: 0,
      rank: slot + 1,
      finished: false,
      finishTimeMs: 0,
      boostMeter: 40,
      boostTime: 0,
      spinTime: 0,
      scrapeCooldown: 0,
      padCooldown: 0,
      oilCooldown: 0,
      drift: 0,
      driftAngle: 0,
      offTrack: false,
      phase: random() * Math.PI * 2,
      wobble: 0,
    };
  }

  /** Line every car up on the grid and clear the race clock. */
  function reset() {
    state.cars = GRID_ORDER.map((driverIndex, slot) => makeCar(driverIndex, slot));
    state.particles = [];
    state.skids = [];
    state.status = 'grid';
    state.countdown = 0;
    state.countdownShown = 4;
    state.raceTimeMs = 0;
    state.over = false;
    state.results = null;
    updateRanks();
  }

  /** Order the field by progress; finished cars keep their finish order. */
  function updateRanks() {
    const ordered = [...state.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    ordered.forEach((car, i) => { car.rank = i + 1; });
  }

  function addParticle(x, y, vx, vy, life, kind, colour, size) {
    if (state.particles.length > 220) state.particles.shift();
    state.particles.push({ x, y, vx, vy, life, maxLife: life, kind, colour, size });
  }

  function addSkid(x, y, angle) {
    if (state.skids.length > 160) state.skids.shift();
    state.skids.push({ x, y, angle, life: 1.6 });
  }

  /** Sparks, smoke and speed lines behind a car at its current spot. */
  function exhaust(car, kind) {
    const pos = carPosition(car);
    const back = pos.angle + Math.PI;
    const bx = pos.x + Math.cos(back) * 16;
    const by = pos.y + Math.sin(back) * 16;
    if (kind === 'boost') {
      for (let i = 0; i < 3; i += 1) {
        addParticle(bx, by, Math.cos(back) * range(random, 120, 260) + range(random, -30, 30), Math.sin(back) * range(random, 120, 260) + range(random, -30, 30), range(random, 0.25, 0.5), 'flame', i === 0 ? '#ffd166' : '#ff7a1a', range(random, 3, 6));
      }
    } else if (kind === 'skid') {
      addSkid(pos.x, pos.y, pos.angle);
      addParticle(bx, by, range(random, -40, 40), range(random, -40, 40), 0.5, 'smoke', '#8b93a3', range(random, 4, 8));
    } else if (kind === 'spark') {
      addParticle(bx, by, range(random, -160, 160), range(random, -160, 160), 0.35, 'spark', '#ffd166', 2.5);
    }
  }

  /** A car crosses the finish line: record the lap, or finish the race.
   * Returns the updated event bitmask. */
  function crossLine(car, events) {
    car.lap += 1;
    const lapMs = state.raceTimeMs - car.lapStartMs;
    car.lapStartMs = state.raceTimeMs;
    car.lastLapMs = lapMs;
    if (lapMs > 0 && (car.bestLapMs === 0 || lapMs < car.bestLapMs)) car.bestLapMs = lapMs;
    if (car.lap > LAPS) {
      car.finished = true;
      car.finishTimeMs = state.raceTimeMs;
      car.lap = LAPS;
      // Progress jumps to the full race distance at once: a finished car is
      // ahead of every car still racing, even on this very step.
      car.progress = LAPS * length + car.s;
      events |= EVENT_FINISH;
      if (car.driver === 0) events |= EVENT_LAP;
      return events;
    }
    if (car.driver === 0) events |= EVENT_LAP;
    return events;
  }

  /** Rubber-banding: a rival far behind the player gains a little pace, one far
   * ahead loses a little, so the field stays close for a whole race. */
  function rubberBand(car) {
    const player = playerCar(state);
    if (car.driver === 0 || !player) return 1;
    const gap = player.progress - car.progress;
    if (gap > 500) return 1.05;
    if (gap < -500) return 0.96;
    return 1;
  }

  /** How a rival drives: brake for the corner ahead, steer for its racing line,
   * boost on a straight when the meter is full. */
  function aiDrive(car, dt) {
    const lookAhead = Math.min(420, 90 + car.speed * 0.55);
    let slowest = safeSpeedAt(car.s + lookAhead, car.corner);
    for (let d = 30; d < lookAhead; d += 30) slowest = Math.min(slowest, safeSpeedAt(car.s + d, car.corner));
    const target = Math.min(car.top * rubberBand(car), slowest);
    const throttle = car.speed < target ? 1 : 0;
    const brake = car.speed > target + 25 ? 1 : 0;
    const targetD = car.line + Math.sin(car.s * 0.004 + car.phase) * 0.28;
    const steer = Math.max(-1, Math.min(1, (targetD - car.d) * 2.2));
    const straight = Math.abs(curvatureAt(car.s + 60)) < 0.002;
    const boost = car.boostMeter > 92 && straight && car.speed > 300;
    return { steer, throttle, brake, boost };
  }

  /** One car's physics for a step; returns event bits for this car. */
  function stepCar(car, drive, dt, events) {
    if (car.finished) {
      // A finished car cruises on at parade speed so the race behind it stays live.
      car.speed += (170 - car.speed) * dt * 1.2;
      car.s += car.speed * dt;
      car.s = wrapDistance(car.s);
      car.progress = LAPS * length + car.s;
      return events;
    }
    const wasBoosting = car.boostTime > 0;
    if (car.spinTime > 0) {
      car.spinTime -= dt;
      car.wobble = Math.sin(state.raceTimeMs * 0.05) * 0.5;
      car.speed = Math.max(60, car.speed - 260 * dt);
      car.d += car.wobble * dt * 0.6;
    } else {
      car.wobble = 0;
      if (car.boostTime > 0) {
        car.boostTime -= dt;
        car.speed += 620 * dt;
        exhaust(car, 'boost');
      } else if (drive.boost && car.boostMeter > 2) {
        car.boostTime = 1.0;
        car.boostMeter = Math.max(0, car.boostMeter - 55);
        events |= EVENT_BOOST;
      }
      const top = (car.top + (car.boostTime > 0 ? 220 : 0)) * (car.offTrack ? 0.38 : 1);
      if (drive.throttle) car.speed += car.accel * dt;
      if (drive.brake) car.speed -= 560 * dt;
      car.speed -= car.speed * 0.06 * dt;
      if (!drive.throttle && !drive.brake) car.speed -= 42 * dt;
      car.speed = Math.max(0, Math.min(top, car.speed));
      const safe = safeSpeedAt(car.s + 24, car.corner);
      const drifting = Math.abs(drive.steer) > 0.7 && car.speed > 300;
      car.drift = drifting ? 1 : 0;
      if (drifting) {
        car.speed -= 26 * dt;
        exhaust(car, 'skid');
      }
      const latSpeed = drive.steer * (46 + car.speed * 0.36) * (drifting ? 1.35 : 1);
      car.d += (latSpeed * dt) / TRACK_HALF;
      car.driftAngle = drifting ? drive.steer * 0.22 : 0;
      if (car.speed > safe * 1.12) {
        // Too fast for the corner: pushed wide, off the racing line.
        const push = (car.speed - safe) * 0.0016 * Math.sign(curvatureAt(car.s) || 1);
        car.d -= push * dt * 60;
        car.speed -= 90 * dt;
      }
    }
    if (car.scrapeCooldown > 0) car.scrapeCooldown -= dt;
    if (car.padCooldown > 0) car.padCooldown -= dt;
    if (car.oilCooldown > 0) car.oilCooldown -= dt;
    const prevS = car.s;
    car.s += car.speed * dt;
    if (car.s >= length) {
      car.s -= length;
      if (state.status === 'racing' && prevS < length) events = crossLine(car, events);
    }
    if (Math.abs(car.d) > 1.06) {
      car.d = Math.sign(car.d) * 1.06;
      if (car.scrapeCooldown <= 0 && car.speed > 120) {
        car.speed *= 0.62;
        car.scrapeCooldown = 0.5;
        events |= EVENT_SCRAPE;
        exhaust(car, 'spark');
      }
    }
    car.offTrack = Math.abs(car.d) > 0.94;
    if (car.offTrack) car.speed = Math.max(0, car.speed - 130 * dt);
    // Boost pads: a glowing strip across the middle of the road.
    for (const pad of BOOST_PADS) {
      const padS = pad.at * length;
      if (Math.abs(wrapDistance(car.s - padS)) < 46 && Math.abs(car.d - pad.d) < 0.65 && car.padCooldown <= 0) {
        car.padCooldown = 1.2;
        car.boostMeter = Math.min(100, car.boostMeter + 45);
        car.boostTime = Math.max(car.boostTime, 0.85);
        events |= EVENT_PAD;
        if (car.driver === 0) events |= EVENT_BOOST;
      }
    }
    // Oil slicks: a spin and a big speed loss. The slick is narrow: a car on
    // the far side of the road from it is safe, so dodging it is a real choice.
    for (const slick of OIL_SLICKS) {
      const slickS = slick.at * length;
      const ds = wrapDistance(car.s - slickS);
      const dd = (car.d - slick.d) * TRACK_HALF;
      if (Math.abs(ds) < 18 && Math.abs(dd) < 16 && car.oilCooldown <= 0 && car.speed > 90) {
        car.oilCooldown = 2.5;
        car.spinTime = 0.8;
        car.speed *= 0.45;
        events |= EVENT_SPIN;
      }
    }
    if (car.boostMeter < 100 && car.boostTime <= 0) car.boostMeter = Math.min(100, car.boostMeter + 2.2 * dt);
    // Grid slots sit behind the line at negative s, so raw s (not wrapped) is the
    // honest measure of progress: a car behind the line is behind, not a lap up.
    // A finished car counts the whole race distance, not its current lap.
    car.progress = car.finished ? LAPS * length + car.s : (car.lap - 1) * length + car.s;
    return events;
  }

  /** Cars cannot drive through each other: a car tucked right behind another
   * loses speed and is nudged to one side, so overtaking needs a line change. */
  function separateCars(dt) {
    const cars = state.cars;
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        let ds = wrapDistance(a.s - b.s);
        if (ds > length / 2) ds -= length;
        const dd = (a.d - b.d) * TRACK_HALF;
        if (Math.abs(ds) >= 34 || Math.abs(dd) >= 20) continue;
        const behind = a.progress < b.progress ? a : b;
        const ahead = behind === a ? b : a;
        behind.speed *= Math.max(0, 1 - 0.9 * dt);
        const dir = behind.d - ahead.d >= 0 ? 1 : -1;
        behind.d = Math.max(-1.05, Math.min(1.05, behind.d + dir * 0.55 * dt));
      }
    }
  }

  /** Advance particles and skid marks. */
  function stepParticles(dt) {
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.4 * dt;
      p.vy *= 1 - 2.4 * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const s of state.skids) s.life -= dt;
    state.skids = state.skids.filter((s) => s.life > 0);
  }

  /**
   * Advance the race one fixed step. `drive` is the player's input; in demo mode
   * every car (player included) is AI-driven and laps loop forever. Returns an
   * event bitmask. `demo` also skips the countdown.
   */
  function step(dt, drive, demo) {
    let events = 0;
    if (state.status === 'grid') return events;
    if (state.status === 'countdown') {
      const before = state.countdown;
      state.countdown -= dt;
      const shown = Math.ceil(state.countdown);
      if (shown !== state.countdownShown && shown >= 1) {
        state.countdownShown = shown;
        events |= EVENT_COUNT_TICK;
      }
      if (state.countdown <= 0) {
        state.status = 'racing';
        state.raceTimeMs = 0;
        for (const car of state.cars) car.lapStartMs = 0;
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.status === 'finished') return events;
    if (state.status === 'racing' || demo) {
      if (!demo) state.raceTimeMs += dt * 1000;
      for (const car of state.cars) {
        const isPlayer = car.driver === 0;
        const control = demo || !isPlayer ? aiDrive(car, dt) : drive;
        const beforeLap = car.lap;
        const beforeFinished = car.finished;
        events = stepCar(car, control, dt, events);
        if (demo && car.lap > beforeLap) {
          // Attract mode: laps loop, nobody ever finishes.
          car.lap = 1;
          car.finished = false;
          car.lapStartMs = 0;
        }
        if (!demo && !beforeFinished && car.finished && isPlayer) {
          state.status = 'finished';
          state.over = true;
          state.results = buildResults();
          events |= EVENT_FINISH;
        }
      }
      updateRanks();
      separateCars(dt);
      stepParticles(dt);
    }
    return events;
  }

  /** Final table: finish times, or a projection for cars still racing. */
  function buildResults() {
    return [...state.cars]
      .sort((a, b) => {
        if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress;
      })
      .map((car, i) => {
        let timeMs = car.finishTimeMs;
        if (!car.finished) {
          const remaining = Math.max(0, LAPS * length - car.progress);
          timeMs = state.raceTimeMs + (remaining / Math.max(120, car.speed)) * 1000;
        }
        return { position: i + 1, name: car.name, colour: car.colour, timeMs, finished: car.finished, bestLapMs: car.bestLapMs };
      });
  }

  /** Start the 3-2-1-GO countdown. */
  function startCountdown() {
    reset();
    state.status = 'countdown';
    state.countdown = 3.0;
    state.countdownShown = 4;
  }

  /** Attract mode for the title screen: cars circulate, nobody finishes. */
  function startDemo() {
    reset();
    state.status = 'racing';
  }

  reset();
  return { state, reset, step, startCountdown, startDemo, buildResults, carPosition };
}

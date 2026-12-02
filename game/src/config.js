// Every tuning number, colour and name in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. Ember Circuit is a top-down neon night race:
// 3 laps, 6 cars, boost pads, oil slicks and corners that reward braking early.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in one race. */
export const LAPS = 3;

/** Cars on the grid: the player plus five rivals. */
export const RACERS = 6;

/** Track half-width in pixels (full width 92). */
export const TRACK_HALF = 46;

/** Lateral grip: a car faster than sqrt(LAT_ACCEL / curvature) in a corner is
 * pushed wide and scrubs speed off, so braking early keeps the racing line. */
export const LAT_ACCEL = 950;

/** Top speed on a straight, pixels per second, before boost. */
export const TOP_SPEED = 430;

/** How km/h on the speedometer relates to pixels per second. */
export const KMH_PER_PX = 0.55;

/** The circuit's centreline, clockwise from the start line on the bottom straight. */
export const TRACK_POINTS = [
  [300, 600], [950, 600], [1120, 560], [1150, 380], [1060, 240], [880, 200],
  [760, 300], [640, 200], [480, 210], [360, 320], [180, 300], [140, 470], [190, 590],
];

/** Boost pads: {at: fraction of lap length, d: lateral centre (-1..1)}. */
export const BOOST_PADS = [
  { at: 0.10, d: 0 },
  { at: 0.44, d: 0 },
  { at: 0.76, d: 0 },
];

/** Oil slicks: {at: fraction of lap length, d: lateral centre (-1..1)}. */
export const OIL_SLICKS = [
  { at: 0.30, d: 0.35 },
  { at: 0.58, d: -0.45 },
  { at: 0.68, d: 0.25 },
  { at: 0.88, d: -0.3 },
];

/** The six drivers: name, car colour, top speed, acceleration, corner skill
 * (multiplier on the safe corner speed) and preferred racing line. */
export const DRIVERS = [
  { name: 'YOU', colour: '#ff7a1a', dark: '#b34a00', top: 432, accel: 300, corner: 1.0, line: 0 },
  { name: 'NOVA', colour: '#22d3ee', dark: '#0e7490', top: 428, accel: 295, corner: 1.02, line: -0.25 },
  { name: 'VOLT', colour: '#e879f9', dark: '#a21caf', top: 436, accel: 285, corner: 0.97, line: 0.3 },
  { name: 'FLINT', colour: '#a3e635', dark: '#4d7c0f', top: 422, accel: 305, corner: 1.04, line: -0.1 },
  { name: 'ORBIT', colour: '#facc15', dark: '#a16207', top: 440, accel: 280, corner: 0.95, line: 0.15 },
  { name: 'MIST', colour: '#a78bfa', dark: '#6d28d9', top: 418, accel: 310, corner: 1.06, line: -0.35 },
];

export const PALETTE = {
  backdrop: '#070a16',
  city: '#0d1326',
  cityGlow: '#131c38',
  asphalt: '#2b3247',
  asphaltEdge: '#171d2e',
  kerbRed: '#e5484d',
  kerbWhite: '#f5f7fa',
  centreLine: '#8b93a3',
  grass: '#0a1f14',
  neonCyan: '#22d3ee',
  neonPink: '#f472b6',
  text: '#f2f5fa',
  muted: '#9aa3b8',
  panel: 'rgba(8, 12, 26, 0.82)',
  panelEdge: 'rgba(120, 140, 190, 0.35)',
  gold: '#facc15',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best race time (milliseconds) is kept between visits (this browser only). */
export const BEST_KEY = 'ember-circuit.best-ms';
export const BEST_LAP_KEY = 'ember-circuit.best-lap-ms';

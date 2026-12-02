// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into an
// arc-length table so any distance along the lap maps to a point, a heading and a
// curvature. Everything the race needs — where a car is, how sharp the corner
// ahead is, where the finish line sits — comes from this one table.
import { TRACK_POINTS } from './config.js';

/** Samples per spline segment; more samples, smoother corners. */
const SAMPLES_PER_SEGMENT = 48;

/** Catmull-Rom interpolation of four control points at t in [0, 1]. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centreline: points, cumulative lengths and total length. */
function buildSamples() {
  const points = [];
  const count = TRACK_POINTS.length;
  for (let i = 0; i < count; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + count) % count];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % count];
    const p3 = TRACK_POINTS[(i + 2) % count];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      points.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  const lengths = [0];
  for (let i = 1; i <= points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i % points.length];
    lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { points, lengths, length: lengths[points.length] };
}

const { points, lengths, length } = buildSamples();

/** Wrap a distance into [0, length). */
export function wrapDistance(s) {
  let value = s % length;
  if (value < 0) value += length;
  return value;
}

/** Index of the sample at or just before distance s. */
function indexAt(s) {
  const target = wrapDistance(s);
  let low = 0;
  let high = lengths.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (lengths[mid] <= target) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** Point on the centreline at distance s along the lap. */
export function pointAt(s) {
  const i = indexAt(s);
  const j = (i + 1) % points.length;
  const span = lengths[i + 1] - lengths[i] || 1;
  const t = (wrapDistance(s) - lengths[i]) / span;
  const a = points[i];
  const b = points[j];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Heading (radians, x right, y down) of the centreline at distance s. */
export function tangentAt(s) {
  const ahead = pointAt(s + 6);
  const behind = pointAt(s - 6);
  return Math.atan2(ahead[1] - behind[1], ahead[0] - behind[0]);
}

/** Signed curvature (1/pixels, positive for a left turn) at distance s. */
export function curvatureAt(s) {
  const a = tangentAt(s - 8);
  const b = tangentAt(s + 8);
  let diff = b - a;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff / 16;
}

/** Total lap length in pixels. */
export function lapLength() {
  return length;
}

/** The sampled centreline polyline, for drawing the track. */
export function centrelinePoints() {
  return points;
}

/** Unit normal (left of the direction of travel) at distance s. */
export function normalAt(s) {
  const heading = tangentAt(s);
  return [-Math.sin(heading), Math.cos(heading)];
}

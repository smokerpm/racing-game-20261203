// A small seeded random generator (mulberry32): the same seed always deals the
// same race, so a screenshot staged from a seed is the same frame every time.

/** Make a generator that returns a float in [0, 1) from a 32-bit seed. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [min, max) from the generator. */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** Pick one item from an array with the generator. */
export function pick(random, items) {
  return items[Math.floor(random() * items.length)];
}

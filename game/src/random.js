// A small seeded random source (mulberry32): the same seed always deals the
// same sector, so a screenshot can be staged again exactly, and a fresh visit
// rolls a new one. One function, returning a float in [0, 1).

export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

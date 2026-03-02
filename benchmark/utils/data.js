"use strict";

function makePayload(size, seed) {
  const out = new Array(size);
  for (let i = 0; i < size; i += 1) {
    out[i] = (i * 17 + seed * 13) % 997;
  }
  return out;
}

module.exports = {
  makePayload,
};

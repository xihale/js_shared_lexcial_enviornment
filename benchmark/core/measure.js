"use strict";

function toMB(bytes) {
  return Number((bytes / 1024 / 1024).toFixed(2));
}

function memorySnapshot() {
  const raw = process.memoryUsage();
  const keys = ["rss", "heapTotal", "heapUsed", "external", "arrayBuffers"];
  const out = {};
  for (const key of keys) {
    if (typeof raw[key] === "number") {
      out[key] = raw[key];
    }
  }
  return out;
}

function memoryDeltaMB(base, next) {
  const out = {};
  for (const key of Object.keys(next)) {
    if (typeof base[key] === "number") {
      out[key] = toMB(next[key] - base[key]);
    }
  }
  return out;
}

function runAttempt(label, fn) {
  try {
    fn();
    return { label, ok: true };
  } catch (error) {
    return {
      label,
      ok: false,
      error: String(error && error.message ? error.message : error),
    };
  }
}

function forceGC(rounds = 8) {
  const attempts = [];
  for (let i = 0; i < rounds; i += 1) {
    if (typeof globalThis.gc === "function") {
      attempts.push(runAttempt("globalThis.gc", () => globalThis.gc()));
    }
    if (typeof Bun !== "undefined" && typeof Bun.gc === "function") {
      attempts.push(runAttempt("Bun.gc(true)", () => Bun.gc(true)));
    }

    const trash = new Array(10_000).fill(i);
    if (trash.length !== 10_000) {
      throw new Error("failed trash allocation while forcing GC");
    }
  }
  return attempts;
}

function nowNs() {
  return process.hrtime.bigint();
}

function durationMs(startNs, endNs) {
  return Number(endNs - startNs) / 1_000_000;
}

module.exports = {
  memorySnapshot,
  memoryDeltaMB,
  forceGC,
  nowNs,
  durationMs,
};

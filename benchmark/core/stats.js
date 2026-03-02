"use strict";

function average(values) {
  const sum = values.reduce((acc, x) => acc + x, 0);
  return sum / values.length;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function summarizeNumeric(values) {
  const cleaned = values.filter((x) => typeof x === "number" && Number.isFinite(x));
  if (cleaned.length === 0) {
    return null;
  }
  return {
    avg: Number(average(cleaned).toFixed(2)),
    median: Number(median(cleaned).toFixed(2)),
    min: Number(Math.min(...cleaned).toFixed(2)),
    max: Number(Math.max(...cleaned).toFixed(2)),
  };
}

function summarizeRuns(runs) {
  const memoryKeys = ["rss", "heapTotal", "heapUsed", "external", "arrayBuffers"];
  const summary = {
    memory: {},
    timingMs: {
      setup: summarizeNumeric(runs.map((x) => x.timingMs.setup)),
      invoke: summarizeNumeric(runs.map((x) => x.timingMs.invoke)),
      cleanup: summarizeNumeric(runs.map((x) => x.timingMs.cleanup)),
      total: summarizeNumeric(runs.map((x) => x.timingMs.total)),
    },
  };

  for (const key of memoryKeys) {
    summary.memory[key] = {
      retainedMB: summarizeNumeric(runs.map((x) => x.retainedMB[key])),
      postCleanupDeltaMB: summarizeNumeric(runs.map((x) => x.postCleanupDeltaMB[key])),
    };
  }

  return summary;
}

module.exports = {
  summarizeRuns,
};

"use strict";

function parsePositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    return fallback;
  }
  return Math.floor(n);
}

function parseArgs(argv) {
  const out = {
    suite: false,
    child: null,
    list: false,
    repeats: 5,
    instances: 30,
    payloadSize: 200_000,
    invocations: 120_000,
    output: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === "--suite") {
      out.suite = true;
      continue;
    }

    if (token === "--list") {
      out.list = true;
      continue;
    }

    if (token === "--child") {
      out.child = argv[i + 1] || null;
      i += 1;
      continue;
    }

    if (token === "--repeats") {
      out.repeats = parsePositiveInt(argv[i + 1], out.repeats);
      i += 1;
      continue;
    }

    if (token === "--instances") {
      out.instances = parsePositiveInt(argv[i + 1], out.instances);
      i += 1;
      continue;
    }

    if (token === "--payload-size") {
      out.payloadSize = parsePositiveInt(argv[i + 1], out.payloadSize);
      i += 1;
      continue;
    }

    if (token === "--invocations") {
      out.invocations = parsePositiveInt(argv[i + 1], out.invocations);
      i += 1;
      continue;
    }

    if (token === "--output") {
      out.output = argv[i + 1] || null;
      i += 1;
    }
  }

  return out;
}

module.exports = {
  parseArgs,
};

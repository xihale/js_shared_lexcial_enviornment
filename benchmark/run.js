#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const { parseArgs } = require("./core/args");
const { runtime, runtimeVersion, getChildProcessSpec } = require("./core/runtime");
const { memorySnapshot, memoryDeltaMB, forceGC, nowNs, durationMs } = require("./core/measure");
const { summarizeRuns } = require("./core/stats");
const { scenarios, getScenario, listScenarios } = require("./scenarios");

function scenarioParamsFromOptions(options) {
  return {
    instances: options.instances,
    payloadSize: options.payloadSize,
    invocations: options.invocations,
  };
}

function runScenarioOnce(scenario, params) {
  const runStart = nowNs();

  const gcBefore = forceGC();
  const baseline = memorySnapshot();

  const setupStart = nowNs();
  const ctx = scenario.setup(params);
  const setupEnd = nowNs();

  const invokeStart = nowNs();
  const checksum = scenario.invoke(ctx, params);
  const invokeEnd = nowNs();

  const gcAfterInstall = forceGC();
  const afterInstall = memorySnapshot();

  const cleanupStart = nowNs();
  scenario.cleanup(ctx);
  const cleanupEnd = nowNs();

  const gcAfterCleanup = forceGC();
  const afterCleanup = memorySnapshot();

  const runEnd = nowNs();

  return {
    scenarioId: scenario.id,
    category: scenario.category,
    title: scenario.title,
    pair: scenario.pair || null,
    variant: scenario.variant || null,
    runtime,
    runtimeVersion,
    params,
    baseline,
    afterInstall,
    afterCleanup,
    retainedMB: memoryDeltaMB(baseline, afterInstall),
    postCleanupDeltaMB: memoryDeltaMB(baseline, afterCleanup),
    timingMs: {
      setup: Number(durationMs(setupStart, setupEnd).toFixed(2)),
      invoke: Number(durationMs(invokeStart, invokeEnd).toFixed(2)),
      cleanup: Number(durationMs(cleanupStart, cleanupEnd).toFixed(2)),
      total: Number(durationMs(runStart, runEnd).toFixed(2)),
    },
    checksum,
    gcCalls: {
      before: gcBefore.length,
      afterInstall: gcAfterInstall.length,
      afterCleanup: gcAfterCleanup.length,
      failed: [...gcBefore, ...gcAfterInstall, ...gcAfterCleanup].filter((x) => !x.ok).length,
    },
  };
}

function parseChildOutput(stdout, scenarioId) {
  const lines = String(stdout || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    throw new Error(`child scenario produced empty output: ${scenarioId}`);
  }

  const lastLine = lines[lines.length - 1];
  try {
    return JSON.parse(lastLine);
  } catch (error) {
    throw new Error(
      `child scenario produced invalid JSON: ${scenarioId}\nlastLine=${lastLine}\nerror=${String(
        error && error.message ? error.message : error,
      )}`,
    );
  }
}

function runChildScenario(childScenarioId, options) {
  const scenario = getScenario(childScenarioId);
  if (!scenario) {
    throw new Error(`unknown scenario: ${childScenarioId}`);
  }

  const result = runScenarioOnce(scenario, scenarioParamsFromOptions(options));
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

function runSuite(options) {
  const params = scenarioParamsFromOptions(options);
  const report = {
    runtime,
    runtimeVersion,
    timestamp: new Date().toISOString(),
    repeats: options.repeats,
    params,
    scenarioCount: scenarios.length,
    scenarios: {},
  };

  for (const scenario of scenarios) {
    const rows = [];
    for (let i = 0; i < options.repeats; i += 1) {
      const childSpec = getChildProcessSpec(__filename, scenario.id);
      childSpec.args.push(
        "--instances",
        String(options.instances),
        "--payload-size",
        String(options.payloadSize),
        "--invocations",
        String(options.invocations),
      );

      const proc = spawnSync(childSpec.command, childSpec.args, {
        encoding: "utf8",
      });

      if (proc.status !== 0) {
        throw new Error(
          `child scenario failed (${scenario.id})\nstatus=${proc.status}\nstdout=${proc.stdout}\nstderr=${proc.stderr}`,
        );
      }

      const parsed = parseChildOutput(proc.stdout, scenario.id);
      rows.push(parsed);
    }

    report.scenarios[scenario.id] = {
      meta: {
        id: scenario.id,
        category: scenario.category,
        title: scenario.title,
        pair: scenario.pair || null,
        variant: scenario.variant || null,
      },
      summary: summarizeRuns(rows),
      runs: rows,
    };
  }

  return report;
}

function writeOutputIfNeeded(outputPath, content) {
  if (!outputPath) {
    return;
  }

  const absPath = path.isAbsolute(outputPath)
    ? outputPath
    : path.join(process.cwd(), outputPath);

  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, `${content}\n`, "utf8");
}

function printUsage() {
  process.stdout.write(
    [
      "Usage:",
      "  node --expose-gc benchmark/run.js --suite --repeats 5 --output results/node.json",
      "  bun benchmark/run.js --suite --repeats 5 --output results/bun.json",
      "  node --expose-gc benchmark/run.js --child modern_arrow_payload_capture",
      "  node --expose-gc benchmark/run.js --list",
      "",
      "Options:",
      "  --instances <n>     Number of long-lived callbacks/listeners (default: 30)",
      "  --payload-size <n>  Array payload size used in heavy scenarios (default: 200000)",
      "  --invocations <n>   Number of callback invocations per run (default: 120000)",
    ].join("\n"),
  );
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.list) {
    process.stdout.write(`${JSON.stringify(listScenarios(), null, 2)}\n`);
    return;
  }

  if (options.child) {
    runChildScenario(options.child, options);
    return;
  }

  if (options.suite) {
    const report = runSuite(options);
    const serialized = JSON.stringify(report, null, 2);
    writeOutputIfNeeded(options.output, serialized);
    process.stdout.write(`${serialized}\n`);
    return;
  }

  printUsage();
}

main();

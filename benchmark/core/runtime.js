"use strict";

const runtime = typeof Bun !== "undefined" ? "bun" : "node";
const runtimeVersion = runtime === "bun" ? Bun.version : process.version;

function getChildProcessSpec(scriptPath, scenarioId) {
  const args = [];
  if (runtime === "node") {
    args.push("--expose-gc");
  }
  args.push(scriptPath, "--child", scenarioId);
  return {
    command: process.execPath,
    args,
  };
}

module.exports = {
  runtime,
  runtimeVersion,
  getChildProcessSpec,
};

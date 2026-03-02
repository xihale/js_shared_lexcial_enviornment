"use strict";

const functionVsArrow = require("./function-vs-arrow");
const closureVsAlternatives = require("./closure-vs-alternatives");

const scenarios = [...functionVsArrow, ...closureVsAlternatives];

const scenarioMap = new Map();
for (const scenario of scenarios) {
  if (scenarioMap.has(scenario.id)) {
    throw new Error(`duplicate scenario id: ${scenario.id}`);
  }
  scenarioMap.set(scenario.id, scenario);
}

function getScenario(id) {
  return scenarioMap.get(id) || null;
}

function listScenarios() {
  return scenarios.map((scenario) => ({
    id: scenario.id,
    category: scenario.category,
    title: scenario.title,
    pair: scenario.pair || null,
    variant: scenario.variant || null,
  }));
}

module.exports = {
  scenarios,
  getScenario,
  listScenarios,
};

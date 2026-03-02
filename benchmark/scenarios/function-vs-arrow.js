"use strict";

const { makePayload } = require("../utils/data");

function invokeCallbacks(callbacks, invocations, seed = 0) {
  let checksum = seed;
  const len = callbacks.length;
  for (let i = 0; i < invocations; i += 1) {
    checksum += callbacks[i % len](i);
  }
  return checksum;
}

function createCallbackScenario(definition) {
  return {
    id: definition.id,
    category: "modern_runtime_function_vs_arrow",
    title: definition.title,
    pair: definition.pair,
    variant: definition.variant,
    setup(params) {
      const callbacks = [];
      let setupChecksum = 0;
      for (let i = 0; i < params.instances; i += 1) {
        const callback = definition.factory(i, params);
        callbacks.push(callback);
        setupChecksum += callback(i & 1);
      }
      return { callbacks, setupChecksum };
    },
    invoke(ctx, params) {
      return invokeCallbacks(ctx.callbacks, params.invocations, ctx.setupChecksum);
    },
    cleanup(ctx) {
      ctx.callbacks.length = 0;
    },
  };
}

const scenarios = [
  createCallbackScenario({
    id: "modern_function_payload_capture",
    title: "function: capture payload in closure",
    pair: "payload_capture",
    variant: "function",
    factory(seed, params) {
      const payload = makePayload(params.payloadSize, seed);
      return function functionPayloadCapture(step) {
        return payload[step % payload.length] & 1;
      };
    },
  }),

  createCallbackScenario({
    id: "modern_arrow_payload_capture",
    title: "arrow: capture payload in closure",
    pair: "payload_capture",
    variant: "arrow",
    factory(seed, params) {
      const payload = makePayload(params.payloadSize, seed);
      return (step) => payload[step % payload.length] & 1;
    },
  }),

  createCallbackScenario({
    id: "modern_function_bind_this_capture",
    title: "function.bind(this): capture this payload",
    pair: "this_capture",
    variant: "function_bind",
    factory(seed, params) {
      const holder = {
        payload: makePayload(params.payloadSize, seed),
        read(step) {
          return this.payload[step % this.payload.length] & 1;
        },
      };
      return holder.read.bind(holder);
    },
  }),

  createCallbackScenario({
    id: "modern_arrow_this_capture",
    title: "arrow lexical this: capture this payload",
    pair: "this_capture",
    variant: "arrow",
    factory(seed, params) {
      class Holder {
        constructor() {
          this.payload = makePayload(params.payloadSize, seed);
          this.read = (step) => this.payload[step % this.payload.length] & 1;
        }
      }

      const holder = new Holder();
      return holder.read;
    },
  }),

  createCallbackScenario({
    id: "modern_function_no_capture",
    title: "function: no lexical capture",
    pair: "no_capture",
    variant: "function",
    factory() {
      return function functionNoCapture(step) {
        return (step & 7) + 1;
      };
    },
  }),

  createCallbackScenario({
    id: "modern_arrow_no_capture",
    title: "arrow: no lexical capture",
    pair: "no_capture",
    variant: "arrow",
    factory() {
      return (step) => (step & 7) + 1;
    },
  }),
];

module.exports = scenarios;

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

function invokeTimerTasks(tasks, invocations, seed = 0) {
  let checksum = seed;
  const len = tasks.length;
  for (let i = 0; i < invocations; i += 1) {
    const task = tasks[i % len];
    checksum += task.fn(task.controller, task.reason, i);
  }
  return checksum;
}

function invokeHandleEvent(listeners, invocations, seed = 0) {
  let checksum = seed;
  const len = listeners.length;
  for (let i = 0; i < invocations; i += 1) {
    checksum += listeners[i % len].handleEvent(i);
  }
  return checksum;
}

function runJobById(stateTable, id, step) {
  const state = stateTable.get(id);
  if (!state) {
    return 0;
  }
  state.count += state.reason + (step & 1);
  return state.count + state.seedBit;
}

function invokeStateTable(stateTable, jobIds, invocations, seed = 0) {
  let checksum = seed;
  const len = jobIds.length;
  for (let i = 0; i < invocations; i += 1) {
    checksum += runJobById(stateTable, jobIds[i % len], i);
  }
  return checksum;
}

function abortWithReason(controller, reason, step) {
  controller.count += reason + (step & 1);
  return controller.count;
}

function boundAbort(reason, step) {
  this.count += reason + (step & 1);
  return this.count;
}

class AbortHandleEventListener {
  constructor(controller, reason) {
    this.controller = controller;
    this.reason = reason;
  }

  handleEvent(step) {
    this.controller.count += this.reason + (step & 1);
    return this.controller.count;
  }
}

const scenarios = [
  {
    id: "closure_shared_context_retained",
    category: "closure_vs_nonclosure_alternatives",
    title: "closure baseline: shared lexical env retains heavy payload",
    setup(params) {
      const callbacks = [];
      let setupChecksum = 0;

      function makeBundle(seed) {
        const hugePayload = makePayload(params.payloadSize, seed);
        let tick = 0;
        const controller = {
          count: 0,
          abort(reason) {
            this.count += reason;
            return this.count;
          },
        };
        const reason = (seed % 5) + 1;

        const heavyProbe = () => hugePayload[(tick + seed) % hugePayload.length] & 1;
        const lightCallback = (step) => {
          tick += 1;
          return controller.abort(reason) + (step & 1);
        };

        return { heavyProbe, lightCallback };
      }

      for (let i = 0; i < params.instances; i += 1) {
        const bundle = makeBundle(i);
        setupChecksum += bundle.heavyProbe();
        bundle.heavyProbe = null;
        callbacks.push(bundle.lightCallback);
      }

      return { callbacks, setupChecksum };
    },
    invoke(ctx, params) {
      return invokeCallbacks(ctx.callbacks, params.invocations, ctx.setupChecksum);
    },
    cleanup(ctx) {
      ctx.callbacks.length = 0;
    },
  },

  {
    id: "alternative_bind",
    category: "closure_vs_nonclosure_alternatives",
    title: "alternative: bind(this) instead of closure callback",
    setup(params) {
      const callbacks = [];
      let setupChecksum = 0;

      for (let i = 0; i < params.instances; i += 1) {
        const hugePayload = makePayload(params.payloadSize, i);
        const controller = {
          count: 0,
          abort: boundAbort,
        };
        const reason = (i % 5) + 1;
        const heavyProbe = () => hugePayload[(i * 31) % hugePayload.length] & 1;

        setupChecksum += heavyProbe();
        callbacks.push(controller.abort.bind(controller, reason));
      }

      return { callbacks, setupChecksum };
    },
    invoke(ctx, params) {
      return invokeCallbacks(ctx.callbacks, params.invocations, ctx.setupChecksum);
    },
    cleanup(ctx) {
      ctx.callbacks.length = 0;
    },
  },

  {
    id: "alternative_timer_args",
    category: "closure_vs_nonclosure_alternatives",
    title: "alternative: setTimeout-style fn + args",
    setup(params) {
      const tasks = [];
      let setupChecksum = 0;

      for (let i = 0; i < params.instances; i += 1) {
        const hugePayload = makePayload(params.payloadSize, i);
        const controller = { count: 0 };
        const reason = (i % 5) + 1;
        const heavyProbe = () => hugePayload[(i * 17) % hugePayload.length] & 1;

        setupChecksum += heavyProbe();
        tasks.push({ fn: abortWithReason, controller, reason });
      }

      return { tasks, setupChecksum };
    },
    invoke(ctx, params) {
      return invokeTimerTasks(ctx.tasks, params.invocations, ctx.setupChecksum);
    },
    cleanup(ctx) {
      ctx.tasks.length = 0;
    },
  },

  {
    id: "alternative_handle_event",
    category: "closure_vs_nonclosure_alternatives",
    title: "alternative: handleEvent listener object",
    setup(params) {
      const listeners = [];
      let setupChecksum = 0;

      for (let i = 0; i < params.instances; i += 1) {
        const hugePayload = makePayload(params.payloadSize, i);
        const controller = { count: 0 };
        const reason = (i % 5) + 1;
        const heavyProbe = () => hugePayload[(i * 19) % hugePayload.length] & 1;

        setupChecksum += heavyProbe();
        listeners.push(new AbortHandleEventListener(controller, reason));
      }

      return { listeners, setupChecksum };
    },
    invoke(ctx, params) {
      return invokeHandleEvent(ctx.listeners, params.invocations, ctx.setupChecksum);
    },
    cleanup(ctx) {
      ctx.listeners.length = 0;
    },
  },

  {
    id: "alternative_state_table",
    category: "closure_vs_nonclosure_alternatives",
    title: "alternative: state table + id",
    setup(params) {
      const stateTable = new Map();
      const jobIds = [];
      let setupChecksum = 0;

      for (let i = 0; i < params.instances; i += 1) {
        const hugePayload = makePayload(params.payloadSize, i);
        const id = Symbol(`job-${i}`);
        const reason = (i % 5) + 1;
        const seedBit = hugePayload[(i * 23) % hugePayload.length] & 1;

        setupChecksum += seedBit;
        stateTable.set(id, {
          reason,
          count: 0,
          seedBit,
        });
        jobIds.push(id);
      }

      return { stateTable, jobIds, setupChecksum };
    },
    invoke(ctx, params) {
      return invokeStateTable(ctx.stateTable, ctx.jobIds, params.invocations, ctx.setupChecksum);
    },
    cleanup(ctx) {
      ctx.jobIds.length = 0;
      ctx.stateTable.clear();
    },
  },
];

module.exports = scenarios;

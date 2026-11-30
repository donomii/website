import { Zipper } from "./zipper.js?v=20261031-1";
import { DEFAULTS, IDE_DEFAULTS, requireValue } from "./types.js?v=20261130-1";
import { nextReduction, locate } from "./reduction.js?v=20261031-1";
import { environmentOf, validateTape } from "./syntax.js?v=20261031-1";
import { isPure, pureCall } from "./ide-library.js?v=20261130-1";

/** @typedef {import("./types.js").TraceEntry} TraceEntry */

/** Immutable recorded states; historical navigation never invokes the host. */
export class DebugSession {
  constructor(source, { callHost = null, stepLimit = DEFAULTS.stepLimit,
    maxEntries = IDE_DEFAULTS.maxEntries, maxBytes = IDE_DEFAULTS.maxBytes } = {}) {
    requireValue(Number.isInteger(maxEntries) && maxEntries >= 2, "History must retain at least two entries.");
    requireValue(Number.isInteger(maxBytes) && maxBytes > 0, "History byte budget must be positive.");
    Object.assign(this, { callHost, stepLimit, maxEntries, maxBytes, generation: 0 });
    this.breakpoints = new Set();
    this.reset(source);
  }

  create(source) {
    return new Zipper(source, { stepLimit: this.stepLimit, callHost: async (name, args, signal) => {
      if (isPure(name)) {
        return pureCall(name, args);
      } else {
        this.effect = true;
        requireValue(this.callHost !== null, "No browser host is connected for " + name + ".");
        return await this.callHost(name, args, signal);
      }
    } });
  }

  reset(source) {
    const machine = this.create(source);
    this.machine?.pending?.abort();
    this.generation += 1;
    Object.assign(this, { machine, busy: false, effect: false, entries: [], index: -1,
      serial: 0, bytes: 0, branchNumber: 0, stoppedAt: null, console: [] });
    this.record("Start", false);
  }

  get current() { return this.entries[this.index]; }
  get historical() { return this.index < this.entries.length - 1; }
  get canBack() { return !this.busy && this.index > 0; }
  get canForward() { return !this.busy && (this.historical || this.machine.status === "ready"); }
  get canBranch() {
    return !this.busy && !this.entries.slice(this.index + 1).some(entry => entry.effect);
  }

  get next() {
    try {
      return nextReduction(this.current.snapshot.tape);
    } catch {
      return null;
    }
  }

  get bindings() {
    return this.next?.environment ?? environmentOf(locate(this.current.snapshot.tape).defs);
  }

  record(cause, effect) {
    const snapshot = Object.freeze(this.machine.snapshot());
    const entry = Object.freeze({ id: this.serial++, snapshot, cause, effect,
      console: Object.freeze([...this.console]), branch: this.branchNumber });
    this.entries.push(entry);
    this.bytes += this.size(entry);
    while (this.entries.length > 1 && (this.entries.length > this.maxEntries || this.bytes > this.maxBytes)) {
      this.bytes -= this.size(this.entries.shift());
    }
    this.index = this.entries.length - 1;
    return entry;
  }

  size(entry) {
    return 2 * (entry.snapshot.tape.length + entry.snapshot.output.length + entry.console.join("\n").length);
  }

  seek(index) {
    requireValue(!this.busy, "Wait for the pending call or Reset before navigating history.");
    requireValue(Number.isInteger(index) && index >= 0 && index < this.entries.length, "Choose a retained history entry.");
    this.index = index;
    this.stoppedAt = null;
    return this.current;
  }

  back() { return this.seek(this.index - 1); }

  async forward() {
    requireValue(!this.busy, "A debugger step is already pending.");
    if (this.historical) {
      return this.seek(this.index + 1);
    } else if (!this.canForward) {
      return this.current;
    } else {
      const generation = this.generation;
      const cause = this.next?.name ?? "Finish";
      this.busy = true;
      this.effect = false;
      try {
        await this.machine.step();
        if (generation === this.generation) {
          return this.record(cause, this.effect);
        } else {
          return this.current;
        }
      } finally {
        // Reset owns the replacement machine's busy flag.
        this.busy = generation === this.generation ? false : this.busy;
      }
    }
  }

  branch(source) {
    requireValue(this.canBranch, "Cannot branch before an executed browser effect. Return to Latest or Reset first.");
    const tape = validateTape(source, true);
    const machine = this.create(tape);
    const snapshot = this.current.snapshot;
    Object.assign(machine, { output: snapshot.output, steps: snapshot.steps,
      status: "ready", message: "Branched from recorded state." });
    this.machine = machine;
    this.console = [...this.current.console];
    this.entries = this.entries.slice(0, this.index + 1);
    this.bytes = this.entries.reduce((total, entry) => total + this.size(entry), 0);
    this.branchNumber += 1;
    this.stoppedAt = null;
    return this.record("Edit tape", false);
  }

  setStepLimit(limit) {
    this.machine.setStepLimit(limit);
    this.stepLimit = limit;
  }

  setBreakpoints(text) {
    const names = text.trim() === "" ? [] : text.split(/[\s,]+/u).filter(Boolean);
    requireValue(names.every(name => /^[\p{L}_][\p{L}\p{N}_-]*(?:\.[\p{L}_][\p{L}\p{N}_-]*)*$/u.test(name)),
      "Breakpoints must be function names separated by commas.");
    this.breakpoints = new Set(names);
    this.stoppedAt = null;
  }

  shouldBreak() {
    const key = this.current.id + ":" + this.next?.name;
    if (this.breakpoints.has(this.next?.name) && this.stoppedAt !== key) {
      this.stoppedAt = key;
      return true;
    } else {
      this.stoppedAt = null;
      return false;
    }
  }

  async watch(expression) {
    try {
      requireValue(expression.length <= IDE_DEFAULTS.maxWatchLength, "Watch expression is too long.");
      const definitions = [...this.bindings.values()].map(def => def.text).join("\n");
      const probe = new Zipper(definitions + "\n▮emit(" + expression + ")", {
        stepLimit: IDE_DEFAULTS.watchSteps, callHost: async (name, args) => pureCall(name, args),
      });
      while (probe.status === "ready") await probe.step();
      requireValue(probe.status === "halted", probe.message);
      return probe.output;
    } catch (error) {
      return error.message;
    }
  }
}

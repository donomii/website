import { DEFAULTS, requireValue } from "./types.js?v=20261031-1";
import { readValue, valueText } from "./values.js?v=20261031-1";

const cancelled = () => new DOMException("Go execution was cancelled.", "AbortError");
const loadError = message => Object.assign(new Error(message), { name: "WasmLoadError" });

/** Browser adapter for an independent Go interpreter running in a Web Worker. */
export class GoZipper {
  static async create(source, options = {}) {
    const machine = new GoZipper(options);
    try {
      await machine.reset(source);
      return machine;
    } catch (error) {
      machine.dispose();
      throw error;
    }
  }

  constructor({ callHost = null, stepLimit = DEFAULTS.stepLimit, onChange = () => {} } = {}) {
    this.callHost = callHost;
    this.stepLimit = stepLimit;
    this.onChange = onChange;
    this.sequence = 0;
    this.generation = 0;
    this.requests = new Map();
    this.worker = null;
    this.pending = null;
    this.stepping = false;
    this.next = null;
    this.canBack = false;
    Object.assign(this, { tape: "▮", output: "", steps: 0, status: "ready", message: "Loading Go WebAssembly…" });
  }

  snapshot() {
    return { tape: this.tape, output: this.output, steps: this.steps,
      status: this.status, message: this.message, external: this.external ?? false };
  }

  apply(view) {
    Object.assign(this, view.snapshot);
    this.id = view.id;
    this.next = view.next;
    this.canBack = view.canBack;
    this.onChange();
    return view;
  }

  stopWorker() {
    this.generation += 1;
    this.pending?.abort();
    this.pending = null;
    this.stepping = false;
    this.worker?.terminate();
    this.worker = null;
    for (const request of this.requests.values()) request.reject(cancelled());
    this.requests.clear();
  }

  dispose() {
    this.stopWorker();
  }

  async reset(source) {
    this.stopWorker();
    const generation = this.generation;
    const worker = new Worker(new URL("./go-worker.js", import.meta.url));
    this.worker = worker;
    const fail = error => {
      if (generation !== this.generation) return;
      for (const request of this.requests.values()) request.reject(error);
      this.requests.clear();
      this.stopWorker();
      this.status = "error";
      this.message = error.message;
      this.canBack = false;
      this.onChange();
    };
    worker.onmessage = ({ data }) => {
      if (generation !== this.generation) return;
      if (data.fatal) {
        fail(new Error(data.fatal));
        return;
      }
      const request = this.requests.get(data.sequence);
      if (!request) return;
      this.requests.delete(data.sequence);
      if (data.failure) request.reject(loadError(data.failure));
      else if (data.result.error) request.reject(new Error(data.result.error));
      else request.resolve(data.result);
    };
    worker.onerror = event => {
      event.preventDefault();
      fail(loadError(event.message || "Could not start the Go worker."));
    };
    let timeout;
    try {
      const view = await Promise.race([
        this.send({ op: "create", source, limit: this.stepLimit }),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(loadError("Loading Go WebAssembly timed out.")), 15000);
        }),
      ]);
      if (generation !== this.generation) throw cancelled();
      return this.apply(view).snapshot;
    } catch (error) {
      if (error.name === "AbortError") throw error;
      this.stopWorker();
      if (error.name === "WasmLoadError") {
        throw new Error(`${error.message} Build the browser interpreter with make wasm, serve the web directory over HTTP, then try Go again.`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  send(command) {
    requireValue(this.worker !== null, "The Go interpreter is closed. Reset to start it again.");
    return new Promise((resolve, reject) => {
      const sequence = ++this.sequence;
      this.requests.set(sequence, { resolve, reject });
      this.worker.postMessage({ sequence, command });
    });
  }

  async setStepLimit(limit) {
    const view = await this.send({ op: "limit", id: this.id, limit });
    this.stepLimit = limit;
    return this.apply(view).snapshot;
  }

  async back() {
    return this.apply(await this.send({ op: "back", id: this.id })).snapshot;
  }

  async editTape(source) {
    return this.apply(await this.send({ op: "edit", id: this.id, source })).snapshot;
  }

  async step() {
    requireValue(!this.stepping && this.pending === null, "A rewrite is already pending.");
    const generation = this.generation;
    this.stepping = true;
    try {
      const view = this.apply(await this.send({ op: "step", id: this.id }));
      if (!view.request) return this.snapshot();
      const controller = new AbortController();
      this.pending = controller;
      let answer;
      try {
        requireValue(this.callHost !== null, `Unresolved function "${view.request.name}" needs a browser host.`);
        const result = await this.callHost(view.request.name, view.request.args.map(readValue), controller.signal);
        answer = { value: valueText(result) };
      } catch (error) {
        answer = { error: error.message };
      }
      if (generation !== this.generation) return this.snapshot();
      this.pending = null;
      return this.apply(await this.send({ op: "resolve", id: this.id, ...answer })).snapshot;
    } finally {
      if (generation === this.generation) this.stepping = false;
    }
  }
}

/**
 * Shared contracts for the interpreter, browser bridge, and debugger.
 * @typedef {{name: string, args: string[], start: number, end: number}} Call
 * @typedef {{tape: string, output: string, steps: number, status: string,
 *   message: string, external: boolean}} Snapshot
 * @typedef {Call & {text: string}} Definition
 * @typedef {Call & {environment: Map<string, Definition>, nested: boolean, argument: boolean,
 *   replacement?: string, values?: HostValue[], external?: boolean}} Reduction
 * @typedef {{id: string, title: string, description: string, source: string}} Example
 * @typedef {{kind: "literal", value: string | number | boolean | null | undefined} |
 *   {kind: "reference", id: number}} HostValue
 * @typedef {(name: string, args: HostValue[], signal: AbortSignal) => Promise<HostValue>} CallHost
 * @typedef {{id: number, snapshot: Snapshot, cause: string, effect: boolean,
 *   console: readonly string[], branch: number}} TraceEntry
 */
export const CURSOR = "▮";

export const IDE_DEFAULTS = Object.freeze({
  maxEntries: 2000, maxBytes: 16000000, watchSteps: 300, maxWatchLength: 2000,
  maxWatches: 12, delay: 0, maxFileBytes: 800000, draftKey: "zipper-ide-draft-v1",
});

// These defaults also appear in the playground controls where users can change them.
export const DEFAULTS = Object.freeze({
  stepLimit: 500,
  delay: 80,
  maxStepLimit: 10000,
  maxTapeLength: 200000,
  maxNesting: 100,
  maxOutputLength: 100000,
  maxHistoryLength: 100,
  maxHistoryBytes: 2000000,
  maxHostReferences: 10000,
  browserTimeout: 10000,
  previewPort: 8796,
});

export function requireValue(condition, message) {
  if (condition) {
    return;
  } else {
    throw new Error(message);
  }
}

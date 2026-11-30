import { CURSOR, requireValue } from "./types.js?v=20261031-1";
import { argEnd, blockContent, callFromHead, cursorPosition, definitionsIn, environmentOf, groupEnd, headAt, nextHead, rejectKeyed, skipSpace, validName } from "./syntax.js?v=20261031-1";
import { lastValue, readValue, valueText } from "./values.js?v=20261031-1";

const forms = new Set(["seq", "define", "def", "value", "scope", "if", "let"]);
const maxScans = 256;

/** @typedef {import("./types.js").Reduction} Reduction */
/** @typedef {{cursor: number, defs: import("./types.js").Definition[]}} Position */

/**
 * The position derived from a tape: the cursor offset and the top-level def records
 * left of it, in tape order. The machine keeps it up to date instead of rescanning.
 * @returns {Position}
 */
export function locate(tape) {
  const cursor = cursorPosition(tape);
  return { cursor, defs: cursor < 0 ? [] : definitionsIn(tape, 0, cursor) };
}

/**
 * A scan cache is keyed by the offset where a value or scope body starts. An entry holds
 * where the scan of that body reached (the call found), the bracket depth there and the
 * def records before it. The machine drops entries whose text a rewrite may have changed.
 */

/** Check the shape of a value or scope form and return its call and body text. */
function formBody(source, head) {
  const call = callFromHead(source, head);
  requireValue(call.args.length === 1, "Internal value form needs one q{...} tape.");
  return { call, body: blockContent(call.args[0], "q") };
}

/**
 * Descend into a value or scope body without finding its end, unless the body has
 * no call left and is replaced by its last value.
 */
function selectBody(source, head, environment, nested, argument, cache) {
  const quote = skipSpace(source, head.open + 1);
  if (source.startsWith("q{", quote)) {
    const bodyStart = quote + 2;
    let scan = cache?.get(bodyStart);
    if (scan === undefined) {
      formBody(source, head);
      scan = { end: bodyStart, depth: 0, defs: [] };
    }
    const inner = nextHead(source, scan.end, source.length, scan.depth, false, true);
    if (inner !== null) {
      const found = definitionsIn(source, scan.end, inner.start);
      const defs = found.length === 0 ? scan.defs : scan.defs.concat(found);
      if (cache) {
        if (cache.size >= maxScans) {
          cache.clear();
        }
        cache.set(bodyStart, { end: inner.start, depth: inner.depth, defs });
      }
      const local = head.name === "scope" ? environmentOf(defs) : new Map([...environment, ...environmentOf(defs)]);
      const selected = selectReduction(source, inner, local, true, false, cache);
      if (inner.depth === 0) {
        tailCall(source, head, selected, nested, argument);
      }
      return selected;
    }
  }
  const { call, body } = formBody(source, head);
  return { ...call, environment, nested, argument, replacement: valueText(lastValue(body)) };
}

/**
 * A user call that ends a value or scope tape replaces the whole form when expanded.
 * The expansion carries every binding it uses, so nothing else is needed.
 */
function tailCall(source, head, selected, nested, argument) {
  if (selected.replacement !== undefined || selected.external || forms.has(selected.name) || !selected.environment.has(selected.name)) {
    return;
  }
  const close = skipSpace(source, selected.end);
  if (close >= source.length || source[close] !== "}") {
    return;
  }
  const end = skipSpace(source, close + 1);
  if (end >= source.length || source[end] !== ")") {
    return;
  }
  Object.assign(selected, { start: head.start, end: end + 1, nested, argument });
}

/**
 * Parse only the first argument. The rewrite replaces the head "seq(first," with
 * "first\nseq(", which gives the same tape as rewriting the whole call.
 */
function selectSeq(source, head, environment, nested) {
  const from = head.open + 1;
  const end = argEnd(source, from);
  const first = source.slice(from, end);
  rejectKeyed("seq", [first]);
  const call = { name: "seq", args: [], start: head.start, end: end + 1 };
  let text = "";
  if (source[end] === ")") {
    if (first.trim() !== "") {
      call.args = [first];
      text = first;
    }
  } else {
    requireValue(first.trim() !== "", "Empty argument before comma; supply an expression.");
    const rest = skipSpace(source, end + 1);
    requireValue(!(rest < source.length && source[rest] === ")"), "Trailing comma; supply an argument after the comma.");
    call.args = [first];
    text = first + "\nseq(";
  }
  return { ...call, environment, nested, argument: false, replacement: text, partial: true };
}

/** The call that is exactly the argument text in [start, end), if any. */
function childAt(source, start, end, incomplete) {
  const head = headAt(source, start);
  if (head === null) {
    return null;
  }
  requireValue(groupEnd(source, head.open) === end, incomplete);
  return head;
}

/** Select one rewrite, descending into eager arguments from left to right. */
function selectReduction(source, head, environment, nested, argument, cache) {
  if (head.name === "value" || head.name === "scope") {
    return selectBody(source, head, environment, nested, argument, cache);
  } else if (head.name === "seq" && !argument) {
    return selectSeq(source, head, environment, nested);
  }
  const call = callFromHead(source, head);
  if (!environment.has(call.name)) {
    rejectKeyed(call.name, call.args);
  }
  const selected = { ...call, environment, nested, argument };
  if (argument && (forms.has(call.name) || environment.has(call.name))) {
    return { ...selected, replacement: "value(q{" + source.slice(call.start, call.end) + "})" };
  } else if (call.name === "if" || call.name === "let") {
    const conditional = call.name === "if";
    requireValue(call.args.length === (conditional ? 3 : 2), conditional ? "if needs a boolean condition and two q{branches}." : "let needs a name and a value expression.");
    if (conditional) { blockContent(call.args[1], "q"); blockContent(call.args[2], "q"); }
    else requireValue(validName(call.args[0].trim()) && !forms.has(call.args[0].trim()) && call.args[0].trim() !== "emit", "let needs a non-reserved identifier.");
    const index = conditional ? 0 : 1;
    const expression = call.args[index];
    const start = head.open + 1 + (conditional ? 0 : call.args[0].length + 1);
    const child = childAt(source, start + expression.length - expression.trimStart().length,
      start + expression.trimEnd().length, "Expected a complete value expression.");
    if (child !== null) {
      return selectReduction(source, child, environment, true, true, cache);
    }
    const value = readValue(expression.trim());
    if (conditional) {
      requireValue(value.kind === "literal" && typeof value.value === "boolean", "if condition must be a boolean.");
      return { ...selected, replacement: blockContent(call.args[value.value ? 1 : 2], "q") };
    }
    return { ...selected, replacement: `def(${call.args[0].trim()},q{${valueText(value)}},env{})` };
  } else if (forms.has(call.name) || environment.has(call.name)) {
    return selected;
  } else {
    requireValue(call.name !== "emit" || call.args.length === 1, "emit needs exactly one value.");
    const args = [];
    let start = head.open + 1;
    for (const expression of call.args) {
      const child = childAt(source, start + expression.length - expression.trimStart().length, start + expression.trimEnd().length,
        "Expected one argument expression; method calls on returned objects use call(object, method, ...).");
      if (child !== null) {
        return selectReduction(source, child, environment, true, true, cache);
      } else {
        args.push(readValue(expression.trim()));
        start += expression.length + 1;
      }
    }
    return { ...selected, values: args, external: call.name !== "emit" };
  }
}

/**
 * The first call after the cursor, from the kept position. Only the part of the tape up
 * to that call is read; a seq contributes its first argument alone.
 */
export function chooseReduction(tape, at, cache = null) {
  const from = at.cursor + CURSOR.length;
  const head = nextHead(tape, from, tape.length, 0, false, false);
  if (head === null) {
    return null;
  }
  const found = definitionsIn(tape, from, head.start);
  return selectReduction(tape, head, environmentOf(found.length === 0 ? at.defs : at.defs.concat(found)), false, false, cache);
}

/** The reduction as callers see it: a seq spans its whole call with every argument. */
export function completeReduction(tape, call) {
  if (call === null || !call.partial) {
    return call;
  }
  const { name, args, start, end } = callFromHead(tape, { name: "seq", start: call.start, open: tape.indexOf("(", call.start) });
  return { name, args, start, end, environment: call.environment, nested: call.nested, argument: call.argument };
}

export function nextReduction(tape) {
  return completeReduction(tape, chooseReduction(tape, locate(tape)));
}

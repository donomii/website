import { CURSOR, DEFAULTS, requireValue } from "./types.js?v=20261031-1";

/** @typedef {import("./types.js").Call} Call */
const identifier = /^[\p{L}_][\p{L}\p{N}_-]*(?:\.[\p{L}_][\p{L}\p{N}_-]*)*/u;
const identifierWhole = /^[\p{L}_][\p{L}\p{N}_-]*$/u;

export function validName(name) {
  return identifierWhole.test(name);
}

export function stringEnd(text, start) {
  let position = start + 1;
  while (position < text.length) {
    if (text[position] === "\\") {
      position += 2;
    } else if (text[position] === '"') {
      return position + 1;
    } else {
      position += 1;
    }
  }
  throw new Error(`Unclosed string at character ${start + 1}; expected a closing double quote.`);
}

export function groupEnd(text, start) {
  const stack = [];
  let position = start;
  while (position < text.length) {
    const character = text[position];
    if (character === '"') {
      position = stringEnd(text, position);
    } else if (character === "(" || character === "{") {
      stack.push(character === "(" ? ")" : "}");
      requireValue(stack.length <= DEFAULTS.maxNesting, `Code nesting exceeds ${DEFAULTS.maxNesting} levels.`);
      position += 1;
    } else if (character === ")" || character === "}") {
      requireValue(stack.pop() === character, `Unexpected ${character} at character ${position + 1}; check balanced brackets.`);
      if (stack.length === 0) {
        return position + 1;
      } else {
        position += 1;
      }
    } else {
      position += 1;
    }
  }
  throw new Error(`Unclosed block at character ${start + 1}; expected ${stack.at(-1)}.`);
}

export function parseString(source) {
  const text = source.trim();
  requireValue(text.startsWith('"') && stringEnd(text, 0) === text.length,
    `Expected one double-quoted string, received ${text.slice(0, 70)}.`);
  return text.slice(1, -1).replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (_, character) => {
    switch (character) {
      case "n": return "\n";
      case "t": return "\t";
      case "r": return "\r";
      case "b": return "\b";
      case "f": return "\f";
      default: return /^u[0-9a-fA-F]{4}$/.test(character) ? String.fromCharCode(parseInt(character.slice(1), 16)) : character;
    }
  });
}

export function blockContent(source, kind) {
  const text = source.trim();
  requireValue(text.startsWith(kind + "{"), `Expected ${kind}{...}, received ${text.slice(0, 70)}.`);
  requireValue(groupEnd(text, kind.length) === text.length, `Unexpected text after ${kind}{...} block.`);
  return text.slice(kind.length + 1, -1);
}

export function splitArgs(text) {
  const args = [];
  let start = 0;
  let position = 0;
  while (position < text.length) {
    const character = text[position];
    if (character === '"') {
      position = stringEnd(text, position);
    } else if (character === "(" || character === "{") {
      position = groupEnd(text, position);
    } else if (character === ",") {
      requireValue(text.slice(start, position).trim() !== "", "Empty argument before comma; supply an expression.");
      args.push(text.slice(start, position));
      start = ++position;
    } else {
      requireValue(character !== ")" && character !== "}", `Unexpected ${character} in argument list.`);
      position += 1;
    }
  }
  const last = text.slice(start);
  requireValue(args.length === 0 || last.trim() !== "", "Trailing comma; supply an argument after the comma.");
  return last.trim() === "" ? args : [...args, last];
}

/** @returns {Call | null} */
export function callAt(text, start) {
  const match = text.slice(start).match(identifier);
  if (match === null) {
    return null;
  } else {
    const name = match[0];
    let open = start + name.length;
    while (/\s/u.test(text[open] ?? "") && open < text.length) {
      open += 1;
    }
    if (text[open] !== "(") {
      return null;
    } else {
      const end = groupEnd(text, open);
      return { name, args: splitArgs(text.slice(open + 1, end - 1)), start, end };
    }
  }
}

/** Strings and quoted/environment blocks are data, never hidden executable calls. */
export function nextCall(text, from = 0, includeDefinitions = false) {
  let position = from;
  while (position < text.length) {
    if (text[position] === '"') {
      position = stringEnd(text, position);
    } else if (text.startsWith("q{", position) || text.startsWith("env{", position)) {
      position = groupEnd(text, text.indexOf("{", position));
    } else {
      const match = text.slice(position).match(identifier);
      const call = match === null ? null : callAt(text, position);
      if (call !== null && (includeDefinitions || call.name !== "def")) {
        return call;
      } else {
        position = call?.end ?? position + (match?.[0].length ?? 1);
      }
    }
  }
  return null;
}

/** Only completed top-level records count; quoted and captured definitions stay inert. */
export function definitionsBefore(tape, before) {
  const found = [];
  let position = 0;
  let call = nextCall(tape, position, true);
  while (call !== null && call.end <= before) {
    if (call.name === "def") {
      found.push({ ...call, text: tape.slice(call.start, call.end) });
    } else {
      position = call.end;
    }
    position = call.end;
    call = nextCall(tape, position, true);
  }
  const nearest = new Map();
  for (const definition of found.reverse()) {
    const name = definition.args[0]?.trim();
    requireValue(name !== undefined && validName(name), "Invalid def record; expected a function name.");
    if (nearest.has(name)) {
      continue;
    } else {
      nearest.set(name, definition);
    }
  }
  return nearest;
}

const identifierAt = /[\p{L}_][\p{L}\p{N}_-]*(?:\.[\p{L}_][\p{L}\p{N}_-]*)*/uy;

/** The characters of the \s class, by UTF-16 code unit. */
export function isSpace(code) {
  if (code < 128) {
    return code === 32 || (code >= 9 && code <= 13);
  } else {
    return code === 0xa0 || code === 0x1680 || (code >= 0x2000 && code <= 0x200a) || code === 0x2028 ||
      code === 0x2029 || code === 0x202f || code === 0x205f || code === 0x3000 || code === 0xfeff;
  }
}

export function skipSpace(text, at) {
  while (at < text.length && isSpace(text.charCodeAt(at))) {
    at += 1;
  }
  return at;
}

/** End of the identifier starting at `at`, or `at` when none starts there. */
export function identifierEnd(text, at) {
  if (at >= text.length) {
    return at;
  }
  const code = text.charCodeAt(at);
  if (code < 128) {
    if (!(code === 95 || (code >= 97 && code <= 122) || (code >= 65 && code <= 90))) {
      return at;
    }
  } else if (code >= 0xdc00 && code <= 0xdfff && at > 0) {
    const before = text.charCodeAt(at - 1);
    if (before >= 0xd800 && before <= 0xdbff) {
      return at;
    }
  }
  identifierAt.lastIndex = at;
  return identifierAt.test(text) ? identifierAt.lastIndex : at;
}

const plainIdentifierAt = /[\p{L}_][\p{L}\p{N}_-]*/uy;

/** A keyed argument, "name: expression": its name and where its expression starts, or null. */
export function keyed(arg) {
  const start = skipSpace(arg, 0);
  plainIdentifierAt.lastIndex = start;
  if (!plainIdentifierAt.test(arg)) {
    return null;
  }
  const end = plainIdentifierAt.lastIndex;
  const colon = skipSpace(arg, end);
  return arg[colon] === ":" ? { name: arg.slice(start, end), expression: colon + 1 } : null;
}

/** Rejects keyed arguments given to a function that is not a definition. */
export function rejectKeyed(name, args) {
  for (const arg of args) {
    const key = keyed(arg);
    requireValue(key === null, `Keyed argument ${key?.name}: ${name} takes positional arguments only; definitions and host functions with named parameters take keyed ones.`);
  }
}

/** The argument text for each parameter: positional arguments in order, then keyed arguments by parameter name. */
export function bindArguments(name, params, args) {
  const bound = params.map(() => "");
  const given = params.map(() => false);
  let anyKeyed = false;
  args.forEach((arg, index) => {
    const key = keyed(arg);
    if (key === null) {
      requireValue(!anyKeyed, `Positional arguments must come before keyed arguments in ${name}(...).`);
      requireValue(index < params.length, `${name} expects ${params.length} argument(s), received ${args.length}.`);
      bound[index] = arg;
      given[index] = true;
      return;
    }
    anyKeyed = true;
    const at = params.indexOf(key.name);
    requireValue(at >= 0, `${name} has no parameter named ${key.name}.`);
    requireValue(!given[at], `${name} receives ${key.name} more than once.`);
    const expression = arg.slice(key.expression);
    requireValue(expression.trim() !== "", `Keyed argument ${key.name}: needs an expression.`);
    bound[at] = expression;
    given[at] = true;
  });
  const missing = given.indexOf(false);
  requireValue(missing < 0 || anyKeyed, `${name} expects ${params.length} argument(s), received ${args.length}.`);
  requireValue(missing < 0, `${name} needs a value for ${params[missing]}.`);
  return bound;
}

/** A call name and its opening parenthesis; the arguments are not parsed. */
export function headAt(text, start) {
  const nameEnd = identifierEnd(text, start);
  if (nameEnd === start) {
    return null;
  }
  const open = skipSpace(text, nameEnd);
  return open < text.length && text.charCodeAt(open) === 40 ? { name: text.slice(start, nameEnd), start, open } : null;
}

/** The call whose head is given, with all of its arguments. */
export function callFromHead(text, head) {
  const end = groupEnd(text, head.open);
  return { name: head.name, args: splitArgs(text.slice(head.open + 1, end - 1)), start: head.start, end };
}

/** Index of the comma or parenthesis that ends the argument starting at `at`. */
export function argEnd(text, at) {
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (code === 34) {
      at = stringEnd(text, at);
    } else if (code === 40 || code === 123) {
      at = groupEnd(text, at);
    } else if (code === 44 || code === 41) {
      return at;
    } else {
      requireValue(code !== 125, "Unexpected } in argument list.");
      at += 1;
    }
  }
  throw new Error("Unclosed argument list; expected ).");
}

/**
 * The first call head starting in [from, until). Strings, quoted blocks and, unless
 * includeDefinitions, def records are skipped. When bounded, the scan stops at the first
 * unmatched closing bracket. `depth` counts unquoted brackets opened before `from`;
 * the depth at the head is returned in its `depth` field.
 */
export function nextHead(text, from, until, depth, includeDefinitions, bounded) {
  let at = from;
  while (at < until) {
    const code = text.charCodeAt(at);
    if (code === 34) {
      at = stringEnd(text, at);
    } else if (code === 40 || code === 123) {
      depth += 1;
      at += 1;
    } else if (code === 41 || code === 125) {
      if (bounded && depth === 0) {
        return null;
      }
      depth -= 1;
      at += 1;
    } else if ((code === 113 && text.charCodeAt(at + 1) === 123) || (code === 101 && text.startsWith("env{", at))) {
      at = groupEnd(text, text.indexOf("{", at));
    } else {
      const end = identifierEnd(text, at);
      const head = end === at ? null : headAt(text, at);
      if (head === null) {
        at = end === at ? at + 1 : end;
      } else if (includeDefinitions || head.name !== "def") {
        head.depth = depth;
        return head;
      } else {
        at = groupEnd(text, head.open);
      }
    }
  }
  return null;
}

/** A def record, parsed only when a call needs its arguments. */
export class Definition {
  constructor(key, text) {
    this.key = key;
    this.text = text;
    this.call = null;
  }

  get name() { return "def"; }
  get args() { return this.parsed().args; }
  get start() { return 0; }
  get end() { return this.text.length; }

  parsed() {
    this.call ??= callAt(this.text, 0);
    return this.call;
  }
}

/** The def records starting in [from, before), in tape order. */
export function definitionsIn(text, from, before) {
  const found = [];
  let at = from;
  for (let head = nextHead(text, at, before, 0, true, false); head !== null; head = nextHead(text, at, before, 0, true, false)) {
    at = groupEnd(text, head.open);
    if (head.name === "def") {
      const name = text.slice(head.open + 1, argEnd(text, head.open + 1)).trim();
      requireValue(validName(name), "Invalid def record; expected a function name.");
      found.push(new Definition(name, text.slice(head.start, at)));
    }
  }
  return found;
}

/** The nearest record for each name, nearest first. */
export function environmentOf(found) {
  const nearest = new Map();
  for (let index = found.length - 1; index >= 0; index -= 1) {
    if (!nearest.has(found[index].key)) {
      nearest.set(found[index].key, found[index]);
    }
  }
  return nearest;
}

export function environmentDefinitions(source) {
  const inner = blockContent(source, "env");
  const definitions = [];
  let position = 0;
  while (position < inner.length) {
    if (/\s/u.test(inner[position])) {
      position += 1;
    } else {
      const call = callAt(inner, position);
      requireValue(call !== null && call.name === "def", "An env{...} block may contain only def(...) records.");
      definitions.push(inner.slice(call.start, call.end));
      position = call.end;
    }
  }
  return definitions;
}

export function cursorPosition(tape) {
  let found = -1;
  let position = 0;
  while (position < tape.length) {
    if (tape[position] === '"') {
      position = stringEnd(tape, position);
    } else if (tape.startsWith("q{", position) || tape.startsWith("env{", position)) {
      position = groupEnd(tape, tape.indexOf("{", position));
    } else if (tape[position] === CURSOR) {
      requireValue(found === -1, "A program may contain at most one ▮ cursor.");
      found = position++;
    } else {
      position += 1;
    }
  }
  return found;
}

function validateRecord(call) {
  requireValue(call.args.length >= 3, "A def record needs a name, quoted body, and captured environment.");
  const names = call.args.slice(0, -2).map(name => name.trim());
  requireValue(names.every(validName) && new Set(names).size === names.length,
    "A def record needs distinct, valid function and parameter names.");
  blockContent(call.args.at(-2), "q");
  environmentDefinitions(call.args.at(-1));
}

function validateCalls(text) {
  let position = 0;
  while (position < text.length) {
    if (text[position] === '"') {
      position = stringEnd(text, position);
    } else {
      const match = text.slice(position).match(identifier);
      if (match === null) {
        position += 1;
      } else {
        // Parse every call's argument separators, including delayed bodies.
        const call = callAt(text, position);
        if (call?.name === "def") {
          validateRecord(call);
        } else if (match[0] === "env" && text[position + 3] === "{") {
          environmentDefinitions(text.slice(position, groupEnd(text, position + 3)));
        } else {
          position += match[0].length;
          continue;
        }
        position += match[0].length;
      }
    }
  }
}

export function validateTape(source, requireCursor = false) {
  requireValue(typeof source === "string", "A program must be a string.");
  requireValue(source.length <= DEFAULTS.maxTapeLength, `Tape exceeds ${DEFAULTS.maxTapeLength} characters.`);
  const markers = cursorPosition(source) < 0 ? 0 : 1;
  requireValue(markers <= 1 && (!requireCursor || markers === 1),
    requireCursor ? "The edited tape must contain exactly one ▮ cursor." : "A program may contain at most one ▮ cursor.");
  const tape = markers === 0 ? CURSOR + source : source;
  requireValue(tape.length <= DEFAULTS.maxTapeLength, `Tape exceeds ${DEFAULTS.maxTapeLength} characters, including its cursor.`);
  const activeCursor = cursorPosition(tape);
  let position = 0;
  while (position < tape.length) {
    const character = tape[position];
    if (character === '"') {
      position = stringEnd(tape, position);
    } else if (character === "(" || character === "{") {
      const end = groupEnd(tape, position);
      const cursor = activeCursor;
      requireValue(cursor <= position || cursor >= end, "The ▮ cursor must be between top-level tape expressions.");
      position = end;
    } else {
      requireValue(character !== ")" && character !== "}", `Unexpected ${character} at character ${position + 1}.`);
      position += 1;
    }
  }
  validateCalls(tape);
  return tape;
}

/** Names referenced by code, including delayed bodies, excluding strings. */
export function referencedNames(source) {
  const names = new Set();
  let position = 0;
  while (position < source.length) {
    if (source[position] === '"') { position = stringEnd(source, position); continue; }
    const match = source.slice(position).match(identifier);
    if (match) {
      let next = position + match[0].length;
      while (/\s/u.test(source[next] ?? "") && next < source.length) next++;
      if (source[next] === "(") names.add(match[0]);
      position += match[0].length;
    } else position++;
  }
  return names;
}

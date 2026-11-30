import { requireValue } from "./types.js?v=20261130-1";

// Deterministic host functions matching the numeric subset of the Go standard library.
const numbers = new Map([
  ["math.add", (a, b) => a + b], ["math.sub", (a, b) => a - b],
  ["math.mul", (a, b) => a * b], ["math.div", (a, b) => a / b],
  ["math.mod", (a, b) => a % b], ["math.lt", (a, b) => a < b],
  ["math.le", (a, b) => a <= b], ["math.gt", (a, b) => a > b],
  ["math.ge", (a, b) => a >= b], ["math.floor", Math.floor],
  ["math.text", String],
]);

export function isPure(name) {
  return numbers.has(name) || name === "eq";
}

export function pureCall(name, args) {
  requireValue(isPure(name), name + " is unavailable in watches; only deterministic library functions can run.");
  const arity = name === "math.floor" || name === "math.text" ? 1 : 2;
  requireValue(args.length === arity, name + " expects " + arity + " arguments.");
  requireValue(args.every(arg => arg.kind === "literal"), name + " requires scalar values, not browser references.");
  const values = args.map(arg => arg.value);
  if (name === "eq") {
    return { kind: "literal", value: values[0] === values[1] };
  } else {
    requireValue(values.every(value => typeof value === "number"), name + " expects numeric arguments.");
    return { kind: "literal", value: numbers.get(name)(...values) };
  }
}

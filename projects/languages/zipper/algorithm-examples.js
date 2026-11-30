import { examples } from "./examples.js?v=20261031-1";

/** @type {import("./types.js").Example[]} */
export const algorithmExamples = [
  {
    id: "gcd", title: "Euclid · greatest common divisor",
    description: "Break on gcd or math.mod; inspect a() and b() as Euclid's algorithm reduces them.",
    source: "define(gcd, a, b, q{\n  if(eq(b(), 0),\n    q{ a() },\n    q{\n      let(remainder, math.mod(a(), b()))\n      gcd(b(), remainder())\n    })\n})\n\nemit(gcd(48, 18))",
  },
  {
    id: "factorial", title: "Factorial · recursive evaluation",
    description: "Watch n() and the deferred multiplications, then move backward through every rewrite.",
    source: "define(factorial, n, q{\n  if(math.le(n(), 1),\n    q{ 1 },\n    q{\n      let(smaller, math.sub(n(), 1))\n      math.mul(n(), factorial(smaller()))\n    })\n})\n\nemit(factorial(5))",
  },
  {
    id: "sum", title: "Sum · accumulator",
    description: "Watch n() and total(). Edit a historical tape to try a different intermediate value.",
    source: "define(sum, n, total, q{\n  if(eq(n(), 0),\n    q{ total() },\n    q{\n      let(next, math.sub(n(), 1))\n      let(acc, math.add(total(), n()))\n      sum(next(), acc())\n    })\n})\n\nemit(sum(10, 0))",
  },
  ...examples,
];

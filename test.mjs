import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rank } from "./lib/shortlist.mjs";
const cat = JSON.parse(readFileSync("public/garments/catalog.json"));
const a = rank(cat, { occasion: "work", palette: "neutral", formality: 5 }, 3);
assert.equal(a.length, 3); assert.equal(a[0].id, "blazer-black");
assert.ok(a.every((x) => x.why.length));
const b = rank(cat, { occasion: "sport" }, 5); assert.equal(new Set(b.map((x) => x.id)).size, 5);
assert.deepEqual(rank(cat, { occasion: "casual" }, 3), rank(cat, { occasion: "casual" }, 3));
console.log("shortlist tests ok");
import { makeLimiter } from "./lib/limits.mjs";
let t = Date.parse("2027-01-01T10:00:00Z");
const L = makeLimiter({ perVisitor: 2, perDay: 3, now: () => t });
assert.ok(L.check("a").ok); L.use("a"); L.use("a");
assert.equal(L.check("a").ok, false);
assert.ok(L.check("b").ok); L.use("b");
assert.equal(L.check("c").ok, false); // daily budget 3 used
t += 24 * 3600e3; assert.ok(L.check("a").ok); // new UTC day resets
console.log("limiter tests ok");
import { makeBudget } from "./lib/budget.mjs";
{
  let c = 9, t = 0; const B = makeBudget({ fetchCredits: async () => c, minLeft: 6, ttlMs: 1000, now: () => t });
  assert.equal((await B.check()).ok, true);
  c = 6; t += 500; assert.equal((await B.check()).ok, true); // cached read
  t += 1000; assert.equal((await B.check()).ok, false); // balance at the reserve: placeholder only
  const E = makeBudget({ fetchCredits: async () => { throw new Error("x"); }, now: () => t });
  assert.equal((await E.check()).ok, false); // fail closed
}
console.log("budget tests ok");

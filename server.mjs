// Shortlist: a budget-aware virtual try-on planner. Zero dependencies, Node 18+.
// The Clothsy API key stays in this process (CLOTHSY_API_KEY). The browser never sees it.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { rank } from "./lib/shortlist.mjs";
import { makeLimiter } from "./lib/limits.mjs";
import { makeBudget } from "./lib/budget.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC = join(ROOT, "public");
const API = process.env.CLOTHSY_API_BASE || "https://api.clothsyai.fabricvton.com/api/v1";
const KEY = process.env.CLOTHSY_API_KEY || "";
const MOCK = process.env.MOCK === "1" || !KEY;
const PORT = Number(process.env.PORT || 8787);
const limiter = makeLimiter({ perVisitor: Number(process.env.TRYON_LIMIT_PER_VISITOR || 2), perDay: Number(process.env.TRYON_LIMIT_PER_DAY || 6) });
const budget = makeBudget({
  minLeft: Number(process.env.TRYON_MIN_CREDITS_LEFT || 6),
  fetchCredits: async () => { const r = await fetch(`${API}/account`, { headers: { authorization: `Bearer ${KEY}` } }); if (!r.ok) throw new Error("account"); return Number((await r.json()).credits); },
});
const visitorOf = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").split(",")[0].trim();
const catalog = JSON.parse(await readFile(join(PUBLIC, "garments", "catalog.json"), "utf8"));
const byId = Object.fromEntries(catalog.map((g) => [g.id, g]));

// In memory only. Nothing is written to disk and nothing survives a restart.
const sessions = new Map(); // sid -> { photo:Buffer, mime, hash, personId, personExp, results:Map, spent:number, cached:number }
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".jpg": "image/jpeg" };

const json = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const body = (req, limit) => new Promise((ok, bad) => {
  const parts = []; let n = 0;
  req.on("data", (c) => { n += c.length; if (n > limit) { bad(Object.assign(new Error("too large"), { status: 413 })); req.destroy(); } else parts.push(c); });
  req.on("end", () => ok(Buffer.concat(parts)));
  req.on("error", bad);
});

// Maps Clothsy error codes to messages a shopper can act on.
const FRIENDLY = {
  INSUFFICIENT_CREDITS: "The try-on credits are used up. Nothing was charged for this item.",
  PERSON_PHOTO_REJECTED: "The photo must clearly show exactly one adult, full length, facing the camera.",
  GARMENT_REJECTED: "This item can't be tried on virtually. Pick another one.",
  IMAGE_REJECTED: "One of the images can't be used for a try-on.",
  IMAGE_TOO_LARGE: "The photo is larger than 4 MB. Use a smaller one.",
  UNSUPPORTED_IMAGE: "Only JPEG or PNG images work.",
  RATE_LIMITED: "Too many try-ons in a minute. Waiting a moment and retrying.",
  UNAVAILABLE: "Try-on is briefly unavailable. Retrying.",
  INVALID_API_KEY: "The server key is missing or revoked. Ask the host to check it.",
  CONSENT_REQUIRED: "Consent is required before a try-on.",
};
class ApiError extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }

async function clothsy(path, init, tries = 3) {
  for (let i = 0; i < tries; i++) {
    let r;
    try { r = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${KEY}`, ...init.headers } }); }
    catch { if (i === tries - 1) throw new ApiError(502, "NETWORK", "Could not reach the try-on service."); await sleep(1000 * (i + 1)); continue; }
    if (r.ok) return r.json();
    let err = {}; try { err = await r.json(); } catch {}
    const code = err.code || "ERROR";
    if ([429, 500, 502, 503].includes(r.status) && i < tries - 1) { await sleep(Number(r.headers.get("retry-after") || 2) * 1000); continue; }
    throw new ApiError(r.status, code, FRIENDLY[code] || err.error || "The try-on service returned an error.");
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensurePerson(s) {
  if (s.personId && Date.now() < s.personExp - 60_000) return s.personId;
  const form = new FormData();
  form.append("file", new Blob([s.photo], { type: s.mime }), s.mime === "image/png" ? "person.png" : "person.jpg");
  const out = await clothsy("/images", { method: "POST", body: form });
  s.personId = out.id; s.personExp = Date.parse(out.expiresAt) || Date.now() + 23 * 3600e3;
  return s.personId;
}

const garmentIds = new Map(); // garment id -> { id, exp } (uploads are free and valid for 24 h)
async function ensureGarment(g) {
  const hit = garmentIds.get(g.id);
  if (hit && Date.now() < hit.exp - 60_000) return hit.id;
  const png = await readFile(join(PUBLIC, "garments", g.id + (g.file || ".png")));
  const form = new FormData();
  form.append("file", new Blob([png], { type: g.file === ".jpg" ? "image/jpeg" : "image/png" }), g.id + (g.file || ".png"));
  const out = await clothsy("/images", { method: "POST", body: form });
  garmentIds.set(g.id, { id: out.id, exp: Date.parse(out.expiresAt) || Date.now() + 23 * 3600e3 });
  return out.id;
}

async function realTryOn(s, g) {
  const personImageId = await ensurePerson(s);
  const garmentImageId = await ensureGarment(g);
  const idem = createHash("sha256").update(s.hash + g.id).digest("hex").slice(0, 48); // same person+garment never pays twice
  const start = await clothsy("/tryons", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": idem },
    body: JSON.stringify({ personImageId, garmentImageId, title: g.title, consent: true }),
  });
  for (let i = 0; i < 40; i++) {
    const t = await clothsy(`/tryons/${start.id}`, { method: "GET", headers: {} });
    if (t.status === "success") return { url: t.resultUrl };
    if (t.status === "failed") throw new ApiError(422, "FAILED", "The try-on failed. The credit was returned.");
    await sleep(2500);
  }
  throw new ApiError(504, "TIMEOUT", "The try-on took too long. Try again.");
}

// Honest stub: clearly labelled, never presented as an AI result.
function mockTryOn(g) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600"><rect width="400" height="600" fill="#ece9e2"/><rect x="150" y="60" width="100" height="120" rx="50" fill="#c9c3b8"/><rect x="110" y="180" width="180" height="300" rx="30" fill="${g.colour}"/><text x="200" y="545" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#555">STUB · not an AI result</text></svg>`;
  return { url: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"), stub: true };
}

// Real Clothsy results saved on 31 Dec 2026 for the built-in model. Shown when live mode is off or used up.
const MODEL_HASH = createHash("sha256").update(await readFile(join(PUBLIC, "model", "model.jpg")).catch(() => Buffer.alloc(0))).digest("hex");
const EXAMPLES = { "blazer-black": "blazer", "dress-green": "dress", "sweater-navy": "sweater" };
function fallbackTryOn(s, g) {
  if (s.hash === MODEL_HASH && EXAMPLES[g.id]) return { url: `/examples/${EXAMPLES[g.id]}.jpg`, saved: true };
  return mockTryOn(g);
}

const state = (s) => ({ spent: s.spent, cached: s.cached, personSet: !!s.photo });

const routes = {
  "GET /api/catalog": async () => [200, catalog],
  "GET /api/health": async () => [200, { mock: MOCK, live: MOCK ? false : (await budget.check()).ok }],
  "POST /api/session": async (req) => {
    const b = JSON.parse((await body(req, 12e6)).toString() || "{}");
    if (!b.adult || !b.consent) return [400, { error: "Confirm the person is an adult and agreed, or that the photo is the built-in AI-generated model." }];
    if (!/^data:image\/(jpeg|png);base64,/.test(b.photo || "")) return [400, { error: "Send a JPEG or PNG." }];
    const mime = b.photo.slice(5, b.photo.indexOf(";")); const photo = Buffer.from(b.photo.split(",")[1], "base64");
    if (photo.length > 4 * 1024 * 1024) return [413, { error: FRIENDLY.IMAGE_TOO_LARGE }];
    const sid = randomUUID();
    sessions.set(sid, { photo, mime, hash: createHash("sha256").update(photo).digest("hex"), results: new Map(), spent: 0, cached: 0 });
    setTimeout(() => sessions.delete(sid), 3600e3); // photo forgotten after an hour
    return [200, { sid, ...state(sessions.get(sid)) }];
  },
  "POST /api/shortlist": async (req) => {
    const b = JSON.parse((await body(req, 1e5)).toString() || "{}");
    const budget = Math.min(5, Math.max(1, Number(b.budget) || 3));
    return [200, { budget, picks: rank(catalog, { occasion: b.occasion, palette: b.palette, formality: b.formality }, budget), total: catalog.length }];
  },
  "POST /api/tryon": async (req) => {
    const b = JSON.parse((await body(req, 1e4)).toString() || "{}");
    const s = sessions.get(b.sid); const g = byId[b.garmentId];
    if (!s) return [401, { error: "Session expired. Add your photo again." }];
    if (!g) return [404, { error: "Unknown item." }];
    if (s.results.has(g.id)) { s.cached++; return [200, { ...s.results.get(g.id), fromCache: true, ...state(s) }]; }
    const v = visitorOf(req);
    if (!MOCK) { const c = limiter.check(v); if (!c.ok) return [429, { error: c.reason, code: "LIMIT", ...state(s) }]; }
    let live = !MOCK, notice;
    if (live) { const b = await budget.check(); if (!b.ok) { live = false; notice = b.reason; } }
    try {
      const out = live ? await realTryOn(s, g) : { ...fallbackTryOn(s, g), ...(notice ? { notice } : {}) };
      if (!out.stub && !out.saved) { s.spent++; limiter.use(v); budget.spent(); }
      s.results.set(g.id, out);
      return [200, { ...out, ...state(s) }];
    } catch (e) { return [e.status || 500, { error: e.message, code: e.code, ...state(s) }]; }
  },
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const h = routes[`${req.method} ${url.pathname}`];
  try {
    if (h) { const [code, obj] = await h(req); return json(res, code, obj); }
    const file = normalize(url.pathname === "/" ? "/index.html" : url.pathname).replace(/^(\.\.[/\\])+/, "");
    const data = await readFile(join(PUBLIC, file));
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" }); res.end(data);
  } catch (e) {
    if (e.code === "ENOENT") { res.writeHead(404); return res.end("Not found"); }
    json(res, e.status || 500, { error: e.message });
  }
}).listen(PORT, () => console.log(`Shortlist on http://localhost:${PORT} (${MOCK ? "STUB mode: no API calls, no credits used" : "LIVE mode"})`));

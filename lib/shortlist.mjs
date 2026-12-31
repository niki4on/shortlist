// Deterministic shortlist: scores every item for the shopper's occasion and palette,
// returns the best N with the reasons, so credits are spent only on likely winners.
export const OCCASIONS = ["casual", "work", "evening", "sport"];
export const PALETTES = ["any", "warm", "cool", "neutral"];

export function score(item, q) {
  let total = 0; const why = [];
  if (q.occasion && item.occasions.includes(q.occasion)) {
    const first = item.occasions[0] === q.occasion;
    total += first ? 50 : 35; why.push(`fits ${q.occasion}${first ? " best" : ""}`);
  } else if (q.occasion) { total -= 20; why.push(`not made for ${q.occasion}`); }
  if (q.palette && q.palette !== "any") {
    if (item.palette === q.palette) { total += 30; why.push(`${q.palette} palette`); }
    else if (item.palette === "neutral") { total += 12; why.push("neutral, goes with most things"); }
    else { total -= 10; why.push(`${item.palette} palette, you asked for ${q.palette}`); }
  }
  const f = Number(q.formality);
  if (f >= 1 && f <= 5) {
    const gap = Math.abs(item.formality - f);
    total += 20 - gap * 8; if (gap <= 1) why.push(`formality ${item.formality}/5 matches your ${f}/5`);
    else why.push(`formality ${item.formality}/5 is far from ${f}/5`);
  }
  return { total, why };
}

export function rank(catalog, q, n) {
  const scored = catalog.map((item) => ({ item, ...score(item, q) }));
  scored.sort((a, b) => b.total - a.total || a.item.id.localeCompare(b.item.id));
  // Keep variety: at most two items of the same category before filling the rest.
  const out = []; const count = {};
  for (const s of scored) {
    if (out.length >= n) break;
    if ((count[s.item.category] || 0) >= 2) continue;
    count[s.item.category] = (count[s.item.category] || 0) + 1; out.push(s);
  }
  for (const s of scored) { if (out.length >= n) break; if (!out.includes(s)) out.push(s); }
  return out.map((s, i) => ({ rank: i + 1, id: s.item.id, score: s.total, why: s.why }));
}

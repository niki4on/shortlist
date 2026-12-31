// Live try-on budget: per visitor (IP) and global, per UTC day. Counters live in memory only.
export function makeLimiter({ perVisitor = 2, perDay = 6, now = () => Date.now() } = {}) {
  let day = "", total = 0; const byVisitor = new Map();
  const roll = () => { const d = new Date(now()).toISOString().slice(0, 10); if (d !== day) { day = d; total = 0; byVisitor.clear(); } };
  return {
    check(v) {
      roll();
      if ((byVisitor.get(v) || 0) >= perVisitor) return { ok: false, reason: `Live try-on limit reached (${perVisitor} per visitor per day). Cached results still work.` };
      if (total >= perDay) return { ok: false, reason: "The shared daily live try-on budget is used up. Try again tomorrow (UTC)." };
      return { ok: true };
    },
    use(v) { roll(); total++; byVisitor.set(v, (byVisitor.get(v) || 0) + 1); },
    left(v) { roll(); return { visitor: Math.max(0, perVisitor - (byVisitor.get(v) || 0)), today: Math.max(0, perDay - total) }; },
  };
}

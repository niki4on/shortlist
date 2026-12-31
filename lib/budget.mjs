// Live try-ons are allowed only while the Clothsy account keeps more than `minLeft` credits.
// The account balance is the source of truth, so the guard survives restarts of a host
// with no disk. Any error reading the balance counts as "not allowed" (fail closed).
export function makeBudget({ fetchCredits, minLeft = 6, ttlMs = 20000, now = () => Date.now() }) {
  let at = -Infinity, credits = null;
  return {
    async check() {
      if (now() - at > ttlMs) {
        try { const c = await fetchCredits(); credits = Number.isFinite(c) ? c : null; } catch { credits = null; }
        at = now();
      }
      if (credits === null) return { ok: false, credits, reason: "The live try-on budget could not be checked, so a placeholder is shown." };
      if (credits <= minLeft) return { ok: false, credits, reason: "The shared live try-on budget for this demo is used up, so a placeholder is shown. Real results are in the demo video." };
      return { ok: true, credits };
    },
    spent() { at = 0; if (credits !== null) credits -= 0; }, // forces a fresh read on the next check
  };
}

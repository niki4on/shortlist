const $ = (id) => document.getElementById(id);
const OCC = ["casual", "work", "evening", "sport"], PAL = ["any", "warm", "cool", "neutral"];
let sid = null, catalog = {}, q = { occasion: "casual", palette: "any" }, mock = true, spent = 0, budget = 3;

async function api(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong."), j); return j;
}
function seg(el, items, key) {
  el.innerHTML = ""; items.forEach((v) => { const b = document.createElement("button"); b.type = "button"; b.role = "radio"; b.textContent = v;
    b.setAttribute("aria-checked", q[key] === v); b.onclick = () => { q[key] = v; [...el.children].forEach((c) => c.setAttribute("aria-checked", c === b)); }; el.append(b); });
}
const toDataUrl = (blob) => new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); });

async function start(dataUrl, builtin) {
  $("e1").textContent = "";
  try {
    const out = await api("/api/session", { photo: dataUrl, adult: builtin || $("adult").checked, consent: builtin || $("agree").checked });
    sid = out.sid; $("pv").src = dataUrl; $("pv").hidden = false;
    $("pvNote").textContent = builtin ? "Built-in model. This person does not exist; the image was AI-generated." : "Your photo is held in memory only.";
    $("s2").hidden = false; $("s2").scrollIntoView({ behavior: "smooth" });
  } catch (e) { $("e1").textContent = e.message; }
}

(async () => {
  const h = await api("/api/health"); mock = h.mock;
  $("mode").textContent = mock ? "Preview mode: placeholder images, no credits used" : h.live ? "Live mode: real Clothsy AI try-ons (small shared budget)" : "Live budget used up: placeholder images, no credits used";
  catalog = Object.fromEntries((await api("/api/catalog")).map((g) => [g.id, g]));
  seg($("occ"), OCC, "occasion"); seg($("pal"), PAL, "palette");
  $("form").oninput = () => ($("fv").textContent = $("form").value);
  $("bud").oninput = () => ($("bv").textContent = $("bud").value);
  const m = await fetch("/model/model.jpg"); // optional built-in AI-generated model
  if (m.ok && (m.headers.get("content-type") || "").startsWith("image")) {
    $("useModel").hidden = false;
    $("useModel").onclick = async () => start(await toDataUrl(await (await fetch("/model/model.jpg")).blob()), true);
  }
  $("file").onchange = () => { $("consent").hidden = false; $("e1").textContent = "Tick both boxes, then the photo is used."; maybeUpload(); };
  $("adult").onchange = $("agree").onchange = maybeUpload;
})();

async function maybeUpload() {
  const f = $("file").files[0]; if (!f || !$("adult").checked || !$("agree").checked || sid) return;
  if (f.size > 4 * 1024 * 1024) { $("e1").textContent = "The photo is larger than 4 MB. Use a smaller one."; return; }
  start(await toDataUrl(f), false);
}

$("go").onclick = async () => {
  $("e2").textContent = ""; budget = Number($("bud").value);
  try {
    const out = await api("/api/shortlist", { ...q, formality: $("form").value, budget });
    const box = $("cards"); box.innerHTML = ""; $("s3").hidden = false;
    out.picks.forEach((p) => { const g = catalog[p.id]; const c = document.createElement("article"); c.className = "card"; c.dataset.id = g.id;
      c.innerHTML = `<div class="imgs"><img class="g" src="${g.image}" alt="${g.title}"><img class="r" alt="" hidden></div>
        <div class="in"><span class="rank">Pick ${p.rank} · score ${p.score}</span><strong></strong><ul class="why"></ul><span class="ai" hidden>AI-generated try-on</span><button class="btn" type="button">Try it on (1 credit)</button><p class="err" role="alert"></p></div>`;
      c.querySelector("strong").textContent = g.title; p.why.forEach((w) => { const li = document.createElement("li"); li.textContent = w; c.querySelector(".why").append(li); });
      c.querySelector("button").onclick = () => tryOn(c, g); box.append(c); });
    ledger(out.total); $("s3").scrollIntoView({ behavior: "smooth" });
  } catch (e) { $("e2").textContent = e.message; }
};

const tried = new Set();
function meter(total) {
  const m = $("meter"); m.innerHTML = "";
  for (let i = 0; i < total; i++) { const d = document.createElement("i"); d.className = i < tried.size ? "on" : i < budget ? "pick" : "skip"; m.append(d); }
  const t = document.createElement("span"); t.textContent = `${tried.size} tried · ${total - budget} never tried`; m.append(t);
}
function ledger(total, st) {
  if (st) spent = st.spent;
  meter(total);
  $("ledger").textContent = mock ? `Preview mode: ${budget} of ${total} items shortlisted. Real credit use appears here in live mode.`
    : `${budget} of ${total} items shortlisted. Credits spent this session: ${spent}. Trying every item would cost ${total}.`;
}

async function tryOn(card, g) {
  const btn = card.querySelector("button"), err = card.querySelector(".err"); err.textContent = ""; btn.disabled = true; btn.textContent = "Making your try-on…";
  try {
    const out = await api("/api/tryon", { sid, garmentId: g.id });
    const img = card.querySelector("img.r"); img.src = out.url; img.alt = `${g.title} on the model, AI-generated`; img.hidden = false; img.classList.add("pop"); tried.add(g.id); img.title = "Click to enlarge"; img.onclick = () => { $("zimg").src = img.src; $("zimg").alt = img.alt; $("zoom").showModal(); };
    const ai = card.querySelector(".ai"); ai.textContent = out.stub ? "Placeholder, not an AI result" : out.saved ? "Saved real Clothsy AI result from 31 Dec 2026 (no new credit used)" : "AI-generated try-on"; ai.hidden = false; if (out.notice) err.textContent = out.notice; btn.disabled = false; btn.textContent = out.fromCache ? "Shown again (no credit used)" : "Done. Show again (no credit)"; ledger(Object.keys(catalog).length, out);
  } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = "Try again"; if (e.spent !== undefined) ledger(Object.keys(catalog).length, e); }
}

$("zx").onclick = () => $("zoom").close();
$("zoom").addEventListener("click", (e) => { if (e.target.id === "zoom") $("zoom").close(); });

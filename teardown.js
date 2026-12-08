"use strict";
// Teardown mode: research a product, then write a structured teardown with ranked opportunities.
// Depends on helpers defined in app.js (esc, arr, ul, card, el, callAPI, parseJSONSafe, ...), used at call time.

function normalizeTeardown(a) {
  a.version = 2;
  a.kind = "teardown";
  const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
  a.snapshot = obj(a.snapshot);
  a.positioning = obj(a.positioning);
  a.journey = obj(a.journey);
  a.growth_and_money = obj(a.growth_and_money);
  a.metrics = obj(a.metrics);
  a.positioning.differentiators = arr(a.positioning.differentiators).slice(0, 3);
  a.positioning.alternatives = arr(a.positioning.alternatives).slice(0, 3);
  a.journey.retention_levers = arr(a.journey.retention_levers).slice(0, 3);
  a.growth_and_money.growth_loops = arr(a.growth_and_money.growth_loops).slice(0, 3);
  a.growth_and_money.expansion_levers = arr(a.growth_and_money.expansion_levers).slice(0, 3);
  a.metrics.input_metrics = arr(a.metrics.input_metrics).slice(0, 3);
  a.strengths = arr(a.strengths).slice(0, 3);
  a.weaknesses = arr(a.weaknesses).slice(0, 3);
  a.opportunities = arr(a.opportunities).slice(0, 3);
  a.tags = arr(a.tags).map(String).slice(0, 4);
  return a;
}

function renderTeardownIntake() {
  const content = document.getElementById("content");
  content.innerHTML = "";
  content.appendChild(el(`
    <div class="card">
      <div class="field">
        <label>Product to tear down</label>
        <input type="text" id="tdProduct" maxlength="80" placeholder="e.g. Notion, Duolingo, Linear, Airbnb" value="${esc(current.productName)}">
      </div>
      <div class="field">
        <label>Focus (optional)</label>
        <input type="text" id="tdFocus" maxlength="120" placeholder="e.g. onboarding, monetization, a specific flow, how it competes with X" value="${esc(current.focus || "")}">
      </div>
      ${levelSelectHtml()}
      <div class="toggle-row">
        <div class="toggle" id="researchToggle"><div class="knob"></div></div>
        <span class="toggle-label">Research first (recommended)</span>
      </div>
      <div class="toggle-hint">Searches the web for the product, competitors, growth and user sentiment, and shows its sources. Without it, anything the model cannot support is marked as inferred.</div>
      <div id="intakeError"></div>
      <p class="mono-note">${demoRemaining()} of ${DEMO_CASE_LIMIT} free demo cases left on this device</p>
      <button class="primary" id="tdBtn">Tear it down →</button>
    </div>
  `));
  bindLevelSelect();
  const toggle = document.getElementById("researchToggle");
  toggle.classList.toggle("on", current.research);
  toggle.addEventListener("click", () => { current.research = !current.research; toggle.classList.toggle("on", current.research); });

  document.getElementById("tdBtn").addEventListener("click", runTeardown);
}

async function runTeardown() {
  const product = document.getElementById("tdProduct").value.trim();
  const focus = document.getElementById("tdFocus").value.trim();
  const errBox = document.getElementById("intakeError");
  errBox.innerHTML = "";
  if (demoRemaining() <= 0) {
    errBox.innerHTML = '<div class="error-banner">This device has used its free demo cases. Reach out if you would like to keep testing PM Buddy.</div>';
    return;
  }
  if (!product) { errBox.innerHTML = '<div class="error-banner">Enter a product to tear down.</div>'; return; }
  current.productName = product;
  current.focus = focus;
  current.level = getLevel();
  current.ideaText = product + " teardown" + (focus ? ": " + focus : "");
  current.id = current.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6));

  const btn = document.getElementById("tdBtn");
  btn.disabled = true;
  const setLabel = (t) => { btn.innerHTML = '<span class="loading">' + esc(t) + ' <span class="dot"></span><span class="dot"></span><span class="dot"></span></span>'; };
  try {
    current.researchContext = "";
    current.researchSources = [];
    current.researchNote = "";
    if (current.research) {
      setLabel("Researching");
      try {
        const r = await callAPI({ prompt: PMB_PROMPTS.teardownResearch(product, focus), search: true });
        current.researchContext = r.text.trim();
        current.researchSources = r.sources;
        if (!current.researchContext) current.researchNote = "Research came back empty, so anything unsupported is marked as inferred.";
      } catch (e) {
        current.researchNote = "Research was unavailable (" + e.message + "), so anything unsupported is marked as inferred.";
      }
    }
    setLabel("Writing the teardown");
    const r = await callAPI({
      prompt: PMB_PROMPTS.teardown({ product, focus, level: current.level, researchContext: current.researchContext }),
      json: true, maxTokens: 5500,
    });
    current.analysis = normalizeTeardown(parseJSONSafe(r.text, r.truncated));
    current.prd = null;
    incrementDemoCount();
    await saveCase();
    renderTeardownView();
  } catch (e) {
    errBox.innerHTML = '<div class="error-banner">Something went wrong building the teardown. Try again. (' + esc(e.message) + ')</div>';
    btn.disabled = false;
    btn.innerHTML = "Tear it down →";
  }
}

function pairList(items, a, b) {
  const rows = arr(items).filter((x) => x && (x[a] || x[b]));
  return rows.length ? `<ul>${rows.map((x) => `<li><strong>${esc(x[a])}</strong>${x[b] ? ": " + esc(x[b]) : ""}</li>`).join("")}</ul>` : "";
}

function renderTeardownView() {
  const content = document.getElementById("content");
  content.innerHTML = "";
  const a = current.analysis;
  if (!a) { renderIntakeView(); return; }
  const wrap = el(`<div></div>`);
  const add = (html) => { if (html) wrap.appendChild(el(html)); };

  if (arr(a.tags).length) add(`<div class="analysis-tags">${a.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>`);
  add(exportBarHtml("teardown"));
  add(card("Teardown", current.productName + (current.focus ? " · focus: " + current.focus : ""),
    `<p><strong>${esc(a.snapshot.what_it_is)}</strong></p><p><strong>For:</strong> ${esc(a.snapshot.who_its_for)}</p>` +
    (a.snapshot.core_job ? `<p><strong>Core job:</strong> ${esc(a.snapshot.core_job)}</p>` : "") +
    (a.snapshot.business_model ? `<p><strong>Business model:</strong> ${esc(a.snapshot.business_model)}</p>` : "") +
    (a.snapshot.stage_note ? `<p>${esc(a.snapshot.stage_note)}</p>` : "")));
  add(renderResearchCard());

  const pos = a.positioning;
  add(card("How it wins", "Positioning",
    `<p>${esc(pos.value_prop)}</p>${ul(pos.differentiators)}` +
    (arr(pos.alternatives).length ? `<p><strong>Alternatives people consider</strong></p>${pairList(pos.alternatives, "name", "how_it_differs")}` : "")));

  const j = a.journey;
  add(card("The user journey", "Acquisition to retention",
    `<p><strong>Acquisition:</strong> ${esc(j.acquisition)}</p><p><strong>Activation (the aha):</strong> ${esc(j.activation)}</p><p><strong>Habit loop:</strong> ${esc(j.habit_loop)}</p>` +
    (arr(j.retention_levers).length ? `<p><strong>Retention levers</strong></p>${ul(j.retention_levers)}` : "")));

  const g = a.growth_and_money;
  add(card("Growth and money", "How it grows and earns",
    (arr(g.growth_loops).length ? `<p><strong>Growth loops</strong></p>${ul(g.growth_loops)}` : "") +
    (g.pricing ? `<p><strong>Pricing:</strong> ${esc(g.pricing)}</p>` : "") +
    (arr(g.expansion_levers).length ? `<p><strong>Expansion levers</strong></p>${ul(g.expansion_levers)}` : "")));

  add(`<div class="two-col">
    <div class="card"><div class="section-title">Strengths</div><div class="section-sub">What works</div><div class="section-body">${pairList(a.strengths, "point", "why")}</div></div>
    <div class="card"><div class="section-title">Weaknesses</div><div class="section-sub">What a PM could act on</div><div class="section-body">${pairList(a.weaknesses, "point", "why")}</div></div>
  </div>`);

  add(card("Metrics to watch", "Inferred, internal metrics are not public",
    `<p><strong>North star:</strong> ${esc(a.metrics.north_star)}</p>${ul(a.metrics.input_metrics)}`));

  // Opportunities, each can be sent into the feature case builder
  const oppBox = el(`<div class="card"><div class="section-title">What I would build</div><div class="section-sub">Ranked opportunities</div><div class="section-body" id="oppList"></div></div>`);
  wrap.appendChild(oppBox);
  const list = oppBox.querySelector("#oppList");
  arr(a.opportunities).forEach((o, i) => {
    const item = el(`<div class="opp"><div class="opp-n">${i + 1}</div><div><strong>${esc(o.idea)}</strong>
      <p>${esc(o.problem)}</p><p><strong>Why it could work:</strong> ${esc(o.why_it_could_work)}</p><p><strong>Main risk:</strong> ${esc(o.main_risk)}</p>
      <button class="new-case-btn" data-opp="${i}">Validate this idea →</button></div></div>`);
    list.appendChild(item);
  });
  oppBox.querySelectorAll("[data-opp]").forEach((b) => b.addEventListener("click", () => startFeatureFromOpportunity(parseInt(b.dataset.opp, 10))));

  add(card("The call", a.evidence_quality && a.evidence_quality.level ? `Evidence quality: ${String(a.evidence_quality.level).toLowerCase()}` : "Strategic take",
    `<p>${esc(a.strategic_take)}</p>` + (a.evidence_quality && a.evidence_quality.note ? `<p class="note">${esc(a.evidence_quality.note)}</p>` : "")));

  content.appendChild(wrap);
  bindExportBar(wrap);
}

function startFeatureFromOpportunity(i) {
  const o = arr(current.analysis && current.analysis.opportunities)[i];
  if (!o) return;
  const product = current.productName;
  const level = current.level;
  current = newCase("feature");
  current.productName = product;
  current.level = level;
  current.ideaText = [o.idea, o.problem].filter(Boolean).join(". ").slice(0, 1400);
  setMode("feature", false);
  renderIntakeView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

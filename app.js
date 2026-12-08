"use strict";

const STORAGE_INDEX_KEY = "case-index";
const PENDO_URL = "https://www.pendo.io/resources/the-2019-feature-adoption-report/";

const LEVELS = [["learning", "Learning PM (entry level)"], ["working", "Working PM"], ["senior", "Senior PM or leader"]];

function newCase(type) {
  return {
    type: type || "feature", level: getLevel(), focus: "",
    id: null, ideaText: "", productName: "", research: true,
    questions: [], answers: [], analysis: null,
    researchContext: "", researchSources: [], researchNote: "", prd: null,
  };
}
let current = newCase();
let currentUser = null;
let activeTag = null;
let currentMode = "feature";

// ---------- Level, author and mode ----------
function getLevel() {
  const v = localStorage.getItem("pmbuddy-level");
  return LEVELS.some((l) => l[0] === v) ? v : "working";
}
function levelSelectHtml() {
  return `<div class="field"><label>Your level</label><select id="levelSelect">${LEVELS.map((l) => `<option value="${l[0]}"${getLevel() === l[0] ? " selected" : ""}>${esc(l[1])}</option>`).join("")}</select><div class="toggle-hint" style="margin:6px 0 0;">Sets how much the answer explains versus how strategic it gets.</div></div>`;
}
function bindLevelSelect() {
  const sel = document.getElementById("levelSelect");
  if (sel) sel.addEventListener("change", () => { localStorage.setItem("pmbuddy-level", sel.value); current.level = sel.value; });
}
function getAuthor() {
  try { return localStorage.getItem(nsKey("author")) || currentUser || ""; } catch (e) { return currentUser || ""; }
}
function setMode(mode, rerender) {
  currentMode = mode === "teardown" ? "teardown" : "feature";
  document.querySelectorAll("[data-mode-tab]").forEach((b) => b.classList.toggle("active", b.dataset.modeTab === currentMode));
  if (rerender) { current = newCase(currentMode); renderIntakeView(); window.scrollTo({ top: 0, behavior: "smooth" }); }
}
document.querySelectorAll("[data-mode-tab]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.modeTab, true)));

// ---------- Helpers ----------
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function arr(a) { return Array.isArray(a) ? a : []; }
function el(html) {
  const d = document.createElement("div");
  d.innerHTML = html.trim();
  return d.firstElementChild;
}
function ul(items) {
  const rows = arr(items).filter((x) => x != null && x !== "");
  return rows.length ? `<ul>${rows.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
}
function card(title, sub, body) {
  return `<div class="card"><div class="section-title">${esc(title)}</div><div class="section-sub">${esc(sub)}</div><div class="section-body">${body}</div></div>`;
}
function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : "#"; } catch (e) { return "#"; }
}

// ---------- Soft demo usage cap (per device, not per name) ----------
const DEMO_CASE_LIMIT = 10;
function getDemoCount() { return parseInt(localStorage.getItem("pmbuddy-demo-count") || "0", 10); }
function incrementDemoCount() { localStorage.setItem("pmbuddy-demo-count", String(getDemoCount() + 1)); }
function demoRemaining() { return Math.max(0, DEMO_CASE_LIMIT - getDemoCount()); }

function nsKey(key) { return `pmbuddy:${currentUser}:${key}`; }

// ---------- Local storage layer (namespaced per user) ----------
async function storageGet(key) {
  try { const v = localStorage.getItem(nsKey(key)); return v !== null ? { value: v } : null; } catch (e) { return null; }
}
async function storageSet(key, value) {
  try { localStorage.setItem(nsKey(key), value); return true; } catch (e) { return false; }
}

// ---------- Screens: landing, name gate, app ----------
function show(id) {
  ["landingScreen", "loginScreen", "appScreen"].forEach((s) => {
    const node = document.getElementById(s);
    node.style.display = s === id ? (s === "appScreen" ? "block" : "flex") : "none";
  });
  if (id === "landingScreen") document.getElementById("landingScreen").style.display = "block";
}

function initSession() {
  const saved = localStorage.getItem("pmbuddy-current-user");
  if (saved) { currentUser = saved; showApp(); } else { showLanding(); }
}
function showLanding() { show("landingScreen"); window.scrollTo(0, 0); }
function showLogin() {
  show("loginScreen");
  document.getElementById("loginNameInput").value = "";
  document.getElementById("loginError").innerHTML = "";
}
function showApp() {
  show("appScreen");
  document.getElementById("userChip").innerHTML = `Signed in as <strong>${esc(currentUser)}</strong> · <a id="switchUserLink">switch</a>`;
  document.getElementById("switchUserLink").addEventListener("click", () => {
    localStorage.removeItem("pmbuddy-current-user");
    currentUser = null;
    currentMode = "feature";
    current = newCase();
    showLanding();
  });
  setMode(currentMode, false);
  renderIntakeView();
  renderSidebar();
}

document.getElementById("loginBtn").addEventListener("click", () => {
  const name = document.getElementById("loginNameInput").value.trim().slice(0, 40);
  if (!name) {
    document.getElementById("loginError").innerHTML = '<div class="error-banner">Enter a name to continue.</div>';
    return;
  }
  currentUser = name;
  localStorage.setItem("pmbuddy-current-user", name);
  showApp();
});
document.getElementById("loginNameInput").addEventListener("keydown", (e) => { if (e.key === "Enter") document.getElementById("loginBtn").click(); });
document.getElementById("loginBackLink").addEventListener("click", showLanding);
document.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", showLogin));
document.querySelectorAll("[data-example]").forEach((b) => b.addEventListener("click", () => {
  currentMode = b.dataset.mode === "teardown" ? "teardown" : "feature";
  current = newCase(currentMode);
  current.ideaText = b.dataset.example;
  current.productName = b.dataset.product || "";
  showLogin();
}));

// ---------- API ----------
function extractText(data) {
  return (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
}

async function callAPI({ prompt, search = false, json = false, maxTokens, timeoutMs = 65000 }) {
  const body = { messages: [{ role: "user", content: prompt }] };
  if (search) body.tools = [{ type: "web_search_20250305", name: "web_search" }];
  if (json) body.json = true;
  if (maxTokens) body.maxTokens = maxTokens;
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    if (res.status === 503 || res.status === 504) throw new Error("Google’s AI is busy right now, please retry in a minute (" + res.status + ")");
    if (res.status === 429) throw new Error("The free AI limit is used up for now, please try again later (429)");
    throw new Error("API error " + res.status);
  }
  const data = await res.json();
  return { text: extractText(data), sources: arr(data.sources), truncated: data.finishReason === "MAX_TOKENS" };
}

function parseJSONSafe(text, truncated) {
  const clean = String(text || "").replace(/```json|```/g, "").trim();
  try { return JSON.parse(clean); } catch (e) {
    const a = clean.indexOf("{"), b = clean.lastIndexOf("}");
    if (a !== -1 && b > a) { try { return JSON.parse(clean.slice(a, b + 1)); } catch (e2) { /* fall through */ } }
    throw new Error(truncated ? "The AI response was cut off, please try again" : "The AI response was not valid, please try again");
  }
}

// ---------- Storage ----------
async function loadIndex() {
  try { const r = await storageGet(STORAGE_INDEX_KEY); return r ? JSON.parse(r.value) : []; } catch (e) { return []; }
}
async function saveIndex(idx) { try { await storageSet(STORAGE_INDEX_KEY, JSON.stringify(idx)); } catch (e) {} }
async function saveCase() {
  const idx = await loadIndex();
  const isTd = current.type === "teardown";
  const title = isTd ? current.ideaText.slice(0, 60) : (current.productName ? current.productName + " — " : "") + current.ideaText.slice(0, 46) + (current.ideaText.length > 46 ? "…" : "");
  const tags = current.analysis && current.analysis.tags ? current.analysis.tags : [];
  const entry = { id: current.id, title, createdAt: new Date().toISOString(), tags, type: current.type || "feature" };
  const existing = idx.find((e) => e.id === current.id);
  if (existing) entry.createdAt = existing.createdAt;
  const filtered = idx.filter((e) => e.id !== current.id);
  filtered.unshift(entry);
  await saveIndex(filtered);
  try { await storageSet("case:" + current.id, JSON.stringify(current)); } catch (e) {}
  renderSidebar();
}

async function renderSidebar() {
  const idx = await loadIndex();
  const filterBox = document.getElementById("tagFilter");
  const list = document.getElementById("caseList");
  const allTags = Array.from(new Set(idx.flatMap((e) => e.tags || []))).sort();
  filterBox.innerHTML = "";
  allTags.forEach((tag) => {
    const chip = el(`<button class="tag-chip${activeTag === tag ? " active" : ""}">${esc(tag)}</button>`);
    chip.addEventListener("click", () => { activeTag = activeTag === tag ? null : tag; renderSidebar(); });
    filterBox.appendChild(chip);
  });
  const filtered = activeTag ? idx.filter((e) => (e.tags || []).includes(activeTag)) : idx;
  if (!filtered.length) {
    list.innerHTML = `<div class="empty-log">${activeTag ? "No cases with that tag yet" : "No cases yet"}</div>`;
    return;
  }
  list.innerHTML = "";
  filtered.forEach((e) => {
    const d = new Date(e.createdAt);
    const tagsHtml = (e.tags || []).length ? `<div class="tags">${e.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : "";
    const item = el(`<div class="case-item"><span class="type-label ${e.type === "teardown" ? "td" : ""}">${e.type === "teardown" ? "Teardown" : "Feature"}</span>${esc(e.title)}<span class="date">${esc(d.toLocaleDateString())}</span>${tagsHtml}</div>`);
    item.addEventListener("click", () => loadCase(e.id));
    list.appendChild(item);
  });
}
async function loadCase(id) {
  try {
    const r = await storageGet("case:" + id);
    if (!r) return;
    current = Object.assign(newCase(), JSON.parse(r.value));
    setMode(current.type, false);
    if (current.analysis && current.type === "teardown") renderTeardownView();
    else if (current.analysis) renderAnalysisView();
    else if (current.questions.length) renderQuestionsView();
    else renderIntakeView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) {}
}

// ---------- Analysis normalisation and framework guardrails ----------
const IMPACT_SCALE = [0.25, 0.5, 1, 2, 3];
function toNum(v) { const n = Number(String(v == null ? "" : v).replace(/[^0-9.]/g, "")); return isFinite(n) ? n : 0; }

function normalizeAnalysis(a) {
  a.version = 2;
  a.customer_segment = a.customer_segment || {};
  a.value_assessment = a.value_assessment || {};
  a.validation_approach = a.validation_approach || {};
  a.metrics = a.metrics || {};
  const p = (a.prioritization = a.prioritization || {});
  p.reach = Math.max(toNum(p.reach), 0);
  const imp = toNum(p.impact) || 1;
  p.impact = IMPACT_SCALE.reduce((best, s) => (Math.abs(s - imp) < Math.abs(best - imp) ? s : best), 1);
  let conf = toNum(p.confidence);
  if (conf > 0 && conf <= 1) conf *= 100;
  p.confidence = Math.min(Math.max(conf || 50, 10), 100);
  p.effort = Math.max(toNum(p.effort), 0.25);
  const v = String(a.verdict || "").toUpperCase().replace(/[’']/g, "'");
  a.verdict = v.includes("DON") ? "DON'T BUILD" : v.startsWith("BUILD") ? "BUILD" : "VALIDATE FURTHER";
  return a;
}

function riceScore(p) { return (p.reach * p.impact * (p.confidence / 100)) / p.effort; }

// The prompt asks for these rules; this enforces them so a BUILD stamp always has the evidence behind it.
function applyGuardrails(a) {
  a.guardrail_notes = [];
  if (a.verdict !== "BUILD") return a;
  const valueLevel = a.four_risks && a.four_risks.value ? String(a.four_risks.value.level || "").toLowerCase() : "";
  if (valueLevel.includes("high")) {
    a.verdict = "VALIDATE FURTHER";
    a.guardrail_notes.push("Changed from BUILD: value risk is rated high, and value risk gates everything else.");
  } else if (a.prioritization.confidence < 50) {
    a.verdict = "VALIDATE FURTHER";
    a.guardrail_notes.push("Changed from BUILD: RICE confidence is below 50%, which makes this a moonshot until the riskiest assumptions are tested.");
  }
  return a;
}

function fmtNum(n) {
  if (!isFinite(n)) return "0";
  return n >= 10 ? Math.round(n).toLocaleString() : (Math.round(n * 10) / 10).toLocaleString();
}

// ---------- Views ----------
function renderIntakeView() {
  if (current.type === "teardown") { renderTeardownIntake(); return; }
  const content = document.getElementById("content");
  content.innerHTML = "";
  content.appendChild(el(`
    <div class="card">
      <div class="field">
        <label>Feature idea</label>
        <textarea id="ideaInput" rows="4" maxlength="1500" placeholder="Describe the feature you're considering, in your own words...">${esc(current.ideaText)}</textarea>
      </div>
      <div class="field">
        <label>Product / company (optional)</label>
        <input type="text" id="productInput" maxlength="80" placeholder="e.g. Amplitude, Duolingo, IronCore" value="${esc(current.productName)}">
      </div>
      ${levelSelectHtml()}
      <div class="toggle-row">
        <div class="toggle" id="researchToggle"><div class="knob"></div></div>
        <span class="toggle-label">Research first (recommended)</span>
      </div>
      <div class="toggle-hint">Searches the web for the product, comparable features and benchmarks, and shows its sources. If search is unavailable, the case is still built from your answers.</div>
      <div id="intakeError"></div>
      <p class="mono-note">${demoRemaining()} of ${DEMO_CASE_LIMIT} free demo cases left on this device</p>
      <button class="primary" id="sharpenBtn">Sharpen this idea →</button>
    </div>
  `));

  bindLevelSelect();
  const toggle = document.getElementById("researchToggle");
  toggle.classList.toggle("on", current.research);
  toggle.addEventListener("click", () => { current.research = !current.research; toggle.classList.toggle("on", current.research); });

  document.getElementById("sharpenBtn").addEventListener("click", async () => {
    const idea = document.getElementById("ideaInput").value.trim();
    const product = document.getElementById("productInput").value.trim();
    const errBox = document.getElementById("intakeError");
    errBox.innerHTML = "";
    if (demoRemaining() <= 0) {
      errBox.innerHTML = '<div class="error-banner">This device has used its free demo cases. Reach out if you would like to keep testing PM Buddy.</div>';
      return;
    }
    if (!idea) { errBox.innerHTML = '<div class="error-banner">Add a feature description first.</div>'; return; }
    current.ideaText = idea;
    current.productName = product;
    current.level = getLevel();
    current.id = current.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 6));

    const btn = document.getElementById("sharpenBtn");
    btn.disabled = true;
    btn.innerHTML = '<span class="loading">Thinking through this <span class="dot"></span><span class="dot"></span><span class="dot"></span></span>';
    try {
      const r = await callAPI({ prompt: PMB_PROMPTS.questions(idea, product), json: true });
      const parsed = parseJSONSafe(r.text, r.truncated);
      current.questions = arr(parsed.questions).slice(0, 3).map(String);
      if (!current.questions.length) throw new Error("No questions came back, please try again");
      current.answers = current.questions.map(() => "");
      renderQuestionsView();
    } catch (e) {
      errBox.innerHTML = '<div class="error-banner">Something went wrong reaching the AI. If you see this often, the free daily limit may be used up. Try again later. (' + esc(e.message) + ')</div>';
      btn.disabled = false;
      btn.innerHTML = "Sharpen this idea →";
    }
  });
}

function renderQuestionsView() {
  const content = document.getElementById("content");
  content.innerHTML = "";
  content.appendChild(el(`
    <div class="card">
      <div class="section-title">A few things to nail down</div>
      <div class="section-sub">Answer briefly, gut instinct is fine</div>
      <div id="qList"></div>
      <div id="qError"></div>
      <button class="primary" id="buildBtn">Build the case →</button>
    </div>
  `));
  const qList = document.getElementById("qList");
  current.questions.forEach((q, i) => {
    qList.appendChild(el(`
      <div class="q-item">
        <div class="q-text">${esc(q)}</div>
        <input type="text" data-idx="${i}" maxlength="400" value="${esc(current.answers[i] || "")}" placeholder="Your answer...">
      </div>
    `));
  });

  document.getElementById("buildBtn").addEventListener("click", async () => {
    qList.querySelectorAll("input").forEach((inp) => { current.answers[parseInt(inp.dataset.idx, 10)] = inp.value.trim(); });
    const btn = document.getElementById("buildBtn");
    const errBox = document.getElementById("qError");
    errBox.innerHTML = "";
    btn.disabled = true;
    const setLabel = (t) => { btn.innerHTML = '<span class="loading">' + esc(t) + ' <span class="dot"></span><span class="dot"></span><span class="dot"></span></span>'; };

    try {
      current.researchContext = "";
      current.researchSources = [];
      current.researchNote = "";
      if (current.research) {
        setLabel("Researching");
        try {
          const r = await callAPI({ prompt: PMB_PROMPTS.research(current.ideaText, current.productName), search: true });
          current.researchContext = r.text.trim();
          current.researchSources = r.sources;
          if (!current.researchContext) current.researchNote = "Research came back empty, so this case rests on your answers and general PM knowledge.";
        } catch (e) {
          current.researchNote = "Research was unavailable (" + e.message + "), so this case rests on your answers and general PM knowledge.";
        }
      }
      setLabel("Building the case");
      const r = await callAPI({
        prompt: PMB_PROMPTS.analysis({
          ideaText: current.ideaText, productName: current.productName,
          questions: current.questions, answers: current.answers, researchContext: current.researchContext,
          level: current.level,
        }),
        json: true, maxTokens: 4500,
      });
      current.analysis = applyGuardrails(normalizeAnalysis(parseJSONSafe(r.text, r.truncated)));
      current.prd = null;
      incrementDemoCount();
      await saveCase();
      renderAnalysisView();
    } catch (e) {
      errBox.innerHTML = '<div class="error-banner">Something went wrong building the case. Try again. (' + esc(e.message) + ')</div>';
      btn.disabled = false;
      btn.innerHTML = "Build the case →";
    }
  });
}

function verdictClass(v) { return v === "BUILD" ? "build" : v === "DON'T BUILD" ? "dont" : "validate"; }
function levelClass(l) { const s = String(l || "").toLowerCase(); return s.includes("high") ? "high" : s.includes("low") ? "low" : "med"; }

function renderResearchCard() {
  if (!current.researchContext && !current.researchNote) return "";
  const paras = current.researchContext
    ? current.researchContext.split(/\n+/).filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join("")
    : "";
  const sources = arr(current.researchSources).length
    ? `<p><strong>Sources</strong></p><ul>${current.researchSources.map((s) => `<li><a href="${esc(safeUrl(s.uri))}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a></li>`).join("")}</ul>`
    : "";
  const note = current.researchNote ? `<p class="note">${esc(current.researchNote)}</p>` : "";
  return `<details class="card research"><summary><span class="section-title">What I looked up</span><span class="section-sub inline">Live research, with sources</span></summary><div class="section-body">${paras}${sources}${note}</div></details>`;
}

function renderAnalysisView() {
  const content = document.getElementById("content");
  content.innerHTML = "";
  const a = current.analysis;
  if (!a) { renderIntakeView(); return; }
  const v2 = a.version === 2;
  const wrap = el(`<div></div>`);
  const add = (html) => { if (html) wrap.appendChild(el(html)); };

  if (arr(a.tags).length) add(`<div class="analysis-tags">${a.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>`);
  add(exportBarHtml("case"));
  add(card("The idea", current.productName || "General", `<p>${esc(current.ideaText)}</p>`));
  add(renderResearchCard());

  const seg = a.customer_segment || {};
  add(card("Who it's for", "Customer segment and job to be done",
    `<p><strong>${esc(seg.primary_segment)}</strong></p><p>${esc(seg.underlying_need)}</p><p>${esc(seg.why_this_segment)}</p>` +
    (seg.job_story ? `<p><strong>Job:</strong> ${esc(seg.job_story)}</p>` : "") +
    (seg.current_alternative ? `<p><strong>What they do today:</strong> ${esc(seg.current_alternative)}</p>` : "")));

  const va = a.value_assessment || {};
  add(card("Is it worth building", "Value assessment",
    `<p>${esc(va.worth_building)}</p>` +
    (va.kano && va.kano.category ? `<p><strong>Kano:</strong> ${esc(va.kano.category)}. ${esc(va.kano.implication)}</p>` : "") +
    ul(va.key_risks) +
    (v2 ? `<p class="note">Base rate: Pendo found about 80% of features in the average product are rarely or never used (2019, 615 products). <a href="${PENDO_URL}" target="_blank" rel="noopener noreferrer">Source</a></p>` : "")));

  if (a.four_risks) {
    const cells = ["value", "usability", "feasibility", "viability"].map((k) => {
      const r = a.four_risks[k] || {};
      return `<div class="risk-cell"><div class="risk-head"><span class="risk-name">${k}</span><span class="risk-level ${levelClass(r.level)}">${esc(String(r.level || "?").toLowerCase())}</span></div><div class="risk-note">${esc(r.note)}</div></div>`;
    }).join("");
    add(`<div class="card"><div class="section-title">What could sink it</div><div class="section-sub">Cagan's four risks</div><div class="risk-grid">${cells}</div></div>`);
  }

  const vp = a.validation_approach || {};
  const assumptions = arr(vp.riskiest_assumptions).length
    ? `<p><strong>Riskiest assumptions, and the cheapest test for each:</strong></p>` +
      vp.riskiest_assumptions.map((x) => `<div class="assumption"><span class="atype">${esc(x.type)}</span><div><strong>${esc(x.assumption)}</strong><br>Test: ${esc(x.test)}<br>Pass if: ${esc(x.pass_threshold)}</div></div>`).join("")
    : (arr(vp.assumptions_to_check).length ? `<p><strong>Assumptions to check first:</strong></p>${ul(vp.assumptions_to_check)}` : "");
  add(card("How to validate before you build", "Validation approach",
    ul(vp.cheap_tests) + `<p><strong>MVP scope:</strong> ${esc(vp.mvp_scope)}</p>` + assumptions));

  const m = a.metrics || {};
  add(card("What tells you it's working", v2 ? "Success metrics (HEART)" : "Success metrics",
    (m.primary_metric ? `<p><strong>Primary metric:</strong> ${esc(m.primary_metric)}${arr(m.heart_focus).length ? ` <span class="note-inline">(${esc(m.heart_focus.join(", "))})</span>` : ""}</p>` : "") +
    `<p><strong>Leading indicators</strong></p>${ul(m.leading_indicators)}<p><strong>Lagging indicators</strong></p>${ul(m.lagging_indicators)}` +
    (arr(m.guardrails).length ? `<p><strong>Guardrails (must not get worse)</strong></p>${ul(m.guardrails)}` : "")));

  const p = a.prioritization || {};
  if (v2) {
    add(`<div class="card"><div class="section-title">Where this ranks</div><div class="section-sub">RICE (Reach × Impact × Confidence ÷ Effort)</div>
      <div class="rice-grid">
        <div class="rice-cell"><div class="val">${esc(fmtNum(p.reach))}</div><div class="lbl">Reach / qtr</div></div>
        <div class="rice-cell"><div class="val">${esc(p.impact)}</div><div class="lbl">Impact (0.25 to 3)</div></div>
        <div class="rice-cell"><div class="val">${esc(Math.round(p.confidence))}%</div><div class="lbl">Confidence</div></div>
        <div class="rice-cell"><div class="val">${esc(fmtNum(p.effort))}</div><div class="lbl">Effort (person months)</div></div>
      </div>
      <div class="section-body"><p><strong>RICE score: ${esc(fmtNum(riceScore(p)))}</strong>. Scores only mean something next to other ideas on the same scale.</p>
      ${p.reach_basis ? `<p><strong>Reach basis:</strong> ${esc(p.reach_basis)}</p>` : ""}<p>${esc(p.reasoning)}</p></div></div>`);
  } else {
    const score = ((p.reach + p.impact + p.confidence) / Math.max(p.effort, 1)).toFixed(1);
    add(`<div class="card"><div class="section-title">Where this ranks</div><div class="section-sub">RICE-style prioritization (older scoring, 1 to 10)</div>
      <div class="rice-grid">
        <div class="rice-cell"><div class="val">${esc(p.reach)}</div><div class="lbl">Reach</div></div>
        <div class="rice-cell"><div class="val">${esc(p.impact)}</div><div class="lbl">Impact</div></div>
        <div class="rice-cell"><div class="val">${esc(p.confidence)}</div><div class="lbl">Confidence</div></div>
        <div class="rice-cell"><div class="val">${esc(p.effort)}</div><div class="lbl">Effort</div></div>
      </div><div class="section-body"><p><strong>Composite score: ${esc(score)}</strong> — ${esc(p.reasoning)}</p></div></div>`);
  }

  add(`<div class="verdict-wrap"><div class="stamp ${verdictClass(a.verdict)}">${esc(a.verdict)}</div></div>`);
  add(card("The call", a.evidence_quality && a.evidence_quality.level ? `Evidence quality: ${String(a.evidence_quality.level).toLowerCase()}` : "Verdict",
    `<p>${esc(a.verdict_reasoning)}</p>` +
    arr(a.guardrail_notes).map((n) => `<p class="note">${esc(n)}</p>`).join("") +
    (a.evidence_quality && a.evidence_quality.note ? `<p><strong>What this rests on:</strong> ${esc(a.evidence_quality.note)}</p>` : "") +
    (a.what_would_change_my_mind ? `<p><strong>What would change my mind:</strong> ${esc(a.what_would_change_my_mind)}</p>` : "")));

  content.appendChild(wrap);
  bindExportBar(wrap);
  renderPrdSection(wrap);
}

// ---------- PDF export bar ----------
function exportBarHtml(kind) {
  return `<div class="export-bar"><label class="author-lab">Prepared by <input id="pdfAuthor" type="text" maxlength="60" value="${esc(getAuthor())}" placeholder="Your name"></label><button class="new-case-btn" data-export="${esc(kind)}">Export PDF</button></div>`;
}
function bindExportBar(root) {
  root.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => {
    const input = document.getElementById("pdfAuthor");
    const author = input ? input.value.trim().slice(0, 60) : getAuthor();
    storageSet("author", author);
    exportPdf(b.dataset.export, author);
  }));
}

// ---------- PRD ----------
function renderPrdSection(wrap) {
  const a = current.analysis;
  if (current.prd) { wrap.appendChild(el(renderPrdHtml(current.prd))); bindPrdButtons(wrap); bindExportBar(wrap); return; }
  if (a.verdict !== "BUILD") return;
  const box = el(`
    <div class="card prd-cta">
      <div class="section-title">This one looks worth building</div>
      <div class="section-sub">Next step</div>
      <div class="section-body"><p>Turn this case into a first draft PRD: problem, goals, user stories with acceptance criteria, requirements, metrics, rollout and open questions. It only uses what is in this case, and anything unknown becomes an open question.</p></div>
      <div id="prdError"></div>
      <button class="primary" id="prdBtn">Turn this into a PRD →</button>
    </div>`);
  wrap.appendChild(box);
  document.getElementById("prdBtn").addEventListener("click", generatePRD);
}

async function generatePRD() {
  const btn = document.getElementById("prdBtn");
  const errBox = document.getElementById("prdError");
  errBox.innerHTML = "";
  btn.disabled = true;
  btn.innerHTML = '<span class="loading">Drafting the PRD <span class="dot"></span><span class="dot"></span><span class="dot"></span></span>';
  try {
    const a = current.analysis;
    const analysisForPrd = {
      customer_segment: a.customer_segment, value_assessment: a.value_assessment,
      four_risks: a.four_risks, validation_approach: a.validation_approach,
      metrics: a.metrics, verdict_reasoning: a.verdict_reasoning,
    };
    const r = await callAPI({
      prompt: PMB_PROMPTS.prd({
        ideaText: current.ideaText, productName: current.productName, questions: current.questions,
        answers: current.answers, researchContext: current.researchContext, analysisForPrd,
      }),
      json: true, maxTokens: 6500, timeoutMs: 65000,
    });
    const prd = parseJSONSafe(r.text, r.truncated);
    prd.generatedAt = new Date().toISOString();
    current.prd = prd;
    await saveCase();
    renderAnalysisView();
    const node = document.getElementById("prdDoc");
    if (node) node.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) {
    errBox.innerHTML = '<div class="error-banner">Something went wrong drafting the PRD. Try again. (' + esc(e.message) + ')</div>';
    btn.disabled = false;
    btn.innerHTML = "Turn this into a PRD →";
  }
}

function prdTable(head, rows) {
  if (!rows.length) return "";
  return `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function prdSection(title, body) { return body ? `<h3>${esc(title)}</h3>${body}` : ""; }

function renderPrdHtml(d) {
  const pr = d.problem || {};
  const req = d.requirements || {};
  const stories = arr(d.user_stories).map((s) => `<div class="story"><span class="prio">${esc(s.priority)}</span><div>${esc(s.story)}${ul(s.acceptance_criteria)}</div></div>`).join("");
  const body =
    `<p class="lead">${esc(d.one_liner)}</p>` +
    prdSection("Problem", `<p>${esc(pr.statement)}</p>${pr.who ? `<p><strong>Who:</strong> ${esc(pr.who)}</p>` : ""}${pr.why_now ? `<p><strong>Why now:</strong> ${esc(pr.why_now)}</p>` : ""}${pr.evidence && pr.evidence.length ? `<p><strong>Evidence</strong></p>${ul(pr.evidence)}` : ""}`) +
    prdSection("Goals", prdTable(["Goal", "Metric"], arr(d.goals).map((g) => [g.goal, g.metric]))) +
    prdSection("Non-goals", ul(d.non_goals)) +
    prdSection("Hypothesis", d.hypothesis ? `<p>${esc(d.hypothesis)}</p>` : "") +
    prdSection("Users", prdTable(["Persona", "Job story"], arr(d.users).map((u) => [u.persona, u.job_story]))) +
    prdSection("User stories", stories) +
    prdSection("Functional requirements", prdTable(["ID", "Requirement", "Priority"], arr(req.functional).map((r) => [r.id, r.requirement, r.priority]))) +
    prdSection("Non-functional requirements", ul(req.non_functional)) +
    prdSection("Success metrics", prdTable(["Metric", "Type", "Baseline", "Target", "How measured"], arr(d.success_metrics).map((m) => [m.metric, m.type, m.baseline, m.target, m.how_measured]))) +
    prdSection("Rollout", prdTable(["Phase", "Scope", "Exit criteria"], arr(d.rollout).map((r) => [r.phase, r.scope, r.exit_criteria]))) +
    prdSection("Risks", prdTable(["Risk", "Category", "Mitigation"], arr(d.risks).map((r) => [r.risk, r.category, r.mitigation]))) +
    prdSection("Open questions", ul(d.open_questions)) +
    prdSection("Dependencies", ul(d.dependencies));
  return `<div class="card prd" id="prdDoc">
    <div class="row"><div><div class="section-title">${esc(d.title || "PRD")}</div><div class="section-sub">Draft PRD · generated from this case</div></div>
    <div class="prd-actions"><button class="new-case-btn" data-export="prd">Export PDF</button><button class="new-case-btn" id="prdCopy">Copy as Markdown</button><button class="new-case-btn" id="prdDownload">Download .md</button></div></div>
    <div class="section-body">${body}<p class="note">Draft generated by AI from the answers and research in this case. Review every line, especially targets and scope, before sharing.</p></div></div>`;
}

function mdList(items) { return arr(items).map((x) => `- ${x}`).join("\n"); }
function mdTable(head, rows) {
  if (!rows.length) return "";
  const clean = (c) => String(c == null ? "" : c).replace(/\|/g, "/").replace(/\n/g, " ");
  return `| ${head.join(" | ")} |\n| ${head.map(() => "---").join(" | ")} |\n${rows.map((r) => `| ${r.map(clean).join(" | ")} |`).join("\n")}`;
}
function prdToMarkdown(d) {
  const pr = d.problem || {}, req = d.requirements || {};
  const out = [`# ${d.title || "PRD"}`, `_Draft · ${new Date(d.generatedAt || Date.now()).toLocaleDateString()}_`, d.one_liner || ""];
  const sec = (t, b) => { if (b) out.push(`## ${t}\n${b}`); };
  sec("Problem", [pr.statement, pr.who && `**Who:** ${pr.who}`, pr.why_now && `**Why now:** ${pr.why_now}`, arr(pr.evidence).length && `**Evidence**\n${mdList(pr.evidence)}`].filter(Boolean).join("\n\n"));
  sec("Goals", mdTable(["Goal", "Metric"], arr(d.goals).map((g) => [g.goal, g.metric])));
  sec("Non-goals", mdList(d.non_goals));
  sec("Hypothesis", d.hypothesis);
  sec("Users", mdTable(["Persona", "Job story"], arr(d.users).map((u) => [u.persona, u.job_story])));
  sec("User stories", arr(d.user_stories).map((s) => `- **[${s.priority}]** ${s.story}\n${arr(s.acceptance_criteria).map((c) => `  - ${c}`).join("\n")}`).join("\n"));
  sec("Functional requirements", mdTable(["ID", "Requirement", "Priority"], arr(req.functional).map((r) => [r.id, r.requirement, r.priority])));
  sec("Non-functional requirements", mdList(req.non_functional));
  sec("Success metrics", mdTable(["Metric", "Type", "Baseline", "Target", "How measured"], arr(d.success_metrics).map((m) => [m.metric, m.type, m.baseline, m.target, m.how_measured])));
  sec("Rollout", mdTable(["Phase", "Scope", "Exit criteria"], arr(d.rollout).map((r) => [r.phase, r.scope, r.exit_criteria])));
  sec("Risks", mdTable(["Risk", "Category", "Mitigation"], arr(d.risks).map((r) => [r.risk, r.category, r.mitigation])));
  sec("Open questions", mdList(d.open_questions));
  sec("Dependencies", mdList(d.dependencies));
  return out.filter(Boolean).join("\n\n") + "\n";
}

function bindPrdButtons(wrap) {
  const md = () => prdToMarkdown(current.prd);
  const copy = wrap.querySelector("#prdCopy");
  const dl = wrap.querySelector("#prdDownload");
  if (copy) copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(md()); copy.textContent = "Copied"; } catch (e) { copy.textContent = "Copy failed"; }
    setTimeout(() => { copy.textContent = "Copy as Markdown"; }, 1800);
  });
  if (dl) dl.addEventListener("click", () => {
    const name = (current.prd.title || "prd").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "prd";
    const url = URL.createObjectURL(new Blob([md()], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url; link.download = name + "-prd.md";
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
  });
}

function startNewCase() {
  current = newCase(currentMode);
  renderIntakeView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.getElementById("newCaseBtn").addEventListener("click", startNewCase);
document.getElementById("newCaseBtnTop").addEventListener("click", startNewCase);

initSession();

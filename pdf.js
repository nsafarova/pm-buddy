"use strict";
// Short PDF export. Builds a compact print layout and opens the browser's print dialog,
// where the person chooses "Save as PDF". No dependencies, nothing leaves the browser.
// Helpers (esc, arr, ul, safeUrl, renderPrdHtml, riceScore, fmtNum, el) live in app.js and are used at call time.

const PDF_SITE = "pm-buddy-app.vercel.app";

function pdfDate() {
  return new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

function pdfHead(label, title, meta) {
  return `<div class="pdf-head"><div class="pdf-brand">PM Buddy · ${esc(label)}</div><h1>${esc(title)}</h1><div class="pdf-meta">${meta.filter(Boolean).map(esc).join(" · ")}</div></div>`;
}
function pdfBlock(title, body) {
  return body ? `<div class="pdf-block"><div class="pdf-h">${esc(title)}</div>${body}</div>` : "";
}
function pdfP(label, text) {
  return text ? `<p>${label ? `<strong>${esc(label)}:</strong> ` : ""}${esc(text)}</p>` : "";
}
function pdfList(items, max) {
  const rows = arr(items).filter(Boolean).slice(0, max || 4);
  return rows.length ? `<ul>${rows.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
}
function pdfSources(c) {
  const src = arr(c.researchSources).slice(0, 5);
  if (!src.length) return c.researchNote ? `<div class="pdf-sources">${esc(c.researchNote)}</div>` : "";
  return `<div class="pdf-sources"><strong>Sources (web research):</strong> ${src.map((s) => esc(s.title)).join(", ")}</div>`;
}
function pdfFoot(extra) {
  return `<div class="pdf-foot">${esc(extra || "")}AI assisted draft made with PM Buddy (${PDF_SITE}). Claims marked as inferred or unverified should be checked before you rely on them.</div>`;
}

function buildCasePdf(c, author) {
  const a = c.analysis;
  const seg = a.customer_segment || {}, va = a.value_assessment || {}, vp = a.validation_approach || {}, m = a.metrics || {}, p = a.prioritization || {};
  const v2 = a.version === 2;
  const vClass = a.verdict === "BUILD" ? "build" : a.verdict === "DON'T BUILD" ? "dont" : "validate";

  const risks = a.four_risks
    ? `<div class="pdf-risks">${["value", "usability", "feasibility", "viability"].map((k) => {
        const r = a.four_risks[k] || {};
        const lv = String(r.level || "?").toLowerCase();
        return `<div class="pdf-risk"><div class="pdf-risk-h"><span>${k}</span><span class="pdf-lvl ${lv.includes("high") ? "high" : lv.includes("low") ? "low" : "med"}">${esc(lv)}</span></div><div>${esc(r.note)}</div></div>`;
      }).join("")}</div>`
    : "";

  const assumptions = arr(vp.riskiest_assumptions).length
    ? `<table class="pdf-table"><thead><tr><th>Type</th><th>Riskiest assumption</th><th>Cheapest test</th><th>Pass if</th></tr></thead><tbody>${vp.riskiest_assumptions.slice(0, 3).map((x) => `<tr><td>${esc(x.type)}</td><td>${esc(x.assumption)}</td><td>${esc(x.test)}</td><td>${esc(x.pass_threshold)}</td></tr>`).join("")}</tbody></table>`
    : pdfList(vp.assumptions_to_check, 3);

  const rice = v2
    ? `<div class="pdf-rice"><span><b>${esc(fmtNum(p.reach))}</b> reach / qtr</span><span><b>${esc(p.impact)}</b> impact</span><span><b>${esc(Math.round(p.confidence))}%</b> confidence</span><span><b>${esc(fmtNum(p.effort))}</b> person months</span><span class="pdf-score">RICE <b>${esc(fmtNum(riceScore(p)))}</b></span></div>`
    : "";

  const body =
    `<div class="pdf-verdict"><span class="pdf-stamp ${vClass}">${esc(a.verdict)}</span><span class="pdf-verdict-text">${esc(a.verdict_reasoning)}</span></div>` +
    rice +
    `<div class="pdf-cols">` +
      pdfBlock("Who it is for", pdfP("", seg.primary_segment) + pdfP("Job", seg.job_story) + pdfP("Today they", seg.current_alternative) + (seg.job_story ? "" : pdfP("Need", seg.underlying_need))) +
      pdfBlock("Why it could matter", pdfP("", va.worth_building) + (va.kano && va.kano.category ? pdfP("Kano", va.kano.category + ". " + (va.kano.implication || "")) : "")) +
    `</div>` +
    pdfBlock("What could sink it" + (a.four_risks ? " (Cagan's four risks)" : ""), risks || pdfList(va.key_risks, 3)) +
    pdfBlock("Riskiest assumptions and how to test them", assumptions) +
    `<div class="pdf-cols">` +
      pdfBlock("First version and cheap tests", pdfP("MVP", vp.mvp_scope) + pdfList(vp.cheap_tests, 3)) +
      pdfBlock("How you would know it works", pdfP("Primary metric", m.primary_metric) + pdfP("Leading", arr(m.leading_indicators).slice(0, 3).join("; ")) + pdfP("Guardrails", arr(m.guardrails).slice(0, 2).join("; "))) +
    `</div>` +
    pdfBlock("What this rests on", pdfP("Evidence", a.evidence_quality ? `${a.evidence_quality.level || ""}. ${a.evidence_quality.note || ""}` : "") + pdfP("What would change my mind", a.what_would_change_my_mind) + arr(a.guardrail_notes).map((n) => `<p class="pdf-note">${esc(n)}</p>`).join("")) +
    pdfSources(c);

  return `<div class="pdf">${pdfHead("Feature case", c.ideaText.slice(0, 140), [c.productName, pdfDate(), author ? "Prepared by " + author : ""])}${body}${pdfFoot()}</div>`;
}

function buildPrdPdf(c, author) {
  const node = el(renderPrdHtml(c.prd));
  const actions = node.querySelector(".prd-actions");
  if (actions) actions.remove();
  const bodyHtml = node.querySelector(".section-body").innerHTML;
  const title = c.prd.title || c.ideaText.slice(0, 80);
  return `<div class="pdf pdf-prd">${pdfHead("Product requirements draft", title, [c.productName, pdfDate(), author ? "Prepared by " + author : ""])}<div class="prd">${bodyHtml}</div>${pdfFoot("Draft PRD generated from a validated case. ")}</div>`;
}

function buildTeardownPdf(c, author) {
  const a = c.analysis;
  const s = a.snapshot || {}, pos = a.positioning || {}, j = a.journey || {}, g = a.growth_and_money || {}, m = a.metrics || {};
  const pairs = (items, k1, k2) => {
    const rows = arr(items).filter((x) => x && (x[k1] || x[k2])).slice(0, 3);
    return rows.length ? `<ul>${rows.map((x) => `<li><strong>${esc(x[k1])}</strong>${x[k2] ? ": " + esc(x[k2]) : ""}</li>`).join("")}</ul>` : "";
  };
  const opps = arr(a.opportunities).slice(0, 3).map((o, i) => `<div class="pdf-opp"><div class="pdf-opp-n">${i + 1}</div><div><strong>${esc(o.idea)}</strong><br>${esc(o.problem)} <em>Why it could work:</em> ${esc(o.why_it_could_work)} <em>Main risk:</em> ${esc(o.main_risk)}</div></div>`).join("");

  const body =
    pdfBlock("Snapshot", pdfP("", s.what_it_is) + pdfP("For", s.who_its_for) + pdfP("Core job", s.core_job) + pdfP("Business model", s.business_model) + pdfP("", s.stage_note)) +
    `<div class="pdf-cols">` +
      pdfBlock("How it wins", pdfP("", pos.value_prop) + pdfList(pos.differentiators, 3) + pairs(pos.alternatives, "name", "how_it_differs")) +
      pdfBlock("User journey", pdfP("Acquisition", j.acquisition) + pdfP("Activation", j.activation) + pdfP("Habit loop", j.habit_loop)) +
    `</div>` +
    `<div class="pdf-cols">` +
      pdfBlock("Strengths", pairs(a.strengths, "point", "why")) +
      pdfBlock("Weaknesses", pairs(a.weaknesses, "point", "why")) +
    `</div>` +
    pdfBlock("Growth and money", pdfP("Growth loops", arr(g.growth_loops).slice(0, 3).join("; ")) + pdfP("Pricing", g.pricing) + pdfP("North star", m.north_star)) +
    pdfBlock("What I would build", opps) +
    pdfBlock("Strategic take", pdfP("", a.strategic_take) + (a.evidence_quality && a.evidence_quality.note ? `<p class="pdf-note">${esc(a.evidence_quality.note)}</p>` : "")) +
    pdfSources(c);

  return `<div class="pdf">${pdfHead("Product teardown", c.productName + (c.focus ? ": " + c.focus : ""), [pdfDate(), author ? "Prepared by " + author : ""])}${body}${pdfFoot()}</div>`;
}

function exportPdf(kind, author) {
  const c = current;
  if (!c || !c.analysis) return;
  let html, label, topic;
  if (kind === "prd" && c.prd) { html = buildPrdPdf(c, author); label = "PRD"; topic = c.prd.title || c.ideaText; }
  else if (kind === "teardown") { html = buildTeardownPdf(c, author); label = "teardown"; topic = c.productName; }
  else { html = buildCasePdf(c, author); label = "case"; topic = c.ideaText; }
  const title = [author, "PM Buddy", label, String(topic || "").slice(0, 50)].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]+/g, " ");
  printHtml(html, title);
}

function printHtml(html, title) {
  let root = document.getElementById("printRoot");
  if (!root) { root = document.createElement("div"); root.id = "printRoot"; document.body.appendChild(root); }
  root.innerHTML = html;
  const prev = document.title;
  document.title = title;
  const done = () => { document.title = prev; root.innerHTML = ""; window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 60);
}

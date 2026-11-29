// Vercel serverless function: /api/generate
// Calls the Google Gemini API (free tier) and keeps the key on the server.
// Set GEMINI_API_KEY in Vercel project settings. Use a key from Google AI Studio
// that does NOT have billing enabled, so the free tier can never charge you.

const MODELS = [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"];
const DEFAULT_MAX_TOKENS = 3500;
const HARD_MAX_TOKENS = 7000;
const MAX_CHARS_PER_MESSAGE = 20000;
// Must stay under maxDuration in vercel.json (60s).
const TOTAL_BUDGET_MS = 55000;
const SHORT_ATTEMPT_MS = 20000;
const LONG_ATTEMPT_MS = 40000;

function toText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((b) => (b && typeof b.text === "string" ? b.text : "")).join("\n");
  }
  return "";
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("GEMINI_API_KEY is not set");
    return res.status(500).json({ error: "Server is missing GEMINI_API_KEY" });
  }

  const { messages, tools, json, maxTokens } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 10) {
    return res.status(400).json({ error: "Invalid request" });
  }

  const wantsSearch = Array.isArray(tools) && tools.some((t) => t && t.name === "web_search");
  const requested = parseInt(maxTokens, 10);
  const tokens = Math.min(Math.max(Number.isFinite(requested) ? requested : DEFAULT_MAX_TOKENS, 256), HARD_MAX_TOKENS);

  const generationConfig = {
    maxOutputTokens: tokens,
    thinkingConfig: { thinkingBudget: 0 },
  };
  // JSON mode makes the model return valid JSON. It is not combined with search grounding.
  if (json === true && !wantsSearch) generationConfig.responseMimeType = "application/json";

  const body = {
    contents: messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: toText(m.content).slice(0, MAX_CHARS_PER_MESSAGE) }],
    })),
    generationConfig,
  };

  // Only Google Search grounding can be turned on, nothing else passes through.
  if (wantsSearch) body.tools = [{ google_search: {} }];

  const started = Date.now();
  const perAttempt = tokens > DEFAULT_MAX_TOKENS ? LONG_ATTEMPT_MS : SHORT_ATTEMPT_MS;

  try {
    // Gemini can answer 503 (high demand). Try the next model in the list instead of waiting,
    // but never run past the total time budget.
    let upstream = { ok: false, status: 503 };
    let data = {};
    for (const model of MODELS) {
      const remaining = TOTAL_BUDGET_MS - (Date.now() - started);
      if (remaining < 8000) break;
      try {
        upstream = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(Math.min(perAttempt, remaining - 1000)),
          }
        );
        data = await upstream.json();
      } catch (e) {
        console.error("Gemini attempt failed", model, String(e));
        upstream = { ok: false, status: 503 };
        data = {};
        continue;
      }
      if (upstream.ok) break;
      console.error("Gemini attempt", model, upstream.status, JSON.stringify(data).slice(0, 300));
      if (![500, 503, 404].includes(upstream.status)) break;
    }
    if (!upstream.ok) {
      console.error("Gemini error", upstream.status, JSON.stringify(data).slice(0, 500));
      const status = upstream.status === 429 ? 429 : upstream.status === 503 ? 503 : 502;
      return res.status(status).json({ error: "Upstream error", detail: data && data.error && data.error.message });
    }

    const candidate = data.candidates && data.candidates[0];
    const parts = (candidate && candidate.content && candidate.content.parts) || [];
    const text = parts.map((p) => p.text || "").join("");

    // Sources used by search grounding, so the page can show where research came from.
    const sources = [];
    const chunks = candidate && candidate.groundingMetadata && candidate.groundingMetadata.groundingChunks;
    if (Array.isArray(chunks)) {
      for (const c of chunks) {
        const web = c && c.web;
        if (web && web.uri && !sources.some((s) => s.uri === web.uri)) {
          sources.push({ uri: web.uri, title: web.title || web.uri });
        }
      }
    }

    // Same shape the page already reads: { content: [{ type: "text", text }] }
    return res.status(200).json({
      content: [{ type: "text", text }],
      sources: sources.slice(0, 8),
      finishReason: (candidate && candidate.finishReason) || null,
    });
  } catch (err) {
    console.error("Gemini request failed", String(err));
    return res.status(502).json({ error: "Upstream request failed" });
  }
}

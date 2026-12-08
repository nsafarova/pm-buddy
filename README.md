# PM Buddy

An AI thinking partner for pressure testing feature ideas before you build them.

Enter a feature idea. PM Buddy asks three clarifying questions, researches the product on the web (with sources), then produces a structured case grounded in real PM frameworks: customer segment and job to be done, Cagan's four product risks, Kano, riskiest assumptions with cheap tests, HEART based metrics, a RICE score (Reach x Impact x Confidence / Effort), and a verdict (Build, Validate further, or Don't build). Verdict guardrails stop a BUILD stamp when value risk is high or RICE confidence is under 50%. If the verdict is Build, one click drafts a PRD you can copy or download as Markdown. Cases get pattern tags so you can spot recurring issues across ideas.

Built by Nikki Safarova as a solo project. Plain HTML and JavaScript with a small Vercel serverless function that calls the Google Gemini API on its free tier.

## Files

- `index.html`: landing page, name gate and styles
- `app.js`: app logic, rendering, PRD generation and export
- `prompts.js`: the framework grounded prompts (edit these to tune output quality)
- `api/generate.js`: serverless proxy to Gemini (JSON mode, Google Search grounding with sources)

## Run it

1. Get a free key from Google AI Studio. Do not enable billing on that key's project.
2. Import the repo into Vercel.
3. Add an environment variable named `GEMINI_API_KEY`. Optionally set `GEMINI_MODEL` (default `gemini-3.8-flash`, with automatic fallback to `gemini-3.6-flash` and `gemini-3.5-flash-lite` when busy).
4. Deploy.

The key stays on the server in `api/generate.js`. The browser never sees it. Cases are saved in the browser's localStorage, so they do not sync across devices.

## Notes

- Free tier prompts may be used by Google to improve its products, so do not enter anything confidential.
- The free tier has daily limits. If they are used up, the app shows an error until the limit resets.

## Teardown mode and PDF export

- **Product teardown**: pick a product (and optional focus), PM Buddy researches it with sources, then writes snapshot, positioning, journey, growth and money, strengths, weaknesses, metrics, three opportunities and a strategic take. Each opportunity has a "Validate this idea" button that opens a feature case.
- **Levels**: entry, working or senior depth changes how the analysis is framed.
- **Short PDFs**: feature case, PRD and teardown export to a one to two page PDF (PRD about three) through the browser print dialog, with an optional "Prepared by" name. Nothing leaves the browser.
- Files: `teardown.js` (teardown mode), `pdf.js` (print layouts).

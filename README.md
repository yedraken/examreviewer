# Exam Deep Review

Exam Deep Review turns exam mistakes into reviews you remember. You capture a missed question, work out why you lost the mark, write the rule that would have saved you, and the app schedules it for spaced repetition (FSRS). It also includes **Math-Index**: 30-second "when I see this → the move is" maths ideas, practised with recall cards and a 1 · 3 · 7 · 14 · 30-day cold re-solve ladder.

There are two ways to run it:

| Edition | AI | Data |
|---|---|---|
| **Hosted on Claude** ([open](https://claude.ai/artifact/E9U4dajtbYwFiqwK6UKiXa)) | Claude | Private to your Claude account, on phone and computer |
| **Local copy** (this repo, `node serve.mjs`) | DeepSeek, Gemini, OpenRouter, OpenAI, Anthropic API, Groq, Mistral, Ollama or any OpenAI-compatible API | Your browser on this computer (IndexedDB) |

Both run the same code. To move data between them, use Settings → Backup → Download backup in one and Restore in the other. Restore merges, and the newer edit of each item wins.

## Run it locally

You need Node.js 18 or newer. There are no dependencies to install.

```bash
node serve.mjs          # opens http://localhost:5317
```

On Windows you can double-click `start-windows.bat` instead, and on a Mac `start-mac.command`. Then choose a provider and model for each kind of call in **Settings → AI providers**:

- **Everyday:** tutor, tags, checks
- **Deep:** twin problems, "Think harder", card drafts
- **Images:** screenshots and PDFs

API keys stay in that browser. They are never written to backups, sync packets or exports. `serve.mjs` relays AI calls so browsers don't block them (CORS). It listens only on 127.0.0.1 and only forwards to known AI provider hosts. See [docs/local-copy.md](docs/local-copy.md) for details.

## What's in it

- **Capture:** paste screenshots, or load a whole exam PDF and let the AI find each question. Questions are triaged as wrong, guessed or slow.
- **Review studio**, in Express or Deep mode:
  - hypothesis before answer
  - root causes
  - trigger rules
  - a Socratic tutor
  - scratchpad (MathLive, code)
  - rubric and partial credit
  - distractor notes
  - twin problems checked by running Python (Pyodide)
- **Spaced repetition:** FSRS-7 via ts-fsrs 6, with a daily cap, leech handling, cram sessions and a pre-exam crunch.
- **Maths tab (Math-Index):**
  - a single index of ideas and missed maths exam questions
  - quick capture
  - re-solve ladder
  - stats
  - "What can I type?", a live plain-maths → LaTeX guide
- **Plain maths compiler** (`mathc.js`): `lim x->0 sin x / x`, `sum i=1 to n i^2`, `int from 0 to 1 x dx`, `n choose k`, `x in RR`, `[[a,b],[c,d]]` and more. Alt+M converts a field.
- **Anki:** text export with a dedicated note type, permanent GUIDs, and flag/studio links back into the app.
- **Bridge:** `edr-sync-v1` packets to and from a companion app ([docs/edr-sync-v1.md](docs/edr-sync-v1.md)).

## Layout

| Path | What |
|---|---|
| `index.html`, `*.js` | The app: plain ES modules with no build step |
| `ai.js` | AI provider layer: OpenAI-compatible, Gemini and Anthropic, with streaming and images |
| `mathc.js`, `mathguide.js` | Plain-maths compiler and syntax guide |
| `serve.mjs` | Local server and AI relay |
| `docs/` | Spec, bridge format, original blueprint |
| `tests/` | Compiler tests (`npm test`) and a mock AI server for manual testing |
| `legacy/nextjs/` | The earlier Next.js v1.0 app, kept as a fallback |

## Tests

```bash
npm test                 # compiler tests; the KaTeX render checks run if katex is installed
npm install katex && npm test
```

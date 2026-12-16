# Exam Deep Review

## Problem practice on desktop and Android

Open **Problem practice** from Home, Maths or Review. The new workspace is included in this repository and its Android build. The separately hosted Claude artifact is independent.

1. In **Roadmap**, start with the editable one-year maths plan or add your own ordered steps. Give each step a resource and an optional web link. Use **Suggest prerequisites** to get diagnostic exercises. Add a suggested topic before the current step or skip it.
2. Use **Add problems** to type a question, choose a photo or browse a PDF. Link a roadmap step and source. **Extract questions with vision** sends only the current page. Check symbols and uncheck **Keep this image** if a page contains answers. Save the problems you want. For detailed cropping across pages use the original Add → PDF flow, then open a saved question in practice.
3. In **Training**, choose 30 or 45 minutes before the first hint. The clock counts wall time until paused. Type plain maths with live preview, draw on the stylus pad or import photos. Pen only ignores finger drawing. Transcription appends editable text. Submit to freeze your attempt, request critique, compare solutions and record a correction.
4. In **Building**, ask for code or a prototype, compare alternatives and request checks immediately. Review and run any generated code yourself.
5. Rate a submitted attempt. Again returns tomorrow, Hard in three days and Good in a week, doubling after successful returns up to 90 days. Due reattempts hide earlier work and coaching until submission. This problem schedule is separate from FSRS flashcards. Review shows a link with the due count.

### Providers and data

In Settings → AI providers configure Everyday for text (for example DeepSeek) and Images for a vision-capable model. Coaching sends the question, current working and recent coaching messages, including any attached images, to your chosen provider. Image-bearing requests use Images. Review suggestions and transcriptions for errors. Manual practice and scheduling work without a key.

Work is stored separately per browser or Android installation. Settings → Backup exports attempts, attached local images and roadmap steps. Restore adds missing steps and preserves existing ones with matching IDs. Original PDFs stay in the importing browser or app and are excluded from backups. Keep your originals. API keys are excluded too.

### Android debug build

In GitHub Actions, open **Android APK**, choose a successful run and download **ExamReviewer-debug**. Extract the zip and install ExamReviewer.apk on Android 8 or later with a current System WebView. The app packages the web interface with Android file pickers. No desktop server is needed. PDF.js, KaTeX, remote fonts, FSRS and remote AI require connectivity. Android calls HTTPS providers directly, so choose one that permits browser requests. The desktop relay is unavailable on Android.

For a local build, set JAVA_HOME to JDK 17 or 21 and ANDROID_HOME to your SDK with platforms;android-35 and build-tools;35.0.0 installed. Run `npm test` and `npm run android` from the repository root. The script signs and verifies a debug APK with the local Android debug keystore. Fresh CI runners generate different debug keys. Back up before changing builds, as a signature change can require uninstalling the previous app and erasing its local data. Use a consistent private signing key for distribution.

Exam Deep Review turns exam mistakes into reviews you remember. You capture a missed question, work out why you lost the mark, write the rule that would have saved you, and the app schedules it for spaced repetition (FSRS). It also includes **Math-Index**: 30-second "when I see this → the move is" maths ideas, practised with recall cards and a 1 · 3 · 7 · 14 · 30-day cold re-solve ladder.

There are two ways to run it:

| Edition | AI | Data |
|---|---|---|
| **Hosted on Claude** ([open](https://claude.ai/artifact/E9U4dajtbYwFiqwK6UKiXa)) | Claude | Private to your Claude account, on phone and computer |
| **Local copy** (this repo, `node serve.mjs`) | DeepSeek, Gemini, OpenRouter, OpenAI, Anthropic API, Groq, Mistral, Ollama or any OpenAI-compatible API | Your browser on this computer (IndexedDB) |

To move shared question data between editions, use Settings → Backup → Download backup in one and Restore in the other. Restore merges, and the newer edit of each question wins.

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

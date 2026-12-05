# Exam Deep Review — v1.0

A local app for turning exam mistakes into spaced-repetition reviews: paste a screenshot or load a whole exam PDF, triage each question, write a hypothesis before seeing the answer, work through it with a Socratic AI tutor, and review it later on an FSRS schedule. All data lives as plain JSON files in a vault folder you control.

## Setup

Requires Node.js 20+ and Git.

```bash
npm install
cp .env.example .env.local      # then fill in keys and VAULT_PATH
npm run check-fsrs              # prints which FSRS version ts-fsrs is using (21 weights = FSRS-6, 34 = FSRS-7)
npm test                        # vault, review-log, stats, Anki formatting and Git-sync tests
npm run dev                     # open http://localhost:3000
```

### The vault
The vault folder is created on first use (`VAULT_PATH`). To sync between computers with Git:

```bash
cd ~/exam-vault
git init -b main
git remote add origin <your private repo URL>
```

Then use **Git sync** on the dashboard. The app writes `.gitattributes` with `srs/revlog.jsonl merge=union`, so reviews done on two machines merge without conflicts. If any other file conflicts, the sync stops, aborts the rebase, and lists the file.

Use either Git **or** a Google Drive/Dropbox folder for the vault — not a Git repo inside Drive/Dropbox.

### API keys
- **Vision** (OCR and finding questions on PDF pages): any OpenAI-compatible endpoint; OpenRouter by default. Set `VISION_MODEL` to a current Gemini Flash model id.
- **Tutor**: DeepSeek, `deepseek-v4-flash` (fast) and `deepseek-v4-pro` (deep). To turn on thinking mode for the deep model, put the parameter DeepSeek's docs give into `TUTOR_DEEP_EXTRA_BODY` as JSON.
- **Anki**: desktop Anki running with the AnkiConnect add-on (code `2055492159`). Calls go through the app's server, so no CORS setup is needed.

## What's in v1.0

| Area | What it does |
| --- | --- |
| **Add questions → Paste** | Ctrl/Cmd+V a screenshot (or upload). Optional second image for the mark scheme. "Read image with AI" fills the form; you check it, set result + confidence, save. |
| **Add questions → PDF** | Renders every page, AI finds each question's box, you triage on a keyboard grid (`1`–`4` result, `Shift+1`–`5` confidence, arrows), then it crops flagged questions at high resolution, OCRs them and creates review items. Mastered ones are kept only in the exam record (for calibration). |
| **Review studio** | Answer, mark scheme and tutor stay blurred until you write a hypothesis. Root-cause tags, objective, trigger rule, autosave. Subject modules: MCQ (click-sentence highlighting, Alt/right-click strikeout, distractor autopsy), Math (MathLive editor + notes), CS (CodeMirror in 5 languages, trace table, complexity fields). |
| **LaTeX autocomplete** | In any text box, type `\` + letters (`\fr`, `\int`, `\pmat`…), pick with Tab/Enter, then Tab jumps to the next empty `{}`. |
| **Tutor** | Streams from DeepSeek with the Socratic system prompt, your hypothesis, root causes and scratchpad. Subject-specific prompt chips. Fast/Deep toggle. |
| **Review queue** | FSRS scheduling via `ts-fsrs`. Exam triage only sets the first due date (no fake reviews in the log). Blindspots (wrong at confidence 4–5) come first. Interleave toggle shuffles topics and hides tags until you reveal. Keys: Space to reveal, `1`–`4` to rate. Review time is recorded. |
| **Dashboard** | Due count, blindspots, confidence calibration, points-lost-by-mistake-type chart, question list, Git sync, FSRS version check. |
| **Anki** | Send a question or its takeaway to Anki (image included, MathJax delimiters kept). Sending hands that card's scheduling to Anki so the two don't double-schedule. |
| **Sync safety** | One file per question and per card, sorted-key JSON, atomic writes with fsync, append-only review log. A card file broken by a merge is rebuilt by replaying its reviews. |

## Not built yet (from Part 7 of the blueprint)

- Twin-variant generator and the Pyodide/SymPy independent checker (v1.1)
- Pre-exam checklist generated from your top mistake types (the chart is there; the checklist isn't)
- Drag-a-box manual snipping on the PDF (paste a screenshot instead for now)
- Image occlusion, `.apkg` export, pulling Anki mobile reviews back in, pacing targets
- FSRS parameter optimisation (keep reviewing; the log is kept clean for it)

## Project layout

```
src/app/            pages + API routes (all API routes run on Node, local only)
src/lib/            vault-fs (files), srs-store + fsrs (scheduling), llm + ai-router + prompts,
                    anki-connect, git-sync, stats, schemas (zod), pdf-client, latex-snippets
src/modules/        subject cartridges: uworld-mcq, math, cs, general
src/components/     MathText (KaTeX), LatexTextarea, MathField (MathLive), TutorChat, ingest/*
tests/              node:test suites (run with npm test)
```

Never deploy this app publicly: its API routes read and write your disk and run `git`.

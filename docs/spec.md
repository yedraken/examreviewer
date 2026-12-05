# Exam Deep Review — Specification & Implementation

*Status as of 5 Dec 2026. **Main app: the web edition (v4: Math-Index, quick cards, rubric diff)**, published as a Claude artifact — used on phone (casual) and computer (main), data synced through the user's Claude account. The local **Next.js app (v1.0)** is frozen as a fallback for a fully local setup.*

---

## Part 1 — Specification

### Purpose
Turn exam mistakes into lasting fixes: capture a missed (or lucky, or slow) question, diagnose it at the right depth, fix the mental model, and review it on a spaced schedule — with the app catching you when you miss the same concept again.

### Core workflow
1. **Capture** — screenshot (question + optional mark scheme + optional shared context) or whole exam PDF. Source recorded; duplicates flagged.
2. **Triage** — Wrong / Right-unsure / Right-slow / Mastered + confidence 1–5 (+ first vs final answer for MCQ).
3. **Inbox** — every unreviewed question waits in a to-review inbox; blindspots first.
4. **Review at the right depth**
   - **Express (≈20 s):** answer visible, one-line takeaway, optional root cause → *Save card & next*. Default for ordinary slips.
   - **Deep (5–10 min):** default for blindspots (wrong at confidence ≥ 4), right-unsure and repeat offenders. Stage 1: only the question + "where did your logic break?". Stage 2: answer, explanation, root causes, objective, tabs (Tutor · Scratchpad · Distractors · Twin · Occlusion). Stage 3: sticky trigger-rule bar → *Create card & next*.
5. **Review queue** — FSRS-7; one card per question per day; guardrails below.
6. **Topic playbooks** — everything per tag on one page, with an AI cheat sheet built only from the user's own notes.

### Functional requirements

| Area | Requirement |
| --- | --- |
| Capture | Paste/upload; Claude OCR to Markdown + LaTeX, choices, mark scheme, context, 1–3 suggested tags, unreadable bits listed. User confirms. |
| PDF | Text-layer question detection; AI vision fallback (incl. context boxes); drag to draw question (green), mark-scheme (blue), shared-context (amber) boxes; context auto-copied to sibling parts (4a/4b/4c); keyboard triage grid. |
| Provenance | `source {name, form, externalId, page}` on every question; shown as a badge; remembered between captures. |
| Duplicates | Image difference-hash (≤5 bits), near-identical text (3-word-shingle Jaccard ≥ 0.8), or same source ID → warning on capture; skipped during PDF batch import. |
| Repeat offenders | On new non-mastered questions: earlier questions with rules in the same subject/tags are checked by Claude (quick tier) for the same concept/trap; tag-overlap fallback offline. Banner: "You wrote a rule for this N days ago on Q14 and still missed it" + inline rewrite of the old rule. Old question tracks `relapses`. |
| Answer switching | `choices[].first` + `picked` → dashboard: wrong→right, right→wrong, wrong→wrong, net points. Tutor asks why they switched. |
| Tutor | Socratic rules; streams; subject chips; "think harder" = complex tier. |
| Twins | New problem, same principle; verified by an independently written Python solver (Pyodide + SymPy) or a second independent solve; attempts capped (setting, 1–3). |
| Image occlusion | Masks → one card each. |
| Queue guardrails | **Sibling burying** (one card per question per day, re-solve before takeaway); **leeches** (4 × Again → paused, sent to studio for a rewrite); **Z undo / E edit / S suspend**; **daily cap** (overflow sorted by risk: blindspots, then lowest retrievability); interleaving; pace timer with "fastest method" hint and `over-pace` tag. |
| Sessions | **Cram** (any tags/results/blindspots/leeches; practice-only option leaves the schedule untouched); **Pre-exam crunch** (cards whose predicted recall on exam day < 85%, weakest first); topic-filtered due review. |
| Exam dates | Per exam, optional topics; dashboard countdown within 21 days; after the date, offer to **archive** its topics (excluded from reviews). |
| Reference sheets | `?` drawer, searchable line-by-line, text (LaTeX) + optional photo. **Not pre-filled** — the user pastes their exam's official sheet. |
| Search | Ctrl/Cmd+K across questions, rules, objectives, hypotheses, explanations, distractor notes, tutor chats, code/notes, sources, topics, cheat sheets, reference sheets. |
| Offline | Browser copy of the whole vault on every write; if the account store can't be reached, the app runs from it and pushes newer edits next time it opens online. Claude features say they need a connection. (The page itself must be opened online.) |
| Usage | Every Claude call counted per feature per device (today / 7 days). Batches above a threshold (default 8 calls) ask first. |
| Step 1 bridge | `edr-sync-v1` packets by paste (anywhere) or file; idempotent upsert by `originId`; app-only fields untouched; `extensions` preserved and shown as badges; reviews unioned. Spec: *EDR Bridge – edr-sync-v1.md*. |
| Export | Anki text file (images, occlusion baked in, suspended excluded); JSON backup/restore; sync packet export. |

### Math-Index (merged in v3)
| Area | Requirement |
| --- | --- |
| Quick idea (≤ 30 s) | Fields: book or course, page, question, category, **trigger** ("when I see this"), **move** ("the move is", the only required field), why I missed it, topics, optional photo. Last book remembered. Ctrl/Cmd+Enter saves and clears for the next idea. |
| Categories | Never saw the trick (Math-Index "Blindspot" — renamed to avoid clashing with "blindspot" = wrong-while-confident), Trap: domain or edge case, Concept gap, Slip: sign or calculation. Each maps to a root cause, so ideas feed the mistake-type chart and checklist. |
| Plain-maths compiler | Tokeniser + recursive-descent parser → LaTeX: `sin(x)/x` → \(\frac{\sin(x)}{x}\), `x^3/3!`, `e^-x^2`, `=>`, `|->`, `1/2x` vs `1/2 x`, phone Unicode (π ≤ ² − curly quotes). Conservative prose detection: Cauchy-Schwarz, AM-GM, x-axis, and/or, p. 294, $5 and $6, “Let a be positive” stay text. Anything with a backslash command is left alone, so converting twice changes nothing. |
| Preview & Alt+M | Every field previews the compiled result without changing what you typed; maths KaTeX can't render shows in red with the error. Alt+M (or the key row's “→ LaTeX”) commits: selection → \( … \), or the whole field. Works in every text field in the app. |
| Maths key row | On touch screens, a row of ( ) ^ _ / √ π θ ∞ ≤ ≥ ≠ → ± ∫ ∑ | ! sits above the keyboard. |
| Two kinds of practice | **Recall** (FSRS): see the trigger, name the move; wrap one step of the move in `[[ ]]` to hide just that step (cloze). **Cold re-solve**: back to the book from scratch on a 1 · 3 · 7 · 14 · 30-day ladder; “Got stuck” resets to day 1; after 30 days it repeats every 30 days, with an optional retire-after-N setting (default: never, as in the Math-Index spec). |
| Anki rules (all exports) | `\( \)` / `\[ \]` delimiters ($…$ converted), < and & escaped, `}}` written as `} }`, permanent GUID per card (re-import updates), Basic note type, subdeck per book/subject, tags `mathindex::<category>`, `book::<Book_Name>` plus topics. Ladder and schedules are not exported. LaTeX that won't render is listed after export. |
| Deletion markers | Deleting leaves a tombstone (id, originId, time) so offline merges, sync-packet imports and Math-Index imports can't resurrect it; Undo right after deleting. |
| Math-Index import | Tools → Import from Math-Index: tolerant reader for v2/v3/v1.0 vaults (common field names), upsert by `mathindex:<id>`, newest edit wins, deletions respected, re-solve step carried over when present. |
| Stats | Ideas by category and by book on the dashboard, plus ladder progress. |

Not brought over (separate products): the Android APK, the Anki add-on and the custom .apkg note type.

### Anki as the 5-second unlock step (v4)
| Area | Requirement |
| --- | --- |
| Split of work | Anki gets the unlock step; the app keeps the execution (full re-solve, twins, scratchpad, pace timer, ladder). Math → unlock step + condition; CS → pattern → invariant; written → rubric skeleton; MCQ → decision boundary; visual → occlusion. |
| Quick cards (`atom`) | Templates: Trigger → action, Discrimination, Rubric skeleton, Unlock step, Pattern → invariant, Custom. No word-guess clozes. Drafted from your own diagnosis — trigger rule, distractor autopsy, missed rubric points — or by Claude from that diagnosis (≤ 2 cards, ≤ 60-word answers). |
| Anti-bloat | Before a card is created, existing quick cards are checked (content-word overlap + shared tags). If one is close: **update existing** (same ID → Anki updates it, 0 extra reviews), **create separate**, or **skip**. Soft limit 2 cards per question. Express/Deep "card & next" goes through the same check. |
| ExamDeepReview note type | Fields `Prompt, Answer, Context, SourceRef, Subject, Links`; 60ch centred card, subject badge, MathJax, light/dark, collapsible “Show the original question”, footer links “Open in Studio / solve a twin” and “Flag this card”. Created once in Anki from the setup panel (copy front/back/CSS); exports use `#notetype:ExamDeepReview`, deck per course/exam, `card::<template>` tags, permanent GUIDs. Basic remains as a no-setup option. |
| Rewrite tray | Cards flagged with F in the queue, flagged from Anki (the card's link opens `#flag-<id>`), leeches, and **rote suspects** (≥ 5 reviews, last three Good/Easy in < 2.5 s). Actions: open studio / twin, rewrite card, clear. |
| Ownership | Setting: review quick cards (atom, takeaway, maths recall, occlusion) **in this app** or **in Anki** (hidden here). Re-solves, twins and the ladder always stay here. |
| Partial credit | Optional `marks {earned, max}` on capture and in Details. The mistake-type chart weights each question by marks lost when marks exist. New root cause: Exam technique (missed a rubric point). |
| Rubric diff | Mark scheme → checklist of creditable points (local splitter or Claude). Tick what you earned; set marks from it; missed points → trigger rule (+ exam-technique cause) and/or a Rubric-skeleton card. |

Not possible from a web page (needs AnkiConnect on your computer): creating the note type automatically, searching your Anki deck, reading Anki flags or reviews back. The app is the only card factory, so it checks its own cards instead, and the Anki card's flag link replaces reading flags.

### Non-functional
- Neutral UI, colour only for meaning (rose wrong/blindspot, amber unsure, sky slow, emerald verified/mastered); question text ≤ 68 ch; bottom tab bar on phones; long-press to strike a choice on touch.
- All user/AI text rendered as text; KaTeX renders math only.
- Writes are serialised per document; one document per question/card; review log batched per day.

---

## Part 2 — Implementation (web edition v2)

**Files (ES modules, no build step):**

| File | Role |
| --- | --- |
| `index.html` | Shell, nav, all CSS |
| `main.js` | Boot: capabilities, load, FSRS, routes, global keys (Ctrl/Cmd+K, `?`), packet paste, online/offline |
| `core.js` | DOM helpers, constants, store (account db + browser copy + offline merge), images, FSRS adapter + fallback, retrievability, card state, Claude wrapper with usage counter, confirm dialog, stats, inbox, router |
| `ui.js` | KaTeX rendering, LaTeX autocomplete textarea, question view (context, highlights, strike-out, long-press), badges, segmented controls |
| `home.js` | Dashboard: inbox/due actions, exam banners, tiles, calibration, mistake types, answer switching, checklist, topics, question list |
| `add.js` | Screenshot capture, PDF pipeline, duplicate check, source, `createQuestion` |
| `studio.js` | Express / Deep stages, leech + repeat banners, details, tutor, scratchpad, distractors, twin tab |
| `queue.js` | Queue builder (due/topic/cram/crunch, burying, cap), reviewing with undo/edit/suspend, leeches, pace |
| `topics.js` | Topic index, tag suggestions, topic playbook + cheat sheet |
| `tools.js` | Settings, exam dates, paused cards, usage, bridge UI, Anki export, backup |
| `palette.js` | Search palette, reference drawer |
| `bridge.js` | Packet parse/import/export |
| `mathc.js` | Plain-maths → LaTeX compiler, prose detection, `$` conversion, cloze-safe Anki text |
| `cards.js` | Quick-card templates, drafting, anti-bloat offer, cards tab, rewrite tray, flag route, Anki note type (fields, templates, CSS) |
| `ideas.js` | Quick-idea capture, idea studio, recall/cloze and ladder cards, idea stats, Math-Index import |
| `repeat.js` | Image hash, duplicate finder, repeat-offender check |
| `twins.js` | Twin generation + verification (Pyodide worker), occlusion editor/view |

**Platform:** `sample` (Claude, images), `db` + `user` (private per-person store at `data/users/<id>/vault/{questions,cards,exams,playbooks,revlog}`), `assets` (images), `downloads`.

**Libraries (CDN):** KaTeX 0.16.11 · ts-fsrs 6.0.1 (FSRS-7 via `DefaultScheduler`) · pdfjs-dist 4.10.38 · MathLive 0.101.0 · Pyodide 0.26.4.

**Key data**
- Question: `id, originId?, number, domain, triage, confidence, tags, source, extensions, stem, context{text,image}, choices[{label,text,correct,picked,first,struck,note}], scheme, image, imgHash, hypothesis, objective, trigger, rootCauses, depth, reviewedAt, repeat{matches[{qid,why}]}, relapses[], highlights, occlusions, twins, thread, scratch, examId`
- Idea (a question with `kind: 'idea'`): `trigger, move, why, category, source{name: book, page}, number, tags, image` (`confidence: null`, excluded from calibration)
- Card: `id (<qid>-retest|-cloze|-occN|-recall|-ladder), qid, kind, fsrs{…dueAt, lastReviewAt, stability…}, ladder{step, cleanAtTop}, againCount, leech, suspended, retired, updatedAt`
- Quick card: `{id: <qid>-atomN, kind: 'atom', template, prompt, answer, fsrs, alsoFrom[], flag{reason, at}, roteClearedAt}`
- Question additions: `marks{earned, max}`, `rubric[{text, got}]`
- Settings additions: `atomicOwner ('app'|'anki')`, `ankiNoteType ('edr'|'basic')`
- Tombstone: `{id, originId, deletedAt}`
- Review log: one doc per day `{entries:[{cardId, grade, reviewedAt, elapsedMs, source, device, session?, twin?}]}`
- Settings: `retention, dailyCap, pace{}, interleave, deadlines[{id,name,date,tags,archived}], archivedTags[], twinAttempts, confirmAbove, checklist`

**Retrievability:** the FSRS model's forgetting curve when available, else `(1 + 19/81 · t/S)^-0.5`.

### Verification
- v4 preview walkthrough, no script errors: express “card & next” → new-card dialog; a second, similar question → “You already have a card on this” → update existing (export then has 2 cards, not 3); repeat-offender banner on the second question; rubric split into 4 points, ticked 2, rubric card; quick card in the queue; F → rewrite tray; ExamDeepReview export with 9 columns per row and studio/flag links; owner = Anki hides quick cards from the queue.
- Compiler: 8 Node test groups pass — every row of the Math-Index “problems found in v3.0” table, the prose cases, maths inside sentences, idempotency, negative fractions, bracketed spaces, and every compiled case rendering in KaTeX.
- Preview walkthrough (v3), no script errors: quick idea with Alt+M, book remembered, idea studio, recall card with cloze reveal, Math-Index import twice (2 new, then 2 unchanged; the deleted item skipped), Anki export (GUID, deck and mathindex tags present), cram includes ideas, delete + undo, phone layout.
- Every module syntax-checked; every import resolves; TypeScript checker finds no undefined names.
- Preview walkthrough with no script errors: express save → next; deep stages; repeat-offender banner; distractor tab; queue rate → undo → rate → edit → suspend; cram modal + session; topics and topic page; search palette; reference drawer; bridge import twice (second run: unchanged, 0 duplicate reviews); dashboard; phone layout with bottom tabs.
- **Not yet verified live** (blocked in the preview): anything calling Claude (OCR, tutor, repeat checks with AI, twins, cheat sheets, tags) and anything loaded from a CDN (FSRS-7, PDF reader, Pyodide, MathLive, KaTeX). The preview ran the fallback scheduler.

## Part 3 — Limits & next steps
- Can't reach desktop Anki (no AnkiConnect); use the export file.
- Offline needs the page opened once online; images stored as account files may not show offline.
- Deleting a question while offline can be undone by the next online merge.
- Next: first live session (one screenshot, one PDF, one twin, one packet from the Step 1 app); then v2.0 candidates — prerequisite concept graph, voice teach-back.

## v5: Other AI providers (local copy)

- **Why there are two editions.** The Claude-hosted page runs in a sandbox that can only reach Claude, so it always uses Claude. The local copy (`edr-local/`, started with `node serve.mjs`) runs the same ES modules on `http://localhost:5317`, and there every AI call can go to another provider.
- **`ai.js`** contains the presets: DeepSeek, Gemini, OpenRouter, OpenAI, Anthropic, Groq, Mistral, Ollama, and a custom OpenAI-compatible endpoint. There are three wire formats: OpenAI chat completions, Gemini `streamGenerateContent?alt=sse` and Anthropic Messages. All three stream over SSE, send images (downscaled to JPEG at 1600 px or less) and support AbortSignal. `callProvider` behaves like `sample()`: it resolves `{text, truncated}`, streams through `onText`, and rejects with `{code, message, text?}`. `parseJsonLoose` mirrors how `sample.json` reads JSON.
- **Routes.** A call with images goes to the images route, `modelTier:'complex'` or `route:'deep'` goes to the deep route, and anything else goes to the everyday route. A route with no provider set falls back to Claude when Claude is available. `core.ask/askJson` remove `route` before calling Claude's `sample()`.
- **Keys** are stored in `localStorage['edr-ai-v1']` on that device only. They never go into the vault, backups, packets or exports.
- **Relay.** `serve.mjs` is a zero-dependency Node server for Node 18+. It listens on 127.0.0.1 and refuses requests whose Host or Origin isn't localhost. `/__edr_proxy?u=` forwards only to an allowlist of AI hosts and to `localhost`; `EDR_EXTRA_HOSTS` adds hosts. Responses are streamed through unchanged.
- **Local storage.** The browser copy is kept in IndexedDB, with localStorage as the fallback. Downloads are ordinary `<a download>` links.
- **Moving data.** Backups can include uploaded image files as inline images. Restore merges item by item and the newer `updatedAt` wins. Reviews are matched on card plus ISO timestamp.
- **UI.** The assistant is called "Claude" on the hosted page and "AI" in the local copy. Settings → AI providers gives a provider, model, key and base URL per route, plus Test (the images test sends a picture of "427"), List models, Same as everyday and Clear.
- **Tests.** A mock server provides all three wire formats. Results: streaming, multi-turn, images, JSON in a fence, a 401 maps to the `auth` error, model listing, backup download, IndexedDB persistence across reload, merge restore that leaves newer local edits alone, and the simulated hosted page still answering through Claude when provider settings exist.

## v6: Maths page (Math-Index merged) and plain-maths syntax guide

- **The Maths tab** (`maths.js`, `#maths`) is now the home of Math-Index inside the app. It has four parts:
  - **Index:** every maths idea and every missed Mathematics exam question in one searchable list, filtered by kind, category and book. Each row shows when its next cold re-solve is due.
  - **+ Quick idea:** the 30-second capture.
  - **What can I type?:** the live converter plus the full syntax guide.
  - **Stats:** ideas by category and book, and missed maths questions by cause.
- **Practise maths** reviews only maths cards. The Review page also has a *Maths only* chip (`session.queue.maths`).
- **From exam question to idea.** On a Mathematics question, in Express or Deep mode, "Keep the unlock step as a maths idea" creates a linked idea. It fills in book, page, number, category (from the root cause), a trigger taken from "When I see…", the move (from the objective) and why (from the hypothesis). The two link both ways (`q.ideaId`, `idea.fromQ`).
- **Plain maths everywhere it's safe.** `plainOn(q)` is true for ideas and Mathematics questions, or for every question if Settings → Maths sets "Every question". When it is on, the stem, choices, scheme, objective, trigger, atom cards, previews and Anki export all compile plain maths. Vignette and MCQ text such as "BP 120/80" stays as it is.
- **Tools under every maths field:** *Σ Insert* (templates with □ boxes, where Tab and Shift+Tab move between boxes, plus symbols), *→ LaTeX (Alt+M)*, and *? What can I type*. The last opens Reference → Maths syntax. Pressing "Use" on any row there inserts it into the field you were last typing in.
- **Compiler additions** (`mathc.js`). All are covered by tests, and every output is checked to render in KaTeX.
  - `lim x->0`, `lim (x->0)`, and one-sided limits `0+` / `0^-`
  - `sum i=1 to n`, `int from a to b`
  - `n choose k`
  - `x in RR` (also NN, ZZ, QQ, CC) and `f: RR -> RR`
  - `subseteq`, `cup`, `cap`, `mod`, `forall`, `exists`
  - `vec`, `hat`, `bar`, `dot`, `tilde`
  - `floor()`, `ceil()`, `norm()`
  - matrices `[[a,b],[c,d]]`
  - `a_(i,j)`, `...`, and a thin space before `dx`
  - `partial f / partial x`, `d^2y/dx^2`
- **Prose detection** now picks up a word-initial bracket glued to maths, such as `(1 - cos x)/x^2`, and connector words like `to`, `choose`, `mod` and `in ℝ` between maths. "I went to the shop", "We choose a team" and "x in the set" stay text.
- The guide's examples are compiled live by the same compiler, so the guide cannot drift from what the app actually does.

# Exam Deep-Review & Mastery App — Master Implementation Blueprint (Corrected, Dec 2026)

> [!IMPORTANT]
> **Purpose of This Document:** A self-contained engineering specification you can follow step-by-step to build the app yourself (or feed directly into an AI coding agent milestone-by-milestone), followed by **Part 7: Prioritised Improvements** ranked by learning value and engineering practicality.

> [!NOTE]
> **What changed in this revision**
> 1. DeepSeek model names updated: `deepseek-chat` / `deepseek-reasoner` were retired on 2026-07-24. Use `deepseek-v4-flash` / `deepseek-v4-pro`. All model names now come from env vars.
> 2. FSRS code rewritten against the documented `ts-fsrs` API (`fsrs()`, `createEmptyCard()`, `scheduler.next()`). FSRS-7 support must be confirmed for the version you install (see Part 6).
> 3. Triage no longer writes fake reviews into the revlog; it only sets the first due date.
> 4. Sync fixes: `merge=union` for `revlog.jsonl`, one file per card, real sorted-key JSON, directory fsync, and "don't put a Git repo inside Dropbox/Drive".
> 5. Only one PDF library (`pdfjs-dist`); `react-pdf` removed to avoid duplicate pdf.js worker versions.
> 6. The Pyodide verifier now checks answers independently instead of running the model's own asserts.
> 7. Unsourced "% confidence" figures and effect sizes in Part 7 replaced with priority tiers and named research.

---

## Part 1: Project Setup, Packages & Directory Structure

### 1. Initialize Project & Dependencies
Run a single Next.js (App Router + TypeScript) project locally. Next.js gives you both the interactive browser UI and local Node.js API routes (`/api/vault/*`, `/api/git-sync`, `/api/vision`, `/api/tutor`) that read/write directly to your vault folder.

```bash
npx create-next-app@latest exam-deep-review --typescript --tailwind --eslint --app --src-dir
cd exam-deep-review

# Core SRS, Math (KaTeX + MathLive), PDF (pdf.js only), Code & Icons
npm install ts-fsrs katex mathlive pdfjs-dist \
  @uiw/react-codemirror @codemirror/lang-python @codemirror/lang-cpp @codemirror/lang-javascript \
  shiki lucide-react jszip sql.js zod nanoid
```

Notes:
- **Do not also install `react-pdf`.** It bundles its own `pdfjs-dist`; two copies cause "API version does not match Worker version" errors. Use `pdfjs-dist` directly with a small `<canvas>` wrapper component.
- **`react-katex` dropped** — call `katex.render()` / `renderMathInElement` from `katex/contrib/auto-render` directly; it supports the `\( \)` / `\[ \]` delimiters you need.
- **Parameter optimizer (optional, later):** FSRS parameter optimization is implemented in the Rust `fsrs-rs` crate. Before relying on any npm binding of it, confirm on npm that the package exists, is maintained, and supports the same FSRS version as your scheduler. Until then, keep the revlog clean (Part 2) so you can optimize later with any tool.
- **API routes that touch the disk or run `git`** must use the Node runtime: add `export const runtime = 'nodejs';` to each route file. This app is local-only — never deploy these routes publicly.

### 2. Recommended Codebase + Vault Layout

```text
exam-deep-review/                    <-- Application Source Code
├── .env.local                       <-- API keys + model names (NEVER inside the synced vault)
├── src/
│   ├── app/
│   │   ├── page.tsx                 <-- Dashboard (due queue, exam triage stats)
│   │   ├── ingest/page.tsx          <-- Dual PDF Viewer (Auto-Split Grid + Manual Snip)
│   │   ├── review/[id]/page.tsx     <-- Split-Pane Deep-Review Studio
│   │   ├── srs/page.tsx             <-- Daily FSRS Player + Twin Variant Generator
│   │   └── api/
│   │       ├── vault/route.ts       <-- Local filesystem CRUD + atomic writes
│   │       ├── git-sync/route.ts    <-- git add / commit / pull --rebase / push on vault
│   │       ├── vision/route.ts      <-- Stage 1 OCR / PDF bounding-box router
│   │       └── tutor/route.ts       <-- Stage 2 DeepSeek V4 streaming Socratic chat
│   ├── modules/                     <-- Pluggable Subject Cartridges
│   │   ├── registry.ts              <-- SubjectModule interface & dynamic loader
│   │   ├── uworld-mcq/              <-- Highlighter, Alt+Click strikethrough, Distractor table
│   │   ├── math/                    <-- MathLive + \latex autocomplete + KaTeX preview
│   │   └── cs/                      <-- CodeMirror scratchpad + Dry-run & Big-O widgets
│   └── lib/
│       ├── fsrs.ts                  <-- ts-fsrs wrapper (scheduler + triage seeding)
│       ├── stable-json.ts           <-- Sorted-key JSON serializer for clean diffs
│       ├── anki-connect.ts          <-- Localhost:8765 push + .apkg ZIP/SQLite builder
│       ├── ai-router.ts             <-- Provider/model config
│       └── vault-index.ts           <-- In-memory index over vault JSON files

~/exam-vault/                        <-- Portable Data Vault (Git repo OR Drive/Dropbox — not both)
├── .gitattributes                   <-- srs/revlog.jsonl merge=union
├── vault.config.json                <-- Desired retention (e.g. 0.90), Anki deck mappings
├── exams/
│   └── ex_2026_uworld_block4/
│       ├── exam.json                <-- Triage grid summary (Q1..Q40 statuses)
│       └── source.pdf               <-- Original PDF (if uploaded)
├── questions/
│   ├── q_91af2c.json                <-- Stem, LaTeX, root cause, chat log
│   └── assets/
│       ├── q_91af2c_stem.png        <-- High-DPI question/diagram crop
│       └── q_91af2c_work.png        <-- Photo/snip of your handwritten attempt
└── srs/
    ├── cards/
    │   └── c_91af2c_cloze.json      <-- One file per card (current FSRS state)
    ├── revlog.jsonl                 <-- Append-only review history (1 line per real review)
    └── fsrs.params.json             <-- Optimized weights + the FSRS version they belong to
```

---

## Part 2: Core Data Schemas & Sync-Safe Local Vault

### 1. TypeScript Schemas (`src/types/vault.ts`)

```typescript
export type TriageStatus = 'wrong' | 'right_unsure' | 'right_slow' | 'mastered';
export type DomainModule = 'uworld_mcq' | 'math' | 'cs' | 'general';
export type RootCause =
  | 'conceptual_gap'
  | 'misread_stem'
  | 'calculation_or_bug'
  | 'lucky_guess'
  | 'inefficient_method'
  | 'formula_forgotten';

export interface QuestionItem {
  id: string;                        // e.g. "q_91af2c"
  examId?: string;
  questionNumber: string;            // e.g. "Q14" or "Q3b"
  domain: DomainModule;
  triageStatus: TriageStatus;
  confidenceAtAttempt: 1 | 2 | 3 | 4 | 5;
  tags: string[];                    // e.g. ["cardiology", "dp-trees", "eigenvalues"]

  // Dual Representation: Visual Crop + Structured Markdown/LaTeX
  stemImageRelPath?: string;         // "questions/assets/q_91af2c_stem.png"
  stemMarkdownLatex: string;         // Uses \( ... \) and \[ ... \] delimiters
  choices?: {                        // Populated for UWorld / MCQ items
    label: string;                   // "A" | "B" | "C" | "D" | "E"
    text: string;
    isCorrect: boolean;
    userSelected?: boolean;
    struckThrough?: boolean;
    distractorNote?: string;         // Why this trap is wrong / tempting
  }[];
  highlights?: { start: number; end: number }[]; // Character offsets into stemMarkdownLatex
  markSchemeLatex?: string;

  // Deep Review Outputs
  rootCauses: RootCause[];
  preSolutionHypothesis?: string;    // Blind guess of what went wrong, before seeing the answer
  educationalObjective?: string;     // Bold 1-sentence UWorld-style takeaway
  mentalTriggerRule?: string;        // "When I see [X], immediately check [Y]"
  socraticThread: { role: 'user' | 'assistant'; content: string; model?: string }[];
  createdAt: string;
  updatedAt: string;
}

export type CardKind = 'concept_cloze' | 'problem_retest';

export interface VaultCard {
  id: string;                        // e.g. "c_91af2c_cloze"
  questionId: string;
  kind: CardKind;
  fsrs: unknown;                     // Serialized ts-fsrs Card (dates as ISO strings)
  scheduler: 'app' | 'anki';         // Which system owns scheduling for this card (see Part 7 #7)
}

export interface RevlogEntry {
  cardId: string;
  grade: 1 | 2 | 3 | 4;              // Again / Hard / Good / Easy
  reviewedAt: string;                // ISO timestamp
  source: 'app' | 'anki';
  device: string;                    // e.g. "laptop", "desktop" — makes duplicate detection easy
}
```

### 2. Sync-Safe Vault Rules (Git, or Google Drive / Dropbox)

> [!TIP]
> Cloud sync clients (Google Drive, Dropbox) can corrupt files if an app writes partial streams, and they are not safe for `.git` directories. **Pick one sync method per vault:** either a Git repo (recommended — you get history and merges) or a Drive/Dropbox folder. Do not put a Git repo inside a Drive/Dropbox folder.

These five rules apply either way:

1. **One file per question and per card** (`questions/q_<id>.json`, `srs/cards/c_<id>.json`). Editing Question 5 never touches Question 6, and reviewing one card never rewrites every other card.
2. **Stable, sorted-key JSON.** `JSON.stringify(data, null, 2)` does **not** sort keys. Use a small helper so diffs stay minimal:
   ```ts
   // src/lib/stable-json.ts
   export function stableStringify(value: unknown): string {
     const sort = (v: unknown): unknown =>
       Array.isArray(v) ? v.map(sort)
       : v && typeof v === 'object'
         ? Object.fromEntries(Object.keys(v as object).sort().map(k => [k, sort((v as any)[k])]))
         : v;
     return JSON.stringify(sort(value), null, 2) + '\n';
   }
   ```
3. **Atomic temp-write + rename.** Write `q_91af2c.json.tmp`, `fsync` the file handle, `fs.rename` it over `q_91af2c.json`, then `fsync` the parent directory (on POSIX) so the rename itself survives a crash:
   ```ts
   import { open, rename } from 'node:fs/promises';
   import path from 'node:path';

   export async function atomicWrite(file: string, data: string) {
     const tmp = `${file}.tmp`;
     const fh = await open(tmp, 'w');
     try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
     await rename(tmp, file);
     if (process.platform !== 'win32') {
       const dir = await open(path.dirname(file), 'r');
       try { await dir.sync(); } finally { await dir.close(); }
     }
   }
   ```
4. **Append-only `revlog.jsonl` with a union merge driver.** Every real review appends one JSON line. On its own, Git will still flag a conflict when two machines both append to the end of the file. Fix it once in the vault:
   ```text
   # .gitattributes (vault root)
   srs/revlog.jsonl merge=union
   ```
   With `merge=union`, Git keeps both machines' lines. Because each line carries `reviewedAt` and `device`, sort by time when you read the file, and de-duplicate on `(cardId, reviewedAt, device)`.
   After a merge, a card's current state may be out of date (both machines updated `c_<id>.json`). Treat the revlog as the source of truth: on conflict in a card file, rebuild that card by replaying its revlog entries.
5. **1-Click Git Sync Endpoint (`/api/git-sync/route.ts`).** Run these in order inside `VAULT_PATH`, stopping at the first failure:
   - `git add -A`
   - `git diff --cached --quiet || git commit -m "vault sync: <ISO-timestamp>"`
   - `git pull --rebase --autostash`
     - If this fails (a real conflict), run `git rebase --abort` and return the conflicting file list to the UI. Never leave the vault mid-rebase.
   - `git push`

   Use `execFile('git', [...args], { cwd: VAULT_PATH })` (not a shell string) so file names can't inject commands.

---

## Part 3: Dual PDF & Image Ingestion Pipeline

```mermaid
flowchart TD
    PDF["Exam PDF / Screenshot"] --> Mode{"Choose Ingestion Mode"}
    Mode -->|"Mode A: Full Paper"| Auto["Render Pages (150 DPI) -> Vision Bounding-Box Pass"]
    Auto --> Grid["Exam Summary Triage Grid (Mark Wrong / Right-Unsure / Slow)"]
    Grid --> Crop["High-DPI Crop (300 DPI) of Flagged Questions Only"]
    Mode -->|"Mode B: Quick Snip / Ctrl+V"| Snip["Drag Box on PDF Canvas or Paste Clipboard Image"]
    Snip --> Crop
    Crop --> OCR["Vision OCR -> Structured JSON (Markdown + LaTeX + Choices)"]
    OCR --> Check["User confirms / edits OCR text before saving"]
```

### Mode A: AI Auto-Split & Triage Grid Implementation
1. **Render Page Thumbnails:** Use `pdfjs-dist` on an offscreen `<canvas>` at `scale: 1.5` and export JPEG data URLs per page. Set `GlobalWorkerOptions.workerSrc` to the worker file from the same `pdfjs-dist` version.
2. **Vision Layout Detection Prompt (Gemini Flash-class model):**
   Gemini models return normalized `0..1000` bounding boxes as `[ymin, xmin, ymax, xmax]`. Ask for strict JSON and validate it with `zod` before use:
   ```json
   {
     "questions": [
       { "number": "Q1", "page": 1, "box_2d": [110, 65, 430, 935], "inferredDomain": "math" },
       { "number": "Q2", "page": 1, "box_2d": [455, 65, 890, 935], "inferredDomain": "cs" }
     ]
   }
   ```
   Handle questions that span two pages: allow multiple boxes per question number and stitch the crops vertically.
3. **Triage Summary Screen:** Render a compact grid of `Q1..QN`. Keyboard shortcuts (`1` = Wrong, `2` = Right-Unsure, `3` = Right-Slow, `4` = Mastered) let you get through a 40-question exam in well under a minute. Also capture the 1–5 confidence rating here (it powers Part 7 #2).
4. **Selective High-Res Crop:** For every non-mastered item, re-render that PDF page at `scale: 3.0` and slice the pixel rectangle:
   - `x = (xmin / 1000) * canvas.width`
   - `y = (ymin / 1000) * canvas.height`
   - `w = ((xmax - xmin) / 1000) * canvas.width`
   - `h = ((ymax - ymin) / 1000) * canvas.height`
   Add a small padding (≈1–2% of page size) so tight boxes don't clip subscripts or diagram labels.

### Mode B: Interactive Snip + `Ctrl+V` Paste
- Attach a global `window.addEventListener('paste', ...)` listener so screenshots from **UWorld**, **LeetCode**, or lecture videos (`Win+Shift+S` / `Cmd+Shift+4`) immediately open the Triage & OCR drawer.
- On the PDF viewer, overlay an SVG/HTML selection layer supporting **two color-coded drag boxes**:
  - **Green Box:** Question Stem (+ Choices/Diagram)
  - **Blue Box:** Mark Scheme / Official Explanation (can come from a second open PDF)

> [!NOTE]
> Check your question bank's terms of use before storing its content. Keep the vault private.

---

## Part 4: Split Vision + DeepSeek AI Router

### 1. Why Split Vision and Reasoning?
- **Vision OCR (a Gemini Flash-class or Qwen-VL-class model):** Reads images, handwritten algebra, tables, and code screenshots once at ingestion time, saving plain text/LaTeX into `q_<id>.json`. Always show the OCR result for a quick human check — one misread subscript corrupts the whole review.
- **Socratic Tutor (DeepSeek V4):** Works only on the extracted text + LaTeX + your notes, so no vision tokens are spent during multi-turn chat.

### 2. Unified Provider Configuration (`.env.local`)
Model names change often (DeepSeek's `deepseek-chat` / `deepseek-reasoner` names were retired on 2026-07-24), so read every model name from env and check the provider's docs when setting up.

```ts
// src/lib/ai-router.ts
export const AI_ROUTES = {
  vision: {
    baseURL: process.env.VISION_BASE_URL ?? 'https://openrouter.ai/api/v1',
    apiKey: process.env.VISION_API_KEY!,
    model: process.env.VISION_MODEL!,           // e.g. a current Gemini Flash model on OpenRouter
  },
  tutorFast: {
    baseURL: process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com',
    apiKey: process.env.DEEPSEEK_API_KEY!,
    model: process.env.TUTOR_FAST_MODEL ?? 'deepseek-v4-flash',  // Quick Socratic turns & flashcards
  },
  tutorDeep: {
    baseURL: process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com',
    apiKey: process.env.DEEPSEEK_API_KEY!,
    model: process.env.TUTOR_DEEP_MODEL ?? 'deepseek-v4-pro',    // Hard proofs, CS invariants, twin variants
  },
};

// Fail fast at startup if a required key or model name is missing.
for (const [name, r] of Object.entries(AI_ROUTES)) {
  if (!r.apiKey || !r.model) throw new Error(`AI route "${name}" is missing apiKey or model`);
}
```

Thinking vs. non-thinking mode is a per-request option on DeepSeek V4; check the current API docs for the parameter name and turn thinking on for `tutorDeep` calls.

### 3. Anti-Passive Socratic System Prompt Template
Never let the model dump a full solution immediately. Inject this system prompt in `/api/tutor/route.ts`:

```text
You are a Socratic Exam Coach helping a student deeply internalize a question they marked as "{{triageStatus}}".
Domain: {{domain}}. Student's self-diagnosed root cause: {{rootCauses}}.
Student's pre-answer hypothesis: {{preSolutionHypothesis}}.

STRICT RULES:
1. NEVER reveal the full final derivation in your first turn unless explicitly asked.
2. Ask ONE targeted diagnostic question that tests the exact pivot step or constraint.
3. If triageStatus == "right_unsure" or "right_slow", validate why their instinct worked, test whether it was luck by flipping one boundary condition ("What if X were negative / cyclic / acute?"), and demonstrate the fastest canonical approach.
4. Always wrap inline math in \( ... \) and display math in \[ ... \] so KaTeX and Anki MathJax render identically.
```

---

## Part 5: Modular Subject Cartridges (UWorld + Math + CS)

Design a `SubjectModule` registry (`src/modules/registry.ts`) so each domain supplies its own **Left-Pane Question View**, **Right-Pane Scratchpad**, and **"Go Deeper" Quick-Prompt Chips**:

```ts
export interface SubjectModule {
  id: DomainModule;
  QuestionView: React.ComponentType<{ item: QuestionItem; onChange: (i: QuestionItem) => void }>;
  Scratchpad: React.ComponentType<{ item: QuestionItem; onChange: (i: QuestionItem) => void }>;
  goDeeperChips: { label: string; prompt: string; route: 'tutorFast' | 'tutorDeep' }[];
}
```

### Module 1: UWorld-Style Vignette & MCQ (`uworld_mcq`)
- **Interactive Vignette Reader:** Dragging over stem text highlights it in yellow (`<mark>`). Persist highlights as character offsets (`highlights` in the schema), not as HTML.
- **Choice Strikethrough:** `Alt + Click` (or right-click) toggles `line-through opacity-50` on a choice to mirror real exam elimination; persist as `struckThrough`.
- **Distractor Autopsy Widget:** Below the stem, an expandable row per tempting wrong choice: *"What single clue in the stem rules this out, and what change to the stem would make THIS choice correct?"*

### Module 2: Mathematics with LaTeX Autocomplete (`math`)
- **Rendering:** Render stored Markdown/LaTeX with KaTeX auto-render (`strict: false`, delimiters `\(...\)` and `\[...\]`).
- **Symbol Input & Autocomplete:**
  1. Mount **MathLive (`<math-field>`)** for WYSIWYG equation entry. It supports inline shortcuts (typing `1/2` builds a fraction, `>=` → `≥`, `alpha` → `α`, `sqrt` → `√`) and outputs LaTeX via `mf.value`. MathLive is a web component: load it client-side only (`'use client'` + dynamic import).
  2. In the Markdown/Socratic chat `<textarea>`, add a **Backslash Autocomplete Popover** triggered when the cursor follows `\` + 1–12 letters:
     - ~80 common STEM snippets: `\frac{$1}{$2}`, `\sum_{i=$1}^{$2}`, `\int_{$1}^{$2}`, `\lim_{x \to $1}`, `\nabla`, `\partial`, `\mathbb{R}`, `\begin{pmatrix} $1 \end{pmatrix}`, `\implies`, `\iff`, `\forall`, `\exists`, `\binom{$1}{$2}`.
     - `Tab` / `Enter` inserts the snippet and jumps `$1` → `$2`.
- **"Go Deeper" Chips:** `[Check My Algebraic Steps]` `[Test Boundary / Domain Cases]` `[Intuitive / Geometric Meaning]` `[Generate Harder Variant]`.

### Module 3: Computer Science (`cs`)
- **Embedded Code Scratchpad:** `@uiw/react-codemirror` with a language switcher (`Python`, `C++`, `Java`, `TypeScript`, `SQL`). Install `@codemirror/lang-java` and `@codemirror/lang-sql` if you keep Java and SQL.
- **Trace & Complexity Strip:** Two structured fields above the chat:
  - **Invariant / Dry-Run Trace:** Compact markdown table for variable states across loop iterations or recursion depth.
  - **Complexity Check:** Inputs for `Time: O(...)` and `Space: O(...)`, checked by the `tutorDeep` model.
- **"Go Deeper" Chips:** `[Find Counterexample Input]` `[Can We Optimize Space?]` `[Off-By-One & Base Case Audit]` `[Mutate Constraints]`.

---

## Part 6: FSRS Engine (`ts-fsrs`) & Anki Integration

### 1. Check which FSRS version you're getting
FSRS-7 (34 parameters, two memory traces) has reference implementations in other languages, but confirm that the `ts-fsrs` version you install actually uses it before you depend on FSRS-7-specific behaviour:
- Read the `ts-fsrs` README / changelog for the installed version.
- Log `generatorParameters().w.length` once: **21 = FSRS-6, 34 = FSRS-7**.
- Store that number in `srs/fsrs.params.json` alongside any optimized weights, and refuse to load weights whose length doesn't match the running scheduler.

Everything below uses the documented `ts-fsrs` API and works for either version.

### 2. Scheduler wrapper + triage seeding (`src/lib/fsrs.ts`)

**Key change:** an exam attempt is not an FSRS review. If you grade a brand-new card `Again` to represent "I got it wrong on the exam", that fake review goes into the revlog and later skews parameter optimization. Instead, triage only decides **when the first review happens**. The first real review in the app is the card's first rating.

```typescript
import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs';
import type { TriageStatus } from '@/types/vault';

export function createScheduler(desiredRetention = 0.9, customWeights?: number[]) {
  const params = generatorParameters({
    request_retention: desiredRetention,
    enable_fuzz: true,
    ...(customWeights ? { w: customWeights } : {}),
  });
  return fsrs(params);
}

// Hours until the FIRST review, by exam triage result.
const TRIAGE_FIRST_DUE_HOURS: Record<Exclude<TriageStatus, 'mastered'>, number> = {
  wrong: 4,          // Same-day consolidation
  right_unsure: 24,  // Next-day check: was it luck?
  right_slow: 72,    // Later check, tagged for speed/method work
};

export function seedCardFromTriage(
  triage: Exclude<TriageStatus, 'mastered'>,
  now = new Date()
): Card {
  const card = createEmptyCard(now);
  card.due = new Date(now.getTime() + TRIAGE_FIRST_DUE_HOURS[triage] * 3_600_000);
  return card; // Still state=New; no revlog entry written.
}

export function reviewCard(scheduler: ReturnType<typeof fsrs>, card: Card, grade: Grade, now = new Date()) {
  // Returns { card, log }. Persist card to srs/cards/<id>.json and append a RevlogEntry line.
  return scheduler.next(card, now, grade);
}

export { Rating };
```

When reading cards back from JSON, convert `due` and `last_review` strings back to `Date` objects before passing them to the scheduler.

### 3. Twin Variant Mode (Anti-Memorization Spaced Review)
Two card kinds live in `srs/cards/`:
1. **`concept_cloze`:** Atomic takeaway / Mental Trigger rule / educational objective (≈15-second recall).
2. **`problem_retest`:** Linked to `questionId`. When due in `/srs`, show a toggle:
   - **[Solve Original]** (fast check)
   - **[Generate Fresh Twin]** → calls the `tutorDeep` model with the original question + root cause to produce a new problem with altered numbers/context/structure that tests **the same underlying principle**. For math/CS, verify it first (Part 7 #4).

Rate the twin attempt on the same card: the card tracks the principle, not the exact wording.

### 4. 1-Click AnkiConnect Push (`http://127.0.0.1:8765`)
Desktop Anki with the **AnkiConnect** add-on (code `2055492159`) allows direct push without files. Anki must be running, and AnkiConnect's `webCorsOriginList` must include `http://localhost:3000` if you call it from the browser (or call it from a Next.js API route instead).
1. Send `storeMediaFile` with the Base64 PNG of `q_<id>_stem.png` (if a diagram exists).
2. Send `addNote` using MathJax delimiters (`\( ... \)` and `\[ ... \]`), which Anki renders on desktop, iOS and Android without LaTeX installed:
   ```json
   {
     "action": "addNote",
     "version": 6,
     "params": {
       "note": {
         "deckName": "ExamReview::Math_CS_UWorld",
         "modelName": "Basic",
         "fields": {
           "Front": "<img src=\"q_91af2c_stem.png\"><br>\\( \\int_0^\\infty x^2 e^{-ax} dx \\)",
           "Back": "<b>Trigger:</b> Gamma integral shortcut \\( \\int_0^\\infty x^n e^{-ax} dx = n!/a^{n+1} \\)<br><b>Trap avoided:</b> Check \\( a > 0 \\) for convergence."
         },
         "tags": ["exam-deep-review", "right-unsure", "calculus"]
       }
     }
   }
   ```
   Note that the `Basic` model name differs on localized Anki installs; let the user pick the note type in settings (`modelNames` action).
3. For offline `.apkg` export, build an in-memory SQLite collection with `sql.js` plus a `media` manifest JSON, zip with `JSZip`, and rename to `.apkg`. Use the legacy `collection.anki2` schema, which current Anki still imports. Test-import the first export before building on it.

---

## Part 7: Prioritised Improvements for Your Final Version

Once the MVP works end-to-end, add upgrades in this order. Tiers reflect a judgement of learning value versus build effort; they are not measured probabilities.

```mermaid
flowchart LR
    T1["Tier 1: Build First"] --> T2["Tier 2: Selective Polish"]
    T2 --> T3["Tier 3: Skip / Experimental"]
```

---

### Tier 1: High-Value, Low-Effort Wins
*Well-supported learning mechanisms with simple engineering.*

#### 1. Pre-Solution "Forced Micro-Hypothesis" Gate
- **Problem:** Users are tempted to click *"Show Explanation / Ask AI"* immediately, recreating passive review.
- **How It Works:** Blur the mark scheme and AI tutor until the user types a 1-sentence hypothesis: *"Where do I think my logic broke, or what single fact am I missing?"* Feed it into the tutor prompt.
- **Why:** Draws on the generation effect and on pre-testing research (attempting before feedback improves later retention). One gated state field.

#### 2. Confidence Calibration & Hypercorrection Detector
- **Problem:** A wrong answer you were sure about is different from a guess on an unfamiliar topic.
- **How It Works:** Compare `confidenceAtAttempt (1–5)` with correctness:
  - **High-Confidence Wrong ("Blindspot Alert"):** Research on the hypercorrection effect (Butterfield & Metcalfe, 2001 onward) found high-confidence errors are often *more* likely to be corrected after feedback — if the feedback is properly attended to. Push these to the top of the queue and require the hypothesis gate.
  - **Low-Confidence Right ("Illusion of Safety"):** Route into `right_unsure`.
  - Show a simple calibration chart (confidence vs. % correct) on the dashboard.

#### 3. Interleaved Mixed-Topic Queue ("Strategy Selection Training")
- **Problem:** Reviewing 10 DP or 10 acid-base questions in a row tells you which method to use. Real exams mix topics.
- **How It Works:** An **"Interleave"** toggle in the SRS player shuffles due Math, CS and UWorld items and hides topic tags until you commit to an approach (*"Name the pattern/theorem first"*).
- **Why:** Interleaved practice has repeatedly improved test performance in math studies (e.g. Rohrer & Taylor, 2007; later classroom trials), mainly by training method selection. Gains are largest for categories that look similar.

#### 4. Independent Math & Code Verification Sandbox (Pyodide / SymPy)
- **Problem:** Models can make arithmetic slips or invalid edge cases when inventing twin problems.
- **How It Works:** Load **Pyodide** (Python in WebAssembly, runs in the browser) with `sympy`. **Do not just run asserts the model wrote alongside its own answer** — that only shows the model agrees with itself. Instead:
  1. Ask the model for the twin problem in a structured form (given values + the quantity to find) and, separately, its claimed answer.
  2. Ask a **separate call** (no access to the claimed answer) to write a SymPy/Python solver for the structured problem.
  3. Run the solver in Pyodide and compare its result to the claimed answer numerically (with tolerance) or symbolically (`simplify(a - b) == 0`).
  4. On mismatch, regenerate; after two failures, fall back to [Solve Original].
  For CS twins, run the reference solution against generated test inputs, including edge cases (empty input, n=1, max constraint).
- **Limit:** This catches computational errors, not a twin that tests the wrong concept. Keep a quick "Does this test the same principle?" thumbs-up/down.

#### 5. "Points Lost by Mistake Type" Pareto Dashboard + Pre-Exam Checklist
- **Problem:** Students often study more content when many lost points actually came from misreading `NOT`/`EXCEPT`, unit conversions, or off-by-one boundaries.
- **How It Works:** Aggregate `rootCauses` across exams into a Pareto chart, and generate a personalised 1-page **Pre-Exam Checklist** from your top 3 causes (*"In your last 4 papers, 28% of errors were sign/domain checks on inequalities — spend the last 4 minutes running these 3 checks"*). Pure aggregation; no AI needed.

#### 6. Inline Image Occlusion Editor for Diagrams
- **Problem:** Anatomy pathways, system diagrams and commutative diagrams are slow to turn into text cards.
- **How It Works:** Reuse the crop canvas to draw 2–5 masks over an image. Export either as your own occlusion cards in the app, or to Anki's built-in Image Occlusion note type (Anki 23.10+). Check that note type's field format in your Anki version before writing the exporter.

---

### Tier 2: Strong but Situational
*Worth it once the daily workflow is stable; more effort or more dependent on your setup.*

#### 7. Bidirectional Anki Sync (Pulling Mobile Reviews Back In)
- **How It Works:** On launch, call AnkiConnect's `getReviewsOfCards` so reviews done on AnkiMobile / AnkiDroid flow into `srs/revlog.jsonl` (with `source: "anki"`) and update mastery heatmaps.
- **Trade-off:** Each card needs a single scheduling owner (`scheduler: 'app' | 'anki'` in `VaultCard`) so the two systems don't double-schedule it. Requires desktop Anki to be open and synced.

#### 8. Pacing & "Correct-But-Too-Slow" Timer
- **How It Works:** An optional stopwatch during re-attempts and twins. If you solve an item correctly in `4m 30s` against a target of `1m 30s`, tag it `right_slow` and offer a *"Shortcut / Back-of-Envelope"* prompt.
- **Trade-off:** Useful for timed exams (MCAT/USMLE, competition math, online coding assessments); distracting in deep study. Make it a toggle.

#### 9. Concept Dependency Graph & Prerequisite Backtracking
- **How It Works:** Tag questions with simple concept edges (`Bayes Theorem` → `Conditional Probability`). When a card lapses twice (two `Again` ratings), prompt a quick check on the prerequisite.
- **Trade-off:** Only works if the graph mostly maintains itself (AI-suggested edges you accept with one tap); manual ontology curation won't last.

#### 10. Browser Extension Web-Clipper for UWorld / LeetCode / Gradescope
- **How It Works:** An extension captures the active question (screenshot + metadata) and posts it to `http://localhost:3000/api/vault` with one hotkey.
- **Trade-off:** Nicer than screenshot + paste, but question banks change their pages often and some forbid scraping in their terms — check before building.

#### 11. "Feynman Voice Teach-Back" Evaluator
- **How It Works:** Hold a key and explain the concept aloud for ~25 seconds; transcribe (Whisper API or local `whisper.cpp`) and have the tutor point out skipped steps.
- **Trade-off:** Strong for conceptual subjects (pathophysiology, OS/distributed systems, proofs); impractical in quiet places.

---

### Tier 3: Skip or Treat as Experiments
*High effort, fragile, or little added learning value.*

#### 12. Local Small Vision Models for Math/Code OCR
A single misread subscript (`a_{n-1}` vs `a_n - 1`, `<` vs `\le`) ruins a math/CS review. Hosted vision models cost little at personal volume and are more accurate. Keep a local model only as an offline fallback, always with the human OCR check.

#### 13. Full IRT / Bayesian Exam Score Prediction
Item Response Theory needs many attempts per item from many people to calibrate. For a one-person vault, a rolling exam % plus average FSRS retrievability gives most of the insight for a fraction of the work.

#### 14. Stylus Stroke-Velocity & Pause Biometrics
Recording pen timestamps to infer hesitation adds a lot of state and offers little beyond a scratchpad snapshot plus *"Where did you get stuck?"*

#### 15. Shared / Crowd-Sourced Deep-Review Logs
Error reviews fix idiosyncratic gaps in *your* mental model. Reading someone else's breakdown recreates the passive reading this app is designed to avoid.

---

### Summary Priority Matrix

| Upgrade Idea | Tier | Build Effort | Primary Mechanism | Recommended Phase |
| :--- | :---: | :---: | :--- | :--- |
| **Forced Micro-Hypothesis Gate** | **1** | Very Low | Generation / pre-testing | **v1.0 Launch** |
| **Confidence Calibration / Hypercorrection** | **1** | Low | Blindspot prioritisation | **v1.0 Launch** |
| **Interleaved Mixed-Topic Queue** | **1** | Low | Strategy selection | **v1.1** |
| **Pyodide + SymPy Independent Verifier** | **1** | Medium | Catch generated-problem errors | **v1.1** |
| **Mistake Pareto + Pre-Exam Checklist** | **1** | Low | Execution habit fixing | **v1.1** |
| **Inline Image Occlusion** | **1** | Medium | Visual/diagram retention | **v1.2** |
| **Bidirectional AnkiConnect Revlog Sync** | 2 | Medium | Cross-device continuity | **v1.3** |
| **Speed / Time-Sink Telemetry** | 2 | Low | Pacing & shortcut training | **v1.3** |
| **Prerequisite Graph Backtracking** | 2 | High | Root-gap remediation | **v2.0** |
| **Browser Extension Web-Clipper** | 2 | Medium | Capture ergonomics | **v2.0** |
| **Feynman Voice Teach-Back** | 2 | Medium | Self-explanation | **v2.0 Optional** |
| **Local Small VLM Math OCR** | 3 | High | Offline fallback only | **Skip / Optional** |
| **IRT Exam Score Predictor** | 3 | High | Statistical modelling | **Skip** |
| **Stylus Hesitation Telemetry** | 3 | High | Biometric inference | **Skip** |
| **Shared Error-Review Decks** | 3 | High | Social sharing | **Skip** |

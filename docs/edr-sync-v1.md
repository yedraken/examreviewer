# edr-sync-v1 — Step 1 app ⇄ Exam Deep Review bridge

How your Step 1 app sends questions to Exam Deep Review (EDR) and gets them back, without either app losing its own fields. No server: packets travel by **clipboard** (paste anywhere in EDR) or **file** (Settings → Step 1 app bridge).

---

## 1. Packet

```json
{
  "type": "edr-sync-v1",
  "source": "step1-app",
  "exportedAt": "2026-12-05T09:00:00Z",
  "items": [
    {
      "originId": "step1:uworld:18492",
      "createdAt": "2026-12-01T09:12:00Z",
      "updatedAt": "2026-12-04T10:00:00Z",
      "number": "QID 18492",
      "domain": "uworld_mcq",
      "triage": "wrong",
      "confidence": 4,
      "tags": ["nephrogenic DI"],
      "stem": "A 22-year-old on lithium develops polyuria… Which segment is affected?",
      "choices": [
        { "label": "A", "text": "Collecting duct", "correct": true },
        { "label": "B", "text": "Proximal tubule", "picked": true, "first": false }
      ],
      "scheme": "Lithium blocks ADH signalling in principal cells…",
      "hypothesis": "",
      "trigger": "Lithium + polyuria → collecting duct (V2 / aquaporin-2)",
      "objective": "",
      "rootCauses": ["conceptual_gap"],
      "source": { "name": "UWorld", "form": "Step 1", "externalId": "18492" },
      "context": { "text": "" },
      "image": "data:image/png;base64,…",
      "extensions": {
        "usmleStep1": { "uworldQid": 18492, "organSystem": "Renal", "firstAidPage": 612, "sketchyHook": "…" }
      },
      "revlog": [
        { "reviewedAt": "2026-12-01T10:00:00Z", "grade": 1 },
        { "reviewedAt": "2026-12-02T10:00:00Z", "grade": 3, "elapsedMs": 41000 }
      ]
    }
  ]
}
```

### Fields

| Field | Required | Notes |
| --- | :---: | --- |
| `type` | ✓ | Always `"edr-sync-v1"`. EDR's paste detector looks for a packet that **starts with** `{"type":"edr-sync-v1"`, so put `type` first. |
| `source` |  | Your app's name; stored on imported reviews. |
| `items[].originId` | ✓ | Stable, globally unique key. Use `step1:<bank>:<id>` (e.g. `step1:uworld:18492`, `step1:nbme30:b2q14`). EDR's own questions export as `edr:<id>`. **Never change an item's originId.** |
| `updatedAt` | ✓ | ISO 8601. Decides which side wins (below). |
| `domain` |  | `uworld_mcq` \| `math` \| `cs` \| `general`. If missing and `extensions.usmleStep1` exists, EDR uses `uworld_mcq`. |
| `triage` |  | `wrong` \| `right_unsure` \| `right_slow` \| `mastered`. |
| `confidence` |  | Integer 1–5 (confidence when answering). |
| `stem`, `scheme`, `trigger`, `objective`, `hypothesis` |  | Markdown with math as `\( … \)` inline and `\[ … \]` display. |
| `choices[]` |  | `label`, `text`, `correct`, `picked` (final answer), `first` (first answer — only set if the student switched), `note` (distractor note). |
| `rootCauses[]` |  | Any of `conceptual_gap`, `misread_stem`, `calculation_or_bug`, `lucky_guess`, `inefficient_method`, `formula_forgotten`. Others are dropped. |
| `source` |  | `{ name, form, externalId, page }` — shown as a badge; also used for duplicate detection. |
| `context.text` |  | Shared setup for sub-parts (4a/4b/4c). |
| `image` |  | `data:image/png|jpeg|webp;base64,…`. Only used when the question has no image yet. Optional — packets get large. |
| `extensions` |  | **Your app's own fields.** Any JSON object, namespaced (e.g. `usmleStep1`). EDR never edits these, shows short values as badges (`QID 18492 · Renal · FA p.612`), and sends them back unchanged. |
| `revlog[]` |  | `{ reviewedAt, grade 1–4, elapsedMs? }`. Grades: 1 Again, 2 Hard, 3 Good, 4 Easy. |

---

## 2. Merge rules (what EDR does on import)

1. **Match by `originId`.** No match → new question (plus a re-solve card unless `triage` is `mastered`). Match → update.
2. **Newer wins for text.** If the incoming `updatedAt` is newer than EDR's copy, the fields present in the item overwrite EDR's. If older or equal, text fields are left alone.
3. **EDR-only fields are never touched:** tutor chat, scratchpad, twin problems, occlusion masks, highlights.
4. **`extensions` are deep-merged.** The newer side wins key-by-key; keys only one side has are kept.
5. **Tags are unioned**, never removed by an import.
6. **Reviews are unioned** by timestamp (exact instant; format differences like `…00Z` vs `…00.000Z` are normalised). If EDR has never reviewed that card itself, it replays the imported reviews so the schedule reflects them; otherwise they're logged but EDR's own schedule stands.
7. **Idempotent:** importing the same packet twice changes nothing the second time.
8. Limits: 500 items per packet; malformed items are skipped and reported, the rest import.

After import, EDR checks new questions against earlier trigger rules (repeat-offender warning).

---

## 3. Sending from your Step 1 app

```js
// Build a packet from your own records. Map your field names on the right.
function toEdrPacket(records) {
  return {
    type: 'edr-sync-v1',
    source: 'step1-app',
    exportedAt: new Date().toISOString(),
    items: records.map((r) => ({
      originId: `step1:uworld:${r.qid}`,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      number: `QID ${r.qid}`,
      domain: 'uworld_mcq',
      triage: r.result,               // 'wrong' | 'right_unsure' | 'right_slow' | 'mastered'
      confidence: r.confidence,       // 1–5
      tags: r.topics,
      stem: r.stem,
      choices: r.options.map((o) => ({ label: o.letter, text: o.text, correct: o.isAnswer, picked: o.letter === r.finalAnswer, first: r.firstAnswer && r.firstAnswer !== r.finalAnswer && o.letter === r.firstAnswer })),
      scheme: r.explanation,
      trigger: r.takeaway,
      source: { name: 'UWorld', form: 'Step 1', externalId: String(r.qid) },
      extensions: { usmleStep1: { uworldQid: r.qid, organSystem: r.system, firstAidPage: r.faPage, sketchyHook: r.sketchy } },
      revlog: (r.reviews || []).map((v) => ({ reviewedAt: v.at, grade: v.grade })),
    })),
  };
}

// "Send block to Deep Review" button:
await navigator.clipboard.writeText(JSON.stringify(toEdrPacket(selected)));
// …then open Exam Deep Review and press Ctrl/Cmd+V anywhere.
```

## 4. Receiving in your Step 1 app

In EDR: **Settings → Step 1 app bridge → Copy packet** (everything, changed today, or last 7 days). In your app, apply the same rules: match on `originId`, newer `updatedAt` wins for text, keep `extensions.usmleStep1` as the source of truth for your own fields, union `revlog` by `reviewedAt`. Items whose `originId` starts with `edr:` were created in EDR — store that ID so the next round trip matches.

## 5. Scheduling ownership

Both apps can schedule reviews. To avoid double-scheduling, pick one owner per card: either review in EDR and just log in the Step 1 app, or review in the Step 1 app and send `revlog` across. EDR only replays imported reviews for cards it has never reviewed itself.

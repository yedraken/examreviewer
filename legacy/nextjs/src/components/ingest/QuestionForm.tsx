'use client';

import { MathText } from '@/components/MathText';
import { LatexTextarea } from '@/components/LatexTextarea';
import { DOMAIN_OPTIONS } from '@/modules/registry';
import { TRIAGE_LABELS, type Choice, type DomainModule, type TriageStatus } from '@/types/vault';

export type Draft = {
  questionNumber: string;
  domain: DomainModule;
  triageStatus: TriageStatus;
  confidenceAtAttempt: 1 | 2 | 3 | 4 | 5;
  tags: string[];
  stemMarkdownLatex: string;
  choices: Choice[];
  markSchemeLatex: string;
};

export const emptyDraft = (): Draft => ({
  questionNumber: '',
  domain: 'general',
  triageStatus: 'wrong',
  confidenceAtAttempt: 3,
  tags: [],
  stemMarkdownLatex: '',
  choices: [],
  markSchemeLatex: '',
});

export function TriagePicker({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  return (
    <div className="flex flex-wrap gap-4">
      <div>
        <span className="label">Result</span>
        <div className="flex gap-1">
          {(Object.keys(TRIAGE_LABELS) as TriageStatus[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onChange({ ...draft, triageStatus: t })}
              className={`rounded border px-2 py-1 text-xs ${draft.triageStatus === t ? 'border-blue-600 bg-blue-600 text-white' : 'border-zinc-300 dark:border-zinc-700'}`}
            >
              {TRIAGE_LABELS[t]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="label">How confident were you? (1–5)</span>
        <div className="flex gap-1">
          {([1, 2, 3, 4, 5] as const).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onChange({ ...draft, confidenceAtAttempt: n })}
              className={`w-8 rounded border py-1 text-xs ${draft.confidenceAtAttempt === n ? 'border-blue-600 bg-blue-600 text-white' : 'border-zinc-300 dark:border-zinc-700'}`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function QuestionForm({ draft, onChange, uncertain }: { draft: Draft; onChange: (d: Draft) => void; uncertain?: string[] }) {
  const setChoice = (i: number, patch: Partial<Choice>) =>
    onChange({ ...draft, choices: draft.choices.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          <span className="label">Question number</span>
          <input className="input" value={draft.questionNumber} onChange={(e) => onChange({ ...draft, questionNumber: e.target.value })} />
        </label>
        <label>
          <span className="label">Domain</span>
          <select className="input" value={draft.domain} onChange={(e) => onChange({ ...draft, domain: e.target.value as DomainModule })}>
            {DOMAIN_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Tags</span>
          <input
            className="input"
            placeholder="cardiology, dp"
            value={draft.tags.join(', ')}
            onChange={(e) => onChange({ ...draft, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
          />
        </label>
      </div>

      <TriagePicker draft={draft} onChange={onChange} />

      {uncertain && uncertain.length > 0 && (
        <div className="rounded bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          The OCR wasn’t sure about: {uncertain.join(', ')}. Check these against the image.
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <span className="label">Stem (Markdown + LaTeX)</span>
          <LatexTextarea rows={8} value={draft.stemMarkdownLatex} onChange={(v) => onChange({ ...draft, stemMarkdownLatex: v })} />
        </div>
        <div>
          <span className="label">Preview</span>
          <MathText text={draft.stemMarkdownLatex || '…'} className="min-h-32 rounded border border-zinc-200 p-2 text-sm dark:border-zinc-800" />
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="label">Choices (leave empty for open questions)</span>
          <button
            type="button"
            className="text-xs text-blue-600"
            onClick={() =>
              onChange({
                ...draft,
                choices: [...draft.choices, { label: String.fromCharCode(65 + draft.choices.length), text: '', isCorrect: false }],
              })
            }
          >
            + Add choice
          </button>
        </div>
        <div className="space-y-1">
          {draft.choices.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className="input w-12" value={c.label} onChange={(e) => setChoice(i, { label: e.target.value })} />
              <input className="input flex-1" value={c.text} onChange={(e) => setChoice(i, { text: e.target.value })} />
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={c.isCorrect} onChange={(e) => setChoice(i, { isCorrect: e.target.checked })} /> correct
              </label>
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="radio"
                  name="userSelected"
                  checked={!!c.userSelected}
                  onChange={() => onChange({ ...draft, choices: draft.choices.map((x, j) => ({ ...x, userSelected: j === i })) })}
                />{' '}
                my pick
              </label>
              <button type="button" className="text-xs text-red-600" onClick={() => onChange({ ...draft, choices: draft.choices.filter((_, j) => j !== i) })}>
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>

      <div>
        <span className="label">Mark scheme / explanation (optional)</span>
        <LatexTextarea rows={4} value={draft.markSchemeLatex} onChange={(v) => onChange({ ...draft, markSchemeLatex: v })} />
      </div>
    </div>
  );
}

/** Body for POST /api/vault/questions. */
export function draftToCreateBody(d: Draft, extra: { examId?: string; stemImageDataUrl?: string }) {
  return {
    ...extra,
    questionNumber: d.questionNumber,
    domain: d.domain,
    triageStatus: d.triageStatus,
    confidenceAtAttempt: d.confidenceAtAttempt,
    tags: d.tags,
    stemMarkdownLatex: d.stemMarkdownLatex,
    choices: d.choices.length ? d.choices : undefined,
    markSchemeLatex: d.markSchemeLatex || undefined,
  };
}

export type OcrResponse = {
  questionNumber?: string | null;
  inferredDomain: DomainModule;
  stemMarkdownLatex: string;
  choices?: { label: string; text: string }[] | null;
  markSchemeLatex?: string | null;
  uncertain: string[];
};

export function applyOcr(d: Draft, r: OcrResponse): Draft {
  return {
    ...d,
    questionNumber: d.questionNumber || r.questionNumber || '',
    domain: r.inferredDomain ?? d.domain,
    stemMarkdownLatex: r.stemMarkdownLatex,
    choices: r.choices?.map((c) => ({ label: c.label, text: c.text, isCorrect: false })) ?? [],
    markSchemeLatex: r.markSchemeLatex ?? d.markSchemeLatex,
  };
}

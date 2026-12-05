'use client';

import { MathText } from '@/components/MathText';
import { LatexTextarea } from '@/components/LatexTextarea';
import { assetUrl } from '@/lib/client';
import type { Choice, QuestionItem } from '@/types/vault';
import type { QuestionViewProps, ScratchpadProps } from './registry';

/** Split text into sentence ranges for click-to-highlight. */
export function sentenceRanges(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const re = /(?<=[.?!])\s+(?=[A-Z(\\"'])|\n+/g;
  let start = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].length;
    if (end > start) out.push({ start, end });
    start = end;
  }
  if (start < text.length) out.push({ start, end: text.length });
  return out;
}

export function StemImage({ item }: { item: QuestionItem }) {
  const src = assetUrl(item.stemImageRelPath);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={`Question ${item.questionNumber}`} className="max-w-full rounded border border-zinc-200 dark:border-zinc-800" />;
}

/** Stem text; with `highlightable`, clicking a sentence toggles a yellow highlight. */
export function StemText({
  item,
  onChange,
  highlightable,
}: {
  item: QuestionItem;
  onChange?: (i: QuestionItem) => void;
  highlightable?: boolean;
}) {
  if (!highlightable || !onChange) return <MathText text={item.stemMarkdownLatex} className="leading-relaxed" />;
  const hl = item.highlights ?? [];
  const isOn = (r: { start: number }) => hl.some((h) => h.start === r.start);
  const toggle = (r: { start: number; end: number }) =>
    onChange({ ...item, highlights: isOn(r) ? hl.filter((h) => h.start !== r.start) : [...hl, r] });
  return (
    <div className="leading-relaxed">
      {sentenceRanges(item.stemMarkdownLatex).map((r) => (
        <span
          key={r.start}
          onClick={() => toggle(r)}
          title="Click to highlight"
          className={`cursor-pointer rounded ${isOn(r) ? 'bg-yellow-200 dark:bg-yellow-700/60' : 'hover:bg-yellow-50 dark:hover:bg-yellow-900/30'}`}
        >
          <MathText as="span" text={item.stemMarkdownLatex.slice(r.start, r.end)} />
        </span>
      ))}
    </div>
  );
}

/**
 * Answer choices. Click = select (practice). Alt+Click or right-click = strike through.
 * When revealed: correct in green, wrong selection in red.
 */
export function ChoiceList({ item, onChange, mode, revealed, autopsy }: QuestionViewProps & { autopsy?: boolean }) {
  if (!item.choices?.length) return null;
  const update = (idx: number, patch: Partial<Choice>) =>
    onChange({ ...item, choices: item.choices!.map((c, i) => (i === idx ? { ...c, ...patch } : c)) });
  const select = (idx: number) =>
    onChange({ ...item, choices: item.choices!.map((c, i) => ({ ...c, userSelected: i === idx })) });

  return (
    <ol className="mt-3 space-y-1">
      {item.choices.map((c, i) => {
        const showResult = revealed || mode === 'review';
        const color = showResult
          ? c.isCorrect
            ? 'border-green-500 bg-green-50 dark:bg-green-950'
            : c.userSelected
              ? 'border-red-500 bg-red-50 dark:bg-red-950'
              : 'border-zinc-200 dark:border-zinc-800'
          : c.userSelected
            ? 'border-blue-500 bg-blue-50 dark:bg-blue-950'
            : 'border-zinc-200 dark:border-zinc-800';
        return (
          <li key={c.label}>
            <div
              onClick={(e) => (e.altKey ? update(i, { struckThrough: !c.struckThrough }) : mode === 'practice' && !revealed && select(i))}
              onContextMenu={(e) => (e.preventDefault(), update(i, { struckThrough: !c.struckThrough }))}
              className={`flex cursor-pointer gap-2 rounded border p-2 ${color} ${c.struckThrough ? 'line-through opacity-50' : ''}`}
            >
              <span className="font-semibold">{c.label}.</span>
              <MathText as="span" text={c.text} />
            </div>
            {autopsy && mode === 'review' && !c.isCorrect && (
              <details className="ml-6 mt-1 text-sm" open={!!c.distractorNote}>
                <summary className="cursor-pointer text-zinc-500">Distractor autopsy</summary>
                <p className="my-1 text-xs text-zinc-500">
                  What single clue in the stem rules this out, and what change to the stem would make this choice correct?
                </p>
                <LatexTextarea rows={2} value={c.distractorNote ?? ''} onChange={(v) => update(i, { distractorNote: v })} />
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function NotesScratchpad({ item, onChange }: ScratchpadProps) {
  const notes = item.scratch?.notes ?? '';
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Scratchpad</h3>
      <LatexTextarea rows={5} value={notes} onChange={(v) => onChange({ ...item, scratch: { ...item.scratch, notes: v } })} />
      {notes && <MathText text={notes} className="rounded bg-zinc-50 p-2 text-sm dark:bg-zinc-900" />}
    </div>
  );
}

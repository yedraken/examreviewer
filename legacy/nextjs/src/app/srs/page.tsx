'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MathText } from '@/components/MathText';
import { api, prefs } from '@/lib/client';
import { formatInterval } from '@/lib/format';
import { getModule } from '@/modules/registry';
import { StemImage } from '@/modules/shared';
import type { CardKind, QuestionItem } from '@/types/vault';

type DueItem = {
  cardId: string;
  kind: CardKind;
  intervals: Record<'1' | '2' | '3' | '4', string>;
  blindspot: boolean;
  question: QuestionItem;
};

const GRADES = [
  { grade: 1, label: 'Again', key: '1', cls: 'bg-red-600' },
  { grade: 2, label: 'Hard', key: '2', cls: 'bg-amber-600' },
  { grade: 3, label: 'Good', key: '3', cls: 'bg-green-600' },
  { grade: 4, label: 'Easy', key: '4', cls: 'bg-blue-600' },
] as const;

/** Practice copy: clear the user's original selections and strikeouts. */
function practiceCopy(q: QuestionItem): QuestionItem {
  return { ...q, choices: q.choices?.map((c) => ({ ...c, userSelected: false, struckThrough: false })) };
}

export default function SrsPlayer() {
  const [queue, setQueue] = useState<DueItem[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [practice, setPractice] = useState<QuestionItem | null>(null);
  const [interleave, setInterleave] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shownAt = useRef(Date.now());

  const load = useCallback(async (il: boolean) => {
    try {
      const q = await api<DueItem[]>(`/api/srs/due${il ? '?interleave=1' : ''}`);
      setQueue(q);
      setIdx(0);
      setRevealed(false);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    const il = prefs.get('interleave', '0') === '1';
    setInterleave(il);
    load(il);
  }, [load]);

  const current = queue?.[idx];
  useEffect(() => {
    if (current) {
      setPractice(practiceCopy(current.question));
      shownAt.current = Date.now();
    }
  }, [current]);

  const rate = useCallback(
    async (grade: 1 | 2 | 3 | 4) => {
      if (!current || busy) return;
      setBusy(true);
      try {
        await api('/api/srs/review', {
          method: 'POST',
          json: { cardId: current.cardId, grade, elapsedMs: Date.now() - shownAt.current },
        });
        setRevealed(false);
        setIdx((i) => i + 1);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    },
    [current, busy]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, [contenteditable]')) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        rate(Number(e.key) as 1 | 2 | 3 | 4);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed, rate]);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!queue) return <p>Loading…</p>;

  const header = (
    <div className="mb-4 flex items-center gap-4">
      <h1 className="text-xl font-semibold">Review queue</h1>
      <span className="text-sm text-zinc-500">
        {Math.min(idx, queue.length)} / {queue.length} done
      </span>
      <label className="ml-auto flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={interleave}
          onChange={(e) => {
            setInterleave(e.target.checked);
            prefs.set('interleave', e.target.checked ? '1' : '0');
            load(e.target.checked);
          }}
        />
        Interleave topics (hides tags until you reveal)
      </label>
    </div>
  );

  if (!current || !practice)
    return (
      <div>
        {header}
        <div className="card text-center">
          <p className="text-lg">Nothing due right now.</p>
          <Link href="/" className="text-sm text-blue-600">
            Back to dashboard
          </Link>
        </div>
      </div>
    );

  const q = current.question;
  const mod = getModule(q.domain);
  const showMeta = revealed || !interleave;

  return (
    <div>
      {header}
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {current.blindspot && <span className="rounded bg-red-100 px-2 py-0.5 font-semibold text-red-800">Blindspot</span>}
          <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
            {current.kind === 'concept_cloze' ? 'Takeaway recall' : 'Re-solve the problem'}
          </span>
          {showMeta ? (
            <>
              <span className="text-zinc-500">{mod.label}</span>
              {q.tags.map((t) => (
                <span key={t} className="rounded bg-blue-50 px-1.5 text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                  {t}
                </span>
              ))}
            </>
          ) : (
            <span className="text-zinc-500">Topic hidden — name the method/theorem before you start.</span>
          )}
        </div>

        {current.kind === 'concept_cloze' ? (
          <>
            <p className="font-semibold">What is the takeaway / trigger rule for this question?</p>
            <StemImage item={q} />
            <MathText text={q.stemMarkdownLatex.slice(0, 600)} className="text-sm text-zinc-600 dark:text-zinc-300" />
            {revealed && (
              <div className="space-y-1 rounded bg-green-50 p-3 dark:bg-green-950">
                {q.educationalObjective && <MathText text={`Objective: ${q.educationalObjective}`} />}
                {q.mentalTriggerRule && <MathText text={`Trigger: ${q.mentalTriggerRule}`} />}
              </div>
            )}
          </>
        ) : (
          <>
            <mod.QuestionView item={practice} onChange={setPractice} mode="practice" revealed={revealed} />
            {revealed && (
              <div className="space-y-2 rounded bg-zinc-50 p-3 text-sm dark:bg-zinc-900">
                {q.educationalObjective && <MathText text={`Objective: ${q.educationalObjective}`} className="font-semibold" />}
                {q.mentalTriggerRule && <MathText text={`Trigger: ${q.mentalTriggerRule}`} />}
                {q.markSchemeLatex && <MathText text={q.markSchemeLatex} />}
                <Link href={`/review/${q.id}`} className="text-xs text-blue-600">
                  Open in review studio
                </Link>
              </div>
            )}
          </>
        )}

        {!revealed ? (
          <button className="btn-primary w-full justify-center" onClick={() => setRevealed(true)}>
            Show answer (Space)
          </button>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {GRADES.map((g) => (
              <button
                key={g.grade}
                disabled={busy}
                onClick={() => rate(g.grade)}
                className={`rounded px-2 py-2 text-sm font-medium text-white ${g.cls} disabled:opacity-50`}
              >
                {g.label} <span className="opacity-75">({g.key})</span>
                <div className="text-xs opacity-80">{formatInterval(current.intervals[String(g.grade) as '1'])}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

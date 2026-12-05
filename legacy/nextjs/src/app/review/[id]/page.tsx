'use client';

import Link from 'next/link';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { MathText } from '@/components/MathText';
import { LatexTextarea } from '@/components/LatexTextarea';
import { TutorChat } from '@/components/TutorChat';
import { api } from '@/lib/client';
import { DOMAIN_OPTIONS, getModule } from '@/modules/registry';
import { ROOT_CAUSES, TRIAGE_LABELS, type QuestionItem, type TriageStatus } from '@/types/vault';

function toUpdate(q: QuestionItem) {
  const { id, createdAt, updatedAt, stemImageRelPath, workImageRelPath, examId, ...rest } = q;
  return rest;
}

export default function ReviewStudio({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [q, setQ] = useState<QuestionItem | null>(null);
  const [savedHypothesis, setSavedHypothesis] = useState('');
  const [hypothesisDraft, setHypothesisDraft] = useState('');
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [editStem, setEditStem] = useState(false);
  const dirty = useRef(false);
  const latest = useRef<QuestionItem | null>(null);

  useEffect(() => {
    api<QuestionItem>(`/api/vault/questions/${id}`)
      .then((data) => {
        setQ(data);
        latest.current = data;
        setSavedHypothesis(data.preSolutionHypothesis ?? '');
        setHypothesisDraft(data.preSolutionHypothesis ?? '');
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const save = useCallback(async (item: QuestionItem) => {
    setStatus('Saving…');
    try {
      const saved = await api<QuestionItem>(`/api/vault/questions/${item.id}`, { method: 'PUT', json: toUpdate(item) });
      if (latest.current === item) dirty.current = false;
      setSavedHypothesis(saved.preSolutionHypothesis ?? '');
      setStatus('Saved');
    } catch (e: any) {
      setStatus(`Save failed: ${e.message}`);
    }
  }, []);

  // Autosave 1.5 s after the last change.
  useEffect(() => {
    if (!q || !dirty.current) return;
    const t = setTimeout(() => save(q), 1500);
    return () => clearTimeout(t);
  }, [q, save]);

  const update = (next: QuestionItem) => {
    dirty.current = true;
    latest.current = next;
    setQ(next);
  };

  if (error) return <p className="text-red-600">{error}</p>;
  if (!q) return <p>Loading…</p>;

  const mod = getModule(q.domain);
  const locked = !savedHypothesis.trim();

  async function unlock() {
    if (!hypothesisDraft.trim() || !q) return;
    const next = { ...q, preSolutionHypothesis: hypothesisDraft.trim() };
    latest.current = next;
    setQ(next);
    await save(next);
  }

  async function action(fn: () => Promise<unknown>, ok: string) {
    setStatus('Working…');
    try {
      if (dirty.current && latest.current) await save(latest.current);
      await fn();
      setStatus(ok);
    } catch (e: any) {
      setStatus(e.message);
    }
  }

  const blindspot = q.triageStatus === 'wrong' && q.confidenceAtAttempt >= 4;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="text-sm text-zinc-500">
          ← Dashboard
        </Link>
        <h1 className="text-xl font-semibold">Question {q.questionNumber || q.id}</h1>
        {blindspot && <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Blindspot: wrong at high confidence</span>}
        <span className="ml-auto text-sm text-zinc-500">{status}</span>
      </div>

      <div className="card flex flex-wrap items-end gap-4">
        <label>
          <span className="label">Result</span>
          <select className="input" value={q.triageStatus} onChange={(e) => update({ ...q, triageStatus: e.target.value as TriageStatus })}>
            {Object.entries(TRIAGE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Confidence at attempt</span>
          <select
            className="input"
            value={q.confidenceAtAttempt}
            onChange={(e) => update({ ...q, confidenceAtAttempt: Number(e.target.value) as QuestionItem['confidenceAtAttempt'] })}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Domain</span>
          <select className="input" value={q.domain} onChange={(e) => update({ ...q, domain: e.target.value as QuestionItem['domain'] })}>
            {DOMAIN_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-48 flex-1">
          <span className="label">Tags (comma-separated)</span>
          <input
            className="input"
            value={q.tags.join(', ')}
            onChange={(e) => update({ ...q, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
          />
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Left: question */}
        <div className="space-y-4">
          <div className="card">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">Question</h2>
              <button className="text-xs text-blue-600" onClick={() => setEditStem((v) => !v)}>
                {editStem ? 'Done editing' : 'Edit text'}
              </button>
            </div>
            {editStem ? (
              <LatexTextarea rows={10} value={q.stemMarkdownLatex} onChange={(v) => update({ ...q, stemMarkdownLatex: v })} />
            ) : (
              <mod.QuestionView item={q} onChange={update} mode="review" revealed={!locked} />
            )}
          </div>

          <div className="card">
            <h2 className="mb-2 font-semibold">Mark scheme / explanation</h2>
            <div className={locked ? 'pointer-events-none select-none blur-md' : ''}>
              {editStem || !q.markSchemeLatex ? (
                <LatexTextarea rows={5} value={q.markSchemeLatex ?? ''} onChange={(v) => update({ ...q, markSchemeLatex: v })} placeholder="Paste or type the official explanation" />
              ) : (
                <MathText text={q.markSchemeLatex} className="text-sm" />
              )}
            </div>
            {locked && <p className="mt-2 text-xs text-zinc-500">Hidden until you write your hypothesis.</p>}
          </div>
        </div>

        {/* Right: deep review */}
        <div className="space-y-4">
          <div className={`card ${locked ? 'border-amber-400 ring-2 ring-amber-200 dark:ring-amber-900' : ''}`}>
            <h2 className="mb-1 font-semibold">1. Your hypothesis first</h2>
            <p className="mb-2 text-sm text-zinc-500">
              Before looking at the answer: where do you think your logic broke, or what single fact are you missing?
            </p>
            <LatexTextarea rows={2} value={hypothesisDraft} onChange={setHypothesisDraft} onSubmit={unlock} />
            <div className="mt-2 flex justify-end">
              <button className="btn-primary" disabled={!hypothesisDraft.trim() || hypothesisDraft.trim() === savedHypothesis} onClick={unlock}>
                {locked ? 'Unlock answer & tutor' : 'Update hypothesis'}
              </button>
            </div>
          </div>

          <div className={`card space-y-3 ${locked ? 'pointer-events-none opacity-40' : ''}`}>
            <h2 className="font-semibold">2. Diagnosis</h2>
            <div>
              <span className="label">Root causes</span>
              <div className="flex flex-wrap gap-2">
                {ROOT_CAUSES.map((rc) => {
                  const on = q.rootCauses.includes(rc.id);
                  return (
                    <button
                      key={rc.id}
                      onClick={() => update({ ...q, rootCauses: on ? q.rootCauses.filter((r) => r !== rc.id) : [...q.rootCauses, rc.id] })}
                      className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-rose-500 bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-100' : 'border-zinc-300 dark:border-zinc-700'}`}
                    >
                      {rc.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="block">
              <span className="label">Educational objective (one sentence)</span>
              <LatexTextarea rows={2} value={q.educationalObjective ?? ''} onChange={(v) => update({ ...q, educationalObjective: v })} />
            </label>
            <label className="block">
              <span className="label">Trigger rule</span>
              <LatexTextarea
                rows={2}
                placeholder="When I see [X], immediately check [Y]"
                value={q.mentalTriggerRule ?? ''}
                onChange={(v) => update({ ...q, mentalTriggerRule: v })}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn"
                onClick={() => action(() => api('/api/srs/cards', { method: 'POST', json: { questionId: q.id, kind: 'concept_cloze' } }), 'Takeaway card created')}
              >
                Make takeaway card
              </button>
              <button
                className="btn"
                onClick={() => action(() => api('/api/anki/push', { method: 'POST', json: { questionId: q.id, kind: 'problem_retest' } }), 'Sent to Anki (Anki now schedules it)')}
              >
                Send question to Anki
              </button>
              <button
                className="btn"
                onClick={() => action(() => api('/api/anki/push', { method: 'POST', json: { questionId: q.id, kind: 'concept_cloze' } }), 'Takeaway sent to Anki')}
              >
                Send takeaway to Anki
              </button>
            </div>
          </div>

          <div className={`card ${locked ? 'pointer-events-none opacity-40' : ''}`}>
            <mod.Scratchpad item={q} onChange={update} />
          </div>

          <div className="card">
            <TutorChat
              questionId={q.id}
              thread={q.socraticThread}
              onThreadChange={(t) => update({ ...latest.current!, socraticThread: t })}
              chips={mod.chips}
              locked={locked}
              onBeforeSend={async () => {
                if (dirty.current && latest.current) await save(latest.current);
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

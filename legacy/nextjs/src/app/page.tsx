'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { ROOT_CAUSES, TRIAGE_LABELS, type RootCause, type TriageStatus } from '@/types/vault';
import type { Stats } from '@/lib/stats';

type Summary = {
  id: string;
  questionNumber: string;
  domain: string;
  triageStatus: TriageStatus;
  confidenceAtAttempt: number;
  tags: string[];
  rootCauses: RootCause[];
  preview: string;
  hasHypothesis: boolean;
  createdAt: string;
};
type Health = { vaultPath: string; fsrs: { weights: number; version: number | string }; repaired: string[] };
type SyncResult = { ok: boolean; error?: string; conflicts?: string[]; steps: { cmd: string; ok: boolean; output: string }[] };

const causeLabel = (c: RootCause) => ROOT_CAUSES.find((r) => r.id === c)?.label ?? c;

export default function Dashboard() {
  const [stats, setStats] = useState<(Stats & { dueCount: number; examCount: number }) | null>(null);
  const [questions, setQuestions] = useState<Summary[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sync, setSync] = useState<SyncResult | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function load() {
    try {
      const [s, q, h] = await Promise.all([
        api<typeof stats>('/api/stats'),
        api<Summary[]>('/api/vault/questions'),
        api<Health>('/api/vault/health'),
      ]);
      setStats(s);
      setQuestions(q);
      setHealth(h);
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function runSync() {
    setSyncing(true);
    try {
      const res = await fetch('/api/git-sync', { method: 'POST' });
      setSync(await res.json());
      await load();
    } finally {
      setSyncing(false);
    }
  }

  if (error)
    return (
      <div className="card border-red-300 text-red-700">
        <p className="font-semibold">Could not load the vault</p>
        <p className="text-sm">{error}</p>
        <p className="mt-2 text-sm">Check VAULT_PATH in .env.local and restart the dev server.</p>
      </div>
    );
  if (!stats) return <p>Loading…</p>;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-4">
        <Link href="/srs" className="card hover:border-blue-400">
          <div className="text-3xl font-bold">{stats.dueCount}</div>
          <div className="text-sm text-zinc-500">cards due now</div>
        </Link>
        <div className="card">
          <div className="text-3xl font-bold text-red-600">{stats.blindspots}</div>
          <div className="text-sm text-zinc-500">blindspots (wrong at confidence 4–5)</div>
        </div>
        <div className="card">
          <div className="text-3xl font-bold text-amber-600">{stats.illusionsOfSafety}</div>
          <div className="text-sm text-zinc-500">right but unsure (confidence 1–2)</div>
        </div>
        <div className="card">
          <div className="text-3xl font-bold">{stats.totalQuestions}</div>
          <div className="text-sm text-zinc-500">questions in review · {stats.examCount} exams</div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h2 className="mb-2 font-semibold">Confidence calibration</h2>
          <p className="mb-3 text-xs text-zinc-500">% correct at each confidence level. Well calibrated means the bars rise steadily.</p>
          <div className="space-y-1">
            {stats.calibration.map((c) => (
              <div key={c.confidence} className="flex items-center gap-2 text-sm">
                <span className="w-24 shrink-0">Confidence {c.confidence}</span>
                <div className="h-4 flex-1 rounded bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-4 rounded bg-blue-500" style={{ width: `${c.attempts ? c.correctPct : 0}%` }} />
                </div>
                <span className="w-28 shrink-0 text-right text-xs text-zinc-500">
                  {c.attempts ? `${c.correctPct}% of ${c.attempts}` : 'no data'}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h2 className="mb-2 font-semibold">Points lost by mistake type</h2>
          {stats.rootCauses.length === 0 ? (
            <p className="text-sm text-zinc-500">Tag root causes in the review studio to see this.</p>
          ) : (
            <div className="space-y-1">
              {stats.rootCauses.map((r) => (
                <div key={r.cause} className="flex items-center gap-2 text-sm">
                  <span className="w-44 shrink-0">{causeLabel(r.cause)}</span>
                  <div className="h-4 flex-1 rounded bg-zinc-100 dark:bg-zinc-800">
                    <div className="h-4 rounded bg-rose-500" style={{ width: `${r.pct}%` }} />
                  </div>
                  <span className="w-16 shrink-0 text-right text-xs text-zinc-500">
                    {r.pct}% ({r.count})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Questions</h2>
          <Link href="/ingest" className="btn-primary">
            Add questions
          </Link>
        </div>
        {questions.length === 0 ? (
          <p className="text-sm text-zinc-500">No questions yet. Paste a screenshot or load an exam PDF on the Add questions page.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {questions.map((q) => (
              <li key={q.id}>
                <Link href={`/review/${q.id}`} className="flex items-center gap-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-900">
                  <span className="w-14 shrink-0 font-mono text-sm">{q.questionNumber || '—'}</span>
                  <span className="w-28 shrink-0 text-xs">{TRIAGE_LABELS[q.triageStatus]}</span>
                  <span className="w-20 shrink-0 text-xs text-zinc-500">{q.domain}</span>
                  <span className="truncate text-sm">{q.preview}</span>
                  {!q.hasHypothesis && <span className="ml-auto shrink-0 rounded bg-amber-100 px-1.5 text-xs text-amber-800">not reviewed</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <div>
            <div>
              Vault: <code>{health?.vaultPath}</code>
            </div>
            <div className="text-xs text-zinc-500">
              Scheduler: FSRS-{String(health?.fsrs.version)} ({health?.fsrs.weights} weights)
              {health?.repaired.length ? ` · rebuilt ${health.repaired.length} card file(s) from the review log` : ''}
            </div>
          </div>
          <button onClick={runSync} disabled={syncing} className="btn">
            {syncing ? 'Syncing…' : 'Git sync'}
          </button>
        </div>
        {sync && (
          <div className={`rounded p-2 text-xs ${sync.ok ? 'bg-green-50 dark:bg-green-950' : 'bg-red-50 dark:bg-red-950'}`}>
            <div className="font-semibold">{sync.ok ? 'Synced' : 'Sync failed'}{sync.error ? ` — ${sync.error}` : ''}</div>
            {sync.conflicts?.length ? <div>Conflicting files: {sync.conflicts.join(', ')}</div> : null}
            <details>
              <summary className="cursor-pointer">Details</summary>
              <pre className="whitespace-pre-wrap">{sync.steps.map((s) => `${s.ok ? '✓' : '✗'} ${s.cmd}\n${s.output}`).join('\n')}</pre>
            </details>
          </div>
        )}
      </div>
    </div>
  );
}

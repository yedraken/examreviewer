'use client';

import { useState } from 'react';
import { MathText } from './MathText';
import { LatexTextarea } from './LatexTextarea';
import type { ChatMessage } from '@/types/vault';

export type Chip = { label: string; prompt: string; route: 'tutorFast' | 'tutorDeep' };

export function TutorChat({
  questionId,
  thread,
  onThreadChange,
  chips,
  locked,
  onBeforeSend,
}: {
  questionId: string;
  thread: ChatMessage[];
  onThreadChange: (t: ChatMessage[]) => void;
  chips: Chip[];
  locked: boolean;
  /** Called before each request, e.g. to flush unsaved scratchpad edits the tutor should see. */
  onBeforeSend?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState('');
  const [deep, setDeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(text: string, route: Chip['route'] = deep ? 'tutorDeep' : 'tutorFast') {
    if (!text.trim() || busy) return;
    setError(null);
    setBusy(true);
    const base: ChatMessage[] = [...thread, { role: 'user', content: text }];
    onThreadChange(base);
    setDraft('');
    try {
      await onBeforeSend?.();
      const res = await fetch('/api/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId,
          route,
          messages: base.map(({ role, content }) => ({ role, content })),
        }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const model = res.headers.get('X-Model') ?? undefined;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        onThreadChange([...base, { role: 'assistant', content: answer, model }]);
      }
      onThreadChange([...base, { role: 'assistant', content: answer || '(empty reply)', model }]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-col gap-2 ${locked ? 'pointer-events-none select-none opacity-40 blur-[2px]' : ''}`}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Socratic tutor</h3>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> Deep model
        </label>
      </div>
      <div className="max-h-[28rem] space-y-2 overflow-y-auto rounded border border-zinc-200 p-2 dark:border-zinc-800">
        {thread.length === 0 && <p className="text-sm text-zinc-500">Ask where your reasoning broke, or pick a prompt below.</p>}
        {thread.map((m, i) => (
          <div
            key={i}
            className={`rounded p-2 text-sm ${m.role === 'user' ? 'bg-blue-50 dark:bg-blue-950' : 'bg-zinc-50 dark:bg-zinc-900'}`}
          >
            <div className="mb-1 text-xs text-zinc-500">{m.role === 'user' ? 'You' : `Tutor${m.model ? ` · ${m.model}` : ''}`}</div>
            <MathText text={m.content} />
          </div>
        ))}
        {busy && <p className="text-xs text-zinc-500">Thinking…</p>}
      </div>
      <div className="flex flex-wrap gap-1">
        {chips.map((c) => (
          <button
            key={c.label}
            disabled={busy}
            onClick={() => send(c.prompt, c.route)}
            className="rounded-full border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {c.label}
          </button>
        ))}
      </div>
      <LatexTextarea value={draft} onChange={setDraft} rows={3} placeholder="Your reply (Ctrl/Cmd+Enter to send, \ for LaTeX)" onSubmit={() => send(draft)} />
      <div className="flex items-center justify-between">
        {error ? <span className="text-sm text-red-600">{error}</span> : <span />}
        <button onClick={() => send(draft)} disabled={busy || !draft.trim()} className="btn-primary">
          Send
        </button>
      </div>
    </div>
  );
}

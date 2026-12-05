'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, readFileAsDataUrl } from '@/lib/client';
import { QuestionForm, applyOcr, draftToCreateBody, emptyDraft, type Draft, type OcrResponse } from './QuestionForm';

/** Mode B: paste a screenshot (Win+Shift+S / Cmd+Shift+4, then Ctrl/Cmd+V) or upload an image. */
export function PasteIngest() {
  const router = useRouter();
  const [stemImage, setStemImage] = useState<string | null>(null);
  const [schemeImage, setSchemeImage] = useState<string | null>(null);
  const [target, setTarget] = useState<'stem' | 'scheme'>('stem');
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [uncertain, setUncertain] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))?.getAsFile();
      if (!file) return; // plain text paste: leave it alone
      e.preventDefault();
      const url = await readFileAsDataUrl(file);
      if (target === 'scheme') {
        setSchemeImage(url);
        setTarget('stem');
      } else setStemImage(url);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [target]);

  async function runOcr() {
    if (!stemImage) return;
    setBusy('Reading the image…');
    setError(null);
    try {
      const r = await api<OcrResponse>('/api/vision/ocr', {
        method: 'POST',
        json: { imageDataUrl: stemImage, ...(schemeImage ? { markSchemeDataUrl: schemeImage } : {}) },
      });
      setDraft((d) => applyOcr(d, r));
      setUncertain(r.uncertain ?? []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy('Saving…');
    setError(null);
    try {
      const q = await api<{ id: string }>('/api/vault/questions', {
        method: 'POST',
        json: draftToCreateBody(draft, { stemImageDataUrl: stemImage ?? undefined }),
      });
      router.push(`/review/${q.id}`);
    } catch (e: any) {
      setError(e.message);
      setBusy(null);
    }
  }

  const pick = (which: 'stem' | 'scheme') => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = await readFileAsDataUrl(f);
    which === 'stem' ? setStemImage(url) : setSchemeImage(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {(['stem', 'scheme'] as const).map((which) => {
          const img = which === 'stem' ? stemImage : schemeImage;
          return (
            <div
              key={which}
              onClick={() => setTarget(which)}
              className={`card cursor-pointer ${target === which ? (which === 'stem' ? 'border-green-500 ring-2 ring-green-200 dark:ring-green-900' : 'border-blue-500 ring-2 ring-blue-200 dark:ring-blue-900') : ''}`}
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold">{which === 'stem' ? 'Question image' : 'Mark scheme / explanation (optional)'}</span>
                <input type="file" accept="image/*" onChange={pick(which)} className="text-xs" />
              </div>
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt="" className="max-h-80 rounded border border-zinc-200 dark:border-zinc-800" />
              ) : (
                <p className="py-8 text-center text-sm text-zinc-500">
                  {target === which ? 'Paste a screenshot now (Ctrl/Cmd+V)' : 'Click here, then paste'}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex gap-2">
        <button className="btn" disabled={!stemImage || !!busy} onClick={runOcr}>
          Read image with AI
        </button>
        <span className="self-center text-sm text-zinc-500">{busy}</span>
        {error && <span className="self-center text-sm text-red-600">{error}</span>}
      </div>

      <div className="card">
        <QuestionForm draft={draft} onChange={setDraft} uncertain={uncertain} />
        <div className="mt-4 flex justify-end">
          <button className="btn-primary" disabled={!!busy || (!draft.stemMarkdownLatex.trim() && !stemImage)} onClick={save}>
            Save & start deep review
          </button>
        </div>
      </div>
    </div>
  );
}

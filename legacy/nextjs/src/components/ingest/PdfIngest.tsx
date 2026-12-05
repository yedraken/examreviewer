'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { api } from '@/lib/client';
import { cropBoxes, loadPdf, renderPage, type Box } from '@/lib/pdf-client';
import { TRIAGE_LABELS, type DomainModule, type TriageStatus } from '@/types/vault';
import type { OcrResponse } from './QuestionForm';

type Detected = {
  number: string;
  domain: DomainModule;
  boxes: Box[];
  status: TriageStatus | null;
  confidence: number;
};

type Created = { number: string; id?: string; error?: string };

const STATUS_KEYS: Record<string, TriageStatus> = { '1': 'wrong', '2': 'right_unsure', '3': 'right_slow', '4': 'mastered' };
const STATUS_COLOR: Record<TriageStatus, string> = {
  wrong: 'bg-red-500 text-white',
  right_unsure: 'bg-amber-400',
  right_slow: 'bg-sky-400',
  mastered: 'bg-green-500 text-white',
};

/** Mode A: full exam PDF → AI finds each question → fast keyboard triage → crops + OCR for flagged ones. */
export function PdfIngest() {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [title, setTitle] = useState('');
  const [thumbs, setThumbs] = useState<Map<number, HTMLCanvasElement>>(new Map());
  const [items, setItems] = useState<Detected[]>([]);
  const [sel, setSel] = useState(0);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setError(null);
    setItems([]);
    setCreated([]);
    setTitle(f.name.replace(/\.pdf$/i, ''));
    try {
      setProgress('Opening PDF…');
      const d = await loadPdf(f);
      const map = new Map<number, HTMLCanvasElement>();
      for (let p = 1; p <= d.numPages; p++) {
        setProgress(`Rendering page ${p}/${d.numPages}…`);
        map.set(p, await renderPage(d, p, 1.5));
      }
      setDoc(d);
      setThumbs(map);
      setProgress(null);
    } catch (err: any) {
      setError(err.message);
      setProgress(null);
    }
  }

  async function detect() {
    if (!doc) return;
    setError(null);
    const byNumber = new Map<string, Detected>();
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        setProgress(`Finding questions on page ${p}/${doc.numPages}…`);
        const pageImageDataUrl = thumbs.get(p)!.toDataURL('image/jpeg', 0.85);
        const r = await api<{ questions: { number: string; page: number; box_2d: Box['box_2d']; inferredDomain: DomainModule }[] }>(
          '/api/vision/layout',
          { method: 'POST', json: { pageImageDataUrl, page: p } }
        );
        for (const q of r.questions) {
          const existing = byNumber.get(q.number);
          if (existing) existing.boxes.push({ page: q.page, box_2d: q.box_2d });
          else byNumber.set(q.number, { number: q.number, domain: q.inferredDomain, boxes: [{ page: q.page, box_2d: q.box_2d }], status: null, confidence: 3 });
        }
      }
      setItems([...byNumber.values()]);
      setSel(0);
      setProgress(null);
      setTimeout(() => gridRef.current?.focus(), 0);
    } catch (err: any) {
      setError(err.message);
      setProgress(null);
    }
  }

  const setItem = (i: number, patch: Partial<Detected>) => setItems((arr) => arr.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  function onGridKey(e: React.KeyboardEvent) {
    if (!items.length) return;
    if (e.shiftKey && /^Digit[1-5]$/.test(e.code)) {
      e.preventDefault();
      setItem(sel, { confidence: Number(e.code.slice(5)) });
    } else if (STATUS_KEYS[e.key]) {
      e.preventDefault();
      setItem(sel, { status: STATUS_KEYS[e.key] });
      setSel((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    }
  }

  const preview = useMemo(() => {
    const it = items[sel];
    return it && thumbs.size ? cropBoxes(thumbs, it.boxes) : null;
  }, [items, sel, thumbs]);

  const allTriaged = items.length > 0 && items.every((i) => i.status);

  async function createAll() {
    if (!doc || !allTriaged) return;
    setError(null);
    const results: Created[] = [];
    try {
      setProgress('Saving exam…');
      const exam = await api<{ id: string }>('/api/vault/exams', {
        method: 'POST',
        json: { title, items: items.map((i) => ({ questionNumber: i.number, triageStatus: i.status, confidence: i.confidence })) },
      });
      const hiRes = new Map<number, HTMLCanvasElement>();
      const flagged = items.filter((i) => i.status !== 'mastered');
      for (const [n, it] of flagged.entries()) {
        setProgress(`Question ${it.number} (${n + 1}/${flagged.length}): cropping and reading…`);
        try {
          for (const b of it.boxes) if (!hiRes.has(b.page)) hiRes.set(b.page, await renderPage(doc, b.page, 3));
          const image = cropBoxes(hiRes, it.boxes);
          let ocr: OcrResponse | null = null;
          try {
            ocr = await api<OcrResponse>('/api/vision/ocr', { method: 'POST', json: { imageDataUrl: image } });
          } catch {
            /* keep the image; text can be typed in the review studio */
          }
          const q = await api<{ id: string }>('/api/vault/questions', {
            method: 'POST',
            json: {
              examId: exam.id,
              questionNumber: it.number,
              domain: ocr?.inferredDomain ?? it.domain,
              triageStatus: it.status,
              confidenceAtAttempt: it.confidence,
              tags: [],
              stemMarkdownLatex: ocr?.stemMarkdownLatex ?? '',
              choices: ocr?.choices?.map((c) => ({ label: c.label, text: c.text, isCorrect: false })),
              stemImageDataUrl: image,
            },
          });
          results.push({ number: it.number, id: q.id, ...(ocr ? {} : { error: 'OCR failed — image saved, add text in the studio' }) });
        } catch (err: any) {
          results.push({ number: it.number, error: err.message });
        }
        setCreated([...results]);
      }
      setProgress(null);
    } catch (err: any) {
      setError(err.message);
      setProgress(null);
    }
  }

  useEffect(() => () => void doc?.destroy(), [doc]);

  const counts = items.reduce<Record<string, number>>((acc, i) => ((acc[i.status ?? 'untriaged'] = (acc[i.status ?? 'untriaged'] ?? 0) + 1), acc), {});

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3">
        <label>
          <span className="label">Exam PDF</span>
          <input type="file" accept="application/pdf" onChange={onFile} />
        </label>
        {doc && (
          <>
            <label className="min-w-64 flex-1">
              <span className="label">Exam title</span>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <span className="text-sm text-zinc-500">{doc.numPages} pages</span>
            <button className="btn-primary" disabled={!!progress} onClick={detect}>
              Find questions with AI
            </button>
          </>
        )}
      </div>

      {progress && <p className="text-sm text-zinc-500">{progress}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {items.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card">
            <h2 className="mb-1 font-semibold">Triage</h2>
            <p className="mb-3 text-xs text-zinc-500">
              Click the grid, then press <b>1</b> Wrong · <b>2</b> Right-unsure · <b>3</b> Right-slow · <b>4</b> Mastered (auto-advances).{' '}
              <b>Shift+1…5</b> sets confidence. Arrow keys move.
            </p>
            <div ref={gridRef} tabIndex={0} onKeyDown={onGridKey} className="grid grid-cols-8 gap-1 rounded p-1 outline-none focus:ring-2 focus:ring-blue-300">
              {items.map((it, i) => (
                <button
                  key={it.number}
                  onClick={() => setSel(i)}
                  title={it.status ? `${TRIAGE_LABELS[it.status]}, confidence ${it.confidence}` : 'Not triaged'}
                  className={`rounded px-1 py-2 text-xs font-mono ${it.status ? STATUS_COLOR[it.status] : 'bg-zinc-100 dark:bg-zinc-800'} ${i === sel ? 'ring-2 ring-blue-600 ring-offset-1' : ''}`}
                >
                  {it.number}
                  <div className="text-[10px] opacity-75">c{it.confidence}</div>
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-zinc-500">
              {Object.entries(counts)
                .map(([k, v]) => `${k === 'untriaged' ? 'Not triaged' : TRIAGE_LABELS[k as TriageStatus]}: ${v}`)
                .join(' · ')}
            </p>
            <button className="btn-primary mt-3" disabled={!allTriaged || !!progress} onClick={createAll}>
              Create review items for {items.filter((i) => i.status && i.status !== 'mastered').length} flagged questions
            </button>
          </div>
          <div className="card">
            <h2 className="mb-2 font-semibold">
              {items[sel]?.number} <span className="text-sm font-normal text-zinc-500">(check the crop covers the whole question)</span>
            </h2>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {preview && <img src={preview} alt="" className="max-h-[32rem] rounded border border-zinc-200 dark:border-zinc-800" />}
          </div>
        </div>
      )}

      {created.length > 0 && (
        <div className="card">
          <h2 className="mb-2 font-semibold">Created</h2>
          <ul className="space-y-1 text-sm">
            {created.map((c) => (
              <li key={c.number}>
                {c.id ? (
                  <Link className="text-blue-600" href={`/review/${c.id}`}>
                    {c.number}
                  </Link>
                ) : (
                  c.number
                )}
                {c.error && <span className="ml-2 text-amber-700">{c.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

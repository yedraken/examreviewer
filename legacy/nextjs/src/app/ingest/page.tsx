'use client';

import { useState } from 'react';
import { PasteIngest } from '@/components/ingest/PasteIngest';
import { PdfIngest } from '@/components/ingest/PdfIngest';

export default function IngestPage() {
  const [mode, setMode] = useState<'paste' | 'pdf'>('paste');
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="mr-4 text-xl font-semibold">Add questions</h1>
        <button className={mode === 'paste' ? 'btn-primary' : 'btn'} onClick={() => setMode('paste')}>
          Paste / upload a screenshot
        </button>
        <button className={mode === 'pdf' ? 'btn-primary' : 'btn'} onClick={() => setMode('pdf')}>
          Full exam PDF
        </button>
      </div>
      {mode === 'paste' ? <PasteIngest /> : <PdfIngest />}
    </div>
  );
}

'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { sql } from '@codemirror/lang-sql';
import type { QuestionViewProps, ScratchpadProps, SubjectModule } from '../registry';
import { ChoiceList, StemImage, StemText } from '../shared';
import type { Scratch } from '@/types/vault';

const CodeMirror = dynamic(() => import('@uiw/react-codemirror'), { ssr: false });

const LANGS: Record<NonNullable<Scratch['codeLang']>, () => any> = {
  python: () => python(),
  cpp: () => cpp(),
  java: () => java(),
  typescript: () => javascript({ typescript: true }),
  sql: () => sql(),
};

function CsView(props: QuestionViewProps) {
  return (
    <div className="space-y-3">
      <StemImage item={props.item} />
      <StemText item={props.item} />
      <ChoiceList {...props} />
    </div>
  );
}

function CsScratch({ item, onChange }: ScratchpadProps) {
  const s = item.scratch ?? {};
  const lang = s.codeLang ?? 'python';
  const extensions = useMemo(() => [LANGS[lang]()], [lang]);
  const set = (patch: Partial<Scratch>) => onChange({ ...item, scratch: { ...s, ...patch } });
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Code scratchpad</h3>
        <select value={lang} onChange={(e) => set({ codeLang: e.target.value as Scratch['codeLang'] })} className="input w-auto">
          {Object.keys(LANGS).map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>
      <div className="overflow-hidden rounded border border-zinc-300 dark:border-zinc-700">
        <CodeMirror value={s.code ?? ''} height="220px" extensions={extensions} onChange={(v: string) => set({ code: v })} />
      </div>
      <div>
        <h4 className="text-sm font-semibold">Invariant / dry-run trace</h4>
        <textarea
          rows={4}
          className="input font-mono"
          placeholder={'| i | lo | hi | mid |\n|---|----|----|-----|\n| 0 | 0  | 9  | 4   |'}
          value={s.trace ?? ''}
          onChange={(e) => set({ trace: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm">
          Time
          <input className="input font-mono" placeholder="O(n log n)" value={s.timeComplexity ?? ''} onChange={(e) => set({ timeComplexity: e.target.value })} />
        </label>
        <label className="text-sm">
          Space
          <input className="input font-mono" placeholder="O(n)" value={s.spaceComplexity ?? ''} onChange={(e) => set({ spaceComplexity: e.target.value })} />
        </label>
      </div>
    </div>
  );
}

export const csModule: SubjectModule = {
  id: 'cs',
  label: 'Computer science',
  QuestionView: CsView,
  Scratchpad: CsScratch,
  chips: [
    { label: 'Find counterexample input', prompt: 'Ask me to find an input that breaks my code, giving me a hint about which category of input to try.', route: 'tutorDeep' },
    { label: 'Verify my complexity', prompt: 'Check my stated time and space complexity against my code. If wrong, ask me which loop or recursion I mis-counted.', route: 'tutorDeep' },
    { label: 'Can we optimize space?', prompt: 'Ask me whether the space usage can be reduced and what we actually need to keep.', route: 'tutorFast' },
    { label: 'Off-by-one & base case audit', prompt: 'Audit my loop bounds and base cases by asking me what happens at the edges.', route: 'tutorFast' },
    { label: 'Mutate constraints', prompt: 'Change one constraint (size, sortedness, negative values, cycles) and ask how my approach must change.', route: 'tutorDeep' },
  ],
};

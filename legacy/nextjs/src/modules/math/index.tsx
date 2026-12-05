'use client';

import { MathField } from '@/components/MathField';
import type { QuestionViewProps, ScratchpadProps, SubjectModule } from '../registry';
import { ChoiceList, NotesScratchpad, StemImage, StemText } from '../shared';

function MathView(props: QuestionViewProps) {
  return (
    <div className="space-y-3">
      <StemImage item={props.item} />
      <StemText item={props.item} />
      <ChoiceList {...props} />
    </div>
  );
}

function MathScratch({ item, onChange }: ScratchpadProps) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="mb-1 font-semibold">Working (equation editor)</h3>
        <p className="mb-1 text-xs text-zinc-500">Type 1/2 for a fraction, &gt;= for ≥, sqrt, int, alpha…</p>
        <MathField
          value={item.scratch?.mathLatex ?? ''}
          onChange={(v) => onChange({ ...item, scratch: { ...item.scratch, mathLatex: v } })}
        />
      </div>
      <NotesScratchpad item={item} onChange={onChange} />
    </div>
  );
}

export const mathModule: SubjectModule = {
  id: 'math',
  label: 'Mathematics',
  QuestionView: MathView,
  Scratchpad: MathScratch,
  chips: [
    { label: 'Check my algebraic steps', prompt: 'Check my working in the scratchpad step by step and point to the first line that is wrong, without fixing it for me.', route: 'tutorDeep' },
    { label: 'Test boundary / domain cases', prompt: 'Ask me about one boundary or domain case that this problem depends on.', route: 'tutorFast' },
    { label: 'Intuitive / geometric meaning', prompt: 'Help me see the intuitive or geometric meaning of the key step, by asking me questions.', route: 'tutorFast' },
    { label: 'Harder variant', prompt: 'Give me a slightly harder variant that tests the same principle. Do not solve it.', route: 'tutorDeep' },
  ],
};

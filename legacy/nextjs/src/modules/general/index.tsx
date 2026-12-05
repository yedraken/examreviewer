'use client';

import type { QuestionViewProps, SubjectModule } from '../registry';
import { ChoiceList, NotesScratchpad, StemImage, StemText } from '../shared';

function GeneralView(props: QuestionViewProps) {
  return (
    <div className="space-y-3">
      <StemImage item={props.item} />
      <StemText item={props.item} />
      <ChoiceList {...props} />
    </div>
  );
}

export const generalModule: SubjectModule = {
  id: 'general',
  label: 'General',
  QuestionView: GeneralView,
  Scratchpad: NotesScratchpad,
  chips: [
    { label: 'Where did I go wrong?', prompt: 'Ask me one question that pinpoints where my reasoning went wrong.', route: 'tutorFast' },
    { label: 'Explain it back', prompt: 'Ask me to explain the key idea in my own words, then point out any gap.', route: 'tutorFast' },
    { label: 'Related trap', prompt: 'Give me a short related question that uses the same trap. Do not answer it.', route: 'tutorDeep' },
  ],
};

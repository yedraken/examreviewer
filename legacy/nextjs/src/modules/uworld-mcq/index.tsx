'use client';

import type { QuestionViewProps, SubjectModule } from '../registry';
import { ChoiceList, NotesScratchpad, StemImage, StemText } from '../shared';

function UWorldView(props: QuestionViewProps) {
  return (
    <div className="space-y-3">
      <StemImage item={props.item} />
      <StemText item={props.item} onChange={props.onChange} highlightable />
      <ChoiceList {...props} autopsy />
      <p className="text-xs text-zinc-500">Click a sentence to highlight it. Alt+Click or right-click a choice to strike it out.</p>
    </div>
  );
}

export const uworldModule: SubjectModule = {
  id: 'uworld_mcq',
  label: 'Vignette / MCQ',
  QuestionView: UWorldView,
  Scratchpad: NotesScratchpad,
  chips: [
    { label: 'Which clue did I miss?', prompt: 'Without giving the answer, ask me which single clue in the stem I should have weighted more.', route: 'tutorFast' },
    { label: 'Why is my choice tempting?', prompt: 'Help me see why the option I chose is tempting and what makes it wrong here.', route: 'tutorFast' },
    { label: 'Mutate the stem', prompt: 'Change one detail in the stem so a different option becomes correct, and ask me which one.', route: 'tutorDeep' },
    { label: 'Mechanism chain', prompt: 'Walk me through the mechanism step by step, asking me to fill in each step.', route: 'tutorFast' },
  ],
};

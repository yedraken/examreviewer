import type { ComponentType } from 'react';
import type { Chip } from '@/components/TutorChat';
import type { DomainModule, QuestionItem } from '@/types/vault';
import { uworldModule } from './uworld-mcq';
import { mathModule } from './math';
import { csModule } from './cs';
import { generalModule } from './general';

export interface QuestionViewProps {
  item: QuestionItem;
  onChange: (item: QuestionItem) => void;
  /** review = deep-review studio (edits persist); practice = SRS re-attempt (answers hidden until revealed). */
  mode: 'review' | 'practice';
  revealed: boolean;
}

export interface ScratchpadProps {
  item: QuestionItem;
  onChange: (item: QuestionItem) => void;
}

export interface SubjectModule {
  id: DomainModule;
  label: string;
  QuestionView: ComponentType<QuestionViewProps>;
  Scratchpad: ComponentType<ScratchpadProps>;
  chips: Chip[];
}

const MODULES: Record<DomainModule, SubjectModule> = {
  uworld_mcq: uworldModule,
  math: mathModule,
  cs: csModule,
  general: generalModule,
};

export function getModule(id: DomainModule): SubjectModule {
  return MODULES[id] ?? generalModule;
}

export const DOMAIN_OPTIONS = Object.values(MODULES).map((m) => ({ id: m.id, label: m.label }));

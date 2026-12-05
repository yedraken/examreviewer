export type TriageStatus = 'wrong' | 'right_unsure' | 'right_slow' | 'mastered';
export type ReviewTriage = Exclude<TriageStatus, 'mastered'>;
export type DomainModule = 'uworld_mcq' | 'math' | 'cs' | 'general';
export type RootCause =
  | 'conceptual_gap'
  | 'misread_stem'
  | 'calculation_or_bug'
  | 'lucky_guess'
  | 'inefficient_method'
  | 'formula_forgotten';

export const ROOT_CAUSES: { id: RootCause; label: string }[] = [
  { id: 'conceptual_gap', label: 'Conceptual gap' },
  { id: 'misread_stem', label: 'Misread the stem' },
  { id: 'calculation_or_bug', label: 'Calculation slip / bug' },
  { id: 'lucky_guess', label: 'Lucky guess' },
  { id: 'inefficient_method', label: 'Inefficient method' },
  { id: 'formula_forgotten', label: 'Forgot a formula / fact' },
];

export const TRIAGE_LABELS: Record<TriageStatus, string> = {
  wrong: 'Wrong',
  right_unsure: 'Right, unsure',
  right_slow: 'Right, slow',
  mastered: 'Mastered',
};

export interface Choice {
  label: string;
  text: string;
  isCorrect: boolean;
  userSelected?: boolean;
  struckThrough?: boolean;
  distractorNote?: string;
}

export interface Scratch {
  mathLatex?: string;
  code?: string;
  codeLang?: 'python' | 'cpp' | 'java' | 'typescript' | 'sql';
  trace?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  notes?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  model?: string;
}

export interface QuestionItem {
  id: string;
  examId?: string;
  questionNumber: string;
  domain: DomainModule;
  triageStatus: TriageStatus;
  confidenceAtAttempt: 1 | 2 | 3 | 4 | 5;
  tags: string[];

  stemImageRelPath?: string;
  workImageRelPath?: string;
  stemMarkdownLatex: string;
  choices?: Choice[];
  highlights?: { start: number; end: number }[];
  markSchemeLatex?: string;

  rootCauses: RootCause[];
  preSolutionHypothesis?: string;
  educationalObjective?: string;
  mentalTriggerRule?: string;
  socraticThread: ChatMessage[];
  scratch?: Scratch;
  createdAt: string;
  updatedAt: string;
}

export interface ExamRecord {
  id: string;
  title: string;
  sourcePdfRelPath?: string;
  items: { questionNumber: string; triageStatus: TriageStatus; confidence: number; questionId?: string }[];
  createdAt: string;
}

export type CardKind = 'concept_cloze' | 'problem_retest';

/** ts-fsrs Card with Date fields stored as ISO strings. */
export type SerializedFsrsCard = Record<string, unknown> & { due: string };

export interface VaultCard {
  id: string;
  questionId: string;
  kind: CardKind;
  fsrs: SerializedFsrsCard;
  scheduler: 'app' | 'anki';
  ankiNoteId?: number;
  createdAt: string;
}

export interface RevlogEntry {
  cardId: string;
  grade: 1 | 2 | 3 | 4;
  reviewedAt: string;
  source: 'app' | 'anki';
  device: string;
  elapsedMs?: number;
}

export interface VaultConfig {
  desiredRetention: number;
  ankiDeck?: string;
}

import { z } from 'zod';

export const triage = z.enum(['wrong', 'right_unsure', 'right_slow', 'mastered']);
export const domain = z.enum(['uworld_mcq', 'math', 'cs', 'general']);
export const rootCause = z.enum([
  'conceptual_gap',
  'misread_stem',
  'calculation_or_bug',
  'lucky_guess',
  'inefficient_method',
  'formula_forgotten',
]);
const confidence = z.number().int().min(1).max(5);

const choice = z.object({
  label: z.string().max(4),
  text: z.string(),
  isCorrect: z.boolean(),
  userSelected: z.boolean().optional(),
  struckThrough: z.boolean().optional(),
  distractorNote: z.string().optional(),
});

const scratch = z
  .object({
    mathLatex: z.string().optional(),
    code: z.string().optional(),
    codeLang: z.enum(['python', 'cpp', 'java', 'typescript', 'sql']).optional(),
    trace: z.string().optional(),
    timeComplexity: z.string().optional(),
    spaceComplexity: z.string().optional(),
    notes: z.string().optional(),
  })
  .optional();

/** Fields the client may edit. id/createdAt/asset paths are kept from the stored copy. */
export const questionUpdate = z.object({
  questionNumber: z.string(),
  domain,
  triageStatus: triage,
  confidenceAtAttempt: confidence,
  tags: z.array(z.string()),
  stemMarkdownLatex: z.string(),
  choices: z.array(choice).optional(),
  highlights: z.array(z.object({ start: z.number().int(), end: z.number().int() })).optional(),
  markSchemeLatex: z.string().optional(),
  rootCauses: z.array(rootCause),
  preSolutionHypothesis: z.string().optional(),
  educationalObjective: z.string().optional(),
  mentalTriggerRule: z.string().optional(),
  socraticThread: z.array(
    z.object({ role: z.enum(['user', 'assistant']), content: z.string(), model: z.string().optional() })
  ),
  scratch,
});

export const questionCreate = z.object({
  examId: z.string().regex(/^[a-z0-9_]{3,64}$/).optional(),
  questionNumber: z.string().default(''),
  domain,
  triageStatus: triage,
  confidenceAtAttempt: confidence,
  tags: z.array(z.string()).default([]),
  stemMarkdownLatex: z.string().default(''),
  choices: z.array(choice).optional(),
  markSchemeLatex: z.string().optional(),
  stemImageDataUrl: z.string().optional(),
  workImageDataUrl: z.string().optional(),
});

export const examCreate = z.object({
  title: z.string().min(1),
  items: z.array(
    z.object({ questionNumber: z.string(), triageStatus: triage, confidence, questionId: z.string().optional() })
  ),
});

export const ocrResult = z.object({
  questionNumber: z.string().nullable().optional(),
  inferredDomain: domain.catch('general'),
  stemMarkdownLatex: z.string(),
  choices: z.array(z.object({ label: z.string(), text: z.string() })).nullable().optional(),
  markSchemeLatex: z.string().nullable().optional(),
  uncertain: z.array(z.string()).optional().default([]),
});

export const layoutResult = z.object({
  questions: z.array(
    z.object({
      number: z.string(),
      box_2d: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      inferredDomain: domain.catch('general'),
    })
  ),
});

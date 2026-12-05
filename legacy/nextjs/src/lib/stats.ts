import type { ExamRecord, QuestionItem, RootCause, TriageStatus } from '../types/vault';

export interface Stats {
  calibration: { confidence: number; attempts: number; correctPct: number }[];
  rootCauses: { cause: RootCause; count: number; pct: number }[];
  blindspots: number;
  illusionsOfSafety: number;
  totalQuestions: number;
}

/**
 * Calibration uses every triaged attempt: exam grid items (including mastered ones, which
 * have no question file) plus standalone questions that aren't part of an exam.
 */
export function computeStats(questions: QuestionItem[], exams: ExamRecord[]): Stats {
  const attempts: { confidence: number; status: TriageStatus }[] = [];
  for (const e of exams) for (const it of e.items) attempts.push({ confidence: it.confidence, status: it.triageStatus });
  for (const q of questions) if (!q.examId) attempts.push({ confidence: q.confidenceAtAttempt, status: q.triageStatus });

  const calibration = [1, 2, 3, 4, 5].map((c) => {
    const at = attempts.filter((a) => a.confidence === c);
    const correct = at.filter((a) => a.status !== 'wrong').length;
    return { confidence: c, attempts: at.length, correctPct: at.length ? Math.round((correct / at.length) * 100) : 0 };
  });

  const counts = new Map<RootCause, number>();
  for (const q of questions) for (const rc of q.rootCauses) counts.set(rc, (counts.get(rc) ?? 0) + 1);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const rootCauses = [...counts.entries()]
    .map(([cause, count]) => ({ cause, count, pct: total ? Math.round((count / total) * 100) : 0 }))
    .sort((a, b) => b.count - a.count);

  return {
    calibration,
    rootCauses,
    blindspots: questions.filter((q) => q.triageStatus === 'wrong' && q.confidenceAtAttempt >= 4).length,
    illusionsOfSafety: questions.filter((q) => q.triageStatus !== 'wrong' && q.confidenceAtAttempt <= 2).length,
    totalQuestions: questions.length,
  };
}

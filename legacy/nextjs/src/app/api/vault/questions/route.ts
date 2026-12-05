import { NextResponse } from 'next/server';
import { handle } from '@/lib/api';
import { newQuestionId } from '@/lib/ids';
import { questionCreate } from '@/lib/schemas';
import { ensureCard } from '@/lib/srs-store';
import { getExam, listQuestions, saveAssetFromDataUrl, saveExam, saveQuestion } from '@/lib/vault-fs';
import type { QuestionItem } from '@/types/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const qs = await listQuestions();
  return NextResponse.json(
    qs.map((q) => ({
      id: q.id,
      examId: q.examId,
      questionNumber: q.questionNumber,
      domain: q.domain,
      triageStatus: q.triageStatus,
      confidenceAtAttempt: q.confidenceAtAttempt,
      tags: q.tags,
      rootCauses: q.rootCauses,
      preview: q.stemMarkdownLatex.slice(0, 160),
      hasHypothesis: !!q.preSolutionHypothesis,
      createdAt: q.createdAt,
    }))
  );
});

export const POST = handle(async (req: Request) => {
  const body = questionCreate.parse(await req.json());
  const id = newQuestionId();
  const now = new Date().toISOString();
  const q: QuestionItem = {
    id,
    examId: body.examId,
    questionNumber: body.questionNumber,
    domain: body.domain,
    triageStatus: body.triageStatus,
    confidenceAtAttempt: body.confidenceAtAttempt as QuestionItem['confidenceAtAttempt'],
    tags: body.tags,
    stemMarkdownLatex: body.stemMarkdownLatex,
    choices: body.choices,
    markSchemeLatex: body.markSchemeLatex,
    rootCauses: [],
    socraticThread: [],
    createdAt: now,
    updatedAt: now,
  };
  if (body.stemImageDataUrl) q.stemImageRelPath = await saveAssetFromDataUrl(id, 'stem', body.stemImageDataUrl);
  if (body.workImageDataUrl) q.workImageRelPath = await saveAssetFromDataUrl(id, 'work', body.workImageDataUrl);
  const saved = await saveQuestion(q);

  if (q.triageStatus !== 'mastered') await ensureCard(saved, 'problem_retest');

  if (q.examId) {
    const exam = await getExam(q.examId);
    if (exam) {
      const item = exam.items.find((i) => i.questionNumber === q.questionNumber && !i.questionId);
      if (item) {
        item.questionId = id;
        await saveExam(exam);
      }
    }
  }
  return NextResponse.json(saved, { status: 201 });
});

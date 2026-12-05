import { NextResponse } from 'next/server';
import { handle } from '@/lib/api';
import { questionUpdate } from '@/lib/schemas';
import { ensureCard } from '@/lib/srs-store';
import { getQuestion, saveQuestion } from '@/lib/vault-fs';
import type { QuestionItem } from '@/types/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  const q = await getQuestion(id);
  if (!q) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(q);
});

export const PUT = handle(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  const existing = await getQuestion(id);
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = questionUpdate.parse(await req.json());
  const merged: QuestionItem = {
    ...existing,
    ...body,
    confidenceAtAttempt: body.confidenceAtAttempt as QuestionItem['confidenceAtAttempt'],
    id: existing.id,
    createdAt: existing.createdAt,
    stemImageRelPath: existing.stemImageRelPath,
    workImageRelPath: existing.workImageRelPath,
    examId: existing.examId,
  };
  const saved = await saveQuestion(merged);
  if (saved.triageStatus !== 'mastered') await ensureCard(saved, 'problem_retest');
  return NextResponse.json(saved);
});

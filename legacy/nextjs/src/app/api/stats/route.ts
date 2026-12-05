import { NextResponse } from 'next/server';
import { handle } from '@/lib/api';
import { getDueQueue } from '@/lib/srs-store';
import { computeStats } from '@/lib/stats';
import { listExams, listQuestions } from '@/lib/vault-fs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const [questions, exams, due] = await Promise.all([listQuestions(), listExams(), getDueQueue()]);
  return NextResponse.json({ ...computeStats(questions, exams), dueCount: due.length, examCount: exams.length });
});

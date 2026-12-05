import { NextResponse } from 'next/server';
import { handle } from '@/lib/api';
import { newExamId } from '@/lib/ids';
import { examCreate } from '@/lib/schemas';
import { listExams, saveExam } from '@/lib/vault-fs';
import type { ExamRecord } from '@/types/vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async () => NextResponse.json(await listExams()));

export const POST = handle(async (req: Request) => {
  const body = examCreate.parse(await req.json());
  const exam: ExamRecord = {
    id: newExamId(body.title),
    title: body.title,
    items: body.items,
    createdAt: new Date().toISOString(),
  };
  await saveExam(exam);
  return NextResponse.json(exam, { status: 201 });
});

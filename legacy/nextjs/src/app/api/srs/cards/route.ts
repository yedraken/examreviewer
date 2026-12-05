import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle } from '@/lib/api';
import { ensureCard } from '@/lib/srs-store';
import { getQuestion } from '@/lib/vault-fs';

export const runtime = 'nodejs';

const body = z.object({
  questionId: z.string(),
  kind: z.enum(['concept_cloze', 'problem_retest']),
});

/** Create a card for a question (idempotent). */
export const POST = handle(async (req: Request) => {
  const { questionId, kind } = body.parse(await req.json());
  const q = await getQuestion(questionId);
  if (!q) return NextResponse.json({ error: 'Question not found' }, { status: 404 });
  if (kind === 'concept_cloze' && !q.educationalObjective && !q.mentalTriggerRule) {
    return NextResponse.json(
      { error: 'Write an educational objective or trigger rule first — that is what the card asks you to recall.' },
      { status: 400 }
    );
  }
  return NextResponse.json(await ensureCard(q, kind), { status: 201 });
});

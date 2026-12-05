import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle } from '@/lib/api';
import { pushQuestionToAnki } from '@/lib/anki-connect';
import { cardIdFor, ensureCard } from '@/lib/srs-store';
import { getQuestion, saveCard } from '@/lib/vault-fs';

export const runtime = 'nodejs';

const body = z.object({
  questionId: z.string(),
  kind: z.enum(['concept_cloze', 'problem_retest']),
  /** Hand scheduling of this card to Anki so the app stops scheduling it too. */
  transferToAnki: z.boolean().default(true),
});

export const POST = handle(async (req: Request) => {
  const { questionId, kind, transferToAnki } = body.parse(await req.json());
  const q = await getQuestion(questionId);
  if (!q) return NextResponse.json({ error: 'Question not found' }, { status: 404 });
  const noteId = await pushQuestionToAnki(q, kind);
  if (transferToAnki) {
    const card = await ensureCard(q, kind);
    await saveCard({ ...card, id: cardIdFor(q.id, kind), scheduler: 'anki', ankiNoteId: noteId });
  }
  return NextResponse.json({ noteId, scheduler: transferToAnki ? 'anki' : 'app' });
});

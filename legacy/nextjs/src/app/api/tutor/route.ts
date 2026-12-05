import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle } from '@/lib/api';
import { stream } from '@/lib/llm';
import { socraticSystemPrompt } from '@/lib/prompts';
import { getQuestion } from '@/lib/vault-fs';

export const runtime = 'nodejs';

const body = z.object({
  questionId: z.string(),
  route: z.enum(['tutorFast', 'tutorDeep']).default('tutorFast'),
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).min(1),
});

/** Streams plain text. The model name is returned in the X-Model header. */
export const POST = handle(async (req: Request) => {
  const { questionId, route, messages } = body.parse(await req.json());
  const q = await getQuestion(questionId);
  if (!q) return NextResponse.json({ error: 'Question not found' }, { status: 404 });
  if (!q.preSolutionHypothesis?.trim()) {
    return NextResponse.json(
      { error: 'Write and save your hypothesis first — the tutor unlocks after that.' },
      { status: 403 }
    );
  }
  const { stream: s, model } = await stream(route, [
    { role: 'system', content: socraticSystemPrompt(q) },
    ...messages,
  ]);
  return new Response(s, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Model': model, 'Cache-Control': 'no-cache' },
  });
});

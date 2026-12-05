import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle } from '@/lib/api';
import { recordReview } from '@/lib/srs-store';

export const runtime = 'nodejs';

const body = z.object({
  cardId: z.string().regex(/^[a-z0-9_]{3,64}$/),
  grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  elapsedMs: z.number().int().nonnegative().optional(),
});

export const POST = handle(async (req: Request) => {
  const { cardId, grade, elapsedMs } = body.parse(await req.json());
  const card = await recordReview(cardId, grade, elapsedMs);
  return NextResponse.json({ cardId, due: card.fsrs.due });
});

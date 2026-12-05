import { NextResponse } from 'next/server';
import { handle } from '@/lib/api';
import { getDueQueue } from '@/lib/srs-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = handle(async (req: Request) => {
  const interleave = new URL(req.url).searchParams.get('interleave') === '1';
  const queue = await getDueQueue({ interleave });
  return NextResponse.json(
    queue.map(({ card, question, intervals, priority }) => ({
      cardId: card.id,
      kind: card.kind,
      intervals,
      blindspot: priority === 1,
      question,
    }))
  );
});

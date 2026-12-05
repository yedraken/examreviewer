import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle } from '@/lib/api';
import { complete } from '@/lib/llm';
import { LAYOUT_PROMPT } from '@/lib/prompts';
import { layoutResult } from '@/lib/schemas';

export const runtime = 'nodejs';

const body = z.object({ pageImageDataUrl: z.string().startsWith('data:image/'), page: z.number().int().min(1) });

const clamp = (n: number) => Math.min(1000, Math.max(0, n));

export const POST = handle(async (req: Request) => {
  const { pageImageDataUrl, page } = body.parse(await req.json());
  const { json } = await complete(
    'vision',
    [
      {
        role: 'user',
        content: [
          { type: 'text', text: LAYOUT_PROMPT },
          { type: 'image_url', image_url: { url: pageImageDataUrl } },
        ],
      },
    ],
    { json: true }
  );
  const parsed = layoutResult.parse(json);
  const questions = parsed.questions
    .map((q) => {
      const [y0, x0, y1, x1] = q.box_2d.map(clamp);
      return { ...q, page, box_2d: [Math.min(y0, y1), Math.min(x0, x1), Math.max(y0, y1), Math.max(x0, x1)] };
    })
    .filter((q) => q.box_2d[2] - q.box_2d[0] > 5 && q.box_2d[3] - q.box_2d[1] > 5);
  return NextResponse.json({ questions });
});

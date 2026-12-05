import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handle } from '@/lib/api';
import { complete, type LlmMessage } from '@/lib/llm';
import { OCR_PROMPT } from '@/lib/prompts';
import { ocrResult } from '@/lib/schemas';

export const runtime = 'nodejs';

const body = z.object({
  imageDataUrl: z.string().startsWith('data:image/'),
  markSchemeDataUrl: z.string().startsWith('data:image/').optional(),
});

export const POST = handle(async (req: Request) => {
  const { imageDataUrl, markSchemeDataUrl } = body.parse(await req.json());
  const content: Exclude<LlmMessage['content'], string> = [
    { type: 'text', text: OCR_PROMPT },
    { type: 'text', text: 'QUESTION IMAGE:' },
    { type: 'image_url', image_url: { url: imageDataUrl } },
  ];
  if (markSchemeDataUrl) {
    content.push({ type: 'text', text: 'MARK SCHEME / EXPLANATION IMAGE:' });
    content.push({ type: 'image_url', image_url: { url: markSchemeDataUrl } });
  }
  const { json, model } = await complete('vision', [{ role: 'user', content }], { json: true });
  return NextResponse.json({ ...ocrResult.parse(json), model });
});

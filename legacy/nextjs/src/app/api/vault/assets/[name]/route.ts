import { handle } from '@/lib/api';
import { readAsset } from '@/lib/vault-fs';

export const runtime = 'nodejs';

export const GET = handle(async (_req: Request, { params }: { params: Promise<{ name: string }> }) => {
  const { name } = await params;
  const { data, type } = await readAsset(name);
  return new Response(new Uint8Array(data), {
    headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=60' },
  });
});

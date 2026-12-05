import { NextResponse } from 'next/server';
import { handle } from '@/lib/api';
import { runGitSync } from '@/lib/git-sync';
import { getVaultPath } from '@/lib/vault-fs';

export const runtime = 'nodejs';

let running = false;

export const POST = handle(async () => {
  if (running) return NextResponse.json({ ok: false, error: 'A sync is already running' }, { status: 409 });
  running = true;
  try {
    const result = await runGitSync(getVaultPath());
    return NextResponse.json(result, { status: result.ok ? 200 : 409 });
  } finally {
    running = false;
  }
});

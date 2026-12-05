import { NextResponse } from 'next/server';
import { handle } from '@/lib/api';
import { detectFsrsVersion } from '@/lib/fsrs';
import { loadCardsWithRepair } from '@/lib/srs-store';
import { getVaultPath, readParams, vaultExists } from '@/lib/vault-fs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Vault location, FSRS version in use, and any card files repaired from the review log. */
export const GET = handle(async () => {
  const path = getVaultPath();
  const exists = await vaultExists();
  const fsrs = detectFsrsVersion();
  const params = exists ? await readParams() : null;
  const { cards, repaired } = exists ? await loadCardsWithRepair() : { cards: [], repaired: [] };
  return NextResponse.json({
    vaultPath: path,
    exists,
    fsrs,
    customWeights: params ? { count: params.w.length, used: params.w.length === fsrs.weights } : null,
    cards: cards.length,
    repaired,
  });
});

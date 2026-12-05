import type { Grade } from 'ts-fsrs';
import {
  appendRevlog,
  getCard,
  getConfig,
  getDeviceName,
  getQuestion,
  listCards,
  listQuestions,
  readParams,
  readRevlog,
  saveCard,
} from './vault-fs';
import {
  createScheduler,
  deserializeCard,
  previewIntervals,
  replayCard,
  reviewCard,
  seedCardFromTriage,
  serializeCard,
} from './fsrs';
import { createEmptyCard } from 'ts-fsrs';
import type { CardKind, QuestionItem, ReviewTriage, VaultCard } from '../types/vault';

export function cardIdFor(questionId: string, kind: CardKind) {
  return `${questionId}_${kind === 'concept_cloze' ? 'cloze' : 'retest'}`;
}

function parseCardId(id: string): { questionId: string; kind: CardKind } | null {
  const m = /^(.+)_(cloze|retest)$/.exec(id);
  return m ? { questionId: m[1], kind: m[2] === 'cloze' ? 'concept_cloze' : 'problem_retest' } : null;
}

export async function getScheduler() {
  const [config, params] = await Promise.all([getConfig(), readParams()]);
  return createScheduler(config.desiredRetention, params?.w);
}

/** Create a card for a question if it doesn't exist yet. Retest cards are seeded from triage. */
export async function ensureCard(q: QuestionItem, kind: CardKind): Promise<VaultCard> {
  const id = cardIdFor(q.id, kind);
  const existing = await getCard(id).catch(() => null);
  if (existing) return existing;
  const now = new Date();
  const fsrsCard =
    kind === 'problem_retest' && q.triageStatus !== 'mastered'
      ? seedCardFromTriage(q.triageStatus as ReviewTriage, now)
      : createEmptyCard(now);
  const card: VaultCard = {
    id,
    questionId: q.id,
    kind,
    fsrs: serializeCard(fsrsCard),
    scheduler: 'app',
    createdAt: now.toISOString(),
  };
  await saveCard(card);
  return card;
}

/** Load all cards, rebuilding any whose file can't be parsed by replaying the review log. */
export async function loadCardsWithRepair(): Promise<{ cards: VaultCard[]; repaired: string[] }> {
  const { cards, broken } = await listCards();
  if (!broken.length) return { cards, repaired: [] };
  const scheduler = await getScheduler();
  const revlog = await readRevlog();
  const repaired: string[] = [];
  for (const id of broken) {
    const parsed = parseCardId(id);
    if (!parsed) continue;
    const q = await getQuestion(parsed.questionId).catch(() => null);
    const createdAt = q ? new Date(q.createdAt) : new Date();
    const card = replayCard(
      scheduler,
      createdAt,
      revlog.filter((r) => r.cardId === id)
    );
    const vc: VaultCard = {
      id,
      questionId: parsed.questionId,
      kind: parsed.kind,
      fsrs: serializeCard(card),
      scheduler: 'app',
      createdAt: createdAt.toISOString(),
    };
    await saveCard(vc);
    cards.push(vc);
    repaired.push(id);
  }
  return { cards, repaired };
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type DueItem = {
  card: VaultCard;
  question: QuestionItem;
  intervals: Record<1 | 2 | 3 | 4, string>;
  priority: number;
};

/**
 * Due queue. High-confidence errors ("blindspots") go first.
 * With interleave on, the rest is shuffled so topics are mixed.
 */
export async function getDueQueue(opts: { interleave?: boolean; now?: Date } = {}): Promise<DueItem[]> {
  const now = opts.now ?? new Date();
  const scheduler = await getScheduler();
  const { cards } = await loadCardsWithRepair();
  const questions = new Map((await listQuestions()).map((q) => [q.id, q]));
  const due: DueItem[] = [];
  for (const card of cards) {
    if (card.scheduler !== 'app') continue;
    const q = questions.get(card.questionId);
    if (!q) continue;
    const fc = deserializeCard(card.fsrs);
    if (fc.due.getTime() > now.getTime()) continue;
    const blindspot = q.triageStatus === 'wrong' && q.confidenceAtAttempt >= 4;
    due.push({
      card,
      question: q,
      intervals: previewIntervals(scheduler, fc, now),
      priority: blindspot ? 1 : 0,
    });
  }
  const blind = due.filter((d) => d.priority === 1);
  const rest = due.filter((d) => d.priority === 0);
  if (opts.interleave) return [...shuffle(blind), ...shuffle(rest)];
  const byDue = (a: DueItem, b: DueItem) => String(a.card.fsrs.due).localeCompare(String(b.card.fsrs.due));
  return [...blind.sort(byDue), ...rest.sort(byDue)];
}

export async function recordReview(cardId: string, grade: 1 | 2 | 3 | 4, elapsedMs?: number) {
  const card = await getCard(cardId);
  if (!card) throw new Error(`Card not found: ${cardId}`);
  const scheduler = await getScheduler();
  const now = new Date();
  const { card: next } = reviewCard(scheduler, deserializeCard(card.fsrs), grade as Grade, now);
  const updated: VaultCard = { ...card, fsrs: serializeCard(next) };
  await saveCard(updated);
  await appendRevlog({
    cardId,
    grade,
    reviewedAt: now.toISOString(),
    source: 'app',
    device: getDeviceName(),
    ...(elapsedMs ? { elapsedMs } : {}),
  });
  return updated;
}

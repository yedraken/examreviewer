import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs';
import type { ReviewTriage, SerializedFsrsCard } from '../types/vault';

export type Scheduler = ReturnType<typeof fsrs>;

/** 21 weights = FSRS-6, 34 = FSRS-7. */
export function detectFsrsVersion(): { weights: number; version: number | 'unknown' } {
  const n = generatorParameters().w.length;
  return { weights: n, version: n === 21 ? 6 : n === 34 ? 7 : 'unknown' };
}

export function createScheduler(desiredRetention = 0.9, customWeights?: number[]): Scheduler {
  const defaultLen = generatorParameters().w.length;
  const useCustom = customWeights && customWeights.length === defaultLen;
  if (customWeights && !useCustom) {
    console.warn(
      `[fsrs] Ignoring custom weights: got ${customWeights.length}, scheduler expects ${defaultLen}.`
    );
  }
  return fsrs(
    generatorParameters({
      request_retention: desiredRetention,
      enable_fuzz: true,
      ...(useCustom ? { w: customWeights } : {}),
    })
  );
}

/** Hours until the FIRST review, by exam triage result. Triage is not a review: no revlog entry. */
export const TRIAGE_FIRST_DUE_HOURS: Record<ReviewTriage, number> = {
  wrong: 4,
  right_unsure: 24,
  right_slow: 72,
};

export function seedCardFromTriage(triage: ReviewTriage, now = new Date()): Card {
  const card = createEmptyCard(now);
  card.due = new Date(now.getTime() + TRIAGE_FIRST_DUE_HOURS[triage] * 3_600_000);
  return card;
}

export function serializeCard(card: Card): SerializedFsrsCard {
  return JSON.parse(JSON.stringify(card));
}

export function deserializeCard(s: SerializedFsrsCard): Card {
  const c = { ...s } as any;
  c.due = new Date(s.due);
  if (s.last_review) c.last_review = new Date(s.last_review as string);
  return c as Card;
}

export function reviewCard(scheduler: Scheduler, card: Card, grade: Grade, now = new Date()) {
  return scheduler.next(card, now, grade);
}

/** Due date for each of the four ratings, for showing on the buttons. */
export function previewIntervals(scheduler: Scheduler, card: Card, now = new Date()) {
  const preview = scheduler.repeat(card, now);
  const grades: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];
  return Object.fromEntries(grades.map((g) => [g, preview[g].card.due.toISOString()])) as Record<
    1 | 2 | 3 | 4,
    string
  >;
}

/** Rebuild a card's state by replaying its reviews (used when a card file is corrupted by a merge). */
export function replayCard(
  scheduler: Scheduler,
  createdAt: Date,
  reviews: { grade: 1 | 2 | 3 | 4; reviewedAt: string }[]
): Card {
  let card = createEmptyCard(createdAt);
  for (const r of reviews) card = scheduler.next(card, new Date(r.reviewedAt), r.grade as Grade).card;
  return card;
}

export { formatInterval } from './format';

export { Rating };

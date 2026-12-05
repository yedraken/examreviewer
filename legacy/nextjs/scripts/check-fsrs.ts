// Run with: npm run check-fsrs
// Prints which FSRS version the installed ts-fsrs uses and does a sample review.
import { createEmptyCard } from 'ts-fsrs';
import { createScheduler, detectFsrsVersion, previewIntervals, formatInterval } from '../src/lib/fsrs';

const v = detectFsrsVersion();
console.log(`ts-fsrs default weights: ${v.weights} → FSRS-${v.version}`);
const s = createScheduler(0.9);
const now = new Date();
const preview = previewIntervals(s, createEmptyCard(now), now);
console.log('New card intervals:', {
  again: formatInterval(preview[1], now),
  hard: formatInterval(preview[2], now),
  good: formatInterval(preview[3], now),
  easy: formatInterval(preview[4], now),
});

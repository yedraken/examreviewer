export function interval(history, rating) {
  if (rating === 'Again') return 1;
  if (rating === 'Hard') return 3;
  const prev = history.at(-1);
  return !prev || prev.days < 7 ? 7 : Math.min(90, prev.days * 2);
}
export function nextDate(days, now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
export function safeUrl(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol)) return url.href;
  } catch {}
  return '';
}
export const elapsed = (a, now = Date.now()) => a.ms + (a.start ? Math.max(0, now-a.start) : 0);
export const canHint = (a, now) => !a.cold && elapsed(a, now) >= a.minutes*60000;


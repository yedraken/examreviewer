export function formatInterval(fromIso: string, now = new Date()): string {
  const mins = Math.max(0, (new Date(fromIso).getTime() - now.getTime()) / 60000);
  if (mins < 60) return `${Math.round(mins)}m`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h`;
  if (mins < 60 * 24 * 30) return `${Math.round(mins / 1440)}d`;
  if (mins < 60 * 24 * 365) return `${(mins / 43200).toFixed(1)}mo`;
  return `${(mins / 525600).toFixed(1)}y`;
}

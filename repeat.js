// Repeat-offender detection (missed a concept you already wrote a rule for) and duplicate-capture checks.
import { S, store, askJson, blobToImage, h, DOMAINS } from './core.js';

// ───────── duplicates ─────────
/** 64-bit difference hash of an image, as 16 hex chars. */
export async function imageHash(blob) {
  try {
    const img = await blobToImage(blob);
    const c = h('canvas', { width: 9, height: 8 }); const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 9, 8);
    const d = ctx.getImageData(0, 0, 9, 8).data;
    const g = (x, y) => { const i = (y * 9 + x) * 4; return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; };
    let bits = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += g(x, y) > g(x + 1, y) ? '1' : '0';
    return BigInt('0b' + bits).toString(16).padStart(16, '0');
  } catch { return null; }
}
function hamming(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}
const words = (s) => String(s || '').toLowerCase().replace(/\\[a-z]+|[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
function shingles(s) { const w = words(s); const out = new Set(); for (let i = 0; i + 2 < w.length; i++) out.add(w.slice(i, i + 3).join(' ')); return out; }
function jaccard(a, b) { if (!a.size || !b.size) return 0; let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i); }

/** Existing questions that look like the same question: same image, near-same text, or same source ID. */
export function findDuplicates({ imgHash, stem, source, excludeId }) {
  const sh = stem && stem.length >= 40 ? shingles(stem) : null;
  const out = [];
  for (const q of S.questions.values()) {
    if (q.id === excludeId) continue;
    let why = null;
    if (source?.externalId && q.source?.externalId && source.externalId === q.source.externalId && (source.name || '') === (q.source.name || '')) why = 'same source ID';
    else if (imgHash && q.imgHash && hamming(imgHash, q.imgHash) <= 5) why = 'same image';
    else if (sh && q.stem && jaccard(sh, shingles(q.stem)) >= 0.8) why = 'near-identical text';
    if (why) out.push({ q, why });
  }
  return out;
}

// ───────── repeat offenders ─────────
function candidates(q) {
  const tags = new Set(q.tags || []);
  return [...S.questions.values()]
    .filter((o) => o.id !== q.id && o.createdAt < q.createdAt && (o.trigger || o.objective || o.move) && (o.domain === q.domain || (o.tags || []).some((t) => tags.has(t))))
    .map((o) => ({ o, shared: (o.tags || []).filter((t) => tags.has(t)).length }))
    .sort((a, b) => b.shared - a.shared || b.o.createdAt.localeCompare(a.o.createdAt))
    .slice(0, 25);
}

/**
 * Does this newly missed question test a concept you already wrote a rule for?
 * Uses Claude when available; otherwise falls back to shared tags.
 */
export async function checkRepeat(q, { useAI = true } = {}) {
  if (q.triage === 'mastered') return null;
  const cands = candidates(q);
  let matches = [];
  if (cands.length) {
    if (useAI && (q.stem || (q.tags || []).length)) {
      try {
        const r = await askJson('repeat-check', `A student just missed a new exam question. Decide which of their EARLIER rules (trigger rules / objectives written after previous mistakes) cover the same concept or trap that this new question tests. Only true matches — same underlying concept or the same trap, not just the same broad subject.
NEW QUESTION (${DOMAINS[q.domain]}; tags: ${(q.tags || []).join(', ') || 'none'}):
${(q.stem || '(image only)').slice(0, 1800)}

EARLIER RULES:
${cands.map(({ o }) => `- id ${o.id} [tags: ${(o.tags || []).join(', ') || 'none'}] trigger: ${o.trigger || '—'} | ${o.kind === 'idea' ? `move: ${o.move || '—'}` : `objective: ${o.objective || '—'}`}`).join('\n')}

Reply with ONLY JSON: {"matches":[{"id": string, "why": "one short sentence"}]} (empty list if none).`, { modelTier: 'quick' });
        const ids = new Set(cands.map((c) => c.o.id));
        matches = (r?.matches || []).filter((m) => ids.has(String(m.id))).slice(0, 3).map((m) => ({ qid: String(m.id), why: String(m.why || '') }));
      } catch { matches = fallback(cands); }
    } else matches = fallback(cands);
  }
  q.repeat = { checkedAt: new Date().toISOString(), matches };
  await store.putQ(q);
  for (const m of matches) {
    const old = S.questions.get(m.qid);
    if (old && !(old.relapses || []).includes(q.id)) { old.relapses = [...(old.relapses || []), q.id]; await store.putQ(old); }
  }
  return matches;
}
function fallback(cands) {
  return cands.filter((c) => c.shared > 0).slice(0, 2).map((c) => ({ qid: c.o.id, why: 'Shares the tag' + (c.shared > 1 ? 's' : '') + ' with an earlier mistake.' }));
}

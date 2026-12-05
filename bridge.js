// edr-sync-v1: move questions between your Step 1 app and this app without losing either app's own fields.
import { S, store, toast, saveImage, dataUrlToBlob, newQid, ensureCard, F, DOMAINS, TRIAGE, ROOT, imgBlob, blobToDataUrl, confirmModal, route, isTombstoned } from './core.js';
import { checkRepeat, imageHash } from './repeat.js';

export const PACKET_TYPE = 'edr-sync-v1';
const MAX_ITEMS = 500;

export function looksLikePacket(text) { return /^\s*\{\s*"type"\s*:\s*"edr-sync-v1"/.test(text || ''); }
export function parsePacket(text) {
  const p = JSON.parse(text);
  if (p?.type !== PACKET_TYPE || !Array.isArray(p.items)) throw new Error('not an edr-sync-v1 packet');
  if (p.items.length > MAX_ITEMS) throw new Error(`packet has ${p.items.length} items; the limit is ${MAX_ITEMS} — split it`);
  return p;
}

const str = (v) => (v == null ? undefined : String(v));
const TEXT_FIELDS = ['number', 'stem', 'scheme', 'hypothesis', 'trigger', 'objective'];
function mapChoices(cs) {
  if (!Array.isArray(cs)) return undefined;
  return cs.map((c, i) => ({ label: str(c.label) || String.fromCharCode(65 + i), text: str(c.text) || '', correct: !!c.correct, picked: !!c.picked, ...(c.first ? { first: true } : {}), ...(c.note ? { note: str(c.note) } : {}) }));
}
function mergeDeep(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? mergeDeep(out[k], v) : v;
  return out;
}

/**
 * Upsert by originId. Newer updatedAt wins for text fields; this app's own fields (tutor thread,
 * scratchpad, twins, occlusions) are never overwritten; extensions are merged; reviews are unioned.
 */
export async function importPacket(p, progress = () => {}) {
  const res = { created: 0, updated: 0, unchanged: 0, reviews: 0, errors: [] };
  const byOrigin = new Map([...S.questions.values()].filter((q) => q.originId).map((q) => [q.originId, q]));
  const fresh = [];
  for (const [n, it] of p.items.entries()) {
    progress(`Importing ${n + 1} of ${p.items.length}…`);
    try {
      const originId = str(it.originId);
      if (!originId) throw new Error('missing originId');
      let q = byOrigin.get(originId);
      if (!q && isTombstoned(null, originId, str(it.updatedAt))) { res.unchanged++; continue; }
      const incomingNewer = !q || !it.updatedAt || !q.updatedAt || String(it.updatedAt) > q.updatedAt;
      const isNew = !q;
      if (isNew) {
        const now = new Date().toISOString();
        q = { id: newQid(), originId, number: '', domain: 'general', triage: 'wrong', confidence: 3, tags: [], stem: '', choices: null, scheme: '',
          rootCauses: [], thread: [], scratch: {}, hypothesis: '', objective: '', trigger: '', createdAt: str(it.createdAt) || now, updatedAt: now };
      }
      if (incomingNewer) {
        for (const f of TEXT_FIELDS) if (it[f] != null) q[f] = str(it[f]);
        if (DOMAINS[it.domain]) q.domain = it.domain; else if (isNew && it.extensions?.usmleStep1) q.domain = 'uworld_mcq';
        if (TRIAGE[it.triage]) q.triage = it.triage;
        if (Number.isInteger(+it.confidence) && +it.confidence >= 1 && +it.confidence <= 5) q.confidence = +it.confidence;
        if (Array.isArray(it.tags)) q.tags = [...new Set([...(q.tags || []), ...it.tags.map(String)])];
        if (Array.isArray(it.rootCauses)) q.rootCauses = it.rootCauses.map(String).filter((r) => ROOT[r]);
        const ch = mapChoices(it.choices); if (ch) q.choices = ch;
        if (it.source && typeof it.source === 'object') q.source = { ...(q.source || {}), ...Object.fromEntries(Object.entries(it.source).map(([k, v]) => [k, str(v)])) };
        if (it.context && typeof it.context === 'object' && it.context.text) q.context = { ...(q.context || {}), text: str(it.context.text) };
        if (it.marks && +it.marks.max > 0) q.marks = { max: +it.marks.max, earned: it.marks.earned == null ? null : +it.marks.earned };
        if (Array.isArray(it.rubric)) q.rubric = it.rubric.map((r) => ({ text: str(r.text) || '', got: !!r.got }));
        if (typeof it.image === 'string' && it.image.startsWith('data:image/') && !q.image) {
          const blob = dataUrlToBlob(it.image);
          q.image = await saveImage(blob); q.imgHash = await imageHash(blob);
        }
        if (q.hypothesis || q.trigger || q.objective) q.reviewedAt ||= str(it.updatedAt) || new Date().toISOString();
      }
      q.extensions = mergeDeep(q.extensions, incomingNewer ? it.extensions : mergeDeep(it.extensions, q.extensions));
      await store.putQ(q);
      if (isNew) { res.created++; fresh.push(q); byOrigin.set(originId, q); } else if (incomingNewer) res.updated++; else res.unchanged++;
      if (q.triage !== 'mastered') {
        const card = ensureCard(q, 'retest');
        res.reviews += await mergeReviews(q, card, it.revlog, p.source);
      }
    } catch (e) { res.errors.push(`item ${n + 1}: ${e.message}`); }
  }
  progress('Checking new questions against your earlier rules…');
  for (const q of fresh.slice(0, 20)) await checkRepeat(q, { useAI: false }).catch(() => {});
  return res;
}

/** Union reviews by time. If the app has never reviewed this card, replay them so the schedule reflects them. */
async function mergeReviews(q, card, list, source) {
  if (!Array.isArray(list) || !list.length) return 0;
  const have = new Set(S.revlog.filter((r) => r.cardId === card.id).map((r) => r.reviewedAt));
  const iso = (v) => { const d = new Date(v); return Number.isNaN(+d) ? null : d.toISOString(); };
  const add = list.filter((r) => r?.reviewedAt && iso(r.reviewedAt) && [1, 2, 3, 4].includes(+r.grade) && !have.has(iso(r.reviewedAt)))
    .map((r) => ({ cardId: card.id, grade: +r.grade, reviewedAt: iso(r.reviewedAt), source: str(source) || 'import', device: 'import', ...(r.elapsedMs ? { elapsedMs: +r.elapsedMs } : {}) }))
    .sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
  if (!add.length) return 0;
  await store.addRevs(add);
  const appReviews = S.revlog.filter((r) => r.cardId === card.id && r.source === 'app').length;
  if (!appReviews) {
    let fsrs = F.newCard(card.id, new Date(q.createdAt));
    for (const r of S.revlog.filter((x) => x.cardId === card.id)) fsrs = F.reviewRaw(fsrs, r.grade, new Date(r.reviewedAt));
    card.fsrs = fsrs; store.putCard(card);
  }
  return add.length;
}

export async function buildPacket({ sinceDays = 0, withImages = false } = {}, progress = () => {}) {
  const since = sinceDays ? Date.now() - sinceDays * 86400000 : 0;
  const qs = [...S.questions.values()].filter((q) => !since || new Date(q.updatedAt) >= since);
  const items = [];
  for (const [n, q] of qs.entries()) {
    progress(`Packing ${n + 1} of ${qs.length}…`);
    const cardIds = new Set([...S.cards.values()].filter((c) => c.qid === q.id && c.kind === 'retest').map((c) => c.id));
    items.push({
      originId: q.originId || 'edr:' + q.id, createdAt: q.createdAt, updatedAt: q.updatedAt,
      number: q.number, domain: q.domain, triage: q.triage, confidence: q.confidence, tags: q.tags || [],
      stem: q.stem, choices: q.choices, scheme: q.scheme, hypothesis: q.hypothesis, trigger: q.trigger, objective: q.objective,
      rootCauses: q.rootCauses || [], source: q.source || null, context: q.context?.text ? { text: q.context.text } : null,
      ...(q.marks ? { marks: q.marks } : {}), ...(q.rubric?.length ? { rubric: q.rubric } : {}),
      extensions: q.extensions || {},
      revlog: S.revlog.filter((r) => cardIds.has(r.cardId)).map((r) => ({ reviewedAt: r.reviewedAt, grade: r.grade, ...(r.elapsedMs ? { elapsedMs: r.elapsedMs } : {}) })),
      ...(withImages && q.image ? { image: await blobToDataUrl(await imgBlob(q.image)) } : {}),
    });
  }
  return { type: PACKET_TYPE, source: 'exam-deep-review', exportedAt: new Date().toISOString(), items };
}

/** Called from the global paste handler. */
export async function offerImport(text) {
  let p;
  try { p = parsePacket(text); } catch (e) { toast('That looks like a sync packet but couldn’t be read: ' + e.message); return; }
  const ok = await confirmModal(`Import ${p.items.length} question${p.items.length === 1 ? '' : 's'}?`,
    `From ${p.source || 'another app'}. Questions already here (same originId) are updated only where the packet is newer; your tutor chats, scratchpads and twins are kept.`, 'Import');
  if (!ok) return;
  toast('Importing…');
  const r = await importPacket(p, () => {});
  toast(`Imported: ${r.created} new, ${r.updated} updated, ${r.unchanged} unchanged, ${r.reviews} reviews.${r.errors.length ? ` ${r.errors.length} skipped.` : ''}`);
  route();
}

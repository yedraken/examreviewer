// Core: DOM helpers, constants, platform capabilities, storage, scheduler, Claude errors, stats, router.
import { routeFor, callProvider, callProviderJson, externalReady, SANDBOX, AI_NAME } from './ai.js';

// ───────── DOM helpers ─────────
export const $ = (s, r = document) => r.querySelector(s);
export const app = document.getElementById('app');
const PROP_KEYS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'multiple', 'rows', 'tabIndex', 'open']);
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROP_KEYS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
export const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };
/** append() that skips null/false (native append would print "null"). */
export const put = (el, ...kids) => { el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false)); return el; };
let toastTimer;
export function toast(msg, action) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, msg, action ? h('button', { class: 'btn small', onclick: () => { t.remove(); action.run(); } }, action.label) : null);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), action ? 9000 : 4200);
}
export const setStatus = (t) => ($('#status').textContent = t);
export const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const newQid = () => 'q' + hex(4);
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtDur = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
export const daysAgo = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso)) / 86400000));
export const ago = (iso) => { const d = daysAgo(iso); return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export function fmtIvl(date, now = new Date()) {
  const m = Math.max(0, (new Date(date) - now) / 60000);
  if (m < 60) return `${Math.round(m)}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  if (m < 43200) return `${Math.round(m / 1440)}d`;
  if (m < 525600) return `${(m / 43200).toFixed(1)}mo`;
  return `${(m / 525600).toFixed(1)}y`;
}
export function reviveDates(o) {
  const out = { ...o };
  for (const [k, v] of Object.entries(out)) if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v)) out[k] = new Date(v);
  return out;
}
export const plain = (o) => JSON.parse(JSON.stringify(o));
export function loadScript(src) {
  return new Promise((res, rej) => {
    if ([...document.scripts].some((s) => s.src === src)) return res();
    const s = h('script', { src });
    s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.append(s);
  });
}
export function dataUrlToBlob(url) {
  const [head, b64] = url.split(',');
  const type = /data:([^;]+)/.exec(head)?.[1] || 'image/png';
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}
export const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
export const canvasBlob = (c, type = 'image/png', q) => new Promise((res) => c.toBlob(res, type, q));
export async function blobToImage(blob) { const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode(); return img; }
export const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'untitled';

// ───────── constants ─────────
export const TRIAGE = { practice: 'Practice', wrong: 'Wrong', right_unsure: 'Right, unsure', right_slow: 'Right, slow', mastered: 'Mastered' };
export const TRIAGE_TONE = { practice: 'sky', wrong: 'rose', right_unsure: 'amber', right_slow: 'sky', mastered: 'emerald' };
export const DOMAINS = { uworld_mcq: 'Vignette / MCQ', math: 'Mathematics', cs: 'Computer science', general: 'General' };
export const ROOT = {
  conceptual_gap: 'Conceptual gap', misread_stem: 'Misread the stem', calculation_or_bug: 'Calculation slip / bug',
  lucky_guess: 'Lucky guess', inefficient_method: 'Inefficient method', formula_forgotten: 'Forgot a formula / fact',
  missed_trick: 'Never saw the trick', edge_case: 'Domain / edge-case trap', exam_technique: 'Exam technique (missed a rubric point)',
};
/** Math-Index categories. Its "Blindspot" is shown as "Never saw the trick" here, because "blindspot" already means wrong-while-confident. */
export const CATEGORIES = {
  blindspot: { label: 'Never saw the trick', root: 'missed_trick', tone: 'rose' },
  trap: { label: 'Trap: domain or edge case', root: 'edge_case', tone: 'amber' },
  concept: { label: 'Concept gap', root: 'conceptual_gap', tone: 'sky' },
  slip: { label: 'Slip: sign or calculation', root: 'calculation_or_bug', tone: 'emerald' },
};
export const LADDER_DAYS = [1, 3, 7, 14, 30];
export const isIdea = (q) => q?.kind === 'idea';
export const CHECKS = {
  misread_stem: ['Before answering, underline NOT / EXCEPT / LEAST / FIRST / BEST in the stem.', 'Re-read the last sentence of the stem and say what it actually asks.'],
  calculation_or_bug: ['Re-check signs, units and the last arithmetic step on every numeric answer.', 'Plug the answer back in, or test n = 0, 1 and the largest case.'],
  conceptual_gap: ['Name the principle or mechanism before choosing a method.', 'If you can’t name it, flag the question and come back.'],
  lucky_guess: ['For each answer, say in one line why the runner-up is wrong. If you can’t, flag it.'],
  inefficient_method: ['Spend 20 seconds choosing the fastest method before writing anything.', 'If you’re past pace, look for a shortcut or move on.'],
  formula_forgotten: ['At the start, write the formulas you keep forgetting on scrap paper.'],
  missed_trick: ['Before grinding, ask: what does this look like that I’ve seen before? Scan your trigger list.'],
  edge_case: ['Before finalising, check the domain, signs and edge cases (0, 1, negatives, empty, boundary).'],
  exam_technique: ['Match the command word (state / explain / show / hence) and write one line per mark.', 'State assumptions and units; finish “hence” questions with the result asked for.'],
};
export const CHIPS = {
  uworld_mcq: [
    ['Which clue did I miss?', 'Without giving the answer, ask me which single clue in the stem I should have weighted more.', 'default'],
    ['Why is my choice tempting?', 'Help me see why the option I chose is tempting and what makes it wrong here.', 'default'],
    ['Mutate the stem', 'Change one detail in the stem so a different option becomes correct, and ask me which one.', 'complex'],
    ['Mechanism chain', 'Walk me through the mechanism step by step, asking me to fill in each step.', 'default'],
  ],
  math: [
    ['Check my algebraic steps', 'Check my working step by step and point to the first line that is wrong, without fixing it for me.', 'complex'],
    ['Test boundary / domain cases', 'Ask me about one boundary or domain case this problem depends on.', 'default'],
    ['Intuitive / geometric meaning', 'Help me see the intuitive or geometric meaning of the key step by asking me questions.', 'default'],
  ],
  cs: [
    ['Find counterexample input', 'Ask me to find an input that breaks my code, with a hint about which kind of input to try.', 'complex'],
    ['Verify my complexity', 'Check my stated time and space complexity against my code. If wrong, ask which loop or recursion I mis-counted.', 'complex'],
    ['Off-by-one & base cases', 'Audit my loop bounds and base cases by asking me what happens at the edges.', 'default'],
    ['Mutate constraints', 'Change one constraint (size, sortedness, negatives, cycles) and ask how my approach must change.', 'complex'],
  ],
  general: [
    ['Where did I go wrong?', 'Ask me one question that pinpoints where my reasoning went wrong.', 'default'],
    ['Explain it back', 'Ask me to explain the key idea in my own words, then point out any gap.', 'default'],
  ],
};
export const DEFAULT_SETTINGS = { retention: 0.9, pace: { uworld_mcq: 90, math: 180, cs: 600, general: 120 }, interleave: false, checklist: '', dailyCap: 0, deadlines: [], archivedTags: [], twinAttempts: 2, confirmAbove: 8, ladderRetireAfter: 0, lastBook: '', atomicOwner: 'app', ankiNoteType: 'edr' };
/** This artifact's address, for links on Anki cards back into the studio. */
export const APP_URL = 'https://claude.ai/artifact/E9U4dajtbYwFiqwK6UKiXa';
/** Cards that are quick recall (Anki-able); re-solves and the ladder always stay here. */
export const ATOMIC_KINDS = ['atom', 'cloze', 'recall', 'occ'];
const TRIAGE_FIRST_DUE_H = { wrong: 4, right_unsure: 24, right_slow: 72 };

// ───────── platform ─────────
export const C = { db: null, user: null, sample: null, assets: null, downloads: null, uid: null, images: false };
export const use = (n) => (window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
export const session = { queue: { type: 'due' }, studioTab: 'tutor' };

// ───────── storage ─────────
export const S = { questions: new Map(), cards: new Map(), exams: new Map(), playbooks: new Map(), tombstones: new Map(), revlog: [], settings: structuredClone(DEFAULT_SETTINGS), mode: 'memory' };
let base = null;
const chains = new Map();
function queueWrite(key, fn) {
  const next = (chains.get(key) || Promise.resolve()).catch(() => {}).then(fn);
  chains.set(key, next);
  return next.catch((e) => {
    console.error(e);
    if (e?.code === 'quota_exceeded') toast('Your vault storage is full — delete some questions or images.');
    else if (e?.code === 'invalid_argument') toast('Could not save (the item may be too large — try a smaller image).');
    else if (e?.code === 'unavailable' || !navigator.onLine) toast('Offline — saved in this browser; it will sync when you reconnect and reopen.');
    else toast('Could not save: ' + (e?.message || e?.code || 'unknown error'));
  });
}
const LS_KEY = 'edr-vault-v1';
let lsTimer, mirrorWarned = false;
function snapshot(stripImages) {
  const qs = [...S.questions.values()].map((q) => (stripImages && q.image?.data ? { ...q, image: { stripped: true } } : q));
  return JSON.stringify({ savedAt: new Date().toISOString(), questions: qs, cards: [...S.cards.values()], exams: [...S.exams.values()],
    playbooks: [...S.playbooks.values()], tombstones: [...S.tombstones.values()], revlog: S.revlog, settings: S.settings });
}
// IndexedDB holds the browser copy (no 5 MB limit); localStorage is the fallback.
export const idb = {
  db: null,
  open() {
    if (this.db) return this.db;
    this.db = new Promise((res, rej) => {
      try { const r = indexedDB.open('exam-deep-review', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }
      catch (e) { rej(e); }
    });
    return this.db;
  },
  async get(k) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
};
/** The browser copy: the whole store in local mode, an offline cache in account mode. */
function saveLocalSoon() {
  clearTimeout(lsTimer);
  lsTimer = setTimeout(async () => {
    try { await idb.set(LS_KEY, snapshot(false)); return; } catch { /* fall back */ }
    try { localStorage.setItem(LS_KEY, snapshot(false)); }
    catch {
      try { localStorage.setItem(LS_KEY, snapshot(true)); }
      catch { if (S.mode !== 'db' && !mirrorWarned) { mirrorWarned = true; toast('This browser could not save (storage full or blocked).'); } }
    }
  }, 400);
}
function persist(colName, id, data) {
  saveLocalSoon();
  if (S.mode !== 'db') return Promise.resolve();
  const ref = colName ? base.collection(colName).doc(id) : base;
  const body = plain(data);
  return queueWrite(ref.path, () => ref.set(body));
}
function remove(colName, id) {
  saveLocalSoon();
  if (S.mode !== 'db') return Promise.resolve();
  const ref = base.collection(colName).doc(id);
  return queueWrite(ref.path, () => ref.delete());
}
export const store = {
  putQ(q) { q.updatedAt = new Date().toISOString(); S.questions.set(q.id, q); return persist('questions', q.id, q); },
  putCard(c) { c.updatedAt = new Date().toISOString(); S.cards.set(c.id, c); return persist('cards', c.id, c); },
  delCard(id) { S.cards.delete(id); return remove('cards', id); },
  putExam(e) { S.exams.set(e.id, e); return persist('exams', e.id, e); },
  putPlaybook(p) { S.playbooks.set(p.id, p); return persist('playbooks', p.id, p); },
  addRev(entry) {
    S.revlog.push(entry);
    const k = dayKey(new Date(entry.reviewedAt));
    return persist('revlog', k, { entries: S.revlog.filter((r) => dayKey(new Date(r.reviewedAt)) === k) });
  },
  async addRevs(entries) {
    S.revlog.push(...entries);
    S.revlog.sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
    for (const k of new Set(entries.map((e) => dayKey(new Date(e.reviewedAt))))) {
      await persist('revlog', k, { entries: S.revlog.filter((r) => dayKey(new Date(r.reviewedAt)) === k) });
    }
  },
  async removeRev(entry) {
    const i = S.revlog.lastIndexOf(entry);
    if (i === -1) return;
    S.revlog.splice(i, 1);
    const k = dayKey(new Date(entry.reviewedAt));
    await persist('revlog', k, { entries: S.revlog.filter((r) => dayKey(new Date(r.reviewedAt)) === k) });
  },
  delPlaybook(id) { S.playbooks.delete(id); return remove('playbooks', id); },
  saveSettings() { return persist(null, null, { settings: S.settings }); },
  /** Delete a question and its cards, leaving a deletion marker so a later merge or import can't bring it back. Returns an undo function. */
  async delQ(id) {
    const q = S.questions.get(id);
    if (!q) return () => {};
    const cards = [...S.cards.values()].filter((c) => c.qid === id);
    for (const c of cards) await store.delCard(c.id);
    S.questions.delete(id);
    await remove('questions', id);
    const tomb = { id, originId: q.originId || null, deletedAt: new Date().toISOString() };
    S.tombstones.set(id, tomb); await persist('tombstones', id, tomb);
    return async () => {
      S.tombstones.delete(id); await remove('tombstones', id);
      await store.putQ(q);
      for (const c of cards) await store.putCard(c);
    };
  },
};
const pendingQ = new Map();
export function saveQSoon(q) {
  S.questions.set(q.id, q);
  clearTimeout(pendingQ.get(q.id));
  pendingQ.set(q.id, setTimeout(() => { pendingQ.delete(q.id); store.putQ(q); }, 700));
}
export function flushPending() {
  for (const [id, t] of pendingQ) { clearTimeout(t); store.putQ(S.questions.get(id)); }
  pendingQ.clear();
}
addEventListener('pagehide', flushPending);

export async function loadAll() {
  if (C.db && C.uid) {
    try {
      base = C.db.doc(`data/users/${C.uid}/vault`);
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000));
      const [bs, qs, cs, es, ps, rs, ts] = await Promise.race([
        Promise.all([base.get(), ...['questions', 'cards', 'exams', 'playbooks', 'revlog', 'tombstones'].map((n) => base.collection(n).get())]),
        timeout,
      ]);
      if (bs.exists) Object.assign(S.settings, structuredClone(bs.data().settings || {}));
      for (const d of qs.docs) S.questions.set(d.id, structuredClone(d.data()));
      for (const d of cs.docs) S.cards.set(d.id, structuredClone(d.data()));
      for (const d of es.docs) S.exams.set(d.id, structuredClone(d.data()));
      for (const d of ps.docs) S.playbooks.set(d.id, structuredClone(d.data()));
      for (const d of rs.docs) S.revlog.push(...structuredClone(d.data().entries || []));
      for (const d of ts.docs) S.tombstones.set(d.id, structuredClone(d.data()));
      S.revlog.sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
      S.mode = 'db';
      await mergeOfflineCopy();
      applyTombstones();
      return;
    } catch (e) {
      console.warn('db load failed', e);
      toast('Could not reach your saved vault — working in this browser for now.');
    }
  }
  try {
    const raw = await readMirror();
    if (raw) {
      (raw.questions || []).forEach((q) => S.questions.set(q.id, q));
      (raw.cards || []).forEach((c) => S.cards.set(c.id, c));
      (raw.exams || []).forEach((e) => S.exams.set(e.id, e));
      (raw.playbooks || []).forEach((p) => S.playbooks.set(p.id, p));
      (raw.tombstones || []).forEach((t) => S.tombstones.set(t.id, t));
      S.revlog = raw.revlog || [];
      Object.assign(S.settings, raw.settings || {});
      S.offlineCopy = !!(C.db && C.uid);
    }
  } catch { /* no local storage */ }
  S.mode = 'local';
  applyTombstones();
}
/** Drop anything deleted elsewhere (a deletion wins over an older edit). */
function applyTombstones() {
  for (const t of S.tombstones.values()) {
    const q = S.questions.get(t.id);
    if (q && (!q.updatedAt || q.updatedAt <= t.deletedAt)) {
      S.questions.delete(t.id);
      if (S.mode === 'db') remove('questions', t.id);
      for (const c of [...S.cards.values()]) if (c.qid === t.id) store.delCard(c.id);
    }
  }
}
export const isTombstoned = (id, originId, updatedAt) => [...S.tombstones.values()].some((t) => (t.id === id || (originId && t.originId === originId)) && (!updatedAt || updatedAt <= t.deletedAt));
async function readMirror() {
  try { const v = await idb.get(LS_KEY); if (v) return JSON.parse(v); } catch { /* fall back */ }
  try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch { return null; }
}
/** After an offline session, push anything edited offline (newer updatedAt) up to the account store. */
async function mergeOfflineCopy() {
  const raw = await readMirror();
  if (!raw) return;
  let n = 0;
  for (const t of raw.tombstones || []) if (!S.tombstones.has(t.id)) { S.tombstones.set(t.id, t); persist('tombstones', t.id, t); n++; }
  const merge = (list, map, col, put) => {
    for (const x of list || []) {
      const cur = map.get(x.id);
      if (x.image?.stripped || (col === 'questions' && isTombstoned(x.id, x.originId, x.updatedAt))) continue;
      if (!cur || (x.updatedAt && (!cur.updatedAt || x.updatedAt > cur.updatedAt))) { map.set(x.id, x); put(x); n++; }
    }
  };
  merge(raw.questions, S.questions, 'questions', (q) => persist('questions', q.id, q));
  merge(raw.cards, S.cards, 'cards', (c) => persist('cards', c.id, c));
  merge(raw.exams, S.exams, 'exams', (e) => persist('exams', e.id, e));
  merge(raw.playbooks, S.playbooks, 'playbooks', (p) => persist('playbooks', p.id, p));
  const have = new Set(S.revlog.map((r) => r.cardId + '|' + r.reviewedAt));
  const missing = (raw.revlog || []).filter((r) => !have.has(r.cardId + '|' + r.reviewedAt));
  if (missing.length) { await store.addRevs(missing); n += missing.length; }
  if (n) toast(`Synced ${n} change${n === 1 ? '' : 's'} made offline.`);
}

// ───────── images ─────────
async function shrinkToDataUrl(blob, maxChars = 170000) {
  const img = await blobToImage(blob);
  let scale = Math.min(1, 1400 / img.naturalWidth);
  for (let i = 0; i < 6; i++) {
    const c = h('canvas', { width: Math.round(img.naturalWidth * scale), height: Math.round(img.naturalHeight * scale) });
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', i < 3 ? 0.82 - i * 0.12 : 0.5);
    if (url.length <= maxChars) return url;
    scale *= 0.8;
  }
  throw new Error('Image is too large to store');
}
export async function saveImage(blob) {
  if (C.assets) {
    try { const a = await C.assets.upload(blob); return { asset: a.id }; } catch (e) { console.warn('asset upload failed', e); }
  }
  return { data: await shrinkToDataUrl(blob) };
}
export const imgSrc = (ref) => (ref?.asset ? '/_blob/' + encodeURIComponent(ref.asset) : ref?.data || '');
export async function imgBlob(ref) {
  if (ref?.asset) return (await fetch('/_blob/' + encodeURIComponent(ref.asset))).blob();
  return ref?.data ? dataUrlToBlob(ref.data) : null;
}

// ───────── scheduler (ts-fsrs 6 → FSRS-7, with a simple fallback) ─────────
let SCHED = null;
export let fsrsInfo = 'loading…';
export async function initFsrs() {
  try {
    const m = await import('https://cdn.jsdelivr.net/npm/ts-fsrs@6.0.1/+esm');
    try { SCHED = await m.DefaultScheduler({ desiredRetention: S.settings.retention }); }
    catch { SCHED = await m.DefaultScheduler(); }
    fsrsInfo = 'ts-fsrs 6.0.1 · FSRS-7 · retention ' + S.settings.retention;
  } catch (e) {
    console.warn('ts-fsrs failed to load', e);
    SCHED = null;
    fsrsInfo = 'ts-fsrs could not load — using a simple fallback scheduler until it does';
  }
}
function fbReview(c, g, now) {
  const o = { ...c }; o.reps = (o.reps || 0) + 1; o.ease = o.ease || 2.5; o.ivl = o.ivl || 0;
  if (g === 1) { o.lapses = (o.lapses || 0) + 1; o.ease = Math.max(1.3, o.ease - 0.2); o.ivl = 0; o.dueAt = new Date(+now + 10 * 60000); }
  else {
    o.ivl = g === 2 ? Math.max(1, o.ivl * 1.2) : g === 3 ? (o.ivl ? o.ivl * o.ease : 1) : (o.ivl ? o.ivl * o.ease * 1.3 : 3);
    if (g === 4) o.ease += 0.15;
    if (g === 2) o.ease = Math.max(1.3, o.ease - 0.15);
    o.dueAt = new Date(+now + o.ivl * 86400000);
  }
  o.lastReviewAt = now; return o;
}
export const F = {
  newCard(id, now = new Date()) {
    return SCHED ? plain(SCHED.newCard({ now, cardId: id })) : { cardId: id, dueAt: now.toISOString(), lastReviewAt: null, reps: 0, lapses: 0 };
  },
  due: (c) => new Date(c.fsrs.dueAt ?? c.fsrs.due),
  reviewRaw(fsrs, grade, now = new Date()) {
    const card = reviveDates(fsrs);
    if (SCHED) { try { return plain(SCHED.review({ card, grade, now }).card); } catch (e) { console.warn('FSRS review failed; using fallback for this card', e); } }
    return plain(fbReview(card, grade, now));
  },
  review(c, grade, now = new Date()) { return F.reviewRaw(c.fsrs, grade, now); },
  preview(c, now = new Date()) {
    const card = reviveDates(c.fsrs); const out = {};
    if (SCHED) { try { for (const cand of SCHED.preview({ card, now })) out[cand.grade] = cand.card.dueAt ?? cand.card.due; } catch { /* fallback below */ } }
    for (const g of [1, 2, 3, 4]) out[g] ??= fbReview(card, g, now).dueAt;
    return out;
  },
};
/** Probability of recall at `at` (0..1). Uses the FSRS model when available, else the FSRS-4.5 curve. */
export function retrievability(c, at = new Date()) {
  const f = c.fsrs; const last = f.lastReviewAt ? new Date(f.lastReviewAt) : null;
  if (!last) return 0;
  const t = Math.max(0, (at - last) / 86400000);
  try { const r = SCHED?.model?.forgettingCurve?.(reviveDates(f), t); if (Number.isFinite(r)) return r; } catch { /* fall through */ }
  const st = f.stability || f.ivl || 1;
  return Math.pow(1 + (19 / 81) * (t / st), -0.5);
}
export const cardQ = (c) => S.questions.get(c.qid);
/** In play: question exists, not suspended, not a paused leech, no archived tag. */
export function cardActive(c) {
  const q = cardQ(c);
  if (!q || c.suspended || c.leech || c.retired) return false;
  if (S.settings.atomicOwner === 'anki' && ATOMIC_KINDS.includes(c.kind)) return false;
  const arch = S.settings.archivedTags || [];
  return !(q.tags || []).some((t) => arch.includes(t));
}
export function ensureCard(q, kind, extra = {}) {
  const id = kind === 'occ' ? `${q.id}-occ${extra.occ}` : `${q.id}-${kind}`;
  if (S.cards.has(id)) return S.cards.get(id);
  const now = new Date();
  if (kind === 'ladder') {
    const card = { id, qid: q.id, kind, fsrs: { dueAt: new Date(+now + LADDER_DAYS[0] * 86400000).toISOString(), lastReviewAt: null }, ladder: { step: 0, cleanAtTop: 0 }, createdAt: now.toISOString(), ...extra };
    store.putCard(card);
    return card;
  }
  const fsrs = F.newCard(id, now);
  if (kind === 'retest' && TRIAGE_FIRST_DUE_H[q.triage]) fsrs.dueAt = new Date(+now + TRIAGE_FIRST_DUE_H[q.triage] * 3600000).toISOString();
  const card = { id, qid: q.id, kind, fsrs, createdAt: now.toISOString(), ...extra };
  store.putCard(card);
  return card;
}

// ───────── Claude ─────────
const AI_COPY = {
  not_granted: 'Claude access was declined for this page, so AI features are off for this visit.',
  sampling_disabled: 'Claude isn’t available for this account.',
  rate_limited: 'Claude is busy or your usage limit was reached — try again in a little while.',
  session_expired: 'Your session expired — sign in to Claude again.',
  image_rejected: 'That image couldn’t be sent — try a smaller PNG or JPEG.',
  images_unavailable: 'This view can’t send images to Claude.',
  refused: `${AI_NAME} declined this request.`,
  invalid_json: `${AI_NAME}’s answer wasn’t in the expected format — try again.`,
  prompt_too_large: 'Too much text to send at once.',
  cancelled: 'Stopped.',
};
AI_COPY.offline = `You’re offline — this needs ${AI_NAME}. Reviewing, capture and editing still work.`;
AI_COPY.auth = 'The AI provider rejected the key — check it in Settings → AI providers.';
AI_COPY.model = 'The AI provider doesn’t know that model name — check it in Settings → AI providers.';
AI_COPY.network = 'Couldn’t reach the AI provider. Run the app with “node serve.mjs” so calls go through its relay, and check your connection.';
AI_COPY.no_ai = 'No AI is set up here — choose a provider in Settings → AI providers.';
export const aiErr = (e) => (e?.code === 'upstream_error' && e.message ? 'AI error: ' + e.message.slice(0, 200) : AI_COPY[e?.code] || 'The AI couldn’t answer just now — try again.');
export function needAI() {
  if (!C.sample && !externalReady()) { toast(SANDBOX ? 'Claude isn’t available in this view.' : AI_COPY.no_ai); return false; }
  if (!navigator.onLine) { toast(AI_COPY.offline); return false; }
  return true;
}
const USAGE_KEY = 'edr-usage-v1';
export function usage() { try { return JSON.parse(localStorage.getItem(USAGE_KEY) || '{}'); } catch { return {}; } }
function countCall(feature) {
  try {
    const u = usage(); const d = dayKey();
    u[d] ||= {}; u[d][feature] = (u[d][feature] || 0) + 1;
    for (const k of Object.keys(u).sort().slice(0, -30)) delete u[k];
    localStorage.setItem(USAGE_KEY, JSON.stringify(u));
  } catch { /* ignore */ }
}
/**
 * All AI calls go through here: counted per feature, refused cleanly when offline.
 * The provider set for the route (everyday / deep / images) answers; otherwise Claude.
 */
export function ask(feature, input, opts = {}) {
  const r = routeFor(opts);
  if (!r && !C.sample) return Promise.reject({ code: SANDBOX ? 'sampling_disabled' : 'no_ai' });
  if (!navigator.onLine && !(r && /localhost|127\.0\.0\.1/.test(r.base))) return Promise.reject({ code: 'offline' });
  countCall(feature);
  return r ? callProvider(r, input, opts) : C.sample(input, claudeOpts(opts));
}
export function askJson(feature, input, opts = {}) {
  const r = routeFor(opts);
  if (!r && !C.sample) return Promise.reject({ code: SANDBOX ? 'sampling_disabled' : 'no_ai' });
  if (!navigator.onLine && !(r && /localhost|127\.0\.0\.1/.test(r.base))) return Promise.reject({ code: 'offline' });
  countCall(feature);
  return r ? callProviderJson(r, input, opts) : C.sample.json(input, claudeOpts(opts));
}
/** Claude's sample() only gets the options it knows. */
const claudeOpts = ({ route, ...o }) => o;
/** Maths content: ideas, and exam questions filed under Mathematics. Plain maths is compiled for these. */
export const isMaths = (q) => !!q && (q.kind === 'idea' || q.domain === 'math');
/** Should plain maths (sin(x)/x) be read as maths for this question? Settings → Plain maths can widen it to everything. */
export const plainOn = (q) => isMaths(q) || S.settings.plainMaths === 'all';
export const aiAvailable = () => !!C.sample || externalReady();
/** Can images be sent to the AI that would answer an image call? */
export const imagesOK = () => (routeFor({ images: true }) ? true : C.images);
/** In-page confirm (the frame blocks window.confirm). Resolves true/false. */
export function confirmModal(title, body, okLabel = 'Continue') {
  return new Promise((res) => {
    const close = (v) => { wrap.remove(); res(v); };
    const wrap = h('div', { class: 'scrim', onclick: (e) => { if (e.target === wrap) close(false); } },
      h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, h('h2', null, title), h('p', null, body),
        h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => close(false) }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => close(true) }, okLabel))));
    document.body.append(wrap);
    wrap.querySelector('.btn.primary').focus();
  });
}
export async function confirmCalls(n, what) {
  if (n <= (S.settings.confirmAbove ?? 8)) return true;
  return confirmModal(`Use ${AI_NAME} ` + n + ' times?', SANDBOX ? `${what} will make about ${n} Claude calls from your plan’s usage.` : `${what} will make about ${n} calls to your AI provider (billed by them).`, 'Go ahead');
}

// ───────── question helpers ─────────
export const isBlind = (q) => q.triage === 'wrong' && typeof q.confidence === 'number' && q.confidence >= 4;
export const isReviewed = (q) => !!(q.reviewedAt || q.hypothesis || q.trigger || q.objective || q.triage === 'mastered');
export const defaultDepth = (q) => (isBlind(q) || q.triage === 'right_unsure' || q.repeat?.matches?.length ? 'deep' : 'express');
export const depthOf = (q) => q.depth || defaultDepth(q);
/** Unreviewed questions: blindspots first, then oldest first; same exam as `near` first. */
export function inbox(near) {
  const nearQ = near && S.questions.get(near);
  return [...S.questions.values()].filter((q) => q.triage !== 'practice' && !isReviewed(q)).sort((a, b) =>
    (nearQ ? (b.examId === nearQ.examId && !!nearQ.examId) - (a.examId === nearQ.examId && !!nearQ.examId) : 0)
    || isBlind(b) - isBlind(a) || a.createdAt.localeCompare(b.createdAt));
}
export const nextToReview = (currentId) => inbox(currentId).find((q) => q.id !== currentId);

// ───────── stats ─────────
export function answerChange(q) {
  const first = q.choices?.find((c) => c.first), fin = q.choices?.find((c) => c.picked);
  if (!first || !fin || first === fin) return null;
  return first.correct ? 'right_to_wrong' : fin.correct ? 'wrong_to_right' : 'wrong_to_wrong';
}
export function computeStats() {
  const qs = [...S.questions.values()];
  const attempts = [];
  for (const e of S.exams.values()) for (const it of e.items) attempts.push({ c: it.confidence, s: it.triage });
  for (const q of qs) if (!q.examId && !isIdea(q)) attempts.push({ c: q.confidence, s: q.triage });
  const calibration = [1, 2, 3, 4, 5].map((c) => {
    const at = attempts.filter((a) => a.c === c); const ok = at.filter((a) => a.s !== 'wrong').length;
    return { c, n: at.length, pct: at.length ? Math.round((ok / at.length) * 100) : 0 };
  });
  const counts = {};
  let weighted = false, marksLost = 0, marksMax = 0;
  for (const q of qs) {
    const m = q.marks && q.marks.max > 0 ? q.marks : null;
    if (m) { marksMax += m.max; marksLost += Math.max(0, m.max - (m.earned || 0)); }
    const rc = q.rootCauses || [];
    const w = m ? Math.max(0, m.max - (m.earned || 0)) / Math.max(1, rc.length) : 1;
    if (m) weighted = true;
    for (const r of rc) counts[r] = (counts[r] || 0) + w;
  }
  for (const k of Object.keys(counts)) counts[k] = Math.round(counts[k] * 10) / 10;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const causes = Object.entries(counts).map(([k, n]) => ({ k, n, pct: total ? Math.round((n / total) * 100) : 0 })).sort((a, b) => b.n - a.n);
  const switches = { wrong_to_right: 0, right_to_wrong: 0, wrong_to_wrong: 0 };
  for (const q of qs) { const s = answerChange(q); if (s) switches[s]++; }
  const now = new Date();
  return {
    calibration, causes, total, switches, weighted, marksLost, marksMax,
    tray: trayCards().length,
    due: dueCards().length,
    toReview: inbox().length,
    blind: qs.filter(isBlind).length,
    unsure: qs.filter((q) => q.triage !== 'wrong' && typeof q.confidence === 'number' && q.confidence <= 2).length,
    ideas: qs.filter(isIdea).length,
    repeats: qs.filter((q) => q.repeat?.matches?.length).length,
    leeches: [...S.cards.values()].filter((c) => c.leech && S.questions.has(c.qid)).length,
    count: qs.length, reviewed: S.revlog.length, now,
  };
}
/** Cards that need a rewrite or a twin test: flagged (here or from Anki), paused leeches, or answered by rote. */
export function trayCards() {
  return [...S.cards.values()].filter((c) => S.questions.has(c.qid) && !c.retired && (c.flag || c.leech || roteSuspect(c)));
}
/** Five or more reviews, and the last three were Good/Easy in under 2.5 s each — likely answered from habit. */
export function roteSuspect(c) {
  if (!ATOMIC_KINDS.includes(c.kind)) return false;
  const rs = S.revlog.filter((r) => r.cardId === c.id && r.source === 'app' && (!c.roteClearedAt || r.reviewedAt > c.roteClearedAt));
  if (rs.length < 5) return false;
  return rs.slice(-3).every((r) => r.grade >= 3 && r.elapsedMs && r.elapsedMs < 2500);
}
export function dueCards(topic) {
  const now = new Date();
  return [...S.cards.values()].filter((c) => {
    const q = S.questions.get(c.qid);
    return cardActive(c) && F.due(c) <= now && (!topic || (q.tags || []).includes(topic));
  });
}
export function allTags() {
  const m = new Map();
  for (const q of S.questions.values()) for (const t of q.tags || []) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
export const tagForSlug = (s) => allTags().map(([t]) => t).find((t) => slug(t) === s);

// ───────── router ─────────
let views = {};
let cleanups = [];
export const onCleanup = (fn) => cleanups.push(fn);
export const registerViews = (v) => { views = v; };
export function route() {
  flushPending();
  cleanups.forEach((f) => { try { f(); } catch { /* ignore */ } });
  cleanups = [];
  const name = location.hash.slice(1) || 'home';
  const section = name.startsWith('solve-') || name === 'practice' ? 'maths' : name.startsWith('q-') ? (isMaths(S.questions.get(name.slice(2))) ? 'maths' : 'home') : name.startsWith('topic-') ? 'topics' : name === 'tray' || name.startsWith('flag-') ? 'queue' : name;
  for (const a of document.querySelectorAll('#nav a')) {
    if (a.getAttribute('href') === '#' + section) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  clear(app);
  if (name.startsWith('solve-')) views.solve(name.slice(6));
  else if (name.startsWith('q-')) views.studio(name.slice(2));
  else if (name.startsWith('topic-')) views.topic(name.slice(6));
  else if (name.startsWith('flag-')) views.flag(name.slice(5));
  else (views[name] || views.home)();
  window.scrollTo(0, 0);
}
export const go = (hash) => { if (location.hash === '#' + hash) route(); else location.hash = hash; };

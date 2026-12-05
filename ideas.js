// Math-Index inside Exam Deep Review: 30-second "when I see this → the move is" ideas,
// a recall card (trigger → name the move, optional cloze) and a cold re-solve ladder (1, 3, 7, 14, 30 days).
import {
  h, clear, put, app, S, store, go, route, toast, onCleanup, saveImage, newQid, ensureCard, saveQSoon, fmtIvl, ago,
  CATEGORIES, LADDER_DAYS, isIdea, isTombstoned, F,
} from './core.js';
import { latexArea, mathEl, pill, checkTex } from './ui.js';
import { findDuplicates, imageHash } from './repeat.js';

export const CLOZE = /\[\[([\s\S]+?)\]\]/;
const plainMove = (m) => String(m || '').replace(/\[\[([\s\S]+?)\]\]/g, '$1');
export const bookOf = (q) => q.source?.name || '';
export function ideaTitle(q) {
  return [bookOf(q), q.source?.page && 'p.' + q.source.page, q.number].filter(Boolean).join(' · ') || 'Idea';
}

const blank = () => ({ book: S.settings.lastBook || '', page: '', number: '', category: '', trigger: '', move: '', why: '', tags: [], photo: null });
let draft = null;

export async function createIdea(d, { originId, createdAt, updatedAt, ladder } = {}) {
  const now = new Date().toISOString();
  const cat = CATEGORIES[d.category];
  const q = {
    id: newQid(), kind: 'idea', originId: originId || null, number: d.number || '', domain: 'math', triage: 'wrong', confidence: null,
    tags: d.tags || [], source: Object.fromEntries(Object.entries({ name: d.book, page: d.page }).filter(([, v]) => v)),
    category: cat ? d.category : '', trigger: d.trigger || '', move: d.move, why: d.why || '', stem: '', choices: null, scheme: '',
    rootCauses: cat ? [cat.root] : [], thread: [], scratch: {}, hypothesis: '', objective: '', reviewedAt: now,
    createdAt: createdAt || now, updatedAt: updatedAt || now,
  };
  if (d.photo) { q.image = await saveImage(d.photo); q.imgHash = await imageHash(d.photo); }
  await store.putQ(q);
  if (d.book) { S.settings.lastBook = d.book; store.saveSettings(); }
  ensureCard(q, 'recall');
  const lc = ensureCard(q, 'ladder');
  if (ladder) { Object.assign(lc.ladder, { step: ladder.step || 0 }); if (ladder.dueAt) lc.fsrs.dueAt = ladder.dueAt; store.putCard(lc); }
  return q;
}

/** The capture form: only the move is required; the last book is remembered. */
export function ideaCapture(body) {
  draft ||= blank();
  const d = draft;
  const books = [...new Set([...S.questions.values()].filter(isIdea).map(bookOf).filter(Boolean))];
  const dupBox = h('div');
  const recent = h('div');
  const photoBox = h('div', { class: 'row' });
  const checkDup = () => {
    clear(dupBox);
    const hits = findDuplicates({ stem: `${d.trigger} ${d.move}` }).filter(({ q }) => isIdea(q));
    if (hits.length) dupBox.append(h('p', { class: 'banner amber' }, 'Looks like an idea you already have: ', hits.slice(0, 2).map(({ q }, i) => [i ? ', ' : '', h('a', { href: '#q-' + q.id }, ideaTitle(q))]), '.'));
  };
  const paintPhoto = () => {
    clear(photoBox).append(h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Photo of the problem or working', onchange: (e) => { d.photo = e.target.files?.[0] || null; paintPhoto(); } }),
      d.photo ? [h('img', { class: 'thumb', src: URL.createObjectURL(d.photo), alt: '' }), h('button', { class: 'link small', onclick: () => { d.photo = null; paintPhoto(); } }, 'Remove')] : h('span', { class: 'tiny mute' }, 'or paste a screenshot'));
  };
  const cats = h('div', { class: 'row tight' });
  const paintCats = () => { clear(cats); for (const [k, c] of Object.entries(CATEGORIES)) cats.append(h('button', { type: 'button', class: `chip ${c.tone} ${d.category === k ? 'on' : ''}`, onclick: () => { d.category = d.category === k ? '' : k; paintCats(); } }, c.label)); };
  paintCats(); paintPhoto();
  const save = async () => {
    if (!d.move.trim()) return toast('The move is the one field you need.');
    saveBtn.disabled = true;
    try {
      const q = await createIdea(d);
      draft = { ...blank(), book: d.book, page: d.page };
      toast('Idea saved.', { label: 'Open', run: () => go('q-' + q.id) });
      route();
    } catch (e) { toast('Could not save: ' + e.message); saveBtn.disabled = false; }
  };
  const saveBtn = h('button', { class: 'btn primary', onclick: save }, 'Save idea');
  const onPaste = (e) => {
    const f = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))?.getAsFile();
    if (f) { e.preventDefault(); d.photo = f; paintPhoto(); }
  };
  addEventListener('paste', onPaste); onCleanup(() => removeEventListener('paste', onPaste));

  body.append(h('section', { class: 'pane stack' },
    h('p', { class: 'small mute' }, 'Catch the moment it clicks. Write maths plainly (sin(x)/x, e^-x^2, x |-> x^2) — the preview shows the LaTeX; Alt+M converts the field. Only the move is required.'),
    h('div', { class: 'grid g3' },
      h('label', { class: 'f' }, h('span', null, 'Book or course'), h('input', { type: 'text', list: 'ideabooks', value: d.book, oninput: (e) => (d.book = e.target.value) }), h('datalist', { id: 'ideabooks' }, books.map((b) => h('option', { value: b })))),
      h('label', { class: 'f' }, h('span', null, 'Page'), h('input', { type: 'text', value: d.page, inputmode: 'numeric', oninput: (e) => (d.page = e.target.value) })),
      h('label', { class: 'f' }, h('span', null, 'Question'), h('input', { type: 'text', value: d.number, placeholder: 'e.g. 7b', oninput: (e) => (d.number = e.target.value) }))),
    h('div', null, h('span', { class: 'lbl' }, 'Category'), cats),
    h('div', null, h('span', { class: 'lbl' }, 'When I see this… (the trigger)'), latexArea({ value: d.trigger, rows: 2, preview: true, compile: true, label: 'Trigger', placeholder: 'an integrand with sqrt(a^2 - x^2)', onInput: (v) => { d.trigger = v; checkDup(); }, onSubmit: save })),
    h('div', null, h('span', { class: 'lbl' }, 'The move is… (required — wrap one step in [[ ]] to make it a cloze)'), latexArea({ value: d.move, rows: 3, preview: true, compile: 'move', label: 'Move', placeholder: 'substitute x = a sin(t), so [[sqrt(a^2 - x^2) = a cos(t)]]', onInput: (v) => { d.move = v; checkDup(); }, onSubmit: save })),
    h('div', null, h('span', { class: 'lbl' }, 'Why I missed it'), latexArea({ value: d.why, rows: 2, preview: true, compile: true, label: 'Why I missed it', onInput: (v) => (d.why = v), onSubmit: save })),
    h('label', { class: 'f' }, h('span', null, 'Topics (comma-separated)'), h('input', { type: 'text', value: d.tags.join(', '), oninput: (e) => (d.tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean)) })),
    h('div', null, h('span', { class: 'lbl' }, 'Photo of the problem or working (optional)'), photoBox),
    dupBox,
    h('div', { class: 'row between' }, h('span', { class: 'tiny mute' }, 'Ctrl/Cmd+Enter saves'), saveBtn)));
  const last = [...S.questions.values()].filter(isIdea).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  if (last.length) recent.append(h('section', { class: 'pane' }, h('h2', null, 'Recent ideas'), h('ul', { class: 'rules' }, last.map((q) => h('li', null,
    h('a', { href: '#q-' + q.id, class: 'small' }, ideaTitle(q)), q.category ? pill(CATEGORIES[q.category].label, CATEGORIES[q.category].tone) : null,
    q.trigger ? mathEl(q.trigger, 'div', 'small mute', { compile: true }) : null, mathEl(plainMove(q.move), 'div', 'small', { compile: true }))))));
  body.append(recent);
}

/** Studio for an idea: edit every field, see its two practice tracks. */
export function ideaStudio(q) {
  const save = () => saveQSoon(q);
  const src = (q.source ||= {});
  const recall = S.cards.get(`${q.id}-recall`);
  const ladder = S.cards.get(`${q.id}-ladder`);
  const cats = h('div', { class: 'row tight' });
  const paintCats = () => { clear(cats); for (const [k, c] of Object.entries(CATEGORIES)) cats.append(h('button', { class: `chip ${c.tone} ${q.category === k ? 'on' : ''}`, onclick: () => { q.category = q.category === k ? '' : k; q.rootCauses = q.category ? [CATEGORIES[q.category].root] : []; save(); paintCats(); } }, c.label)); };
  paintCats();
  app.append(h('div', { class: 'row between crumbs' }, h('a', { href: '#maths', class: 'small mute' }, '← Maths'), h('span', { class: 'row' }, q.fromQ && S.questions.has(q.fromQ) ? h('a', { href: '#q-' + q.fromQ, class: 'small' }, 'From exam question ' + (S.questions.get(q.fromQ).number || '') + ' ↗') : null, h('a', { href: '#maths', class: 'small', onclick: () => mathsTab('capture') }, '+ Another idea'))),
    h('h1', null, ideaTitle(q)), h('div', { class: 'row meta' }, pill('Idea', 'mono'), q.category ? pill(CATEGORIES[q.category].label, CATEGORIES[q.category].tone) : null, (q.tags || []).map((t) => pill(t))));
  const problems = [...checkTex(q.trigger), ...checkTex(q.move), ...checkTex(q.why)];
  if (problems.length) app.append(h('p', { class: 'banner rose' }, `${problems.length} piece${problems.length === 1 ? '' : 's'} of maths won’t render: `, h('code', null, problems[0].tex), ' — ', problems[0].error));
  app.append(h('div', { class: 'split' },
    h('section', { class: 'pane stack' },
      h('div', null, h('span', { class: 'lbl' }, 'When I see this…'), latexArea({ value: q.trigger || '', rows: 2, preview: true, compile: true, label: 'Trigger', onInput: (v) => { q.trigger = v; save(); } })),
      h('div', null, h('span', { class: 'lbl' }, 'The move is… ([[ ]] marks the cloze step)'), latexArea({ value: q.move || '', rows: 4, preview: true, compile: 'move', label: 'Move', onInput: (v) => { q.move = v; save(); } })),
      h('div', null, h('span', { class: 'lbl' }, 'Why I missed it'), latexArea({ value: q.why || '', rows: 2, preview: true, compile: true, label: 'Why I missed it', onInput: (v) => { q.why = v; save(); } })),
      h('div', null, h('span', { class: 'lbl' }, 'Category'), cats),
      h('div', { class: 'grid g3' },
        h('label', { class: 'f' }, h('span', null, 'Book or course'), h('input', { type: 'text', value: src.name || '', oninput: (e) => { src.name = e.target.value; save(); } })),
        h('label', { class: 'f' }, h('span', null, 'Page'), h('input', { type: 'text', value: src.page || '', oninput: (e) => { src.page = e.target.value; save(); } })),
        h('label', { class: 'f' }, h('span', null, 'Question'), h('input', { type: 'text', value: q.number || '', oninput: (e) => { q.number = e.target.value; save(); } }))),
      h('label', { class: 'f' }, h('span', null, 'Topics'), h('input', { type: 'text', value: (q.tags || []).join(', '), oninput: (e) => { q.tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean); save(); } })),
      q.image ? h('img', { class: 'qimg', src: imgSrcSafe(q), alt: 'Problem or working' }) : null),
    h('div', { class: 'stack' },
      h('section', { class: 'pane stack' }, h('h2', null, 'Practice'),
        h('p', { class: 'small' }, h('b', null, 'Recall'), ' — see the trigger, name the move', CLOZE.test(q.move || '') ? ' (with the [[ ]] step hidden)' : '', '. ',
          recall ? (recall.suspended || recall.leech ? 'Paused.' : F.due(recall) <= new Date() ? 'Due now.' : `Next in ${fmtIvl(F.due(recall))}.`) : 'No card.'),
        h('p', { class: 'small' }, h('b', null, 'Cold re-solve'), ' — back to the book, from scratch, on the 1 · 3 · 7 · 14 · 30-day ladder. ',
          ladder ? (ladder.retired ? 'Retired.' : `Step ${Math.min(ladder.ladder.step, 4) + 1} of 5, next ${fmtIvl(F.due(ladder))}.`) : 'No card.'),
        h('div', { class: 'row' },
          ladder ? h('button', { class: 'btn small', onclick: () => { ladder.ladder = { step: 0, cleanAtTop: 0 }; ladder.retired = false; ladder.fsrs.dueAt = new Date(Date.now() + 86400000).toISOString(); store.putCard(ladder); toast('Ladder reset — re-solve tomorrow.'); route(); } }, 'Reset ladder') : null,
          h('button', { class: 'btn small danger', onclick: async () => { const undo = await store.delQ(q.id); toast('Idea deleted.', { label: 'Undo', run: async () => { await undo(); go('q-' + q.id); } }); go('home'); } }, 'Delete'))),
      h('section', { class: 'pane quiet small mute' }, `Added ${ago(q.createdAt)}. In Anki this exports as one Basic card (trigger → move) tagged mathindex::${q.category || 'uncategorised'}; the re-solve ladder stays here.`))));
}
function imgSrcSafe(q) { return q.image?.asset ? '/_blob/' + encodeURIComponent(q.image.asset) : q.image?.data || ''; }
export function mathsTab(t) { try { sessionStorage.setItem('edr-maths-tab', t); } catch { /* ignore */ } }
function sessionStorageTab(t) { try { sessionStorage.setItem('edr-add-tab', t); } catch { /* ignore */ } }

// ───────── queue rendering ─────────
/** Recall front/back. Cloze: hide the [[ ]] step and ask for it. */
export function recallView(q, revealed) {
  const box = h('div', { class: 'qv' });
  const cloze = CLOZE.test(q.move || '');
  box.append(h('div', { class: 'lbl' }, 'When I see this…'), mathEl(q.trigger || '(no trigger written — recall the move for this problem)', 'div', 'stem', { compile: true }));
  if (cloze && !revealed) {
    box.append(h('div', { class: 'lbl' }, 'The move is… fill in the hidden step'), mathEl(q.move.replace(/\[\[([\s\S]+?)\]\]/g, ' [ … ] '), 'div', 'stem', { compile: true }));
  } else if (!revealed) box.append(h('p', { class: 'small mute' }, 'Name the move before you reveal.'));
  if (revealed) {
    put(box, h('div', { class: 'answer stack' }, h('div', { class: 'lbl' }, 'The move is…'),
      cloze ? clozeReveal(q.move) : mathEl(q.move, 'div', '', { compile: true }),
      q.why ? [h('div', { class: 'lbl' }, 'Why I missed it'), mathEl(q.why, 'div', 'small', { compile: true })] : null),
    q.image ? h('img', { class: 'qimg', src: imgSrcSafe(q), alt: '' }) : null,
    h('p', { class: 'tiny mute' }, ideaTitle(q)));
  }
  return box;
}
function clozeReveal(move) {
  const el = h('div', { class: 'math' });
  for (const [k, part] of String(move).split(/\[\[([\s\S]+?)\]\]/).entries()) {
    el.append(k % 2 ? h('mark', { class: 'cz' }, mathEl(part, 'span', '', { compile: true })) : mathEl(part, 'span', '', { compile: true }));
  }
  return el;
}
export function ladderView(q, c, revealed) {
  const box = h('div', { class: 'qv' });
  const where = [bookOf(q) || 'the book', q.source?.page && `page ${q.source.page}`, q.number && `question ${q.number}`].filter(Boolean).join(', ');
  box.append(h('h2', null, 'Cold re-solve'), h('p', { class: 'stem' }, `Go back to ${where} and solve it from scratch — no notes, no peeking at the move.`),
    h('p', { class: 'tiny mute' }, `Ladder step ${Math.min(c.ladder?.step || 0, 4) + 1} of 5 (${LADDER_DAYS.join(' · ')} days). Getting stuck sends it back to day 1.`));
  if (q.image && !revealed) box.append(h('details', null, h('summary', { class: 'small' }, 'Show the problem photo'), h('img', { class: 'qimg', src: imgSrcSafe(q), alt: '' })));
  if (revealed) box.append(recallView(q, true));
  return box;
}
/** Advance or reset the ladder. Returns the new due date. */
export function rateLadder(c, clean, now = new Date()) {
  const L = (c.ladder ||= { step: 0, cleanAtTop: 0 });
  if (clean) {
    if (L.step >= LADDER_DAYS.length - 1) L.cleanAtTop = (L.cleanAtTop || 0) + 1;
    L.step = Math.min(L.step + 1, LADDER_DAYS.length - 1);
  } else { L.step = 0; L.cleanAtTop = 0; }
  const days = clean ? LADDER_DAYS[L.step] : LADDER_DAYS[0];
  c.fsrs = { ...c.fsrs, dueAt: new Date(+now + days * 86400000).toISOString(), lastReviewAt: now.toISOString() };
  const retire = S.settings.ladderRetireAfter || 0;
  if (retire && L.cleanAtTop >= retire) c.retired = true;
  return c.fsrs.dueAt;
}
export function ladderPreview(c, now = new Date()) {
  const step = Math.min((c.ladder?.step || 0) + 1, LADDER_DAYS.length - 1);
  return { stuck: new Date(+now + LADDER_DAYS[0] * 86400000), clean: new Date(+now + LADDER_DAYS[step] * 86400000) };
}

// ───────── stats ─────────
export function ideaStatsPane() {
  const ideas = [...S.questions.values()].filter(isIdea);
  if (!ideas.length) return null;
  const byCat = Object.keys(CATEGORIES).map((k) => [k, ideas.filter((q) => q.category === k).length]);
  const books = new Map();
  for (const q of ideas) { const b = bookOf(q) || 'No book'; books.set(b, (books.get(b) || 0) + 1); }
  const max = Math.max(1, ...byCat.map(([, n]) => n), ...books.values());
  const bar = (label, n, tone) => h('div', { class: 'bar' }, h('span', { class: 'ell' }, label), h('span', { class: 't' }, h('i', { class: tone || '', style: `width:${Math.round((n / max) * 100)}%` })), h('span', { class: 'n' }, String(n)));
  const onLadder = [...S.cards.values()].filter((c) => c.kind === 'ladder' && S.questions.has(c.qid) && !c.retired);
  const atTop = onLadder.filter((c) => (c.ladder?.step || 0) >= LADDER_DAYS.length - 1).length;
  return h('section', { class: 'pane' }, h('div', { class: 'row between' }, h('h2', null, `Maths ideas · ${ideas.length}`), h('a', { href: '#maths', class: 'btn small', onclick: () => mathsTab('capture') }, '+ Quick idea')),
    h('div', { class: 'grid g2' },
      h('div', null, h('span', { class: 'lbl' }, 'By category'), byCat.map(([k, n]) => bar(CATEGORIES[k].label, n, CATEGORIES[k].tone === 'rose' ? 'rose' : 'sky')), ideas.some((q) => !q.category) ? bar('Uncategorised', ideas.filter((q) => !q.category).length) : null),
      h('div', null, h('span', { class: 'lbl' }, 'By book'), [...books.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([b, n]) => bar(b, n)))),
    h('p', { class: 'small mute' }, `${onLadder.length} on the re-solve ladder, ${atTop} at the 30-day step.`));
}

// ───────── Math-Index vault import ─────────
const pick = (o, keys) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return o[k]; return undefined; };
const toIso = (v) => { if (v == null || v === '') return undefined; const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v); return Number.isNaN(+d) ? undefined : d.toISOString(); };
function normCat(v) {
  const s = String(v || '').toLowerCase();
  if (/blind|trick|never/.test(s)) return 'blindspot';
  if (/trap|edge|domain/.test(s)) return 'trap';
  if (/concept|theorem|defin/.test(s)) return 'concept';
  if (/slip|sign|calc|arith/.test(s)) return 'slip';
  return '';
}
function findList(data) {
  if (Array.isArray(data)) return data;
  for (const k of ['ideas', 'entries', 'items', 'cards', 'notes', 'vault', 'data', 'records']) {
    if (Array.isArray(data?.[k])) return data[k];
    if (data?.[k] && typeof data[k] === 'object') { const inner = findList(data[k]); if (inner) return inner; }
  }
  return null;
}
/** Import a Math-Index vault or backup (v2/v3/v1.0). Fields are matched by common names; newest edit wins; deletions are respected. */
export async function importMathIndex(text, progress = () => {}) {
  const data = JSON.parse(text);
  const list = findList(data);
  if (!list) throw new Error('no list of ideas found in this file');
  const res = { created: 0, updated: 0, unchanged: 0, deleted: 0, skipped: [], keys: Object.keys(list[0] || {}).slice(0, 12) };
  const byOrigin = new Map([...S.questions.values()].filter((q) => q.originId).map((q) => [q.originId, q]));
  for (const [n, x] of list.entries()) {
    progress(`Importing ${n + 1} of ${list.length}…`);
    const move = pick(x, ['move', 'aha', 'idea', 'insight', 'answer', 'back', 'text']);
    const trigger = pick(x, ['trigger', 'when', 'see', 'whenISee', 'cue', 'front']);
    const rawId = pick(x, ['id', 'uuid', 'guid', 'key']) ?? `${trigger || ''}|${move || ''}`.slice(0, 120);
    const originId = 'mathindex:' + rawId;
    const updatedAt = toIso(pick(x, ['updatedAt', 'updated', 'modified', 'mtime', 'editedAt'])) || toIso(pick(x, ['createdAt', 'created', 'ts', 'time']));
    const deleted = pick(x, ['deleted', 'deletedAt', '_deleted', 'tombstone']);
    const existing = byOrigin.get(originId);
    if (deleted) {
      if (existing && (!updatedAt || existing.updatedAt <= (toIso(deleted) || updatedAt || existing.updatedAt))) { await store.delQ(existing.id); res.deleted++; }
      continue;
    }
    if (!move) { res.skipped.push(`item ${n + 1}: no move`); continue; }
    if (isTombstoned(null, originId, updatedAt)) { res.unchanged++; continue; }
    const topicsRaw = pick(x, ['topics', 'tags', 'topic']);
    const d = {
      book: String(pick(x, ['book', 'course', 'source', 'textbook']) || ''), page: String(pick(x, ['page', 'pg']) ?? ''),
      number: String(pick(x, ['question', 'q', 'problem', 'exercise', 'number']) ?? ''), category: normCat(pick(x, ['category', 'cat', 'type', 'kind'])),
      trigger: String(trigger || ''), move: String(move), why: String(pick(x, ['why', 'whyMissed', 'why_missed', 'missed', 'reason']) || ''),
      tags: Array.isArray(topicsRaw) ? topicsRaw.map(String) : String(topicsRaw || '').split(/[,;]/).map((t) => t.trim()).filter(Boolean),
    };
    const step = Number(pick(x, ['step', 'level', 'ladderStep', 'box']) ?? pick(x.resolve || x.ladder || {}, ['step', 'level']) ?? 0);
    const due = toIso(pick(x, ['due', 'nextDue', 'dueAt', 'next']) ?? pick(x.resolve || x.ladder || {}, ['due', 'dueAt', 'next']));
    if (!existing) {
      const q = await createIdea(d, { originId, createdAt: toIso(pick(x, ['createdAt', 'created', 'ts'])), updatedAt, ladder: { step: Number.isFinite(step) ? Math.max(0, Math.min(4, step)) : 0, dueAt: due } });
      byOrigin.set(originId, q); res.created++;
    } else if (!updatedAt || !existing.updatedAt || updatedAt > existing.updatedAt) {
      Object.assign(existing, { number: d.number, trigger: d.trigger, move: d.move, why: d.why, category: d.category || existing.category,
        rootCauses: d.category ? [CATEGORIES[d.category].root] : existing.rootCauses, tags: [...new Set([...(existing.tags || []), ...d.tags])],
        source: { ...(existing.source || {}), ...(d.book ? { name: d.book } : {}), ...(d.page ? { page: d.page } : {}) } });
      await store.putQ(existing); res.updated++;
    } else res.unchanged++;
  }
  return res;
}

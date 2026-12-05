// Atomic cards: the 5-second "unlock step" for Anki (or this app's queue), drafted from your own diagnosis.
// No word-guess clozes: every template asks for a decision, a check or a structure.
import {
  h, clear, put, app, S, store, go, route, toast, askJson, aiErr, needAI, F, ROOT, APP_URL, trayCards,
} from './core.js';
import { plainOn } from './core.js';
import { mathEl, latexArea, pill, questionView, sourceText } from './ui.js';
import { AI_NAME } from './ai.js';
import { questionContext } from './twins.js';

export const TEMPLATES = {
  trigger: { label: 'Trigger → action', hint: 'Whenever a problem gives [clue], what is your first check?' },
  discrimination: { label: 'Discrimination', hint: 'It looks like A or B — what single detail decides it?' },
  rubric: { label: 'Rubric skeleton', hint: 'What points does the mark scheme require?' },
  heuristic: { label: 'Unlock step', hint: 'Seeing X — which move unlocks it, and what condition must you check?' },
  invariant: { label: 'Pattern → invariant', hint: 'Given this pattern, why does the obvious method fail, and what replaces it?' },
  custom: { label: 'Custom', hint: '' },
};
/** What Anki gets for each kind of exam (the 5-second unlock step; the full execution stays here). */
const DOMAIN_TEMPLATE = { uworld_mcq: 'discrimination', math: 'heuristic', cs: 'invariant', general: 'rubric' };
const MAX_PER_Q = 2;
const cap = (s) => String(s || '').replace(/^\s*\w/, (c) => c.toUpperCase());

export const atomsOf = (q) => [...S.cards.values()].filter((c) => c.qid === q.id && c.kind === 'atom');

// ───────── drafts from your own fields ─────────
export function draftTrigger(q) {
  const t = (q.trigger || '').trim();
  const trap = (q.why || '').trim() || (q.rootCauses || []).map((r) => ROOT[r]).join(', ');
  if (!t) return q.objective ? { template: 'trigger', prompt: `What is the key takeaway here?\n\n${(q.stem || '').slice(0, 300)}`, answer: q.objective } : null;
  const m = /^\s*(?:when(?:ever)?\s+(?:i\s+)?(?:see|get|have|meet|spot)\s+)?(.{3,}?)\s*(?:,|→|->|=>|;|\bthen\b|:)\s*(.{3,})$/i.exec(t);
  if (m) return { template: 'trigger', prompt: `Whenever a problem gives: ${m[1].trim()} — what is your immediate first check?`, answer: cap(m[2].trim()) + (trap ? `\n\nWatch out for: ${trap}` : '') };
  return { template: 'trigger', prompt: `What is your trigger rule for this kind of question?\n\n${(q.stem || '').slice(0, 300)}`, answer: t };
}
export function draftDiscrimination(q) {
  const right = q.choices?.find((c) => c.correct);
  const wrong = q.choices?.find((c) => c.picked && !c.correct && c.note) || q.choices?.find((c) => !c.correct && c.note);
  if (!right || !wrong) return null;
  return { template: 'discrimination', prompt: `It looks like ${right.text} or ${wrong.text}. What single detail locks in ${right.text} and rules out ${wrong.text}?`, answer: wrong.note };
}
export function draftRubric(q) {
  if (!q.rubric?.length) return null;
  const marks = q.marks?.max ? `${q.marks.max}-mark ` : '';
  return {
    template: 'rubric',
    prompt: `${cap(marks)}question: “${(q.stem || q.number || 'this question').slice(0, 220)}” — what points does the mark scheme require?`,
    answer: q.rubric.map((r) => `• ${r.text}${r.got ? '' : '   ← you missed this'}`).join('\n'),
  };
}
export async function draftWithClaude(q) {
  const tpl = DOMAIN_TEMPLATE[q.domain] || 'trigger';
  const r = await askJson('cards', `Write at most 2 flashcards ("atomic cards") that capture the 5-second unlock step of this missed exam question — the decision or check the student got wrong. The full worked solution is practised elsewhere; do NOT put it on the card.
Preferred template for this subject: ${TEMPLATES[tpl].label} — "${TEMPLATES[tpl].hint}".
Other allowed templates: ${Object.entries(TEMPLATES).filter(([k]) => k !== 'custom').map(([k, t]) => `${k} ("${t.hint}")`).join('; ')}.
Rules: never a word-guess cloze; the prompt must require a decision, a check, a distinction or a structure; build ONLY from the student's own diagnosis below (do not add facts they didn't write unless the mark scheme states them); answer under 60 words; maths in \\( \\).
STUDENT'S DIAGNOSIS:
hypothesis: ${q.hypothesis || '—'}
root causes: ${(q.rootCauses || []).map((x) => ROOT[x]).join(', ') || '—'}
trigger rule: ${q.trigger || '—'}
objective: ${q.objective || '—'}
${(q.choices || []).filter((c) => c.note).map((c) => `distractor ${c.label} (${c.text}): ${c.note}`).join('\n')}
${q.rubric?.length ? 'rubric points missed: ' + q.rubric.filter((x) => !x.got).map((x) => x.text).join('; ') : ''}
${questionContext(q).slice(0, 6000)}
Reply with ONLY JSON: {"cards":[{"template": "${Object.keys(TEMPLATES).join('" | "')}", "prompt": string, "answer": string}]}`, { cache: false, route: 'deep' });
  return (r?.cards || []).slice(0, 2).filter((c) => c?.prompt && c?.answer).map((c) => ({ template: TEMPLATES[c.template] ? c.template : 'custom', prompt: String(c.prompt), answer: String(c.answer) }));
}

// ───────── anti-bloat ─────────
const STOP = new Set('the a an and or of to in is are for on with what which your you that this it as be by at from does do when whenever problem question gives first check single detail locks rules out looks like immediate'.split(' '));
const words = (s) => new Set(String(s || '').toLowerCase().replace(/\\[a-z]+|[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
function jaccard(a, b) { if (!a.size || !b.size) return 0; let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i); }
/** Existing atomic cards about the same thing (any question), best first. */
export function similarCards(draft, q, skipId) {
  const w = words(draft.prompt + ' ' + draft.answer);
  const tags = new Set(q.tags || []);
  return [...S.cards.values()].filter((c) => c.kind === 'atom' && c.id !== skipId && S.questions.has(c.qid)).map((c) => {
    const cq = S.questions.get(c.qid);
    const shared = (cq.tags || []).some((t) => tags.has(t));
    return { c, score: jaccard(w, words(c.prompt + ' ' + c.answer)) + (shared ? 0.12 : 0) + (cq.domain === q.domain ? 0.03 : 0) };
  }).filter((x) => x.score >= 0.38).sort((a, b) => b.score - a.score).slice(0, 3);
}

export function createAtom(q, d) {
  let n = 1; while (S.cards.has(`${q.id}-atom${n}`)) n++;
  const id = `${q.id}-atom${n}`;
  const card = { id, qid: q.id, kind: 'atom', template: d.template || 'custom', prompt: d.prompt, answer: d.answer, fsrs: F.newCard(id), createdAt: new Date().toISOString() };
  store.putCard(card);
  return card;
}

/**
 * Offer a drafted card: edit it, see similar cards you already have, then update one of those
 * (no new card in your daily load), create a separate card, or skip. Resolves with what happened.
 */
export function offerCard(q, draft) {
  return new Promise((resolve) => {
    const d = { ...draft };
    const sims = similarCards(d, q);
    const existing = atomsOf(q).length;
    let pickIdx = 0;
    const close = (v) => { wrap.remove(); resolve(v); };
    const right = h('div', { class: 'stack' });
    const upd = sims.map((s) => ({ c: s.c, prompt: s.c.prompt, answer: s.c.answer + `\n\nAlso: ${d.answer}` }));
    const paintRight = () => {
      clear(right);
      if (!sims.length) return;
      put(right, h('h3', null, 'You already have a card on this'),
        sims.length > 1 ? h('div', { class: 'row tight' }, sims.map((s, i) => h('button', { class: 'chip ' + (i === pickIdx ? 'on' : ''), onclick: () => { pickIdx = i; paintRight(); } }, `${S.questions.get(s.c.qid)?.number || 'card'} · ${Math.round(s.score * 100)}%`)))
          : h('p', { class: 'small' }, `From ${S.questions.get(sims[0].c.qid)?.number || 'an earlier question'} (${Math.round(sims[0].score * 100)}% overlap).`),
        h('p', { class: 'tiny mute' }, 'Refine it with the new edge case instead — the same card updates in Anki on the next import, adding nothing to your daily reviews.'),
        h('span', { class: 'lbl' }, 'Prompt'), latexArea({ value: upd[pickIdx].prompt, rows: 3, label: 'Existing prompt', onInput: (v) => (upd[pickIdx].prompt = v) }),
        h('span', { class: 'lbl' }, 'Answer'), latexArea({ value: upd[pickIdx].answer, rows: 4, label: 'Existing answer', onInput: (v) => (upd[pickIdx].answer = v) }),
        h('button', { class: 'btn primary', onclick: () => {
          const u = upd[pickIdx]; Object.assign(u.c, { prompt: u.prompt, answer: u.answer, alsoFrom: [...new Set([...(u.c.alsoFrom || []), q.id])] });
          store.putCard(u.c); toast('Existing card updated.'); close({ action: 'updated', card: u.c });
        } }, 'Update existing card'));
    };
    const tplRow = h('div', { class: 'row tight' }, Object.entries(TEMPLATES).map(([k, t]) => h('button', { class: 'chip ' + (d.template === k ? 'on' : ''), title: t.hint, onclick: (e) => { d.template = k; e.currentTarget.parentNode.querySelectorAll('.chip').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, t.label)));
    const wrap = h('div', { class: 'scrim', onclick: (e) => { if (e.target === wrap) close({ action: 'skipped' }); } }, h('div', { class: 'modal wide', role: 'dialog', 'aria-modal': 'true' },
      h('h2', null, 'New card'),
      existing >= MAX_PER_Q ? h('p', { class: 'banner amber' }, `This question already has ${existing} cards. Keeping it to ${MAX_PER_Q} keeps daily reviews short — consider updating one instead.`) : null,
      h('div', { class: sims.length ? 'grid g2' : '' },
        sims.length ? right : null,
        h('div', { class: 'stack' }, sims.length ? h('h3', null, 'Or a new card') : null, tplRow,
          h('span', { class: 'lbl' }, 'Prompt'), latexArea({ value: d.prompt, rows: 3, preview: true, compile: plainOn(q), label: 'Prompt', onInput: (v) => (d.prompt = v) }),
          h('span', { class: 'lbl' }, 'Answer'), latexArea({ value: d.answer, rows: 4, preview: true, compile: plainOn(q), label: 'Answer', onInput: (v) => (d.answer = v) }),
          h('button', { class: 'btn ' + (sims.length ? '' : 'primary'), onclick: () => { if (!d.prompt.trim() || !d.answer.trim()) return toast('A card needs a prompt and an answer.'); const c = createAtom(q, d); toast('Card created.'); close({ action: 'created', card: c }); } }, sims.length ? 'Create a separate card' : 'Create card'))),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => close({ action: 'skipped' }) }, 'Skip — no card'))));
    paintRight();
    document.body.append(wrap);
  });
}

// ───────── queue view ─────────
export function atomView(q, c, revealed) {
  const box = h('div', { class: 'qv' });
  box.append(h('div', { class: 'row tight' }, pill(TEMPLATES[c.template]?.label || 'Card', 'sky'), c.flag ? pill('flagged', 'rose') : null), mathEl(c.prompt, 'div', 'stem', { compile: plainOn(q) }));
  if (revealed) {
    put(box, h('div', { class: 'answer' }, mathEl(c.answer, 'div', '', { compile: plainOn(q) })),
      h('details', null, h('summary', { class: 'small' }, 'Show the original question'), questionView({ ...q, choices: q.choices?.map((x) => ({ ...x })) }, { mode: 'review', revealed: true })),
      q.source ? h('p', { class: 'tiny mute' }, sourceText(q.source) + (q.number ? ' · ' + q.number : '')) : null);
  }
  return box;
}
export function editAtomModal(c, onSaved) {
  const f = { prompt: c.prompt, answer: c.answer };
  const pm = plainOn(S.questions.get(c.qid));
  const close = () => wrap.remove();
  const wrap = h('div', { class: 'scrim', onclick: (e) => { if (e.target === wrap) close(); } }, h('div', { class: 'modal wide', role: 'dialog', 'aria-modal': 'true' },
    h('h2', null, 'Edit card'),
    h('span', { class: 'lbl' }, 'Prompt'), latexArea({ value: f.prompt, rows: 3, preview: true, compile: pm, label: 'Prompt', onInput: (v) => (f.prompt = v) }),
    h('span', { class: 'lbl' }, 'Answer'), latexArea({ value: f.answer, rows: 4, preview: true, compile: pm, label: 'Answer', onInput: (v) => (f.answer = v) }),
    h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: close }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => { Object.assign(c, f, { editedAt: new Date().toISOString() }); store.putCard(c); close(); toast('Card saved.'); onSaved?.(); } }, 'Save'))));
  document.body.append(wrap);
}

// ───────── studio "Cards" tab ─────────
export function cardsTab(q) {
  const box = h('div', { class: 'stack' });
  const list = h('div', { class: 'stack' });
  const paint = () => {
    clear(list);
    const atoms = atomsOf(q);
    if (!atoms.length) list.append(h('p', { class: 'small mute' }, 'No cards yet. Aim for one or two per question — the unlock step, not the whole solution.'));
    for (const c of atoms) list.append(h('div', { class: 'cardrow' },
      h('div', { class: 'row between' }, h('span', { class: 'row tight' }, pill(TEMPLATES[c.template]?.label || 'Card', 'sky'), c.flag ? pill('flagged', 'rose') : null, (c.alsoFrom || []).length ? pill(`+${c.alsoFrom.length} questions`, '') : null),
        h('span', { class: 'row tight' }, h('button', { class: 'link small', onclick: () => editAtomModal(c, paint) }, 'Edit'), h('button', { class: 'link small', onclick: () => { store.delCard(c.id); paint(); } }, 'Delete'))),
      mathEl(c.prompt, 'div', 'small', { compile: plainOn(q) }), mathEl(c.answer, 'div', 'small mute', { compile: plainOn(q) })));
  };
  paint();
  const add = async (d) => { if (!d) return toast('Nothing to draft from yet — fill in that part of the diagnosis first.'); await offerCard(q, d); paint(); };
  const claudeBtn = h('button', { class: 'btn small', onclick: async () => {
    if (!needAI()) return;
    claudeBtn.disabled = true; claudeBtn.textContent = 'Drafting…';
    try { const ds = await draftWithClaude(q); if (!ds.length) toast(`${AI_NAME} had nothing to add.`); for (const d of ds) await add(d); }
    catch (e) { toast(aiErr(e)); } finally { claudeBtn.disabled = false; claudeBtn.textContent = `Draft with ${AI_NAME}`; }
  } }, `Draft with ${AI_NAME}`);
  box.append(h('p', { class: 'small mute' }, `Cards hold the 5-second unlock step (${TEMPLATES[DOMAIN_TEMPLATE[q.domain]]?.label.toLowerCase() || 'trigger → action'} suits this subject); the full re-solve stays in this app.`),
    h('div', { class: 'row tight' },
      h('button', { class: 'btn small', onclick: () => add(draftTrigger(q)) }, 'From trigger rule'),
      q.choices?.length ? h('button', { class: 'btn small', onclick: () => add(draftDiscrimination(q)) }, 'From distractor autopsy') : null,
      q.rubric?.length ? h('button', { class: 'btn small', onclick: () => add(draftRubric(q)) }, 'From rubric') : null,
      h('button', { class: 'btn small', onclick: () => add({ template: DOMAIN_TEMPLATE[q.domain] || 'custom', prompt: '', answer: '' }) }, 'Blank'),
      claudeBtn),
    list);
  return box;
}

// ───────── rewrite tray ─────────
export function flagCard(c, reason) { c.flag = { reason, at: new Date().toISOString() }; store.putCard(c); }
export function clearTray(c) {
  c.flag = null; c.leech = false; c.suspended = false; c.againCount = 0; c.roteClearedAt = new Date().toISOString(); store.putCard(c);
}
export function viewTray() {
  const items = trayCards();
  app.append(h('h1', null, 'Needs rewrite or twin test'),
    h('p', { class: 'lede' }, 'Cards you flagged (here with F, or with the link on the Anki card), leeches, and cards you’ve started answering by rote — the last three Good/Easy in under 2.5 seconds. Prove you know it with a twin, or sharpen the wording, then clear it.'));
  if (!items.length) { app.append(h('section', { class: 'pane empty' }, 'Nothing here. Flag a card with F during review, or with “Flag this card” on an Anki card.')); return; }
  const ul = h('ul', { class: 'rules' });
  for (const c of items) {
    const q = S.questions.get(c.qid);
    const why = c.flag ? `Flagged ${c.flag.reason ? '— ' + c.flag.reason : ''}` : c.leech ? `Leech — failed ${c.againCount || 4} times` : 'Possibly rote — answered instantly 3 times running';
    const twinDone = (q.twins || []).some((t) => t.createdAt > (c.flag?.at || ''));
    ul.append(h('li', { class: 'stack' },
      h('div', { class: 'row between' }, h('span', { class: 'row tight' }, h('a', { href: '#q-' + q.id }, q.kind === 'idea' ? 'Idea' : q.number || 'Question'), pill(c.kind === 'atom' ? TEMPLATES[c.template]?.label || 'Card' : { recall: 'Name the move', cloze: 'Takeaway', occ: 'Occlusion', retest: 'Re-solve' }[c.kind] || c.kind), pill(why, c.flag || c.leech ? 'rose' : 'amber')),
        twinDone ? pill('twin solved since', 'emerald') : null),
      c.kind === 'atom' ? mathEl(c.prompt, 'div', 'small', { compile: plainOn(q) }) : q.trigger ? mathEl(q.trigger, 'div', 'small', { compile: plainOn(q) }) : null,
      h('div', { class: 'row tight' },
        h('button', { class: 'btn small', onclick: () => { go('q-' + q.id); } }, 'Open studio'),
        c.kind === 'atom' ? h('button', { class: 'btn small', onclick: () => editAtomModal(c, () => route()) }, 'Rewrite card') : null,
        h('button', { class: 'btn small primary', onclick: () => { clearTray(c); toast('Cleared.'); route(); } }, 'Clear'))));
  }
  app.append(h('section', { class: 'pane' }, ul));
}
/** #flag-<cardId>: arrive from the link on an Anki card. */
export function viewFlag(cardId) {
  const c = S.cards.get(cardId);
  if (!c) { app.append(h('h1', null, 'Card not found'), h('p', null, 'It may have been deleted, or this device hasn’t synced yet.'), h('a', { class: 'btn', href: '#home' }, 'Dashboard')); return; }
  if (!c.flag) flagCard(c, 'from Anki');
  toast('Card flagged — it’s in your rewrite tray.');
  go('tray');
}

// ───────── Anki note type ─────────
export const NOTE_FIELDS = ['Prompt', 'Answer', 'Context', 'SourceRef', 'Subject', 'Links'];
export const NOTE_FRONT = `<div class="edr">
  <div class="badge">{{Subject}}</div>
  <div class="prompt">{{Prompt}}</div>
</div>`;
export const NOTE_BACK = `{{FrontSide}}
<hr id="answer">
<div class="edr">
  <div class="answer">{{Answer}}</div>
  {{#Context}}<details class="ctx"><summary>Show the original question</summary>{{Context}}</details>{{/Context}}
  <div class="foot">{{SourceRef}}{{#Links}}<span class="links"> · {{Links}}</span>{{/Links}}</div>
</div>`;
export const NOTE_CSS = `.card { font-family: -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 18px; line-height: 1.55; color: #14171c; background: #f6f7f9; text-align: left; }
.nightMode.card, .night_mode .card { color: #e9ecf1; background: #0d0f12; }
.edr { max-width: 60ch; margin: 0 auto; padding: 12px 4px; }
.badge { display: inline-block; font: 600 11px ui-monospace, Menlo, monospace; letter-spacing: .06em; text-transform: uppercase; color: #5e6673; border: 1px solid #e3e6eb; border-radius: 999px; padding: 2px 8px; margin-bottom: 10px; }
.nightMode .badge { color: #8f97a5; border-color: #262b34; }
.prompt { font-size: 1.05em; }
.answer { padding: 12px 14px; border-radius: 10px; background: #ffffff; border: 1px solid #e3e6eb; white-space: pre-wrap; }
.nightMode .answer { background: #15181e; border-color: #262b34; }
.ctx { margin-top: 14px; font-size: .9em; }
.ctx summary { cursor: pointer; color: #5e6673; }
.ctx img { max-width: 100%; border-radius: 8px; }
.foot { margin-top: 14px; font-size: 12px; color: #5e6673; }
.foot a { color: inherit; }
hr#answer { border: 0; border-top: 1px solid #e3e6eb; margin: 16px 0; }
.nightMode hr#answer { border-top-color: #262b34; }
pre, code { font-family: ui-monospace, Menlo, monospace; font-size: .9em; }`;
export const studioLink = (q) => `${APP_URL}#q-${q.id}`;
export const flagLink = (c) => `${APP_URL}#flag-${c.id}`;

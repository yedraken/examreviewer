// Review queue: due cards (one per question per day), daily cap, topic filter, cram and pre-exam crunch sessions.
import {
  h, clear, put, app, S, store, go, route, toast, onCleanup, session, ask, aiErr, F, dayKey, fmtDur, fmtIvl,
  DOMAINS, TRIAGE, isBlind, cardActive, retrievability, allTags, trayCards, isMaths, plainOn,
} from './core.js';
import { mathEl, renderMath, latexArea, questionView, pill, kbd, sourceText } from './ui.js';
import { generateTwin, twinView, occlusionView, questionContext } from './twins.js';
import { recallView, ladderView, rateLadder, ladderPreview, bookOf } from './ideas.js';
import { atomView, editAtomModal, flagCard } from './cards.js';

const KIND_RANK = { retest: 0, ladder: 0, occ: 1, atom: 2, cloze: 2, recall: 2 };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** One card per question: the re-solve first, so recalling the takeaway can't spoil it. */
function onePerQuestion(cards, pick = (a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind]) {
  const by = new Map();
  for (const c of cards) { const cur = by.get(c.qid); if (!cur || pick(c, cur) < 0) by.set(c.qid, c); }
  return [...by.values()];
}
const qOf = (c) => S.questions.get(c.qid);

export function buildQueue(cfg = session.queue) {
  const now = new Date();
  const today = dayKey(now);
  const seenToday = new Set(S.revlog.filter((r) => r.source !== 'practice' && dayKey(new Date(r.reviewedAt)) === today).map((r) => S.cards.get(r.cardId)?.qid).filter(Boolean));
  const info = { note: '' };
  if (cfg.type === 'cram') {
    const qs = [...S.questions.values()].filter((q) =>
      (!cfg.tags?.length || (q.tags || []).some((t) => cfg.tags.includes(t))) &&
      (!cfg.triages?.length || cfg.triages.includes(q.triage)) &&
      (!cfg.blindOnly || isBlind(q)));
    const ids = new Set(qs.map((q) => q.id));
    const CRAM_RANK = { retest: 0, recall: 0, atom: 1, occ: 1, cloze: 2, ladder: 3 };
    let cards = onePerQuestion([...S.cards.values()].filter((c) => ids.has(c.qid) && (cfg.includeLeeches || !c.leech) && !c.suspended && !c.retired), (a, b) => CRAM_RANK[a.kind] - CRAM_RANK[b.kind]);
    cards = [...shuffle(cards.filter((c) => isBlind(qOf(c)))), ...shuffle(cards.filter((c) => !isBlind(qOf(c))))];
    info.note = `Cram session: ${cards.length} question${cards.length === 1 ? '' : 's'}${cfg.practiceOnly ? ' · practice only — your schedule won’t change' : ' · ratings update your schedule'}.`;
    return { cards, info };
  }
  if (cfg.type === 'crunch') {
    const d = (S.settings.deadlines || []).find((x) => x.id === cfg.deadlineId);
    if (!d) return { cards: [], info: { note: 'That exam date was removed.' } };
    const at = new Date(d.date + 'T09:00');
    const R = new Map();
    for (const c of S.cards.values()) {
      if (!cardActive(c) || seenToday.has(c.qid) || (d.tags?.length && !(qOf(c).tags || []).some((t) => d.tags.includes(t)))) continue;
      const r = retrievability(c, at);
      if (r < 0.85) R.set(c, r);
    }
    const cards = onePerQuestion([...R.keys()], (a, b) => R.get(a) - R.get(b)).sort((a, b) => R.get(a) - R.get(b));
    info.note = `Pre-exam crunch for ${d.name} (${d.date}): ${cards.length} question${cards.length === 1 ? '' : 's'} you’d likely forget by exam day, weakest first.`;
    return { cards, info };
  }
  let cards = onePerQuestion([...S.cards.values()].filter((c) => cardActive(c) && F.due(c) <= now && !seenToday.has(c.qid) && (!cfg.tag || (qOf(c).tags || []).includes(cfg.tag)) && (!cfg.maths || isMaths(qOf(c)))));
  if (cfg.maths) info.note = `Maths only: ${cards.length} due from your ideas and maths questions.`;
  const cap = S.settings.dailyCap || 0;
  const doneToday = seenToday.size;
  if (cap && cards.length + doneToday > cap) {
    const room = Math.max(0, cap - doneToday);
    const risk = (c) => (isBlind(qOf(c)) ? 2 : 0) + (1 - retrievability(c, now));
    const total = cards.length;
    cards = cards.sort((a, b) => risk(b) - risk(a)).slice(0, room);
    info.note = `${total} due — showing the ${cards.length} most at risk (daily cap ${cap}). The rest wait for the next days, most fragile first.`;
  }
  if (cfg.tag) info.note = (info.note ? info.note + ' ' : '') + `Topic: ${cfg.tag}.`;
  const blind = cards.filter((c) => isBlind(qOf(c))), rest = cards.filter((c) => !isBlind(qOf(c)));
  const byDue = (a, b) => F.due(a) - F.due(b);
  cards = S.settings.interleave ? [...shuffle(blind), ...shuffle(rest)] : [...blind.sort(byDue), ...rest.sort(byDue)];
  return { cards, info };
}

export function viewQueue() {
  app.append(practiceLink());
  const cfg = session.queue;
  let { cards: queue, info } = buildQueue(cfg);
  const practiceOnly = cfg.type === 'cram' && cfg.practiceOnly;
  let i = 0, revealed = false, shownAt = Date.now(), twin = null, practice = null, timerId = null, pacedOut = false;
  const history = [];
  const stage = h('div');
  const progress = h('span', { class: 'mute small' });
  const modes = h('div', { class: 'row' },
    h('button', { class: 'chip ' + (cfg.type === 'due' && !cfg.tag && !cfg.maths ? 'on' : ''), onclick: () => { session.queue = { type: 'due' }; route(); } }, 'Due today'),
    h('button', { class: 'chip ' + (cfg.type === 'due' && cfg.maths ? 'on' : ''), onclick: () => { session.queue = { type: 'due', maths: true }; route(); } }, 'Maths only'),
    h('button', { class: 'chip ' + (cfg.type === 'cram' ? 'on' : ''), onclick: () => openCram() }, 'Cram…'),
    h('a', { class: 'chip', href: '#tray' }, `Needs rewrite (${trayCards().length})`),
    (S.settings.deadlines || []).filter((d) => new Date(d.date + 'T23:59') >= new Date()).map((d) =>
      h('button', { class: 'chip ' + (cfg.type === 'crunch' && cfg.deadlineId === d.id ? 'on' : ''), onclick: () => { session.queue = { type: 'crunch', deadlineId: d.id }; route(); } }, 'Crunch: ' + d.name)));
  const il = h('input', { type: 'checkbox', id: 'il', checked: S.settings.interleave, onchange: (e) => { S.settings.interleave = e.target.checked; store.saveSettings(); route(); } });
  put(app, h('div', { class: 'row between' }, h('h1', null, cfg.type === 'cram' ? 'Cram session' : cfg.type === 'crunch' ? 'Pre-exam crunch' : 'Review queue'), progress),
    h('div', { class: 'row between toolbar' }, modes, cfg.type === 'due' ? h('label', { class: 'row small', for: 'il' }, il, 'Interleave (hide subject until reveal)') : null),
    info.note ? h('p', { class: 'banner' }, info.note, cfg.tag || cfg.maths || cfg.type !== 'due' ? h('button', { class: 'link', style: 'margin-left:8px', onclick: () => { session.queue = { type: 'due' }; route(); } }, 'Back to all due') : null) : null,
    stage,
    h('p', { class: 'tiny mute keys' }, kbd('Space'), ' reveal · ', kbd('1'), '–', kbd('4'), ' rate · ', kbd('Z'), ' undo · ', kbd('E'), ' edit · ', kbd('S'), ' suspend · ', kbd('F'), ' flag · ', kbd('?'), ' reference sheets'));

  const next = () => { revealed = false; twin = null; practice = null; pacedOut = false; shownAt = Date.now(); draw(); };

  function rate(g) {
    const c = queue[i]; if (!c) return;
    const q = qOf(c);
    const now = new Date(); const elapsedMs = now - shownAt;
    if (practiceOnly) { history.push({ i, practice: true }); i++; return next(); }
    const prev = structuredClone(c);
    if (c.kind === 'ladder') {
      const clean = g >= 3;
      rateLadder(c, clean, now);
      store.putCard(c);
      const entry = { cardId: c.id, grade: clean ? 3 : 1, reviewedAt: now.toISOString(), elapsedMs, source: 'app', device: 'web', kind: 'ladder' };
      store.addRev(entry);
      history.push({ i, cardId: c.id, prev, entry });
      if (c.retired) toast('Retired from the re-solve ladder — you’ve solved it cleanly at 30 days enough times.');
      i++; return next();
    }
    c.fsrs = F.review(c, g, now);
    let leeched = false;
    if (g === 1) { c.againCount = (c.againCount || 0) + 1; if (c.againCount >= 4) { c.leech = true; leeched = true; } }
    store.putCard(c);
    const entry = { cardId: c.id, grade: g, reviewedAt: now.toISOString(), elapsedMs, source: 'app', device: 'web', ...(twin ? { twin: true } : {}), ...(cfg.type !== 'due' ? { session: cfg.type } : {}) };
    store.addRev(entry);
    let tagged = false;
    if (pacedOut && g >= 3 && !(q.tags || []).includes('over-pace')) { q.tags = [...(q.tags || []), 'over-pace']; store.putQ(q); tagged = true; }
    history.push({ i, cardId: c.id, prev, entry, tagged });
    if (leeched) toast('Leech: this card failed 4 times, so it’s paused. Rewrite its rule in the studio.', { label: 'Open studio', run: () => go('q-' + q.id) });
    i++; next();
  }
  function undo() {
    const last = history.pop();
    if (!last) return toast('Nothing to undo.');
    if (!last.practice) {
      S.cards.set(last.cardId, last.prev); store.putCard(last.prev);
      queue[last.i] = last.prev;
      store.removeRev(last.entry);
      if (last.tagged) { const q = S.questions.get(last.prev.qid); q.tags = (q.tags || []).filter((t) => t !== 'over-pace'); store.putQ(q); }
    }
    i = last.i; toast('Undone.'); next();
  }
  function suspend() {
    const c = queue[i]; if (!c) return;
    c.suspended = true; store.putCard(c);
    queue.splice(i, 1);
    toast('Card suspended. Unsuspend it from the question’s studio or Settings.', { label: 'Undo', run: () => { c.suspended = false; store.putCard(c); queue.splice(i, 0, c); next(); } });
    next();
  }
  function edit() {
    const c = queue[i]; if (!c) return;
    if (c.kind === 'atom') return editAtomModal(c, () => draw());
    const q = qOf(c);
    const idea = q.kind === 'idea';
    const f = idea ? { trigger: q.trigger || '', move: q.move || '', why: q.why || '' } : { stem: q.stem || '', scheme: q.scheme || '', trigger: q.trigger || '', objective: q.objective || '' };
    const field = (key, label, rows) => [h('span', { class: 'lbl' }, label), latexArea({ value: f[key], rows, preview: true, compile: plainOn(q) && (key === 'move' ? 'move' : true), label, onInput: (v) => (f[key] = v) })];
    const close = () => wrap.remove();
    const wrap = h('div', { class: 'scrim', onclick: (e) => { if (e.target === wrap) close(); } }, h('div', { class: 'modal wide', role: 'dialog', 'aria-modal': 'true' },
      h('h2', null, 'Edit card'),
      idea ? [field('trigger', 'When I see this…', 2), field('move', 'The move is…', 3), field('why', 'Why I missed it', 2)]
        : [field('stem', 'Question', 5), field('scheme', 'Explanation', 3), field('trigger', 'Trigger rule', 2), field('objective', 'Objective', 2)],
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: close }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: () => { Object.assign(q, f); store.putQ(q); practice = null; close(); draw(); toast('Saved.'); } }, 'Save'))));
    document.body.append(wrap);
  }
  const onKey = (e) => {
    if (e.target.closest?.('input,textarea,select,math-field,.modal') || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (!revealed && (e.key === ' ' || e.key === 'Enter') && queue[i]) { e.preventDefault(); revealed = true; draw(); }
    else if (revealed && ['1', '2', '3', '4'].includes(e.key)) rate(+e.key);
    else if (k === 'z') undo();
    else if (k === 'e' && queue[i]) { e.preventDefault(); edit(); }
    else if (k === 's' && queue[i]) suspend();
    else if (k === 'f' && queue[i]) flag();
  };
  function flag() {
    const c = queue[i]; if (!c) return;
    flagCard(c, 'feels rote or unclear');
    toast('Flagged for a rewrite or twin test.', { label: 'Open tray', run: () => go('tray') });
    draw();
  }
  addEventListener('keydown', onKey);
  onCleanup(() => { removeEventListener('keydown', onKey); clearInterval(timerId); });

  function draw() {
    clearInterval(timerId);
    clear(stage);
    progress.textContent = queue.length ? `${Math.min(i, queue.length)} of ${queue.length}` : '';
    const c = queue[i];
    if (!c) {
      const upcoming = [...S.cards.values()].filter(cardActive).map(F.due).filter((d) => d > new Date()).sort((a, b) => a - b)[0];
      stage.append(h('div', { class: 'pane empty' }, h('h2', null, queue.length ? 'Session done' : 'Nothing here right now'),
        h('p', null, cfg.type === 'due' ? (upcoming ? `Next card in ${fmtIvl(upcoming)}.` : 'Add questions to build your queue.') : 'Try a different filter.'),
        h('div', { class: 'row center' }, history.length ? h('button', { class: 'btn', onclick: undo }, 'Undo last') : null, h('a', { class: 'btn', href: '#home' }, 'Dashboard'))));
      return;
    }
    const q = qOf(c);
    const showMeta = revealed || !(cfg.type === 'due' && S.settings.interleave);
    const target = (S.settings.pace?.[q.domain] || 120) * 1000;
    const timer = h('span', { class: 'timer' });
    const tick = () => { const el = Date.now() - shownAt; pacedOut = el > target; timer.textContent = `${fmtDur(el)} / ${fmtDur(target)}`; timer.classList.toggle('over', pacedOut); };
    const slip = h('section', { class: 'pane slip ' + (isBlind(q) ? 'rose' : '') });
    slip.append(h('div', { class: 'row meta' },
      isBlind(q) ? pill('Blindspot', 'rose solid') : null,
      pill({ retest: 'Re-solve', cloze: 'Takeaway recall', occ: 'Image occlusion', recall: 'Name the move', ladder: 'Cold re-solve', atom: 'Quick card' }[c.kind]),
      showMeta ? [q.kind === 'idea' ? pill(bookOf(q) || 'Idea', 'mono') : pill(DOMAINS[q.domain]), (q.tags || []).map((t) => pill(t)), q.kind !== 'idea' && q.source?.name ? pill(sourceText(q.source), 'mono') : null] : h('span', { class: 'small mute' }, 'Subject hidden — name the method or principle first.'),
      c.kind === 'retest' ? h('span', { class: 'push' }, timer) : null));

    if (c.kind === 'atom') slip.append(atomView(q, c, revealed));
    else if (c.kind === 'recall') slip.append(recallView(q, revealed));
    else if (c.kind === 'ladder') slip.append(ladderView(q, c, revealed));
    else if (c.kind === 'cloze') {
      slip.append(h('h2', null, 'What’s the takeaway or trigger rule here?'));
      slip.append(questionView({ ...q, choices: null, stem: (q.stem || '').slice(0, 900) }, { mode: 'practice', revealed: false }));
      if (revealed) slip.append(h('div', { class: 'answer' }, q.objective ? mathEl('Objective: ' + q.objective, 'div', '', { compile: plainOn(q) }) : null, q.trigger ? mathEl('Trigger: ' + q.trigger, 'div', '', { compile: plainOn(q) }) : null));
    } else if (c.kind === 'occ') {
      const m = q.occlusions?.[c.occ];
      slip.append(h('h2', null, 'Name the highlighted part'), occlusionView(q, c.occ, revealed));
      if (revealed && m?.label) slip.append(h('p', { class: 'answer big' }, m.label));
    } else {
      if (twin) slip.append(twinView(twin, revealed));
      else {
        practice ||= structuredClone({ ...q, choices: q.choices?.map((x) => ({ ...x, picked: false, struck: false, first: false })) });
        slip.append(questionView(practice, { mode: 'practice', revealed, onChange: () => {} }));
        if (!revealed) {
          const tb = h('button', { class: 'btn small', onclick: async () => {
            tb.disabled = true; const n = h('span', { class: 'small mute' }); tb.after(n);
            try { twin = await generateTwin(q, (m) => (n.textContent = m)); q.twins = [twin, ...(q.twins || [])].slice(0, 5); store.putQ(q); shownAt = Date.now(); draw(); }
            catch (e) { n.textContent = aiErr(e); tb.disabled = false; }
          } }, 'Try a fresh twin instead');
          slip.append(h('div', { class: 'row' }, tb, (q.twins || []).length ? h('button', { class: 'btn small', onclick: () => { twin = q.twins[Math.floor(Math.random() * q.twins.length)]; shownAt = Date.now(); draw(); } }, 'Use a saved twin') : null));
        } else {
          slip.append(h('div', { class: 'answer stack' }, q.objective ? mathEl('Objective: ' + q.objective, 'div', '', { compile: plainOn(q) }) : null, q.trigger ? mathEl('Trigger: ' + q.trigger, 'div', '', { compile: plainOn(q) }) : null, q.scheme ? mathEl(q.scheme, 'div', 'small') : null,
            h('a', { href: '#q-' + q.id, class: 'small' }, 'Open in studio')));
        }
      }
      if (revealed && pacedOut) {
        const out = h('div', { class: 'math small' });
        const sb = h('button', { class: 'btn small', onclick: async () => {
          sb.disabled = true; out.textContent = 'Thinking…';
          try { await ask('shortcut', `The student solved this correctly but too slowly (target ${fmtDur(target)}). Show the fastest reliable method or back-of-envelope shortcut in under 120 words. Math in \\( \\).\n\n${twin ? 'PROBLEM:\n' + twin.problem : questionContext(q)}`, { modelTier: 'quick', onText: ({ text }) => (out.textContent = text) }); renderMath(out); }
          catch (e) { out.textContent = aiErr(e); }
        } }, 'Show me the fastest method');
        slip.append(h('div', { class: 'verify warn' }, h('b', null, 'Over your pace target. '), 'If you got it right, it’ll be tagged “over-pace”. ', sb), out);
      }
    }
    stage.append(slip);
    if (!revealed) stage.append(h('button', { class: 'btn primary wide', onclick: () => { revealed = true; draw(); } }, c.kind === 'ladder' ? 'Done — show the move' : 'Show answer'));
    else if (c.kind === 'ladder') {
      const pv = ladderPreview(c);
      stage.append(h('div', { class: 'grades two' },
        h('button', { class: 'rose', onclick: () => rate(1) }, 'Got stuck', h('small', null, practiceOnly ? '(1)' : `${fmtIvl(pv.stuck)} · 1`)),
        h('button', { class: 'emerald', onclick: () => rate(3) }, 'Solved it cleanly', h('small', null, practiceOnly ? '(3)' : `${fmtIvl(pv.clean)} · 3`))));
    } else {
      const iv = practiceOnly ? {} : F.preview(c);
      stage.append(h('div', { class: 'grades' }, [[1, 'Again', 'rose'], [2, 'Hard', 'amber'], [3, 'Good', 'emerald'], [4, 'Easy', 'sky']].map(([g, l, tone]) =>
        h('button', { class: tone, onclick: () => rate(g) }, l, h('small', null, practiceOnly ? `(${g})` : `${fmtIvl(iv[g])} · ${g}`)))));
    }
    stage.append(h('div', { class: 'row tight undo-row' }, history.length ? h('button', { class: 'link small', onclick: undo }, 'Undo') : null,
      h('button', { class: 'link small', onclick: edit }, 'Edit'), h('button', { class: 'link small', onclick: suspend }, 'Suspend'), h('button', { class: 'link small', onclick: flag }, c.flag ? 'Flagged' : 'Flag')));
    if (c.kind === 'retest' && !twin) { tick(); if (!revealed) timerId = setInterval(tick, 1000); }
  }
  draw();
}

function openCram() {
  const cfg = { type: 'cram', tags: [], triages: ['wrong', 'right_unsure'], blindOnly: false, includeLeeches: false, practiceOnly: true };
  const tagBox = h('div', { class: 'row tight' });
  const tags = allTags();
  const paintTags = () => { clear(tagBox); for (const [t, n] of tags.slice(0, 40)) { const on = cfg.tags.includes(t); tagBox.append(h('button', { class: 'chip sky ' + (on ? 'on' : ''), onclick: () => { cfg.tags = on ? cfg.tags.filter((x) => x !== t) : [...cfg.tags, t]; paintTags(); count(); } }, `${t} (${n})`)); } };
  const triBox = h('div', { class: 'row tight' });
  const paintTri = () => { clear(triBox); for (const [k, v] of Object.entries(TRIAGE)) { const on = cfg.triages.includes(k); triBox.append(h('button', { class: 'chip ' + (on ? 'on' : ''), onclick: () => { cfg.triages = on ? cfg.triages.filter((x) => x !== k) : [...cfg.triages, k]; paintTri(); count(); } }, v)); } };
  const cnt = h('span', { class: 'small mute' });
  const count = () => { cnt.textContent = `${buildQueue(cfg).cards.length} questions match.`; };
  const chk = (key, label) => h('label', { class: 'row small' }, h('input', { type: 'checkbox', checked: cfg[key], onchange: (e) => { cfg[key] = e.target.checked; count(); } }), label);
  const close = () => wrap.remove();
  const wrap = h('div', { class: 'scrim', onclick: (e) => { if (e.target === wrap) close(); } }, h('div', { class: 'modal wide', role: 'dialog', 'aria-modal': 'true' },
    h('h2', null, 'Cram session'), h('p', { class: 'small mute' }, 'Drill a chosen set now, whatever is due.'),
    h('span', { class: 'lbl' }, 'Topics (none = all)'), tags.length ? tagBox : h('p', { class: 'small mute' }, 'No tags yet.'),
    h('span', { class: 'lbl' }, 'Result'), triBox,
    chk('blindOnly', 'Blindspots only'), chk('includeLeeches', 'Include paused leeches'), chk('practiceOnly', 'Practice only — don’t change my schedule'),
    h('div', { class: 'row between' }, cnt, h('div', { class: 'row' }, h('button', { class: 'btn', onclick: close }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => { session.queue = cfg; close(); route(); } }, 'Start')))));
  paintTags(); paintTri(); count();
  document.body.append(wrap);
}
export { openCram };

import { practiceLink } from './practice.js';

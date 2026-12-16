// Review studio: Express (20-second log) or Deep (hypothesis → explore → lock in).
import {
  h, clear, put, app, S, store, saveQSoon, flushPending, go, route, toast, ask, aiErr, needAI, loadScript,
  TRIAGE, DOMAINS, ROOT, CHIPS, ensureCard, depthOf, nextToReview, inbox, ago, session, confirmModal, askJson,
} from './core.js';
import { plainOn } from './core.js';
import { mathEl, renderMath, latexArea, questionView, metaRow, segmented, pill } from './ui.js';
import { AI_NAME } from './ai.js';
import { generateTwin, twinView, occlusionEditor, questionContext } from './twins.js';
import { checkRepeat } from './repeat.js';
import { ideaStudio } from './ideas.js';
import { ideaFromQuestion } from './maths.js';
import { cardsTab, offerCard, draftTrigger, draftRubric, atomsOf, clearTray } from './cards.js';

export function viewStudio(id) {
  const q = S.questions.get(id);
  if (!q) { app.append(h('h1', null, 'Question not found'), h('a', { href: '#home', class: 'btn' }, 'Back to dashboard')); return; }
  if (q.kind === 'idea') return ideaStudio(q);
  const save = () => saveQSoon(q);
  const depth = depthOf(q);
  const left = inbox().filter((x) => x.id !== q.id).length;

  app.append(h('div', { class: 'row between crumbs' }, h('a', { href: '#home', class: 'small mute' }, '← Dashboard'),
    left ? h('span', { class: 'small mute' }, `${left} more to review`) : null));
  app.append(h('div', { class: 'row between' },
    h('h1', null, `Question ${q.number || ''}`.trim()),
    segmented([['express', 'Express'], ['deep', 'Deep']], depth, (v) => { q.depth = v; store.putQ(q); route(); }, 'depth')));
  app.append(metaRow(q), h('a', { class: 'btn', href: '#solve-' + id }, 'Open in practice'));
  app.append(h('p', { class: 'tiny mute hint' }, depth === 'express' ? 'Express: a one-line takeaway and move on — for slips and plain facts.' : 'Deep: hypothesis first, then explore with the tutor, then lock in a trigger rule.'));

  leechBanner(q);
  flagBanner(q);
  repeatBanner(q);
  app.append(detailsPanel(q, save));
  if (depth === 'express') express(q, save); else deep(q, save);
}

async function finish(q, makeCard) {
  if (makeCard) {
    if (!q.trigger?.trim() && !q.objective?.trim()) return toast('Write the takeaway first — that’s what the card asks you.');
    flushPending();
    if (!atomsOf(q).length) {
      const r = await offerCard(q, draftTrigger(q));
      if (r.action === 'skipped') makeCard = false;
    }
  }
  q.reviewedAt = new Date().toISOString();
  flushPending(); store.putQ(q);
  const nx = nextToReview(q.id);
  if (nx) { toast(makeCard ? 'Card saved. Next question.' : 'Saved. Next question.'); go('q-' + nx.id); }
  else { toast('Inbox clear — nothing left to review.'); go('home'); }
}

function express(q, save) {
  const col = h('div', { class: 'reading' });
  col.append(h('section', { class: 'pane' }, questionView(q, { mode: 'review', revealed: true, onChange: save })));
  col.append(explanation(q, save, true));
  if (q.domain === 'math') col.append(h('p', { class: 'small' }, q.ideaId && S.questions.has(q.ideaId)
    ? [h('span', { class: 'mute' }, 'In your Math-Index: '), h('a', { href: '#q-' + q.ideaId }, 'open the idea')]
    : h('button', { class: 'link small', onclick: async () => { flushPending(); await ideaFromQuestion(q); route(); } }, '＋ Keep the unlock step as a maths idea (Math-Index)')));
  app.append(col);
  const roots = rootChips(q, save, true);
  app.append(h('div', { class: 'lockbar' }, h('div', { class: 'lockin' },
    h('label', { class: 'f grow' }, h('span', null, 'One-line takeaway'),
      latexArea({ value: q.trigger || '', rows: 1, compile: plainOn(q), placeholder: 'When I see …, I check …', label: 'Takeaway', onInput: (v) => { q.trigger = v; save(); }, onSubmit: () => finish(q, true) })),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => finish(q, true) }, 'Save card & next →'),
      h('button', { class: 'btn', onclick: () => finish(q, false) }, 'No card, next')),
  ), h('details', { class: 'roots' }, h('summary', null, 'Why did you lose it? (optional)'), roots)));
}

function deep(q, save) {
  if (!q.hypothesis?.trim()) {
    // Stage 1: only the question and one input.
    app.append(h('div', { class: 'reading' }, h('section', { class: 'pane' }, questionView(q, { mode: 'review', revealed: false, onChange: save }))));
    let draft = '';
    const unlock = () => { if (!draft.trim()) return toast('One sentence is enough.'); q.hypothesis = draft.trim(); store.putQ(q); route(); };
    app.append(h('div', { class: 'lockbar spotlight' }, h('div', { class: 'lockin' },
      h('label', { class: 'f grow' }, h('span', null, 'Before the answer: in one sentence, where did your logic break?'),
        latexArea({ rows: 1, compile: plainOn(q), placeholder: 'I think I …', label: 'Hypothesis', onInput: (v) => (draft = v), onSubmit: unlock })),
      h('button', { class: 'btn primary', onclick: unlock }, 'Reveal answer & tutor'))));
    return;
  }
  // Stage 2: explore.
  const leftCol = h('div', { class: 'stack' });
  const rightCol = h('div', { class: 'stack' });
  app.append(h('div', { class: 'split' }, leftCol, rightCol));
  leftCol.append(h('section', { class: 'pane' }, questionView(q, { mode: 'review', revealed: true, onChange: save })));
  leftCol.append(h('section', { class: 'pane quiet' }, h('div', { class: 'row between' }, h('span', { class: 'lbl' }, 'Your hypothesis'),
    h('button', { class: 'link', onclick: () => { q.hypothesis = ''; store.putQ(q); route(); } }, 'Redo')), mathEl(q.hypothesis, 'p', 'small', { compile: plainOn(q) })));
  leftCol.append(explanation(q, save, true));

  rightCol.append(h('section', { class: 'pane stack' },
    h('div', null, h('span', { class: 'lbl' }, 'Why did you lose the mark?'), rootChips(q, save)),
    h('div', null, h('span', { class: 'lbl' }, 'Educational objective (one sentence)'), latexArea({ value: q.objective || '', rows: 2, preview: plainOn(q), compile: plainOn(q), label: 'Objective', onInput: (v) => { q.objective = v; save(); } })),
    q.domain === 'math' ? h('div', { class: 'row small' }, q.ideaId && S.questions.has(q.ideaId)
      ? [h('span', { class: 'mute' }, 'In your Math-Index: '), h('a', { href: '#q-' + q.ideaId }, 'open the idea')]
      : h('button', { class: 'link small', onclick: async () => { flushPending(); await ideaFromQuestion(q); route(); } }, '＋ Keep the unlock step as a maths idea (Math-Index)')) : null));

  const tabs = [['tutor', 'Tutor'], ['scratch', 'Scratchpad']];
  if (q.domain === 'uworld_mcq' && q.choices?.some((c) => !c.correct)) tabs.push(['distractors', 'Distractors']);
  if (!q.choices?.length || q.rubric?.length) tabs.push(['rubric', 'Rubric']);
  tabs.push(['cards', `Cards${atomsOf(q).length ? ' · ' + atomsOf(q).length : ''}`]);
  tabs.push(['twin', 'Twin']);
  if (q.image) tabs.push(['occ', 'Occlusion']);
  if (!tabs.some(([t]) => t === session.studioTab)) session.studioTab = 'tutor';
  const body = h('div');
  const tabBar = h('div');
  const paintTabs = () => {
    clear(tabBar).append(segmented(tabs, session.studioTab, (v) => { session.studioTab = v; paintTabs(); }, 'tabs'));
    clear(body).append({ tutor: () => tutor(q, save), scratch: () => scratchpad(q, save), distractors: () => distractors(q, save), rubric: () => rubricTab(q, save), cards: () => cardsTab(q), twin: () => twinTab(q), occ: () => occlusionEditor(q, () => {}) }[session.studioTab]());
  };
  paintTabs();
  rightCol.append(h('section', { class: 'pane stack' }, tabBar, body));

  // Stage 3: lock in.
  app.append(h('div', { class: 'lockbar' }, h('div', { class: 'lockin' },
    h('label', { class: 'f grow' }, h('span', null, 'Trigger rule'),
      latexArea({ value: q.trigger || '', rows: 1, compile: plainOn(q), placeholder: 'When I see [X], immediately check [Y]', label: 'Trigger rule', onInput: (v) => { q.trigger = v; save(); }, onSubmit: () => finish(q, true) })),
    h('button', { class: 'btn primary', onclick: () => finish(q, true) }, 'Create card & next →'))));
}

function rootChips(q, save, compact) {
  const row = h('div', { class: 'row' + (compact ? ' tight' : '') });
  const paint = () => {
    clear(row);
    for (const [k, v] of Object.entries(ROOT)) {
      const on = q.rootCauses?.includes(k);
      row.append(h('button', { class: 'chip rose ' + (on ? 'on' : ''), onclick: () => { q.rootCauses = on ? q.rootCauses.filter((r) => r !== k) : [...(q.rootCauses || []), k]; save(); paint(); } }, v));
    }
  };
  paint(); return row;
}

function explanation(q, save, open) {
  let editing = !q.scheme;
  const box = h('section', { class: 'pane' });
  const paint = () => {
    clear(box).append(h('div', { class: 'row between' }, h('span', { class: 'lbl' }, 'Explanation / mark scheme'),
      h('button', { class: 'link', onclick: () => { editing = !editing; paint(); } }, editing ? 'Done' : 'Edit')));
    if (editing) box.append(latexArea({ value: q.scheme || '', rows: 4, preview: plainOn(q), compile: plainOn(q), placeholder: 'Paste or type the official explanation', label: 'Explanation', onInput: (v) => { q.scheme = v; save(); } }));
    else box.append(h('details', { open }, h('summary', null, 'Show'), mathEl(q.scheme, 'div', 'small', { compile: plainOn(q) })));
  };
  paint(); return box;
}

function leechBanner(q) {
  const leeches = [...S.cards.values()].filter((c) => c.qid === q.id && c.leech);
  if (!leeches.length) return;
  app.append(h('div', { class: 'banner rose' }, h('b', null, 'Leech: '), `this card has failed ${leeches[0].againCount || 4} times, so it’s paused. Spacing isn’t the problem — the rule or the card is. Rewrite the trigger rule (or the card text), then resume it.`,
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn small', onclick: () => { for (const c of leeches) { c.leech = false; c.suspended = false; c.againCount = 0; store.putCard(c); } toast('Card resumed.'); route(); } }, 'I’ve rewritten it — resume'))));
}

function flagBanner(q) {
  const flagged = [...S.cards.values()].filter((c) => c.qid === q.id && c.flag);
  if (!flagged.length) return;
  app.append(h('div', { class: 'banner rose' }, h('b', null, 'Flagged: '), `${flagged.length === 1 ? 'a card' : flagged.length + ' cards'} for this question ${flagged[0].flag.reason ? `(${flagged[0].flag.reason})` : ''} — feels rote or unclear. Solve a fresh twin to prove the concept, or sharpen the card in the Cards tab, then clear it.`,
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'btn small', onclick: () => { session.studioTab = 'twin'; route(); } }, 'Solve a twin'), h('button', { class: 'btn small', onclick: () => { session.studioTab = 'cards'; route(); } }, 'Edit cards'),
      h('button', { class: 'btn small', onclick: () => { flagged.forEach(clearTray); toast('Flag cleared.'); route(); } }, 'Clear flag'))));
}

/** Rubric diff: the mark scheme as 1-mark points; tick what you got; the misses become your rule and card. */
function rubricTab(q, save) {
  const box = h('div', { class: 'stack' });
  const paint = () => {
    clear(box);
    const R = q.rubric || [];
    if (!R.length) {
      box.append(h('p', { class: 'small mute' }, 'Break the mark scheme into 1-mark points, tick the ones your answer earned, and the ones you missed become your trigger rule and a rubric card.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', disabled: !q.scheme, onclick: () => { q.rubric = splitScheme(q.scheme).map((text) => ({ text, got: false })); save(); paint(); } }, 'Split the mark scheme'),
          h('button', { class: 'btn small', disabled: !q.scheme, onclick: async (e) => {
            if (!needAI()) return;
            e.currentTarget.disabled = true; e.currentTarget.textContent = 'Splitting…';
            try {
              const r = await askJson('rubric', `Split this mark scheme into its separately creditable points (one per mark where possible). Keep each under 20 words, in the mark scheme's own terms. Reply with ONLY JSON: {"points": [string]}
MARK SCHEME:
${q.scheme}
${q.marks?.max ? `(The question is worth ${q.marks.max} marks.)` : ''}`, { modelTier: 'quick' });
              q.rubric = (r?.points || []).map((t) => ({ text: String(t), got: false })); save(); paint();
            } catch (err) { toast(aiErr(err)); paint(); }
          } }, `Split with ${AI_NAME}`),
          h('button', { class: 'btn small', onclick: () => { q.rubric = [{ text: '', got: false }]; save(); paint(); } }, 'Write points myself')),
        q.scheme ? null : h('p', { class: 'tiny mute' }, 'Add the mark scheme first (Explanation / mark scheme, on the left).'));
      return;
    }
    const got = R.filter((r) => r.got).length;
    box.append(h('p', { class: 'small' }, `You earned ${got} of ${R.length} points.`, q.marks?.max ? ` (Marks entered: ${q.marks.earned ?? '—'} / ${q.marks.max}.)` : ''));
    const ul = h('ul', { class: 'rubric' });
    R.forEach((r, i) => ul.append(h('li', { class: r.got ? 'got' : '' },
      h('input', { type: 'checkbox', checked: r.got, 'aria-label': 'Earned', onchange: (e) => { r.got = e.target.checked; save(); paint(); } }),
      h('input', { type: 'text', value: r.text, 'aria-label': 'Rubric point', oninput: (e) => { r.text = e.target.value; save(); } }),
      h('button', { class: 'link small', 'aria-label': 'Remove point', onclick: () => { R.splice(i, 1); save(); paint(); } }, '✕'))));
    const missed = R.filter((r) => !r.got && r.text.trim());
    box.append(ul, h('div', { class: 'row tight' },
      h('button', { class: 'btn small', onclick: () => { R.push({ text: '', got: false }); save(); paint(); } }, '+ Point'),
      h('button', { class: 'btn small', onclick: () => { q.marks = { max: q.marks?.max || R.length, earned: got }; save(); toast(`Marks set to ${got} / ${q.marks.max}.`); paint(); } }, `Set marks to ${got} / ${q.marks?.max || R.length}`)));
    if (missed.length) {
      box.append(h('div', { class: 'banner amber stack' }, h('b', null, `${missed.length} point${missed.length === 1 ? '' : 's'} missed:`), h('ul', { class: 'small' }, missed.map((m) => h('li', null, m.text))),
        h('div', { class: 'row tight' },
          h('button', { class: 'btn small', onclick: () => { q.trigger = `On “${(q.stem || 'this type of').slice(0, 60)}…” questions, always include: ${missed.map((m) => m.text).join('; ')}`; if (!q.rootCauses?.includes('exam_technique')) q.rootCauses = [...(q.rootCauses || []), 'exam_technique']; save(); toast('Trigger rule written — edit it in the bar below.'); route(); } }, 'Use as trigger rule'),
          h('button', { class: 'btn small', onclick: () => offerCard(q, draftRubric(q)).then(() => route()) }, 'Make rubric card'))));
    }
  };
  paint();
  return box;
}
function splitScheme(text) {
  const lines = String(text || '').split(/\n+|(?<=[.;])\s+(?=[A-Z(•\-\d])|\s*[•▪◦]\s*/).map((s) => s.replace(/^\s*(?:[-*]|\d+[.)]|\(?[a-z]\))\s*/i, '').replace(/\s*(?:\((?:\d+\s*)?(?:marks?|m)?\)|\[\d+\])\.?\s*$/i, '').trim()).filter((s) => s.length > 2);
  return lines.slice(0, 20);
}

function repeatBanner(q) {
  const ms = (q.repeat?.matches || []).filter((m) => S.questions.has(m.qid));
  for (const m of ms) {
    const old = S.questions.get(m.qid);
    const rule = old.kind === 'idea' ? `When I see: ${old.trigger || '—'}\nThe move: ${(old.move || '').replace(/\[\[|\]\]/g, '')}` : old.trigger || old.objective;
    let draft = old.trigger || '';
    app.append(h('div', { class: 'banner rose' },
      h('b', null, 'Repeat offender. '), `You wrote a rule for this ${ago(old.reviewedAt || old.createdAt)} on `, h('a', { href: '#q-' + old.id }, old.number || 'an earlier question'), ' and still missed it:',
      mathEl(rule, 'blockquote', '', { compile: old.kind === 'idea' }), m.why ? h('p', { class: 'small mute' }, m.why) : null,
      h('p', { class: 'small' }, 'The rule wasn’t specific enough to fire. Rewrite it so it would have caught this question:'),
      latexArea({ value: draft, rows: 2, label: 'Rewrite rule', onInput: (v) => (draft = v) }),
      h('div', { class: 'row' },
        h('button', { class: 'btn small primary', onclick: () => { old.trigger = draft.trim(); store.putQ(old); toast('Rule rewritten.'); } }, 'Save sharper rule'),
        h('button', { class: 'btn small', onclick: () => { q.repeat.matches = q.repeat.matches.filter((x) => x.qid !== m.qid); old.relapses = (old.relapses || []).filter((x) => x !== q.id); store.putQ(q); store.putQ(old); route(); } }, 'Not the same concept'))));
  }
}

function detailsPanel(q, save) {
  const src = (q.source ||= {});
  const choiceSel = (key, label) => h('label', { class: 'f' }, h('span', null, label), h('select', { onchange: (e) => { q.choices.forEach((c) => (c[key] = c.label === e.target.value)); save(); } },
    h('option', { value: '' }, key === 'first' ? 'Didn’t change' : '—'), q.choices.map((c) => h('option', { value: c.label, selected: !!c[key] }, c.label))));
  const repeatBtn = h('button', { class: 'btn small', onclick: async () => {
    repeatBtn.disabled = true; repeatBtn.textContent = 'Checking…';
    const m = await checkRepeat(q, { useAI: !!(navigator.onLine) }).catch(() => []);
    toast(m?.length ? `Matches ${m.length} earlier rule${m.length === 1 ? '' : 's'}.` : 'No earlier rule covers this.'); route();
  } }, q.repeat ? 'Re-check for repeats' : 'Check for repeats');
  return h('details', { class: 'pane details' }, h('summary', null, 'Details — result, confidence, tags, source, answer changes'),
    h('div', { class: 'grid g4' },
      h('label', { class: 'f' }, h('span', null, 'Result'), h('select', { onchange: (e) => { q.triage = e.target.value; save(); if (q.triage !== 'mastered') ensureCard(q, 'retest'); } }, Object.entries(TRIAGE).map(([k, v]) => h('option', { value: k, selected: q.triage === k }, v)))),
      h('label', { class: 'f' }, h('span', null, 'Confidence (1–5)'), h('select', { onchange: (e) => { q.confidence = +e.target.value; save(); } }, [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: q.confidence === n }, String(n))))),
      h('label', { class: 'f' }, h('span', null, 'Subject'), h('select', { onchange: (e) => { q.domain = e.target.value; save(); route(); } }, Object.entries(DOMAINS).map(([k, v]) => h('option', { value: k, selected: q.domain === k }, v)))),
      h('label', { class: 'f' }, h('span', null, 'Tags'), h('input', { type: 'text', value: (q.tags || []).join(', '), oninput: (e) => { q.tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean); save(); } })),
      h('label', { class: 'f' }, h('span', null, 'Source'), h('input', { type: 'text', value: src.name || '', placeholder: 'UWorld, NBME 30, 2024 paper', oninput: (e) => { src.name = e.target.value; save(); } })),
      h('label', { class: 'f' }, h('span', null, 'Form / year / block'), h('input', { type: 'text', value: src.form || '', oninput: (e) => { src.form = e.target.value; save(); } })),
      h('label', { class: 'f' }, h('span', null, 'Question ID'), h('input', { type: 'text', value: src.externalId || '', oninput: (e) => { src.externalId = e.target.value; save(); } })),
      h('label', { class: 'f' }, h('span', null, 'Page'), h('input', { type: 'text', value: src.page || '', oninput: (e) => { src.page = e.target.value; save(); } })),
      q.choices?.length ? choiceSel('first', 'First answer (if you changed)') : null,
      q.choices?.length ? choiceSel('picked', 'Final answer') : null,
      h('label', { class: 'f' }, h('span', null, 'Marks earned'), h('input', { type: 'number', min: 0, step: '0.5', value: q.marks?.earned ?? '', oninput: (e) => { q.marks = { ...(q.marks || {}), earned: e.target.value === '' ? null : +e.target.value }; save(); } })),
      h('label', { class: 'f' }, h('span', null, 'Out of'), h('input', { type: 'number', min: 0, step: '0.5', value: q.marks?.max ?? '', oninput: (e) => { q.marks = { ...(q.marks || {}), max: e.target.value === '' ? null : +e.target.value }; save(); } }))),
    h('label', { class: 'f', style: 'margin-top:10px' }, h('span', null, 'Shared context (setup that sub-parts like 4a/4b need)'),
      latexArea({ value: q.context?.text || '', rows: 2, label: 'Shared context', onInput: (v) => { q.context = { ...(q.context || {}), text: v }; save(); } })),
    h('div', { class: 'row', style: 'margin-top:10px' }, repeatBtn,
      h('button', { class: 'btn small', onclick: () => { q.reviewedAt = null; q.hypothesis = ''; store.putQ(q); toast('Back in your inbox.'); route(); } }, 'Mark as not reviewed'),
      h('button', { class: 'btn small danger', onclick: async () => { if (await confirmModal('Delete this question?', 'Its cards go too. Review history stays in the log. You can undo straight after.', 'Delete')) { const undo = await store.delQ(q.id); toast('Question deleted.', { label: 'Undo', run: async () => { await undo(); go('q-' + q.id); } }); go('home'); } } }, 'Delete')));
}

function distractors(q) {
  const save = () => saveQSoon(q);
  return h('div', { class: 'stack' }, h('p', { class: 'small mute' }, 'For each tempting wrong option: what single clue rules it out — and what change to the stem would make it correct?'),
    q.choices.filter((c) => !c.correct).map((c) => h('div', null, h('div', { class: 'row' }, h('b', null, c.label + '.'), mathEl(c.text, 'span', 'small', { compile: plainOn(q) }), c.picked ? pill('your answer', 'rose') : null),
      latexArea({ value: c.note || '', rows: 2, label: 'Distractor note ' + c.label, onInput: (v) => { c.note = v; save(); } }))));
}

function twinTab(q) {
  const out = h('div', { class: 'stack' });
  const note = h('p', { class: 'small mute' }, 'A new problem testing the same principle. Math and CS answers are checked by an independently written Python solver; others by a second independent solve.');
  const showTwin = (twin) => {
    let shown = false;
    const holder = h('div');
    const draw = () => clear(holder).append(twinView(twin, shown), shown ? null : h('button', { class: 'btn', onclick: () => { shown = true; draw(); } }, 'Reveal answer'));
    draw(); return holder;
  };
  const btn = h('button', { class: 'btn primary', onclick: async () => {
    if (!needAI()) return;
    btn.disabled = true;
    try {
      const twin = await generateTwin(q, (m) => (note.textContent = m));
      q.twins = [twin, ...(q.twins || [])].slice(0, 5); store.putQ(q);
      note.textContent = 'Solve it, then reveal.';
      out.prepend(showTwin(twin));
    } catch (e) { note.textContent = aiErr(e); } finally { btn.disabled = false; }
  } }, 'Generate twin');
  for (const t of q.twins || []) out.append(h('details', null, h('summary', null, `Saved twin · ${t.verify?.status === 'pass' ? 'verified' : t.verify?.status || 'unchecked'}`), showTwin(t)));
  return h('div', { class: 'stack' }, note, h('div', { class: 'row' }, btn), out);
}

function scratchpad(q, save) {
  q.scratch ||= {};
  const s = q.scratch;
  const box = h('div', { class: 'stack' });
  if (q.domain === 'math') {
    const holder = h('div', null, h('p', { class: 'tiny mute' }, 'Loading equation editor…'));
    box.append(h('span', { class: 'lbl' }, 'Working (type 1/2 for a fraction, >= for ≥, sqrt, int, alpha…)'), holder);
    loadScript('https://cdn.jsdelivr.net/npm/mathlive@0.101.0/dist/mathlive.min.js').then(() => {
      try { if (window.MathfieldElement) window.MathfieldElement.soundsDirectory = null; } catch { /* ignore */ }
      const mf = document.createElement('math-field');
      mf.className = 'mf';
      mf.value = s.mathLatex || '';
      mf.addEventListener('input', () => { s.mathLatex = mf.value; save(); });
      clear(holder).append(mf);
    }).catch(() => { clear(holder).append(latexArea({ value: s.mathLatex || '', rows: 4, preview: true, compile: plainOn(q), label: 'Working', onInput: (v) => { s.mathLatex = v; save(); } })); });
  }
  if (q.domain === 'cs') {
    const code = h('textarea', { class: 'mono', rows: 12, value: s.code || '', spellcheck: 'false', 'aria-label': 'Code' });
    code.addEventListener('input', () => { s.code = code.value; save(); });
    code.addEventListener('keydown', (e) => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); code.setRangeText('  ', code.selectionStart, code.selectionEnd, 'end'); s.code = code.value; save(); } });
    box.append(h('div', { class: 'row between' }, h('span', { class: 'lbl' }, 'Code'),
      h('select', { style: 'width:auto', 'aria-label': 'Language', onchange: (e) => { s.lang = e.target.value; save(); } }, ['python', 'cpp', 'java', 'typescript', 'sql'].map((l) => h('option', { selected: (s.lang || 'python') === l }, l)))), code,
    h('label', { class: 'f' }, h('span', null, 'Invariant / dry-run trace'), h('textarea', { class: 'mono', rows: 4, value: s.trace || '', placeholder: '| i | lo | hi | mid |', oninput: (e) => { s.trace = e.target.value; save(); } })),
    h('div', { class: 'grid g2' },
      h('label', { class: 'f' }, h('span', null, 'Time'), h('input', { type: 'text', class: 'mono', value: s.time || '', placeholder: 'O(n log n)', oninput: (e) => { s.time = e.target.value; save(); } })),
      h('label', { class: 'f' }, h('span', null, 'Space'), h('input', { type: 'text', class: 'mono', value: s.space || '', placeholder: 'O(n)', oninput: (e) => { s.space = e.target.value; save(); } }))));
  }
  box.append(h('span', { class: 'lbl' }, 'Notes'), latexArea({ value: s.notes || '', rows: 4, preview: true, compile: plainOn(q), label: 'Notes', onInput: (v) => { s.notes = v; save(); } }));
  return box;
}

function tutorRules(q) {
  return `You are a Socratic exam coach helping a student deeply internalise a question they marked "${TRIAGE[q.triage]}".
Subject: ${DOMAINS[q.domain]}. Self-diagnosed root causes: ${(q.rootCauses || []).map((r) => ROOT[r]).join(', ') || 'not chosen yet'}. Confidence when answering: ${q.confidence}/5.
Student's hypothesis before seeing the answer: ${q.hypothesis}
${q.choices?.some((c) => c.first && !c.picked) ? 'The student changed their answer during the exam — ask what made them switch.\n' : ''}
STRICT RULES:
1. Never reveal the full final derivation in your first turn unless explicitly asked.
2. Ask ONE targeted diagnostic question that tests the exact pivot step or constraint.
3. If the result was "Right, unsure" or "Right, slow": validate why the instinct worked, test whether it was luck by flipping one boundary condition, then show the fastest canonical approach.
4. Wrap inline math in \\( ... \\) and display math in \\[ ... \\]. Never use $ delimiters.
5. Keep each turn under about 150 words unless asked for a full worked solution.

${questionContext(q)}`;
}

function tutor(q, save) {
  q.thread ||= [];
  const card = h('div', { class: 'stack' });
  const log = h('div', { class: 'chat', 'aria-live': 'polite' });
  const deepBox = h('input', { type: 'checkbox', id: 'deep' });
  let ctl = null;
  const drawLog = () => {
    clear(log);
    if (!q.thread.length) log.append(h('p', { class: 'mute small' }, 'Ask where your reasoning broke, or pick a prompt below.'));
    for (const m of q.thread) log.append(h('div', { class: 'msg ' + (m.role === 'user' ? 'me' : '') }, h('div', { class: 'who' }, m.role === 'user' ? 'You' : 'Tutor'), mathEl(m.content)));
    log.scrollTop = log.scrollHeight;
  };
  const input = latexArea({ rows: 2, placeholder: 'Your reply (Ctrl/Cmd+Enter to send; type \\ for symbols)', label: 'Message to tutor', onSubmit: () => send(input.textarea.value) });
  const sendBtn = h('button', { class: 'btn primary', onclick: () => send(input.textarea.value) }, 'Send');
  const stopBtn = h('button', { class: 'btn', hidden: true, onclick: () => ctl?.abort() }, 'Stop');
  async function send(text, tier) {
    text = (text || '').trim();
    if (!text || ctl || !needAI()) return;
    flushPending();
    q.thread.push({ role: 'user', content: text });
    input.textarea.value = '';
    drawLog();
    const body = h('div', { class: 'math' }, 'Thinking…');
    log.append(h('div', { class: 'msg' }, h('div', { class: 'who' }, 'Tutor'), body)); log.scrollTop = log.scrollHeight;
    ctl = new AbortController(); sendBtn.disabled = true; stopBtn.hidden = false;
    try {
      const { text: answer } = await ask('tutor', [{ role: 'user', content: tutorRules(q) }, ...q.thread.slice(-20)], {
        cache: false, signal: ctl.signal, modelTier: tier || (deepBox.checked ? 'complex' : 'default'),
        onText: ({ text: t }) => { body.textContent = t; log.scrollTop = log.scrollHeight; },
      });
      q.thread.push({ role: 'assistant', content: answer });
    } catch (e) {
      if (e?.text) q.thread.push({ role: 'assistant', content: e.text + '\n\n(interrupted)' });
      if (e?.code !== 'cancelled') toast(aiErr(e));
    } finally {
      ctl = null; sendBtn.disabled = false; stopBtn.hidden = true;
      save(); drawLog(); renderMath(log);
    }
  }
  drawLog();
  put(card, log,
    h('div', { class: 'row tight' }, (CHIPS[q.domain] || CHIPS.general).map(([label, prompt, tier]) => h('button', { class: 'chip', onclick: () => send(prompt, tier) }, label))),
    input, h('div', { class: 'row between' }, h('label', { class: 'row small', for: 'deep' }, deepBox, 'Think harder (slower)'), h('div', { class: 'row' }, stopBtn, sendBtn)),
    q.thread.length ? h('button', { class: 'link small', style: 'align-self:flex-start', onclick: () => { q.thread = []; save(); drawLog(); } }, 'Clear conversation') : null);
  return card;
}

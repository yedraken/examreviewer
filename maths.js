// Maths: Math-Index and Exam Deep Review in one place — capture an idea, browse every maths idea and
// missed maths question together, practise them, and look up what plain maths you can type.
import { h, clear, app, S, store, go, route, session, F, CATEGORIES, ROOT, isIdea, isMaths, cardActive, fmtIvl, daysAgo, toast } from './core.js';
import { mathEl, pill } from './ui.js';
import { ideaCapture, ideaStatsPane, ideaTitle, bookOf, createIdea } from './ideas.js';
import { playground, syntaxGuide } from './mathguide.js';

const state = { q: '', cat: '', book: '', kind: '', tab: 'index' };

export function viewMaths() {
  try { const t = sessionStorage.getItem('edr-maths-tab'); if (t) { state.tab = t; sessionStorage.removeItem('edr-maths-tab'); } } catch { /* ignore */ }
  app.append(practiceLink());
  const all = [...S.questions.values()].filter(isMaths);
  const ideas = all.filter(isIdea);
  const exams = all.filter((q) => !isIdea(q));
  const now = new Date();
  const dueCards = [...S.cards.values()].filter((c) => cardActive(c) && F.due(c) <= now && isMaths(S.questions.get(c.qid)));
  const resolveDue = dueCards.filter((c) => c.kind === 'ladder' || c.kind === 'retest').length;

  app.append(h('div', { class: 'row between' }, h('h1', null, 'Maths'),
    h('div', { class: 'row' },
      h('a', { class: 'btn ' + (dueCards.length ? 'primary' : ''), href: '#queue', onclick: () => { session.queue = { type: 'due', maths: true }; } }, `Practise maths (${dueCards.length} due)`))),
    h('p', { class: 'lede' }, `Your Math-Index and your missed maths exam questions together: ${ideas.length} idea${ideas.length === 1 ? '' : 's'}, ${exams.length} exam question${exams.length === 1 ? '' : 's'}${resolveDue ? ` · ${resolveDue} cold re-solve${resolveDue === 1 ? '' : 's'} due` : ''}.`));

  const tabs = [['index', 'Index'], ['capture', '+ Quick idea'], ['syntax', 'What can I type?'], ['stats', 'Stats']];
  const bar = h('div', { class: 'row tight tabs-row' });
  const body = h('div', { class: 'stack' });
  const paint = () => {
    clear(bar).append(...tabs.map(([k, l]) => h('button', { class: 'chip ' + (state.tab === k ? 'on' : ''), onclick: () => { state.tab = k; paint(); } }, l)));
    clear(body);
    if (state.tab === 'capture') ideaCapture(body);
    else if (state.tab === 'syntax') body.append(
      h('section', { class: 'pane stack' }, playground()),
      h('section', { class: 'pane' }, h('h2', null, 'What plain maths turns into'),
        h('p', { class: 'small mute' }, 'Type the left column in any maths field. The preview under the field shows the result; Alt+M (or “→ LaTeX”) converts it for good. The LaTeX column is what goes to Anki.'),
        syntaxGuide()));
    else if (state.tab === 'stats') body.append(ideaStatsPane() || h('section', { class: 'pane empty' }, 'No ideas yet.'), examCausePane(exams));
    else indexPane(body, all);
  };
  paint();
  app.append(bar, body);
}

function indexPane(body, all) {
  const books = [...new Set(all.map(bookOf).filter(Boolean))].sort();
  const search = h('input', { type: 'search', value: state.q, placeholder: 'Search triggers, moves, questions, topics…', 'aria-label': 'Search maths' });
  const sel = (key, label, opts) => h('select', { 'aria-label': label, onchange: (e) => { state[key] = e.target.value; draw(); } },
    h('option', { value: '' }, label), opts.map(([v, l]) => h('option', { value: v, selected: state[key] === v }, l)));
  const list = h('div', { class: 'stack' });
  const draw = () => {
    const f = state.q.trim().toLowerCase();
    const rows = all.filter((q) =>
      (!state.kind || (state.kind === 'idea' ? isIdea(q) : !isIdea(q))) &&
      (!state.cat || (isIdea(q) ? q.category === state.cat : (q.rootCauses || []).includes(CATEGORIES[state.cat]?.root))) &&
      (!state.book || bookOf(q) === state.book) &&
      (!f || [q.trigger, q.move, q.why, q.stem, q.objective, q.number, (q.tags || []).join(' '), bookOf(q)].join(' ').toLowerCase().includes(f)))
      .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    clear(list);
    if (!rows.length) {
      list.append(h('section', { class: 'pane empty' }, all.length ? 'Nothing matches.' : 'Nothing yet. Capture an idea the moment something clicks, or add a maths exam question (Subject: Mathematics).',
        all.length ? null : h('div', { class: 'row', style: 'justify-content:center;margin-top:10px' }, h('button', { class: 'btn primary', onclick: () => { state.tab = 'capture'; route(); } }, '+ Quick idea'))));
      return;
    }
    list.append(h('p', { class: 'tiny mute' }, `${rows.length} shown`));
    for (const q of rows.slice(0, 200)) list.append(row(q));
    if (rows.length > 200) list.append(h('p', { class: 'small mute' }, 'Showing the newest 200 — search to narrow.'));
  };
  search.addEventListener('input', () => { state.q = search.value; draw(); });
  body.append(h('section', { class: 'pane stack' },
    h('div', { class: 'idx-filters' }, search,
      sel('kind', 'Ideas and questions', [['idea', 'Ideas only'], ['exam', 'Exam questions only']]),
      sel('cat', 'Any category', Object.entries(CATEGORIES).map(([k, c]) => [k, c.label])),
      books.length ? sel('book', 'Any book or course', books.map((b) => [b, b])) : null)),
    list);
  draw();
}

function row(q) {
  const idea = isIdea(q);
  const lad = S.cards.get(`${q.id}-ladder`) || S.cards.get(`${q.id}-retest`);
  const due = lad && !lad.retired ? F.due(lad) : null;
  const cat = idea ? CATEGORIES[q.category] : null;
  return h('a', { class: 'pane idx-row', href: '#q-' + q.id },
    h('div', { class: 'row between' },
      h('span', { class: 'row tight' }, pill(idea ? 'Idea' : 'Exam', idea ? 'sky' : 'mono'), cat ? pill(cat.label, cat.tone) : null,
        h('span', { class: 'tiny mute' }, idea ? ideaTitle(q) : [bookOf(q), q.number].filter(Boolean).join(' · ') || 'Question')),
      h('span', { class: 'tiny mute' }, due ? (due <= new Date() ? 'Re-solve due' : 'Re-solve in ' + fmtIvl(due)) : `${daysAgo(q.createdAt)}d ago`)),
    idea
      ? [q.trigger ? mathEl('When I see: ' + q.trigger, 'div', 'small mute', { compile: true }) : null, mathEl(String(q.move || '').replace(/\[\[([\s\S]+?)\]\]/g, '$1'), 'div', '', { compile: true })]
      : [mathEl(String(q.stem || '').slice(0, 220) + ((q.stem || '').length > 220 ? '…' : ''), 'div', 'small', { compile: true }), q.trigger ? mathEl('Rule: ' + q.trigger, 'div', 'small mute', { compile: true }) : null]);
}

function examCausePane(exams) {
  if (!exams.length) return null;
  const counts = {};
  for (const q of exams) for (const r of q.rootCauses || []) counts[r] = (counts[r] || 0) + 1;
  const max = Math.max(1, ...Object.values(counts));
  return h('section', { class: 'pane' }, h('h2', null, `Missed maths exam questions · ${exams.length}`),
    Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => h('div', { class: 'bar' }, h('span', { class: 'ell' }, ROOT[k] || k), h('span', { class: 't' }, h('i', { class: 'sky', style: `width:${Math.round((n / max) * 100)}%` })), h('span', { class: 'n' }, String(n)))),
    h('p', { class: 'small mute' }, 'From each question’s “Why did you lose the mark?”'));
}

/** From a missed maths exam question: keep its unlock step as a Math-Index idea (linked back to the question). */
export async function ideaFromQuestion(q) {
  const cause = (q.rootCauses || [])[0];
  const category = Object.entries(CATEGORIES).find(([, c]) => c.root === cause)?.[0] || (cause === 'calculation_or_bug' ? 'slip' : '');
  const trig = /^when i see/i.test(q.trigger || '') ? q.trigger.replace(/^when i see[:\s]*/i, '').split(/,?\s*(?:immediately|then|I check|check)\b/i)[0] : '';
  const idea = await createIdea({
    book: bookOf(q) || S.exams?.get?.(q.examId)?.name || '', page: q.source?.page || '', number: q.number || '',
    category: CATEGORIES[category] ? category : '', trigger: trig, move: q.objective || q.trigger || '', why: q.hypothesis || '', tags: q.tags || [], photo: null,
  });
  idea.fromQ = q.id; q.ideaId = idea.id;
  await store.putQ(idea); await store.putQ(q);
  toast('Saved as a maths idea — check the trigger and the move.', { label: 'Open', run: () => go('q-' + idea.id) });
  return idea;
}

import { practiceLink } from './practice.js';

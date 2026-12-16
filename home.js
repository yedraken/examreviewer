// Dashboard: what to do next, then how you're doing.
import { h, clear, app, S, store, go, route, session, ask, aiErr, needAI, computeStats, inbox, allTags, slug, isBlind, ROOT, CHECKS, DOMAINS, TRIAGE, TRIAGE_TONE, daysAgo } from './core.js';
import { AI_NAME } from './ai.js';
import { barRow, pill, renderMath, sourceText, mathEl } from './ui.js';
import { ideaStatsPane, ideaTitle } from './ideas.js';

export function viewHome() {
  app.append(practiceLink());
  const st = computeStats();
  const box = inbox();
  const title = st.toReview ? `${st.toReview} to review, ${st.due} due` : st.due ? `${st.due} card${st.due === 1 ? '' : 's'} due` : st.count ? 'All caught up' : 'Turn exam mistakes into lasting fixes';
  app.append(h('h1', null, title),
    h('p', { class: 'lede' }, st.count
      ? `${st.count} question${st.count === 1 ? '' : 's'} in your vault, ${st.reviewed} review${st.reviewed === 1 ? '' : 's'} logged. Blindspots — wrong answers you were sure of — always come first.`
      : 'Paste a screenshot of a question you got wrong, or load a whole exam PDF. Log slips in 20 seconds; take the real blindspots deep with a Socratic tutor; review on a spaced schedule.'));

  app.append(h('div', { class: 'row actions' },
    box.length ? h('a', { class: 'btn primary', href: '#q-' + box[0].id }, `Review inbox (${box.length}) →`) : null,
    h('a', { class: 'btn ' + (box.length ? '' : 'primary'), href: '#queue', onclick: () => { session.queue = { type: 'due' }; } }, `Due cards (${st.due})`),
    h('a', { class: 'btn', href: '#add', onclick: () => setAddTab('shot') }, 'Add questions'),
    h('a', { class: 'btn', href: '#maths', onclick: () => { try { sessionStorage.setItem('edr-maths-tab', 'capture'); } catch { /* ignore */ } } }, 'Quick maths idea')));

  if (S.offlineCopy) app.append(h('p', { class: 'banner amber' }, 'Offline: showing the copy saved in this browser. Changes are kept here and sync to your account the next time you open the page online.'));
  deadlineBanners();

  app.append(h('div', { class: 'tiles' },
    tile(st.toReview, 'to review', 'Questions you haven’t diagnosed yet', box[0] && '#q-' + box[0].id),
    tile(st.blind, 'blindspots', 'Wrong at confidence 4–5', null, 'rose'),
    tile(st.repeats, 'repeat offenders', 'Missed again despite a rule', '#topics', 'rose'),
    tile(st.leeches, 'leeches', 'Failed 4+ times — paused for a rewrite', null, 'amber'),
    tile(st.unsure, 'right but unsure', 'Correct at confidence 1–2', null, 'amber'),
    tile(st.tray, 'need a rewrite', 'Flagged, rote or leech cards', '#tray', 'rose')));

  const sw = st.switches; const swTotal = sw.wrong_to_right + sw.right_to_wrong + sw.wrong_to_wrong;
  const net = sw.wrong_to_right - sw.right_to_wrong;
  app.append(h('div', { class: 'grid g2' },
    h('section', { class: 'pane' }, h('h2', null, 'Confidence calibration'),
      h('p', { class: 'small mute' }, '% correct at each confidence level. Well calibrated means the bars climb steadily.'),
      st.calibration.map((r) => barRow(`Confidence ${r.c}`, r.n ? r.pct : 0, r.n ? `${r.pct}% of ${r.n}` : '—', 'sky'))),
    h('section', { class: 'pane' }, h('h2', null, st.weighted ? 'Marks lost by mistake type' : 'Points lost by mistake type'),
      st.weighted ? h('p', { class: 'small mute' }, `Weighted by marks lost where you entered them (${st.marksLost} of ${st.marksMax} marks lost on marked questions); other questions count 1 each.`) : null,
      st.causes.length ? st.causes.map((r) => barRow(ROOT[r.k] || r.k, r.pct, `${r.pct}% (${r.n})`, 'rose'))
        : h('p', { class: 'mute small' }, 'Tag why you lost the mark in the studio and it shows up here.'))));
  app.append(h('div', { class: 'grid g2' },
    h('section', { class: 'pane' }, h('h2', null, 'Changing your answer'),
      swTotal ? [h('p', null, `You changed ${swTotal} answer${swTotal === 1 ? '' : 's'}: `, h('b', { class: 'tone-emerald' }, `${sw.wrong_to_right} wrong→right`), ', ', h('b', { class: 'tone-rose' }, `${sw.right_to_wrong} right→wrong`), `, ${sw.wrong_to_wrong} wrong→wrong.`),
        h('p', { class: 'small' }, net > 0 ? `Net +${net}: your second thoughts are earning points.` : net < 0 ? `Net ${net}: switching is costing you — trust your first answer unless you find a specific clue.` : 'Net zero so far.')]
        : h('p', { class: 'mute small' }, 'When you mark a “first pick” on a multiple-choice question you switched on, this shows whether switching gains or loses you points.')),
    checklistPane(st)));

  const ideasPane = ideaStatsPane();
  if (ideasPane) app.append(ideasPane);

  const tags = allTags().slice(0, 12);
  if (tags.length) app.append(h('section', { class: 'pane' }, h('div', { class: 'row between' }, h('h2', null, 'Topics'), h('a', { href: '#topics', class: 'small' }, 'All topics →')),
    h('div', { class: 'row tight' }, tags.map(([t, n]) => h('a', { class: 'chip', href: '#topic-' + slug(t) }, `${t} · ${n}`)))));

  app.append(questionList());
}

function setAddTab(t) { try { sessionStorage.setItem('edr-add-tab', t); } catch { /* ignore */ } }

function tile(n, label, hint, href, tone = '') {
  const inner = [h('div', { class: 'big tone-' + (n ? tone : '') }, n), h('div', { class: 'small' }, label), h('div', { class: 'tiny mute' }, hint)];
  return href && n ? h('a', { class: 'tile', href }, inner) : h('div', { class: 'tile' }, inner);
}

function deadlineBanners() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (const d of S.settings.deadlines || []) {
    const day = new Date(d.date + 'T00:00');
    const left = Math.round((day - today) / 86400000);
    if (left >= 0 && left <= 21) {
      app.append(h('p', { class: 'banner sky' }, h('b', null, `${d.name}: ${left === 0 ? 'today' : left + ' day' + (left === 1 ? '' : 's') + ' left'}. `),
        h('a', { href: '#queue', onclick: () => { session.queue = { type: 'crunch', deadlineId: d.id }; } }, 'Open the pre-exam crunch'), ' — cards you’d likely forget by then, weakest first.'));
    } else if (left < 0 && !d.archived) {
      app.append(h('p', { class: 'banner' }, `${d.name} is over. `, d.tags?.length ? `Archive its topics (${d.tags.join(', ')}) so they stop appearing in reviews? ` : 'Remove the date? ',
        h('button', { class: 'btn small', onclick: () => {
          d.archived = true;
          if (d.tags?.length) S.settings.archivedTags = [...new Set([...(S.settings.archivedTags || []), ...d.tags])];
          store.saveSettings(); route();
        } }, d.tags?.length ? 'Archive' : 'Dismiss')));
    }
  }
}

function checklistPane(st) {
  const box = h('section', { class: 'pane' }, h('h2', null, 'Your pre-exam checklist'));
  const top = st.causes.slice(0, 3);
  if (!top.length) { box.append(h('p', { class: 'mute small' }, 'Once you’ve tagged why you lose marks, this turns your top mistake types into checks to run during the exam.')); return box; }
  box.append(h('p', { class: 'small' }, `Across ${st.total} tagged mistakes, most were ${top.map((t) => `${(ROOT[t.k] || t.k).toLowerCase()} (${t.pct}%)`).join(', ')}.`));
  box.append(h('ol', { class: 'small' }, top.flatMap((t) => (CHECKS[t.k] || []).map((line) => h('li', null, line)))));
  const out = h('div', { class: 'math small' });
  if (S.settings.checklist) { out.textContent = S.settings.checklist; renderMath(out); }
  const btn = h('button', { class: 'btn small', onclick: async () => {
    if (!needAI()) return;
    const rules = [...S.questions.values()].filter((q) => q.trigger).slice(0, 40).map((q) => `- ${q.trigger}`).join('\n');
    btn.disabled = true; out.textContent = 'Thinking…';
    try {
      const { text } = await ask('checklist', `Write a personal pre-exam checklist for a student. Their lost marks by mistake type: ${st.causes.map((c) => `${ROOT[c.k]} ${c.pct}%`).join(', ')}.
Their own trigger rules from past reviews:\n${rules || '(none yet)'}\n
Rules: at most 8 checks, one line each, under three short headings: "Before you start", "On every question", "Last few minutes". Each check is a concrete action tied to their data. Plain text; a dash at the start of each check.`, { cache: false, onText: ({ text }) => { out.textContent = text; } });
      out.textContent = text; renderMath(out);
      S.settings.checklist = text; store.saveSettings();
    } catch (e) { out.textContent = aiErr(e); } finally { btn.disabled = false; }
  } }, S.settings.checklist ? `Rewrite with ${AI_NAME}` : `Personalise with ${AI_NAME}`);
  box.append(h('div', { class: 'row' }, btn), out);
  return box;
}

function questionList() {
  const filter = h('input', { type: 'text', placeholder: 'Filter questions… (Ctrl/Cmd+K searches everything)', 'aria-label': 'Filter questions' });
  const dom = h('select', { 'aria-label': 'Filter by subject' }, h('option', { value: '' }, 'All subjects'), h('option', { value: 'idea' }, 'Maths ideas only'), Object.entries(DOMAINS).map(([k, v]) => h('option', { value: k }, v)));
  const ul = h('ul', { class: 'list' });
  const draw = () => {
    clear(ul);
    const f = filter.value.toLowerCase();
    const qs = [...S.questions.values()]
      .filter((q) => (!dom.value || (dom.value === 'idea' ? q.kind === 'idea' : q.domain === dom.value && q.kind !== 'idea')) && (!f || [q.number, q.stem, q.trigger, q.move, (q.tags || []).join(' '), q.source?.name].join(' ').toLowerCase().includes(f)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
    if (!qs.length) ul.append(h('li', { class: 'empty' }, S.questions.size ? 'No matches.' : 'No questions yet.'));
    for (const q of qs) {
      if (q.kind === 'idea') {
        ul.append(h('li', null, h('a', { href: '#q-' + q.id }, h('span', { class: 'mono small' }, q.number || '—'), h('span', { class: 'hide-s' }, pill('idea', 'sky')),
          h('span', { class: 'ell' }, (q.trigger ? q.trigger + ' → ' : '') + (q.move || '').replace(/\[\[|\]\]/g, ''), h('span', { class: 'tiny mute' }, '  ' + ideaTitle(q))), h('span', { class: 'tiny mute' }, `${daysAgo(q.createdAt)}d`))));
        continue;
      }
      ul.append(h('li', null, h('a', { href: '#q-' + q.id },
        h('span', { class: 'mono small' }, q.number || '—'),
        h('span', { class: 'hide-s' }, pill(TRIAGE[q.triage], TRIAGE_TONE[q.triage])),
        h('span', { class: 'ell' }, q.stem ? q.stem.slice(0, 140) : '(image only)', q.source?.name ? h('span', { class: 'tiny mute' }, '  ' + sourceText(q.source)) : null),
        h('span', { class: 'row tight end' }, isBlind(q) ? pill('blindspot', 'rose') : null, q.repeat?.matches?.length ? pill('repeat', 'rose') : null,
          q.reviewedAt || q.hypothesis || q.trigger ? h('span', { class: 'tiny mute' }, `${daysAgo(q.createdAt)}d`) : pill('to review', 'amber')))));
    }
  };
  filter.addEventListener('input', draw); dom.addEventListener('change', draw);
  draw();
  return h('section', { class: 'pane' }, h('div', { class: 'row between' }, h('h2', null, 'Questions'), h('a', { href: '#add', class: 'btn small' }, '+ Add')),
    h('div', { class: 'row' }, h('div', { class: 'grow' }, filter), h('div', null, dom)), ul);
}

import { practiceLink } from './practice.js';

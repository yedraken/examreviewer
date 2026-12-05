// Topic playbooks: every rule, trap and objective for one topic on one page.
import { h, clear, plural, app, S, store, go, session, ask, askJson, aiErr, needAI, confirmCalls, toast, allTags, slug, tagForSlug, isBlind, dueCards, ROOT, TRIAGE, TRIAGE_TONE, ago, route } from './core.js';
import { plainOn } from './core.js';
import { AI_NAME } from './ai.js';
import { mathEl, renderMath, barRow, pill } from './ui.js';

export function viewTopics() {
  const tags = allTags();
  const untagged = [...S.questions.values()].filter((q) => !(q.tags || []).length);
  app.append(h('h1', null, 'Topic playbooks'), h('p', { class: 'lede' }, 'Your mistakes grouped by tag. Each topic collects your trigger rules, distractor traps and objectives into one cheat sheet.'));
  if (untagged.length) {
    const btn = h('button', { class: 'btn small', onclick: () => suggestTags(untagged, btn) }, `Suggest tags with ${AI_NAME}`);
    app.append(h('p', { class: 'banner amber' }, `${untagged.length} question${untagged.length === 1 ? ' has' : 's have'} no tags, so ${untagged.length === 1 ? 'it doesn’t' : 'they don’t'} appear in any playbook. `, btn));
  }
  if (!tags.length) { app.append(h('section', { class: 'pane empty' }, `No topics yet. Add tags to questions (or let ${AI_NAME} suggest them) and playbooks appear here.`)); return; }
  const rows = tags.map(([t, n]) => {
    const qs = [...S.questions.values()].filter((q) => (q.tags || []).includes(t));
    return { t, n, wrong: qs.filter((q) => q.triage === 'wrong').length, repeats: qs.filter((q) => q.repeat?.matches?.length).length, rules: qs.filter((q) => q.trigger).length, due: dueCards(t).length, archived: (S.settings.archivedTags || []).includes(t) };
  });
  app.append(h('section', { class: 'pane' }, h('table', { class: 'stack-t' },
    h('thead', null, h('tr', null, ['Topic', 'Questions', 'Wrong', 'Repeats', 'Rules', 'Due'].map((c) => h('th', null, c)))),
    h('tbody', null, rows.map((r) => h('tr', null,
      h('td', { 'data-l': 'Topic' }, h('a', { href: '#topic-' + slug(r.t) }, r.t), r.archived ? h('span', { class: 'tiny mute' }, ' archived') : null),
      h('td', { class: 'num', 'data-l': 'Questions' }, r.n), h('td', { class: 'num', 'data-l': 'Wrong' }, r.wrong),
      h('td', { class: 'num', 'data-l': 'Repeats' }, r.repeats ? pill(String(r.repeats), 'rose') : '0'),
      h('td', { class: 'num', 'data-l': 'Rules' }, r.rules), h('td', { class: 'num', 'data-l': 'Due' }, r.due)))))));
}

async function suggestTags(qs, btn) {
  if (!needAI()) return;
  const batch = qs.filter((q) => q.stem).slice(0, 40);
  if (!batch.length) return toast('These questions are image-only — add text or tags by hand.');
  if (!(await confirmCalls(1, 'Suggesting tags'))) return;
  btn.disabled = true; btn.textContent = 'Thinking…';
  try {
    const vocab = allTags().map(([t]) => t).slice(0, 80);
    const r = await askJson('tags', `Suggest 1-3 short topic tags for each exam question below. Reuse existing tags when they fit: ${vocab.join(', ') || '(none yet)'}. Tags are lowercase concepts like "renal tubular acidosis" or "shortest paths", not subjects like "medicine".
${batch.map((q) => `- id ${q.id}: ${q.stem.slice(0, 300).replace(/\s+/g, ' ')}`).join('\n')}
Reply with ONLY JSON: {"tags": {"<id>": ["tag", ...]}}`, { modelTier: 'quick' });
    let n = 0;
    for (const q of batch) {
      const t = r?.tags?.[q.id];
      if (Array.isArray(t) && t.length) { q.tags = t.map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 3); store.putQ(q); n++; }
    }
    toast(`Tagged ${n} question${n === 1 ? '' : 's'}. Edit any tag in the question’s Details.`); route();
  } catch (e) { toast(aiErr(e)); btn.disabled = false; btn.textContent = `Suggest tags with ${AI_NAME}`; }
}

export function viewTopic(s) {
  const tag = tagForSlug(s);
  if (!tag) { app.append(h('h1', null, 'Topic not found'), h('a', { href: '#topics', class: 'btn' }, 'All topics')); return; }
  const qs = [...S.questions.values()].filter((q) => (q.tags || []).includes(tag)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const id = 'topic-' + slug(tag);
  const pb = S.playbooks.get(id);
  const archived = (S.settings.archivedTags || []).includes(tag);
  const counts = {};
  for (const q of qs) for (const r of q.rootCauses || []) counts[r] = (counts[r] || 0) + 1;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  app.append(h('div', { class: 'crumbs' }, h('a', { href: '#topics', class: 'small mute' }, '← All topics')),
    h('h1', null, tag),
    h('p', { class: 'lede' }, `${plural(qs.length, 'question')} · ${qs.filter((q) => q.triage === 'wrong').length} wrong · ${plural(qs.filter(isBlind).length, 'blindspot')} · ${plural(qs.filter((q) => q.repeat?.matches?.length).length, 'repeat offender')} · ${dueCards(tag).length} due`),
    h('div', { class: 'row actions' },
      h('button', { class: 'btn primary', onclick: () => { session.queue = { type: 'due', tag }; go('queue'); } }, 'Review due in this topic'),
      h('button', { class: 'btn', onclick: () => { session.queue = { type: 'cram', tags: [tag], triages: [], blindOnly: false, includeLeeches: false, practiceOnly: true }; go('queue'); } }, 'Cram all (practice only)'),
      h('button', { class: 'btn', onclick: () => {
        S.settings.archivedTags = archived ? S.settings.archivedTags.filter((t) => t !== tag) : [...(S.settings.archivedTags || []), tag];
        store.saveSettings(); toast(archived ? 'Topic back in your reviews.' : 'Archived: these cards won’t appear in reviews.'); route();
      } }, archived ? 'Unarchive' : 'Archive topic')));

  // cheat sheet
  const sheet = h('div', { class: 'math' });
  if (pb?.text) { sheet.textContent = pb.text; renderMath(sheet); }
  const btn = h('button', { class: 'btn small', onclick: async () => {
    if (!needAI()) return;
    btn.disabled = true; sheet.textContent = 'Thinking…';
    try {
      const material = qs.map((q) => `- ${q.number || q.id} (${q.kind === 'idea' ? 'maths idea' : TRIAGE[q.triage]}${q.repeat?.matches?.length ? ', REPEAT' : ''}): trigger: ${q.trigger || '—'} | ${q.kind === 'idea' ? `move: ${q.move} | why missed: ${q.why || '—'}` : `objective: ${q.objective || '—'}`}${(q.choices || []).filter((c) => c.note).map((c) => ` | trap ${c.label}: ${c.note}`).join('')}`).join('\n');
      const { text } = await ask('playbook', `Write a one-page cheat sheet on "${tag}" for a student, built ONLY from their own notes below (do not add facts they didn't write; if notes conflict, flag it).
Sections: "Recognise it" (cues in a question that signal this topic), "Do this" (their trigger rules, merged and sharpened), "Traps" (their distractor notes), "Still shaky" (anything marked REPEAT). Short lines. Math in \\( \\).
NOTES:\n${material.slice(0, 20000)}`, { cache: false, onText: ({ text }) => { sheet.textContent = text; } });
      sheet.textContent = text; renderMath(sheet);
      store.putPlaybook({ id, kind: 'topic', tag, text, updatedAt: new Date().toISOString() });
    } catch (e) { sheet.textContent = aiErr(e); } finally { btn.disabled = false; }
  } }, pb?.text ? 'Rewrite cheat sheet' : `Write cheat sheet with ${AI_NAME}`);
  app.append(h('section', { class: 'pane' }, h('div', { class: 'row between' }, h('h2', null, 'Cheat sheet'), btn),
    pb?.text ? h('p', { class: 'tiny mute' }, `Written ${ago(pb.updatedAt)} from your notes.`) : h('p', { class: 'small mute' }, `${AI_NAME} merges your rules and traps below into one page — nothing you didn’t write.`), sheet));

  const rules = qs.filter((q) => q.trigger || q.objective || q.move);
  const traps = qs.flatMap((q) => (q.choices || []).filter((c) => c.note).map((c) => ({ q, c })));
  app.append(h('div', { class: 'grid g2' },
    h('section', { class: 'pane' }, h('h2', null, 'Trigger rules'),
      rules.length ? h('ul', { class: 'rules' }, rules.map((q) => h('li', null,
        q.trigger ? mathEl(q.kind === 'idea' ? 'When I see: ' + q.trigger : q.trigger, 'div', '', { compile: plainOn(q) }) : null,
        q.kind === 'idea' ? mathEl('The move: ' + (q.move || '').replace(/\[\[|\]\]/g, ''), 'div', 'small', { compile: true }) : null,
        q.objective ? mathEl(q.objective, 'div', 'small mute', { compile: plainOn(q) }) : null,
        h('div', { class: 'row tight' }, h('a', { href: '#q-' + q.id, class: 'tiny' }, q.number || 'question'),
          (q.relapses || []).length ? pill(`missed again ${q.relapses.length}×`, 'rose') : null)))) : h('p', { class: 'small mute' }, 'No rules yet.')),
    h('section', { class: 'pane' }, h('h2', null, 'Distractor traps'),
      traps.length ? h('ul', { class: 'rules' }, traps.map(({ q, c }) => h('li', null, h('b', null, `${c.label}. `), mathEl(c.text, 'span', 'small'), mathEl(c.note, 'div', 'small mute'), h('a', { href: '#q-' + q.id, class: 'tiny' }, q.number || 'question')))) : h('p', { class: 'small mute' }, 'Distractor notes from MCQ questions appear here.'))));
  app.append(h('div', { class: 'grid g2' },
    h('section', { class: 'pane' }, h('h2', null, 'Why you lose marks here'),
      total ? Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => barRow(ROOT[k], Math.round((n / total) * 100), String(n), 'rose')) : h('p', { class: 'small mute' }, 'No root causes tagged.')),
    h('section', { class: 'pane' }, h('h2', null, 'Questions'),
      h('ul', { class: 'list compact' }, qs.map((q) => h('li', null, h('a', { href: '#q-' + q.id }, h('span', { class: 'mono small' }, q.number || '—'), pill(TRIAGE[q.triage], TRIAGE_TONE[q.triage]), h('span', { class: 'ell small' }, (q.stem || '(image)').slice(0, 90)))))))));
}

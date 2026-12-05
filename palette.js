// Ctrl/Cmd+K search across everything, and the reference-sheet drawer (? key).
import { h, clear, put, S, store, go, session, hex, slug, allTags, saveImage, imgSrc, toast, TRIAGE, confirmModal } from './core.js';
import { mathEl, latexArea, sourceText } from './ui.js';
import { playground, syntaxGuide, targetField, insertTemplate } from './mathguide.js';

// ───────── search ─────────
function fields(q) {
  return [
    ['number', q.number], ['question', q.stem], ['trigger rule', q.trigger], ['the move', q.move], ['why I missed it', q.why], ['objective', q.objective], ['hypothesis', q.hypothesis],
    ['explanation', q.scheme], ['context', q.context?.text], ['tags', (q.tags || []).join(', ')], ['source', sourceText(q.source)],
    ...(q.choices || []).flatMap((c) => [['choice ' + c.label, c.text], ['trap ' + c.label, c.note]]),
    ...(q.thread || []).map((m) => ['tutor chat', m.content]),
    ['notes', q.scratch?.notes], ['code', q.scratch?.code],
    ...(q.rubric || []).map((r) => ['rubric point', r.text]),
    ...[...S.cards.values()].filter((c) => c.qid === q.id && c.kind === 'atom').flatMap((c) => [['card', c.prompt], ['card answer', c.answer]]),
  ].filter(([, v]) => v);
}
function snippet(text, i, len) {
  const a = Math.max(0, i - 40), b = Math.min(text.length, i + len + 60);
  return (a ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : '');
}
function search(term) {
  const t = term.trim().toLowerCase();
  const out = [];
  const actions = [
    ['Review inbox', 'home'], ['Due cards', 'queue'], ['Add questions', 'add'], ['Topic playbooks', 'topics'], ['Settings & data', 'tools'],
  ];
  for (const [label, hash] of actions) if (!t || label.toLowerCase().includes(t)) out.push({ kind: 'Go to', title: label, run: () => { if (hash === 'queue') session.queue = { type: 'due' }; go(hash); } });
  if (!t) return out;
  for (const [tag, n] of allTags()) if (tag.toLowerCase().includes(t)) out.push({ kind: 'Topic', title: `${tag} · ${n}`, run: () => go('topic-' + slug(tag)) });
  for (const q of S.questions.values()) {
    for (const [where, val] of fields(q)) {
      const i = String(val).toLowerCase().indexOf(t);
      if (i === -1) continue;
      out.push({ kind: where, title: q.kind === 'idea' ? `Idea · ${[q.source?.name, q.number].filter(Boolean).join(' ') || 'maths'}` : `${q.number || 'Question'} · ${TRIAGE[q.triage]}`, text: snippet(String(val), i, t.length), run: () => go('q-' + q.id) });
      break;
    }
    if (out.length > 60) break;
  }
  for (const p of S.playbooks.values()) {
    const i = String(p.text || '').toLowerCase().indexOf(t);
    if (i !== -1) out.push({ kind: p.kind === 'ref' ? 'Reference' : 'Cheat sheet', title: p.name || p.tag, text: snippet(p.text, i, t.length), run: () => (p.kind === 'ref' ? openReference(term, p.id) : go('topic-' + slug(p.tag))) });
  }
  out.push({ kind: 'Action', title: 'Search reference sheets for “' + term.trim() + '”', run: () => openReference(term) });
  return out.slice(0, 40);
}
export function openPalette() {
  if (document.querySelector('.palette')) return;
  let results = [], active = 0;
  const input = h('input', { type: 'text', placeholder: 'Search questions, rules, tutor chats, topics… or jump somewhere', 'aria-label': 'Search' });
  const list = h('ul', { class: 'pal-list', role: 'listbox' });
  const close = () => { wrap.remove(); removeEventListener('keydown', onKey, true); };
  const paint = () => {
    clear(list);
    if (!results.length) list.append(h('li', { class: 'empty small' }, 'No matches.'));
    results.forEach((r, i) => list.append(h('li', { role: 'option', 'aria-selected': String(i === active), class: i === active ? 'on' : '', onmousedown: (e) => { e.preventDefault(); close(); r.run(); } },
      h('div', { class: 'row between' }, h('b', { class: 'small' }, r.title), h('span', { class: 'tiny mute' }, r.kind)), r.text ? h('div', { class: 'tiny mute ell2' }, r.text) : null)));
  };
  const update = () => { results = search(input.value); active = 0; paint(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(results.length - 1, active + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); paint(); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); const r = results[active]; close(); r.run(); }
  };
  input.addEventListener('input', update);
  addEventListener('keydown', onKey, true);
  const wrap = h('div', { class: 'scrim top', onclick: (e) => { if (e.target === wrap) close(); } }, h('div', { class: 'palette', role: 'dialog', 'aria-label': 'Search' }, input, list));
  document.body.append(wrap);
  update(); input.focus();
}

// ───────── reference sheets ─────────
const refs = () => [...S.playbooks.values()].filter((p) => p.kind === 'ref').sort((a, b) => (a.name || '').localeCompare(b.name || ''));
let drawerState = { id: null, editing: false };
export function openReference(term = '', id = null) {
  document.querySelector('.drawer')?.remove();
  drawerState.id = id || drawerState.id || 'syntax';
  const filter = h('input', { type: 'text', value: term, placeholder: 'Find (e.g. limit, matrix, a sheet line)', 'aria-label': 'Find in sheet' });
  const body = h('div', { class: 'drawer-body' });
  const close = () => { d.remove(); removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape' && !e.target.closest('textarea')) { e.preventDefault(); close(); } };
  addEventListener('keydown', onKey, true);
  const paint = () => {
    clear(body);
    const list = refs();
    const syn = drawerState.id === 'syntax';
    const cur = syn ? null : list.find((p) => p.id === drawerState.id) || list[0];
    body.append(h('div', { class: 'row tight' }, h('button', { class: 'chip ' + (syn ? 'on' : ''), onclick: () => { drawerState = { id: 'syntax', editing: false }; paint(); } }, 'Maths syntax'),
      list.map((p) => h('button', { class: 'chip ' + (p === cur ? 'on' : ''), onclick: () => { drawerState = { id: p.id, editing: false }; paint(); } }, p.name)),
      h('button', { class: 'chip', onclick: () => { const p = { id: 'ref-' + hex(3), kind: 'ref', name: 'New sheet', text: '', updatedAt: new Date().toISOString() }; store.putPlaybook(p); drawerState = { id: p.id, editing: true }; paint(); } }, '+ Sheet')));
    if (syn) {
      const pg = playground(filter.value && !/^[a-z ]+$/i.test(filter.value) ? filter.value : undefined);
      body.append(pg, syntaxGuide({ filter: /^[a-z ]+$/i.test(filter.value) ? filter.value : '', compact: true, onPick: (txt) => {
        const ta = targetField();
        if (ta) { insertTemplate(ta, txt); toast('Inserted into the field.'); } else pg.set(txt);
      } }));
      return;
    }
    if (!cur) {
      body.append(h('p', { class: 'small' }, 'Reference sheets hold what your exam gives you — normal lab values, a formula sheet, standard identities — so you don’t mark a re-solve wrong for something you’re not expected to memorise.'),
        h('p', { class: 'small mute' }, 'Paste the official sheet your exam uses, or add a photo of it. (Nothing is pre-filled: normal ranges differ between exams and labs, and a wrong one would cause fake errors.)'));
      return;
    }
    if (drawerState.editing) {
      const f = { name: cur.name, text: cur.text || '' };
      const img = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Sheet image' });
      body.append(h('label', { class: 'f' }, h('span', null, 'Name'), h('input', { type: 'text', value: f.name, oninput: (e) => (f.name = e.target.value) })),
        h('span', { class: 'lbl' }, 'Contents (one item per line works best for searching; LaTeX allowed)'), latexArea({ value: f.text, rows: 14, label: 'Sheet contents', onInput: (v) => (f.text = v) }),
        h('label', { class: 'f' }, h('span', null, 'Photo of the sheet (optional)'), img),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: async () => {
            Object.assign(cur, { name: f.name.trim() || 'Sheet', text: f.text, updatedAt: new Date().toISOString() });
            if (img.files?.[0]) { try { cur.image = await saveImage(img.files[0]); } catch (e) { toast('Image not saved: ' + e.message); } }
            store.putPlaybook(cur); drawerState.editing = false; paint();
          } }, 'Save'),
          h('button', { class: 'btn', onclick: () => { drawerState.editing = false; paint(); } }, 'Cancel'),
          h('button', { class: 'btn danger', onclick: async () => { if (await confirmModal('Delete this sheet?', cur.name, 'Delete')) { store.delPlaybook(cur.id); drawerState = { id: null, editing: false }; paint(); } } }, 'Delete')));
      return;
    }
    const t = filter.value.trim().toLowerCase();
    const lines = String(cur.text || '').split('\n');
    const shown = t ? lines.filter((l) => l.toLowerCase().includes(t)) : lines;
    put(body, h('div', { class: 'row between' }, h('h3', null, cur.name), h('button', { class: 'link small', onclick: () => { drawerState.editing = true; paint(); } }, 'Edit')),
      cur.text ? (shown.length ? h('div', { class: 'ref-lines' }, shown.map((l) => mathEl(l, 'div', 'small'))) : h('p', { class: 'small mute' }, 'No lines match.')) : h('p', { class: 'small mute' }, 'Empty — tap Edit to paste your sheet.'),
      cur.image ? h('img', { class: 'qimg', src: imgSrc(cur.image), alt: cur.name }) : null);
  };
  filter.addEventListener('input', paint);
  const d = h('aside', { class: 'drawer', role: 'dialog', 'aria-label': 'Reference sheets' },
    h('div', { class: 'row between' }, h('h2', null, 'Reference'), h('button', { class: 'btn small', onclick: close, 'aria-label': 'Close' }, 'Close')), filter, body);
  document.body.append(d);
  paint();
  if (drawerState.id !== 'syntax') filter.focus();
}
export function toggleReference() { const d = document.querySelector('.drawer'); if (d) d.querySelector('button[aria-label=Close]').click(); else openReference(); }

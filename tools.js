// Settings, exam dates, suspended cards, Claude usage, Anki export, Step 1 bridge, backup.
import {
  h, clear, app, S, C, store, toast, route, fsrsInfo, initFsrs, usage, dayKey, hex, DOMAINS, DEFAULT_SETTINGS, allTags,
  imgBlob, blobToDataUrl, blobToImage, computeStats, confirmModal, plainOn,
} from './core.js';
import { pill } from './ui.js';
import { buildPacket, importPacket, parsePacket } from './bridge.js';
import { compileField, convertDollars, ankiSafe } from './mathc.js';
import { checkTex } from './ui.js';
import { importMathIndex } from './ideas.js';
import { NOTE_FIELDS, NOTE_FRONT, NOTE_BACK, NOTE_CSS, studioLink, flagLink } from './cards.js';
import { openReference } from './palette.js';
import { PRESETS, ROUTES, SANDBOX, AI_NAME, loadAI, saveAI, callProvider, routeFor, hasProxy } from './ai.js';

export async function offerFile(filename, data, area) {
  if (location.hostname === 'appassets.androidplatform.net') {
    if (!window.prompt('export:' + filename, data)) toast('Could not open the file picker.');
    return;
  }
  if (C.downloads) {
    try { await C.downloads.save({ filename, data }); return toast('Saved ' + filename); }
    catch (e) { console.warn(e); }
  }
  if (!SANDBOX) { // local copy: an ordinary browser download
    const url = URL.createObjectURL(new Blob([data], { type: filename.endsWith('.json') ? 'application/json' : 'text/plain' }));
    const a = h('a', { href: url, download: filename }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return toast('Downloaded ' + filename);
  }
  const ta = h('textarea', { class: 'mono', rows: 8, readonly: true, value: data.length > 400000 ? data.slice(0, 400000) + '\n… (truncated: turn off images)' : data });
  clear(area).append(h('p', { class: 'small' }, 'Downloads aren’t available here — copy this into a file named ', h('code', null, filename), ':'), ta,
    h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(data); toast('Copied.'); } catch { ta.select(); toast('Select all and copy.'); } } }, 'Copy'));
}
async function copyText(text, area, filename) {
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard.'); }
  catch { await offerFile(filename, text, area); }
}

const htmlEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** One Anki field: plain maths compiled (ideas) or $…$ → \( … \); HTML-escaped (so a<b and matrix & survive); }} split so it can't end a cloze. */
const ankiField = (s, compile = false) => ankiSafe(htmlEsc(compile ? compileField(s || '') : convertDollars(s || ''))).replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
const tagSafe = (t) => String(t).trim().replace(/\s+/g, '_').replace(/[^\w:.-]/g, '');
const deckSafe = (t) => String(t).replace(/::/g, ' ').replace(/[\t\r\n"]/g, ' ').trim();
async function bakeOcclusion(q, target, revealed) {
  const img = await blobToImage(await imgBlob(q.image));
  const c = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  (q.occlusions || []).forEach((m, i) => {
    if (i === target && revealed) { ctx.strokeStyle = '#e11d48'; ctx.lineWidth = 4; ctx.strokeRect(m.x * c.width, m.y * c.height, m.w * c.width, m.h * c.height); return; }
    ctx.fillStyle = i === target ? '#fb7185' : '#fbbf24'; ctx.fillRect(m.x * c.width, m.y * c.height, m.w * c.width, m.h * c.height);
  });
  return c.toDataURL('image/jpeg', 0.8);
}
/**
 * Anki text import. Default note type: ExamDeepReview (Prompt, Answer, Context, SourceRef, Subject, Links — set up once
 * from the panel below); or Basic. Deck per course/exam, permanent GUID per card (re-import updates, never duplicates).
 * Only the quick recall cards go to Anki by default; full re-solves and the ladder stay here. Returns { text, problems }.
 */
async function buildAnkiText({ withImages, noteType, includeRetests }, progress) {
  const edr = noteType === 'edr';
  const lines = ['#separator:tab', '#html:true', `#notetype:${edr ? 'ExamDeepReview' : 'Basic'}`,
    ...(edr ? ['#deck column:7', '#tags column:8', '#guid column:9'] : ['#tags column:3', '#deck column:4', '#guid column:5'])];
  const problems = [];
  const check = (q, where, text, compile) => { for (const p of checkTex(text, compile)) problems.push({ q, where, ...p }); };
  const imgTag = async (ref) => (withImages && ref ? `<img src="${await blobToDataUrl(await imgBlob(ref))}"><br>` : '');
  const kinds = new Set(['atom', 'cloze', 'recall', 'occ', ...(includeRetests ? ['retest'] : [])]);
  const cards = [...S.cards.values()].filter((c) => S.questions.has(c.qid) && !c.suspended && !c.retired && kinds.has(c.kind));
  let n = 0;
  for (const c of cards) {
    progress(`Preparing card ${++n} of ${cards.length}…`);
    const q = S.questions.get(c.qid);
    const idea = q.kind === 'idea';
    let prompt, answer, context = '';
    const subject = idea ? 'Maths idea' : (DOMAINS[q.domain] || 'General');
    const sourceRef = htmlEsc([q.source?.name, q.source?.form, q.number, q.source?.page && 'p.' + q.source.page].filter(Boolean).join(' · '));
    const links = `<a href="${studioLink(q)}">Open in Studio / solve a twin ↗</a> · <a href="${flagLink(c)}">Flag this card</a>`;
    const pm = plainOn(q);
    const original = async () => `${q.context?.text ? `<i>${ankiField(q.context.text, pm)}</i><br>` : ''}${await imgTag(q.image)}${q.stem ? ankiField(q.stem, pm) : ''}${q.choices?.length ? '<br>' + q.choices.map((x) => `${ankiField(x.label)}. ${ankiField(x.text, pm)}`).join('<br>') : ''}`;
    if (c.kind === 'atom') {
      check(q, 'card prompt', c.prompt, plainOn(q)); check(q, 'card answer', c.answer, plainOn(q));
      prompt = ankiField(c.prompt, plainOn(q)); answer = ankiField(c.answer, plainOn(q)); context = idea ? '' : await original();
    } else if (idea) {
      const cloze = /\[\[[\s\S]+?\]\]/.test(q.move || '');
      check(q, 'trigger', q.trigger, true); check(q, 'move', q.move, true); check(q, 'why', q.why, true);
      prompt = (q.trigger ? `<b>When I see this…</b><br>${ankiField(q.trigger, true)}` : `<b>Name the move</b>${q.number ? ' for ' + htmlEsc(q.number) : ''}`)
        + (cloze ? `<br><br><b>The move is…</b><br>${ankiField(q.move.replace(/\[\[[\s\S]+?\]\]/g, ' [ … ] '), true)}` : '');
      answer = `${ankiField(q.move.replace(/\[\[([\s\S]+?)\]\]/g, '$1'), true)}${q.why ? `<br><br><i>Why I missed it:</i> ${ankiField(q.why, true)}` : ''}`;
      context = q.image ? await imgTag(q.image) : '';
    } else if (c.kind === 'cloze') {
      for (const [w, t] of [['trigger', q.trigger], ['objective', q.objective]]) check(q, w, t, false);
      prompt = `<b>What is your trigger rule here?</b><br>${ankiField((q.stem || '').slice(0, 300), plainOn(q))}`;
      answer = [q.trigger && ankiField(q.trigger, plainOn(q)), q.objective && `<i>${ankiField(q.objective, plainOn(q))}</i>`].filter(Boolean).join('<br>') || '(none written)';
      context = await original();
    } else if (c.kind === 'occ') {
      if (!withImages || !q.image) continue;
      prompt = `<img src="${await bakeOcclusion(q, c.occ, false)}">`; answer = `<img src="${await bakeOcclusion(q, c.occ, true)}"><br>${ankiField(q.occlusions?.[c.occ]?.label || '')}`;
    } else {
      for (const [w, t] of [['question', q.stem], ['explanation', q.scheme]]) check(q, w, t, false);
      prompt = await original();
      const right = q.choices?.filter((x) => x.correct).map((x) => x.label).join(', ');
      answer = [right && `<b>Answer:</b> ${ankiField(right, plainOn(q))}`, q.trigger && `<b>Trigger:</b> ${ankiField(q.trigger, plainOn(q))}`, q.scheme && `<hr>${ankiField(q.scheme, plainOn(q))}`].filter(Boolean).join('<br>');
    }
    const deck = 'Exam Deep Review::' + deckSafe(q.source?.name || (idea ? 'Maths ideas' : DOMAINS[q.domain] || 'General'));
    const tags = (idea ? [`mathindex::${q.category || 'uncategorised'}`, q.source?.name ? `book::${tagSafe(q.source.name)}` : null] : ['exam-deep-review', q.triage, q.domain, c.kind === 'atom' ? `card::${c.template}` : null])
      .concat((q.tags || []).map(tagSafe)).filter(Boolean).join(' ');
    const guid = `edr-${c.id}`;
    if (edr) lines.push([prompt, answer, context, sourceRef, htmlEsc(subject), links, deck, tags, guid].join('\t'));
    else lines.push([`<small>${htmlEsc(subject)}</small><br>${prompt}`, `${answer}${context ? `<details><summary>Show the original question</summary>${context}</details>` : ''}<br><small>${sourceRef} · ${links}</small>`, tags, deck, guid].join('\t'));
  }
  return { text: lines.join('\n') + '\n', problems, count: lines.length - 6 };
}

export function viewTools() {
  app.append(h('h1', null, 'Settings & data'), h('p', { class: 'lede' }, `Scheduling, exam dates, reference sheets, ${AI_NAME} usage, Anki export, the Step 1 bridge and backups.`));
  app.append(aiPane());
  app.append(h('div', { class: 'grid g2' }, schedulingPane(), deadlinesPane()));
  app.append(h('div', { class: 'grid g2' }, pausedPane(), usagePane()));
  app.append(h('div', { class: 'grid g2' }, bridgePane(), ankiPane()));
  app.append(h('div', { class: 'grid g2' }, mathIndexPane(), backupPane()));
  app.append(h('div', { class: 'grid g2' }, vaultPane()));
}

function mathIndexPane() {
  const note = h('p', { class: 'small' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': 'Math-Index vault file' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0]; if (!f) return;
    try {
      const r = await importMathIndex(await f.text(), (m) => (note.textContent = m));
      note.textContent = `Math-Index import: ${r.created} new, ${r.updated} updated, ${r.unchanged} unchanged, ${r.deleted} deleted.${r.skipped.length ? ` Skipped ${r.skipped.length} (${r.skipped.slice(0, 3).join('; ')}).` : ''}`;
      if (!r.created && !r.updated && !r.unchanged && !r.deleted) note.textContent += ` Nothing matched — the file’s fields were: ${r.keys.join(', ') || 'none'}. Send me a sample and I’ll map them.`;
    } catch (e) { note.textContent = 'Could not import: ' + e.message; }
  });
  const pm = h('select', { 'aria-label': 'Where plain maths is read', onchange: (e) => { S.settings.plainMaths = e.target.value; store.saveSettings(); toast('Saved.'); } },
    [['maths', 'Maths ideas and Mathematics questions (recommended)'], ['all', 'Every question']].map(([v, l]) => h('option', { value: v, selected: (S.settings.plainMaths || 'maths') === v }, l)));
  return h('section', { class: 'pane stack' }, h('h2', null, 'Maths and Math-Index'),
    h('label', { class: 'f' }, h('span', null, 'Read plain maths like sin(x)/x or lim x->0 as maths in'), pm),
    h('p', { class: 'tiny mute' }, 'Medical-style text (“BP 120/80”) would turn into fractions, so “Every question” is only for maths-heavy collections. Alt+M always works in any field.'),
    h('h3', null, 'Import from Math-Index'),
    h('p', { class: 'small mute' }, 'Load a Math-Index vault or backup (.json). Each idea comes in with its trigger, move, why, category, book, page and topics, plus its re-solve step if the file has one. Importing again only updates ideas edited since; ideas deleted in either app stay deleted.'),
    file, note);
}

function schedulingPane() {
  const st = S.settings;
  const ret = h('select', null, [0.8, 0.85, 0.9, 0.93, 0.95, 0.97].map((r) => h('option', { value: r, selected: st.retention === r }, `${Math.round(r * 100)}%`)));
  const cap = h('input', { type: 'number', min: 0, max: 1000, value: st.dailyCap || 0 });
  const twin = h('select', null, [1, 2, 3].map((n) => h('option', { value: n, selected: (st.twinAttempts || 2) === n }, String(n))));
  const conf = h('input', { type: 'number', min: 0, max: 200, value: st.confirmAbove ?? 8 });
  const retire = h('select', null, [[0, 'Never — keep repeating every 30 days'], [1, 'After 1 clean solve at 30 days'], [2, 'After 2 clean solves at 30 days'], [3, 'After 3 clean solves at 30 days']].map(([v, l]) => h('option', { value: v, selected: (st.ladderRetireAfter || 0) === v }, l)));
  const pace = Object.keys(DOMAINS).map((k) => [k, h('input', { type: 'number', min: 10, max: 3600, value: st.pace?.[k] ?? DEFAULT_SETTINGS.pace[k] })]);
  return h('section', { class: 'pane stack' }, h('h2', null, 'Scheduling'),
    h('div', { class: 'grid g2' },
      h('label', { class: 'f' }, h('span', null, 'Desired retention'), ret),
      h('label', { class: 'f' }, h('span', null, 'Daily cap (0 = no cap)'), cap),
      h('label', { class: 'f' }, h('span', null, 'Twin attempts before giving up'), twin),
      h('label', { class: 'f' }, h('span', null, `Ask before batches of more than … ${AI_NAME} calls`), conf),
      h('label', { class: 'f span2' }, h('span', null, 'Retire maths ideas from the cold re-solve ladder'), retire)),
    h('p', { class: 'tiny mute' }, fsrsInfo),
    h('h3', null, 'Pace targets (seconds per question)'),
    h('div', { class: 'grid g2' }, pace.map(([k, inp]) => h('label', { class: 'f' }, h('span', null, DOMAINS[k]), inp))),
    h('button', { class: 'btn primary', onclick: async () => {
      Object.assign(st, { retention: +ret.value, dailyCap: Math.max(0, +cap.value || 0), twinAttempts: +twin.value, confirmAbove: Math.max(0, +conf.value || 0), ladderRetireAfter: +retire.value,
        pace: Object.fromEntries(pace.map(([k, inp]) => [k, Math.max(10, +inp.value || DEFAULT_SETTINGS.pace[k])])) });
      await store.saveSettings(); await initFsrs(); toast('Settings saved.'); route();
    } }, 'Save settings'));
}

function deadlinesPane() {
  const st = S.settings; st.deadlines ||= [];
  const list = h('ul', { class: 'rules' });
  const paint = () => {
    clear(list);
    if (!st.deadlines.length) list.append(h('li', { class: 'small mute' }, 'No exam dates yet.'));
    for (const d of st.deadlines) list.append(h('li', { class: 'row between' }, h('span', null, h('b', null, d.name), ` · ${d.date}`, d.tags?.length ? h('span', { class: 'tiny mute' }, ' · ' + d.tags.join(', ')) : h('span', { class: 'tiny mute' }, ' · all topics'), d.archived ? pill('done', '') : null),
      h('button', { class: 'link small', onclick: () => { st.deadlines = st.deadlines.filter((x) => x !== d); store.saveSettings(); paint(); } }, 'Remove')));
  };
  paint();
  const name = h('input', { type: 'text', placeholder: 'e.g. Step 1, Algorithms midterm' });
  const date = h('input', { type: 'date' });
  const tags = h('input', { type: 'text', list: 'alltags', placeholder: 'topics (comma-separated; empty = all)' });
  const arch = (st.archivedTags || []);
  return h('section', { class: 'pane stack' }, h('h2', null, 'Exam dates'),
    h('p', { class: 'small mute' }, 'Within three weeks of a date, the dashboard offers a pre-exam crunch: cards you’d likely forget by exam day, weakest first. Afterwards it offers to archive the topics.'),
    list,
    h('div', { class: 'grid g2' }, h('label', { class: 'f' }, h('span', null, 'Exam'), name), h('label', { class: 'f' }, h('span', null, 'Date'), date)),
    h('label', { class: 'f' }, h('span', null, 'Topics'), tags, h('datalist', { id: 'alltags' }, allTags().map(([t]) => h('option', { value: t })))),
    h('button', { class: 'btn', onclick: () => {
      if (!name.value.trim() || !date.value) return toast('Add a name and a date.');
      st.deadlines.push({ id: 'd' + hex(3), name: name.value.trim(), date: date.value, tags: tags.value.split(',').map((t) => t.trim()).filter(Boolean) });
      store.saveSettings(); name.value = tags.value = ''; paint(); toast('Exam date added.');
    } }, 'Add exam date'),
    arch.length ? h('div', null, h('span', { class: 'lbl' }, 'Archived topics (not in reviews)'), h('div', { class: 'row tight' }, arch.map((t) => h('button', { class: 'chip', title: 'Unarchive', onclick: () => { st.archivedTags = arch.filter((x) => x !== t); store.saveSettings(); route(); } }, t + ' ✕')))) : null);
}

function pausedPane() {
  const paused = [...S.cards.values()].filter((c) => (c.suspended || c.leech) && S.questions.has(c.qid));
  return h('section', { class: 'pane stack' }, h('h2', null, 'Paused cards'),
    paused.length ? h('ul', { class: 'rules' }, paused.map((c) => { const q = S.questions.get(c.qid); return h('li', { class: 'row between' },
      h('span', null, h('a', { href: '#q-' + q.id }, q.number || 'question'), ' ', pill(c.leech ? 'leech' : 'suspended', c.leech ? 'rose' : ''), h('span', { class: 'tiny mute' }, ' ' + c.kind)),
      h('button', { class: 'link small', onclick: () => { c.suspended = false; c.leech = false; c.againCount = 0; store.putCard(c); route(); } }, 'Resume')); }))
      : h('p', { class: 'small mute' }, 'Nothing paused. Leeches (4+ “Again”) and cards you suspend with S appear here.'),
    h('button', { class: 'btn', onclick: () => openReference() }, 'Open reference sheets (?)'));
}

function usagePane() {
  const u = usage(); const today = u[dayKey()] || {};
  const week = {};
  for (const [d, m] of Object.entries(u)) if (Date.now() - new Date(d + 'T00:00') < 7 * 86400000) for (const [k, n] of Object.entries(m)) week[k] = (week[k] || 0) + n;
  const LABEL = { ocr: 'Reading questions', 'pdf-layout': 'Finding questions in PDFs', tutor: 'Tutor', twin: 'Twin problems', 'twin-check': 'Twin checking', 'repeat-check': 'Repeat-offender checks', checklist: 'Checklist', playbook: 'Cheat sheets', tags: 'Tag suggestions', shortcut: 'Fastest-method hints' };
  const keys = [...new Set([...Object.keys(week)])].sort((a, b) => (week[b] || 0) - (week[a] || 0));
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  return h('section', { class: 'pane stack' }, h('h2', null, SANDBOX ? 'Claude usage' : 'AI usage'),
    h('p', { class: 'small mute' }, SANDBOX ? 'Calls this page made on this device. They count toward your Claude plan’s usage; the page can’t see tokens or cost.' : 'AI calls this copy made on this computer. Your provider’s dashboard shows tokens and cost.'),
    h('p', null, h('b', null, sum(today)), ' today · ', h('b', null, sum(week)), ' in the last 7 days'),
    keys.length ? h('table', { class: 'stack-t' }, h('thead', null, h('tr', null, h('th', null, 'Feature'), h('th', null, 'Today'), h('th', null, '7 days'))),
      h('tbody', null, keys.map((k) => h('tr', null, h('td', { 'data-l': 'Feature' }, LABEL[k] || k), h('td', { class: 'num', 'data-l': 'Today' }, today[k] || 0), h('td', { class: 'num', 'data-l': '7 days' }, week[k]))))) : null);
}

function bridgePane() {
  const area = h('div');
  const ta = h('textarea', { class: 'mono', rows: 4, placeholder: '{"type":"edr-sync-v1", … }', 'aria-label': 'Sync packet' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': 'Packet file', onchange: async (e) => { const f = e.target.files?.[0]; if (f) ta.value = await f.text(); } });
  const note = h('p', { class: 'small' });
  const since = h('select', null, [[0, 'Everything'], [1, 'Changed today'], [7, 'Changed in the last 7 days']].map(([v, l]) => h('option', { value: v }, l)));
  const withImg = h('input', { type: 'checkbox', id: 'pkimg' });
  return h('section', { class: 'pane stack' }, h('h2', null, 'Step 1 app bridge'),
    h('p', { class: 'small mute' }, 'Questions travel as an edr-sync-v1 packet. Paste one anywhere in this app (or here) to import; matching questions update instead of duplicating, and your Step 1 app’s own fields are kept untouched.'),
    ta, h('div', { class: 'row' }, file, h('button', { class: 'btn primary', onclick: async () => {
      try {
        const p = parsePacket(ta.value);
        const r = await importPacket(p, (m) => (note.textContent = m));
        note.textContent = `Imported: ${r.created} new, ${r.updated} updated, ${r.unchanged} unchanged, ${r.reviews} reviews.${r.errors.length ? ' Skipped: ' + r.errors.slice(0, 5).join('; ') : ''}`;
        ta.value = '';
      } catch (e) { note.textContent = 'Could not import: ' + e.message; }
    } }, 'Import')), note,
    h('h3', null, 'Send back to your Step 1 app'),
    h('div', { class: 'row' }, since, h('label', { class: 'row small', for: 'pkimg' }, withImg, 'Include images')),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async () => { const p = await buildPacket({ sinceDays: +since.value, withImages: withImg.checked }); await copyText(JSON.stringify(p), area, 'edr-sync-packet.json'); } }, 'Copy packet'),
      h('button', { class: 'btn', onclick: async () => { const p = await buildPacket({ sinceDays: +since.value, withImages: withImg.checked }); await offerFile(`edr-sync-${dayKey()}.json`, JSON.stringify(p, null, 1), area); } }, 'Download packet')),
    area);
}

function ankiPane() {
  const st = S.settings;
  const area = h('div');
  const withImg = h('input', { type: 'checkbox', id: 'wi', checked: true });
  const retests = h('input', { type: 'checkbox', id: 'rt' });
  const nt = h('select', { 'aria-label': 'Note type' }, h('option', { value: 'edr', selected: st.ankiNoteType !== 'basic' }, 'ExamDeepReview (clean, set up once)'), h('option', { value: 'basic', selected: st.ankiNoteType === 'basic' }, 'Basic (no setup)'));
  const owner = h('select', { 'aria-label': 'Where quick cards are reviewed', onchange: async (e) => { st.atomicOwner = e.target.value; await store.saveSettings(); toast(st.atomicOwner === 'anki' ? 'Quick cards now live in Anki; they’re hidden from this app’s queue.' : 'Quick cards are back in this app’s queue.'); } },
    h('option', { value: 'app', selected: st.atomicOwner !== 'anki' }, 'In this app'), h('option', { value: 'anki', selected: st.atomicOwner === 'anki' }, 'In Anki — hide them here'));
  const note = h('span', { class: 'small mute' });
  const copy = (label, text) => h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(text); toast(label + ' copied.'); } catch { toast('Copy blocked — select the text below.'); } } }, 'Copy ' + label);
  return h('section', { class: 'pane stack' }, h('h2', null, 'Anki'),
    h('p', { class: 'small' }, 'Anki gets the 5-second unlock step — quick cards, trigger rules, maths ideas, occlusions. Full re-solves, twins and the cold re-solve ladder stay here. Every card has a permanent ID, so importing again updates cards instead of duplicating them, and each card links back here with “Open in Studio” and “Flag this card”.'),
    h('label', { class: 'f' }, h('span', null, 'Review quick cards'), owner),
    st.atomicOwner === 'anki' ? h('p', { class: 'tiny mute' }, 'A web page can’t read Anki’s reviews, so the dashboard’s review counts cover reviews done here only.') : null,
    h('details', { class: 'details' }, h('summary', null, 'One-time setup: the ExamDeepReview note type (about 2 minutes)'),
      h('ol', { class: 'small' },
        h('li', null, 'In Anki: Tools → Manage Note Types → Add → “Add: Basic” → name it ', h('code', null, 'ExamDeepReview'), '.'),
        h('li', null, 'Fields… → rename Front to ', h('code', null, 'Prompt'), ', Back to ', h('code', null, 'Answer'), ', then add ', NOTE_FIELDS.slice(2).map((f, i) => [i ? ', ' : '', h('code', null, f)]), ' (in that order).'),
        h('li', null, 'Cards… → paste the front template, back template and styling below (one box each).'),
        h('li', null, 'Import the exported file with File → Import; Anki picks the note type, deck and tags from the file.')),
      h('div', { class: 'row tight' }, copy('front template', NOTE_FRONT), copy('back template', NOTE_BACK), copy('styling', NOTE_CSS)),
      h('details', null, h('summary', { class: 'small' }, 'Show the templates'), h('pre', null, NOTE_FRONT), h('pre', null, NOTE_BACK), h('pre', null, NOTE_CSS))),
    h('div', { class: 'grid g2' }, h('label', { class: 'f' }, h('span', null, 'Note type'), nt),
      h('div', { class: 'stack' }, h('label', { class: 'row small', for: 'wi' }, withImg, 'Include images (larger file)'), h('label', { class: 'row small', for: 'rt' }, retests, 'Also export full re-solve questions'))),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: async () => {
      try {
        st.ankiNoteType = nt.value; store.saveSettings();
        const { text, problems, count } = await buildAnkiText({ withImages: withImg.checked, noteType: nt.value, includeRetests: retests.checked }, (m) => (note.textContent = m));
        note.textContent = `${count} cards.`;
        await offerFile('exam-deep-review-anki.txt', text, area);
        if (problems.length) area.prepend(h('div', { class: 'banner rose' }, h('b', null, `${problems.length} piece${problems.length === 1 ? '' : 's'} of maths won’t render in Anki: `),
          h('ul', { class: 'small' }, problems.slice(0, 8).map((p) => h('li', null, h('a', { href: '#q-' + p.q.id }, p.q.kind === 'idea' ? 'idea' : p.q.number || 'question'), ` (${p.where}): `, h('code', null, p.tex), ' — ', p.error))),
          problems.length > 8 ? h('p', { class: 'tiny' }, `…and ${problems.length - 8} more.`) : null));
      } catch (e) { note.textContent = 'Export failed: ' + e.message; }
    } }, 'Export cards'), note), area);
}

/** Copy of a question with every uploaded image file turned into an inline (data URL) image. */
async function inlineImages(q) {
  const walk = async (v) => {
    if (Array.isArray(v)) return Promise.all(v.map(walk));
    if (v && typeof v === 'object') {
      if (typeof v.asset === 'string') { try { return { data: await blobToDataUrl(await imgBlob(v)) }; } catch { return v; } }
      const o = {}; for (const [k, x] of Object.entries(v)) o[k] = await walk(x); return o;
    }
    return v;
  };
  return walk(q);
}
function backupPane() {
  const area = h('div');
  const inlineBox = h('input', { type: 'checkbox', checked: true });
  const restore = h('input', { type: 'file', accept: 'application/json', 'aria-label': 'Backup file' });
  const rnote = h('p', { class: 'small' });
  restore.addEventListener('change', async () => {
    const f = restore.files?.[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.questions)) throw new Error('not a backup file');
      if (!(await confirmModal(`Restore ${data.questions.length} questions?`, `Merges ${data.questions.length} questions and ${(data.cards || []).length} cards into this copy. Where both copies have the same item, the newer edit wins. Nothing is deleted.`, 'Restore'))) return;
      const newer = (mine, theirs) => !mine || String(theirs.updatedAt || '') >= String(mine.updatedAt || '');
      let n = 0;
      for (const q of data.questions) if (newer(S.questions.get(q.id), q)) { await store.putQ(q); n++; }
      for (const c of data.cards || []) if (newer(S.cards.get(c.id), c)) await store.putCard(c);
      for (const e of data.exams || []) if (newer(S.exams.get(e.id), e)) await store.putExam(e);
      for (const p of data.playbooks || []) if (newer(S.playbooks.get(p.id), p)) await store.putPlaybook(p);
      rnote.textContent = `${n} questions added or updated; ${data.questions.length - n} kept (this copy’s version was newer).`;
      const rk = (r) => r.cardId + '|' + (Number.isNaN(Date.parse(r.reviewedAt)) ? r.reviewedAt : new Date(r.reviewedAt).toISOString());
      const known = new Set(S.revlog.map(rk));
      const add = (data.revlog || []).filter((r) => !known.has(rk(r)));
      if (add.length) await store.addRevs(add);
      if (Array.isArray(data.settings?.roadmap)) {
        const plan = S.settings.roadmap ||= [];
        for (const step of data.settings.roadmap) {
          if (typeof step?.name === 'string' && typeof step.id === 'string' && !plan.some(s => s.id === step.id)) plan.push(step);
        }
        await store.saveSettings();
      }
      toast('Backup restored.'); route();
    } catch (e) { rnote.textContent = 'Could not read that file: ' + e.message; }
  });
  return h('section', { class: 'pane stack' }, h('h2', null, 'Backup'),
    h('p', { class: 'small' }, 'A JSON copy of everything (images stored inside questions are included; uploaded image files are not).'),
    C.assets ? h('label', { class: 'row small' }, inlineBox, 'Put image files inside the backup (needed to move to the local copy; bigger file)') : null,
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        let qs = [...S.questions.values()];
        if (inlineBox.checked) { rnote.textContent = 'Packing images…'; qs = await Promise.all(qs.map(inlineImages)); rnote.textContent = ''; }
        await offerFile(`exam-deep-review-backup-${dayKey()}.json`, JSON.stringify({ version: 2, questions: qs, cards: [...S.cards.values()], exams: [...S.exams.values()], playbooks: [...S.playbooks.values()], revlog: S.revlog, settings: S.settings }, null, 1), area);
      } finally { btn.disabled = false; }
    } }, 'Download backup'),
      h('label', { class: 'f' }, h('span', null, 'Restore from a backup'), restore)), rnote, area);
}

function vaultPane() {
  const st = computeStats();
  return h('section', { class: 'pane stack' }, h('h2', null, 'Your vault'),
    h('p', null, S.mode === 'db' ? 'Saved privately to your Claude account — it follows you to your phone and computer. A copy is also kept in this browser so you can keep working offline.'
      : S.offlineCopy ? 'Offline: working from this browser’s copy. Changes sync to your account next time you open the page online.' : 'Saved in this browser only (your account storage wasn’t available).'),
    h('p', { class: 'small mute' }, `${st.count} questions · ${S.cards.size} cards · ${S.exams.size} exams · ${S.revlog.length} reviews · images ${C.assets ? 'stored as files' : 'stored inside questions (compressed)'}`),
    h('p', { class: 'small mute' }, C.sample ? (C.images ? 'Claude: on, with images.' : 'Claude: on (text only in this view).') : SANDBOX ? 'Claude: not available in this view.' : 'Local copy: AI comes from the providers you set above.'));
}

// ───────── AI providers ─────────
function aiPane() {
  const cfg = loadAI();
  const sec = h('section', { class: 'pane stack' }, h('h2', null, 'AI providers'));
  if (SANDBOX) {
    sec.append(
      h('p', null, 'This Claude-hosted page can only reach Claude, so every AI feature here uses Claude.'),
      h('p', { class: 'small mute' }, 'To use DeepSeek, Gemini, OpenRouter, OpenAI, Anthropic’s API, Groq, Mistral or a local Ollama instead, run the local copy of this app on your computer (the “edr-local” folder: double-click start, or run node serve.mjs). Move your data across with Backup → Download, then Restore in the local copy.'));
    return sec;
  }
  sec.append(h('p', { class: 'small mute' }, 'Pick who answers each kind of call. Keys stay in this browser on this computer: they are never put in backups, sync packets or exports.',
    hasProxy() ? ' Calls go through the local relay (serve.mjs), so no browser blocking.' : ' ⚠ The local relay isn’t running: only providers that allow browser calls (DeepSeek, Gemini, Anthropic, OpenRouter, Ollama) will work. Start the app with node serve.mjs.'));
  const save = () => saveAI(cfg);
  for (const [name, label] of Object.entries(ROUTES)) {
    const r = (cfg.routes[name] ||= { preset: 'claude' });
    const box = h('div', { class: 'card stack' });
    const draw = () => {
      const p = PRESETS[r.preset] || PRESETS.custom;
      const presetSel = h('select', { 'aria-label': label, onchange: (e) => { r.preset = e.target.value; r.model = PRESETS[r.preset]?.models?.[0] || r.model || ''; r.base = ''; save(); draw(); } },
        Object.entries(PRESETS).filter(([k, v]) => k !== 'claude' && (name !== 'vision' || v.vision !== false)).map(([k, v]) => h('option', { value: k, selected: r.preset === k }, v.label)));
      if (r.preset === 'claude') presetSel.prepend(h('option', { value: 'claude', selected: true }, '— choose a provider —'));
      const list = 'ml-' + name;
      const model = h('input', { style: 'width:100%', value: r.model || '', placeholder: p.models?.[0] || 'model name, e.g. gemini-2.5-flash', list, 'aria-label': 'Model', oninput: (e) => { r.model = e.target.value.trim(); save(); } });
      const dl = h('datalist', { id: list }, (p.models || []).map((m) => h('option', { value: m })));
      const key = h('input', { style: 'width:100%', type: 'password', value: r.key || '', placeholder: p.noKey ? 'not needed' : 'API key', autocomplete: 'off', 'aria-label': 'API key', oninput: (e) => { r.key = e.target.value.trim(); save(); } });
      const base = h('input', { style: 'width:100%', value: r.base || '', placeholder: p.base || 'https://…/v1', 'aria-label': 'Base URL', oninput: (e) => { r.base = e.target.value.trim(); save(); } });
      const out = h('p', { class: 'small' });
      const listBtn = h('button', { class: 'btn small ghost', onclick: () => fetchModels(r, out, dl) }, 'List models');
      const test = h('button', { class: 'btn small', onclick: async () => {
        const rr = routeFor(name === 'vision' ? { images: true } : name === 'deep' ? { modelTier: 'complex' } : {});
        if (!rr) { out.textContent = 'Fill in the provider, model' + (p.noKey ? '' : ' and key') + ' first.'; return; }
        out.textContent = 'Testing…'; const t0 = performance.now();
        try {
          const opts = {};
          if (name === 'vision') opts.images = [await testImage()];
          const { text } = await callProvider(rr, name === 'vision' ? 'What number is written in this image? Reply with the number only.' : 'Reply with exactly: OK', opts);
          out.textContent = `✓ ${rr.label} · ${rr.model} answered “${text.trim().slice(0, 60)}” in ${((performance.now() - t0) / 1000).toFixed(1)} s`;
        } catch (e) { out.textContent = '✗ ' + (e.message || e.code); }
      } }, 'Test');
      const copyBtn = name !== 'fast' ? h('button', { class: 'btn small ghost', onclick: () => { Object.assign(r, { ...cfg.routes.fast }); if (name === 'vision' && PRESETS[r.preset]?.vision === false) { toast('That provider can’t read images — pick another for images.'); r.preset = 'gemini'; r.model = ''; r.key = ''; } save(); draw(); } }, 'Same as everyday') : null;
      const off = h('button', { class: 'btn small ghost', onclick: () => { cfg.routes[name] = { preset: 'claude' }; save(); toast('Cleared.'); viewToolsRefresh(); } }, 'Clear');
      clear(box).append(h('h3', null, label),
        h('div', { class: 'grid g2' }, h('label', { class: 'f' }, h('span', null, 'Provider'), presetSel), h('label', { class: 'f' }, h('span', null, 'Model'), model, dl)),
        r.preset !== 'claude' ? h('div', { class: 'grid g2' }, h('label', { class: 'f' }, h('span', null, 'API key', p.keyUrl ? [' · ', h('a', { href: p.keyUrl, target: '_blank', rel: 'noopener' }, 'get one')] : null), key),
          h('label', { class: 'f' }, h('span', null, 'Base URL (optional)'), base)) : null,
        h('div', { class: 'row' }, test, listBtn, copyBtn, off), out);
    };
    draw();
    sec.append(box);
  }
  sec.append(h('p', { class: 'small mute' }, 'Tips: DeepSeek is cheap for everyday and deep calls but can’t read images, so pair it with Gemini for images. Gemini’s free tier covers all three. Through OpenRouter one key reaches most models (names like google/gemini-2.5-flash or deepseek/deepseek-chat). For Ollama, start it with OLLAMA_ORIGINS=* if you run without the relay.'));
  return sec;
}
const viewToolsRefresh = () => route();
async function testImage() {
  const c = h('canvas', { width: 240, height: 120 }); const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 240, 120); x.fillStyle = '#000'; x.font = 'bold 72px sans-serif'; x.fillText('427', 50, 90);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
async function fetchModels(r, out, dl) {
  const p = PRESETS[r.preset]; if (!p || r.preset === 'claude') return;
  const base = (r.base || p.base).replace(/\/+$/, '');
  out.textContent = 'Asking for the model list…';
  try {
    let url, headers = {};
    if (p.type === 'gemini') { url = `${base}/models?pageSize=200`; headers['x-goog-api-key'] = r.key; }
    else if (p.type === 'anthropic') { url = `${base}/models?limit=100`; Object.assign(headers, { 'x-api-key': r.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }); }
    else { url = `${base}/models`; if (r.key) headers.Authorization = `Bearer ${r.key}`; }
    const res = await fetch(hasProxy() ? '/__edr_proxy?u=' + encodeURIComponent(url) : url, { headers });
    if (!res.ok) throw new Error(res.status + ' ' + (await res.text()).slice(0, 200));
    const j = await res.json();
    let ids = (j.data || j.models || []).map((m) => (m.id || m.name || '').replace(/^models\//, ''));
    if (p.type === 'gemini') ids = ids.filter((id) => /gemini|gemma/.test(id));
    ids = [...new Set(ids)].filter(Boolean).sort();
    clear(dl).append(...ids.map((m) => h('option', { value: m })));
    out.textContent = `${ids.length} models — click the Model box to pick one.`;
  } catch (e) { out.textContent = 'Couldn’t list models: ' + e.message; }
}

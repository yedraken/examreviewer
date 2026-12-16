// Capture: screenshot (question, mark scheme, shared context) or whole-exam PDF with boxes and triage.
import {
  h, clear, app, S, store, go, route, toast, onCleanup, askJson, aiErr, needAI, confirmCalls, canvasBlob, hex, newQid, saveImage,
  TRIAGE, DOMAINS, ensureCard,
} from './core.js';
import { latexArea, chipRow } from './ui.js';
import { AI_NAME } from './ai.js';
import { imageHash, findDuplicates, checkRepeat } from './repeat.js';
import { ideaCapture } from './ideas.js';

const emptyDraft = () => ({ number: '', domain: 'general', triage: 'wrong', confidence: 3, tags: [], stem: '', choices: [], scheme: '', contextText: '', source: lastSource() });
function lastSource() { try { return JSON.parse(localStorage.getItem('edr-last-source') || 'null') || { name: '', form: '' }; } catch { return { name: '', form: '' }; } }
function rememberSource(s) { try { localStorage.setItem('edr-last-source', JSON.stringify({ name: s.name || '', form: s.form || '' })); } catch { /* ignore */ } }
let addTab = (() => { try { return sessionStorage.getItem('edr-add-tab') || 'shot'; } catch { return 'shot'; } })();
const setTab = (t) => { addTab = t; try { sessionStorage.setItem('edr-add-tab', t); } catch { /* ignore */ } };

export function viewAdd() {
  try { addTab = sessionStorage.getItem('edr-add-tab') || addTab; } catch { /* ignore */ }
  app.append(h('h1', null, addTab === 'idea' ? 'Quick idea' : 'Add questions'),
    h('p', { class: 'lede' }, addTab === 'idea'
      ? 'Catch the moment something clicks — when I see this, the move is — in under 30 seconds. It becomes a recall card and goes on the cold re-solve ladder.'
      : `Paste a screenshot (Ctrl/Cmd+V) or load a whole exam PDF. ${AI_NAME} reads the question; you check it and say how it went. Packets from your Step 1 app can be pasted on any page.`));
  app.append(h('div', { class: 'row' },
    h('button', { class: 'chip ' + (addTab === 'shot' ? 'on' : ''), onclick: () => { setTab('shot'); route(); } }, 'Screenshot'),
    h('button', { class: 'chip ' + (addTab === 'pdf' ? 'on' : ''), onclick: () => { setTab('pdf'); route(); } }, 'Whole exam PDF'),
    h('button', { class: 'chip ' + (addTab === 'idea' ? 'on' : ''), onclick: () => { setTab('idea'); route(); } }, 'Quick maths idea (30 s)')));
  const body = h('div', { class: 'stack', style: 'margin-top:14px' });
  app.append(body);
  ({ shot: addShot, pdf: addPdf, idea: ideaCapture }[addTab] || addShot)(body);
}

function draftForm(d) {
  const wrap = h('div', { class: 'stack' });
  const src = d.source;
  const names = [...new Set([...S.questions.values()].map((q) => q.source?.name).filter(Boolean))];
  wrap.append(h('div', { class: 'grid g4' },
    h('label', { class: 'f' }, h('span', null, 'Question number'), h('input', { type: 'text', value: d.number, oninput: (e) => (d.number = e.target.value) })),
    h('label', { class: 'f' }, h('span', null, 'Subject'), h('select', { onchange: (e) => { d.domain = e.target.value; e.target.closest('section,.pane,form,div')?.parentElement?.querySelectorAll('.la textarea').forEach((t) => t.dispatchEvent(new Event('input'))); } }, Object.entries(DOMAINS).map(([k, v]) => h('option', { value: k, selected: d.domain === k }, v)))),
    h('label', { class: 'f span2' }, h('span', null, 'Tags (comma-separated — they build your topic playbooks)'), h('input', { type: 'text', value: d.tags.join(', '), oninput: (e) => (d.tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean)) }))));
  wrap.append(h('div', { class: 'grid g4' },
    h('label', { class: 'f' }, h('span', null, 'Source'), h('input', { type: 'text', list: 'srcnames', value: src.name || '', placeholder: 'UWorld, NBME 30, 2024 paper', oninput: (e) => (src.name = e.target.value) }), h('datalist', { id: 'srcnames' }, names.map((n) => h('option', { value: n })))),
    h('label', { class: 'f' }, h('span', null, 'Form / year / block'), h('input', { type: 'text', value: src.form || '', oninput: (e) => (src.form = e.target.value) })),
    h('label', { class: 'f' }, h('span', null, 'Question ID'), h('input', { type: 'text', value: src.externalId || '', placeholder: 'e.g. 18492', oninput: (e) => (src.externalId = e.target.value) })),
    h('label', { class: 'f' }, h('span', null, 'Page'), h('input', { type: 'text', value: src.page || '', oninput: (e) => (src.page = e.target.value) }))));
  wrap.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('span', { class: 'lbl' }, 'How did it go?'), chipRow(Object.entries(TRIAGE), d, 'triage', 'rose')),
    h('label', { class: 'f', style: 'width:7em' }, h('span', null, 'Marks earned'), h('input', { type: 'number', min: 0, step: '0.5', value: d.marks?.earned ?? '', placeholder: 'optional', oninput: (e) => { d.marks = { ...(d.marks || {}), earned: e.target.value === '' ? null : +e.target.value }; } })),
    h('label', { class: 'f', style: 'width:7em' }, h('span', null, 'Out of'), h('input', { type: 'number', min: 0, step: '0.5', value: d.marks?.max ?? '', placeholder: 'optional', oninput: (e) => { d.marks = { ...(d.marks || {}), max: e.target.value === '' ? null : +e.target.value }; } }))));
  wrap.append(h('div', null, h('span', { class: 'lbl' }, 'How confident were you when you answered? (1 = guess, 5 = certain)'), chipRow([1, 2, 3, 4, 5].map((n) => [n, String(n)]), d, 'confidence', 'sky')));
  if (d.uncertain?.length) wrap.append(h('p', { class: 'verify warn' }, `${AI_NAME} wasn’t sure about: ` + d.uncertain.join(', ') + '. Check these against the image.'));
  wrap.append(h('div', null, h('span', { class: 'lbl' }, 'Question text (Markdown + LaTeX: \\( … \\) inline, \\[ … \\] display; type \\ for symbols)'),
    latexArea({ value: d.stem, rows: 6, preview: true, compile: () => d.domain === 'math', label: 'Question text', onInput: (v) => (d.stem = v) })));
  const ch = h('div');
  const drawCh = () => {
    clear(ch).append(h('div', { class: 'row between' }, h('span', { class: 'lbl' }, 'Answer choices (leave empty for open questions)'),
      h('button', { class: 'btn small', type: 'button', onclick: () => { d.choices.push({ label: String.fromCharCode(65 + d.choices.length), text: '', correct: false }); drawCh(); } }, '+ Choice')));
    if (d.choices.length) ch.append(h('p', { class: 'tiny mute' }, 'Mark the correct one, your final pick, and — only if you switched — your first pick.'));
    d.choices.forEach((c, i) => ch.append(h('div', { class: 'row choice-edit' },
      h('input', { type: 'text', value: c.label, style: 'width:3.2em', 'aria-label': 'Label', oninput: (e) => (c.label = e.target.value) }),
      h('input', { type: 'text', value: c.text, class: 'grow', 'aria-label': 'Choice text', oninput: (e) => (c.text = e.target.value) }),
      h('label', { class: 'small row' }, h('input', { type: 'checkbox', checked: c.correct, onchange: (e) => (c.correct = e.target.checked) }), 'correct'),
      h('label', { class: 'small row' }, h('input', { type: 'radio', name: 'final', checked: !!c.picked, onchange: () => d.choices.forEach((x, j) => (x.picked = j === i)) }), 'final pick'),
      h('label', { class: 'small row' }, h('input', { type: 'radio', name: 'first', checked: !!c.first, onchange: () => d.choices.forEach((x, j) => (x.first = j === i)) }), 'first pick'),
      h('button', { class: 'btn small danger', type: 'button', 'aria-label': 'Remove choice', onclick: () => { d.choices.splice(i, 1); drawCh(); } }, '✕'))));
  };
  drawCh(); wrap.append(ch);
  wrap.append(h('div', null, h('span', { class: 'lbl' }, 'Mark scheme / official explanation (optional)'), latexArea({ value: d.scheme, rows: 3, preview: true, compile: () => d.domain === 'math', label: 'Explanation', onInput: (v) => (d.scheme = v) })));
  wrap.append(h('div', null, h('span', { class: 'lbl' }, 'Shared context (optional — the setup a sub-part like 4c needs)'), latexArea({ value: d.contextText, rows: 2, label: 'Shared context', onInput: (v) => (d.contextText = v) })));
  return wrap;
}

async function ocr(images, roles) {
  const list = roles.map((r, i) => `image ${i + 1} is ${r === 'q' ? 'the question' : r === 'ms' ? 'the official mark scheme or explanation' : 'shared context (setup text that applies to this sub-question)'}`).join('; ');
  return askJson('ocr', `You are transcribing an exam question for a study app. ${list}.
Reply with ONLY a JSON object:
{"number": string|null, "domain": "uworld_mcq"|"math"|"cs"|"general", "stem": string, "choices": [{"label":"A","text":string}]|null, "scheme": string|null, "context": string|null, "tags": [string], "uncertain": [string]}
- "stem": the full question as Markdown; inline math as \\( ... \\), display math as \\[ ... \\]; code in fenced blocks. Copy exactly; do not solve it.
- "domain": uworld_mcq for clinical/science vignettes with options, math for mathematics, cs for programming/algorithms, otherwise general.
- "scheme": transcription of the mark scheme image if given, else null. "context": transcription of the context image if given, else null.
- "tags": 1-3 short topic tags (e.g. "renal tubular acidosis", "shortest paths").
- "uncertain": symbols or words you could not read confidently.`, { images, cache: false });
}
function applyOcr(d, r) {
  d.number = d.number || r.number || '';
  if (DOMAINS[r.domain]) d.domain = r.domain;
  d.stem = String(r.stem || '');
  d.choices = Array.isArray(r.choices) ? r.choices.map((c) => ({ label: String(c.label), text: String(c.text), correct: false })) : [];
  if (r.scheme) d.scheme = String(r.scheme);
  if (r.context) d.contextText = String(r.context);
  if (!d.tags.length && Array.isArray(r.tags)) d.tags = r.tags.map(String).slice(0, 3);
  d.uncertain = Array.isArray(r.uncertain) ? r.uncertain.map(String) : [];
}

export async function createQuestion(d, { imageBlob, contextBlob, examId, imgHash, checkRepeats = true } = {}) {
  const now = new Date().toISOString();
  const src = Object.fromEntries(Object.entries(d.source || {}).filter(([, v]) => v));
  const q = {
    id: newQid(), examId: examId || null, number: d.number, domain: d.domain, triage: d.triage, confidence: d.confidence, tags: d.tags,
    stem: d.stem, choices: d.choices.length ? d.choices : null, scheme: d.scheme || '', rootCauses: [], thread: [], scratch: {},
    hypothesis: '', objective: '', trigger: '', source: Object.keys(src).length ? src : null, createdAt: now, updatedAt: now,
    ...(d.marks?.max > 0 ? { marks: { max: d.marks.max, earned: d.marks.earned ?? null } } : {}),
  };
  if (d.contextText || contextBlob) q.context = { text: d.contextText || '', ...(contextBlob ? { image: await saveImage(contextBlob) } : {}) };
  if (imageBlob) { q.image = await saveImage(imageBlob); q.imgHash = imgHash || (await imageHash(imageBlob)); }
  await store.putQ(q);
  if (q.source?.name) rememberSource(q.source);
  if (q.triage !== 'practice' && q.triage !== 'mastered') ensureCard(q, 'retest');
  if (checkRepeats && q.triage !== 'mastered') checkRepeat(q, { useAI: !!navigator.onLine }).catch(() => {});
  return q;
}

const shot = { q: null, ms: null, ctx: null, target: 'q', draft: emptyDraft(), hash: null };
function addShot(body) {
  const panes = h('div', { class: 'grid g3' });
  const dupBox = h('div');
  const formBox = h('section', { class: 'pane' });
  const msg = h('span', { class: 'small mute' });
  const LABELS = { q: 'Question', ms: 'Mark scheme (optional)', ctx: 'Shared context (optional)' };
  const refreshDup = async () => {
    clear(dupBox);
    if (shot.q && !shot.hash) shot.hash = await imageHash(shot.q);
    const d = findDuplicates({ imgHash: shot.hash, stem: shot.draft.stem, source: shot.draft.source });
    if (d.length) dupBox.append(h('div', { class: 'banner amber' }, h('b', null, 'Possible duplicate: '), d.slice(0, 3).map(({ q, why }, i) => [i ? ', ' : '', h('a', { href: '#q-' + q.id }, q.number || 'a question'), ` (${why}, added ${new Date(q.createdAt).toLocaleDateString()})`]), '. You can still save it.'));
  };
  const drawPanes = () => {
    clear(panes);
    for (const which of ['q', 'ms', 'ctx']) {
      const blob = shot[which];
      const file = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Choose image for ' + LABELS[which], onchange: (e) => { const f = e.target.files?.[0]; if (f) { shot[which] = f; if (which === 'q') shot.hash = null; drawPanes(); refreshDup(); } } });
      panes.append(h('div', { class: `drop ${shot.target === which ? 'on ' + which : ''}`, onclick: () => { if (shot.target !== which) { shot.target = which; drawPanes(); } } },
        h('div', { class: 'row between' }, h('b', { class: 'small' }, LABELS[which]), blob ? h('button', { class: 'link small', onclick: (e) => { e.stopPropagation(); shot[which] = null; if (which === 'q') shot.hash = null; drawPanes(); refreshDup(); } }, 'Remove') : null),
        blob ? h('img', { class: 'qimg', src: URL.createObjectURL(blob), alt: '' }) : h('p', { class: 'empty small' }, shot.target === which ? 'Paste now (Ctrl/Cmd+V)' : 'Tap, then paste'),
        file));
    }
  };
  const onPaste = (e) => {
    const f = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))?.getAsFile();
    if (!f) return;
    e.preventDefault();
    shot[shot.target] = f;
    if (shot.target === 'q') shot.hash = null;
    if (shot.target !== 'q') shot.target = 'q';
    drawPanes(); refreshDup();
  };
  addEventListener('paste', onPaste); onCleanup(() => removeEventListener('paste', onPaste));
  const drawForm = () => clear(formBox).append(draftForm(shot.draft), h('div', { class: 'row end', style: 'margin-top:14px' }, saveBtn));
  const readBtn = h('button', { class: 'btn primary', onclick: async () => {
    if (!shot.q) return toast('Add a question image first.');
    if (!needAI()) return;
    readBtn.disabled = true; msg.textContent = `${AI_NAME} is reading the image…`;
    const images = [shot.q], roles = ['q'];
    if (shot.ms) { images.push(shot.ms); roles.push('ms'); }
    if (shot.ctx) { images.push(shot.ctx); roles.push('ctx'); }
    try { applyOcr(shot.draft, await ocr(images, roles)); drawForm(); refreshDup(); msg.textContent = 'Done — check the text against the image.'; }
    catch (e) { msg.textContent = aiErr(e); } finally { readBtn.disabled = false; }
  } }, `Read with ${AI_NAME}`);
  const saveBtn = h('button', { class: 'btn primary', onclick: async () => {
    if (!shot.draft.stem.trim() && !shot.q) return toast('Add an image or type the question.');
    saveBtn.disabled = true;
    try {
      const q = await createQuestion(shot.draft, { imageBlob: shot.q, contextBlob: shot.ctx, imgHash: shot.hash });
      Object.assign(shot, { q: null, ms: null, ctx: null, hash: null, draft: emptyDraft(), target: 'q' });
      go('q-' + q.id);
    } catch (e) { toast('Could not save: ' + e.message); saveBtn.disabled = false; }
  } }, 'Save & review');
  drawPanes(); drawForm(); refreshDup();
  body.append(panes, h('div', { class: 'row' }, readBtn, msg), dupBox, formBox);
}

// ── PDF ──
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
let pdfjsP = null;
export function getPdfjs() {
  pdfjsP ||= (async () => {
    const lib = await import(PDFJS + 'pdf.min.mjs');
    globalThis.pdfjsWorker = await import(PDFJS + 'pdf.worker.min.mjs'); // main-thread worker: cross-origin workers are blocked here
    lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    return lib;
  })();
  pdfjsP.catch(() => { pdfjsP = null; });
  return pdfjsP;
}
export async function renderPdfPage(doc, n, scale) {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale });
  const c = h('canvas', { width: Math.floor(vp.width), height: Math.floor(vp.height) });
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp, canvas: c }).promise;
  return c;
}
function cropBoxes(pages, boxes, pad = 0.012) {
  const parts = boxes.map(({ page, box: [y0, x0, y1, x1] }) => {
    const c = pages.get(page);
    const x = Math.max(0, (x0 / 1000 - pad) * c.width), y = Math.max(0, (y0 / 1000 - pad) * c.height);
    const w = Math.min(c.width - x, ((x1 - x0) / 1000 + 2 * pad) * c.width), hh = Math.min(c.height - y, ((y1 - y0) / 1000 + 2 * pad) * c.height);
    return { c, x, y, w, h: hh };
  });
  const out = h('canvas', { width: Math.ceil(Math.max(...parts.map((p) => p.w))), height: Math.ceil(parts.reduce((s, p) => s + p.h, 0)) });
  const ctx = out.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
  let dy = 0; for (const p of parts) { ctx.drawImage(p.c, p.x, p.y, p.w, p.h, 0, dy, p.w, p.h); dy += p.h; }
  return out;
}
/** Find question starts in the PDF's own text: "1.", "Q2", "Question 3)" near the left margin, in sequence. */
async function detectByText(doc) {
  const starts = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p); const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    for (const it of tc.items) {
      const s = (it.str || '').trim(); if (!s) continue;
      const x = it.transform[4] / vp.width, y = 1 - it.transform[5] / vp.height;
      if (x > 0.22 || y < 0.04 || y > 0.95) continue;
      const m = /^(?:Q(?:uestion)?\.?\s*)?(\d{1,3})(?:[.)](?:\s|$)|\s*$|\s+[A-Z(])/i.exec(s);
      if (m) starts.push({ n: +m[1], page: p, y: Math.max(0, y - 0.018) });
    }
  }
  starts.sort((a, b) => a.page - b.page || a.y - b.y);
  const seq = []; let expect = null;
  for (const s of starts) if (expect === null ? s.n <= 3 : s.n === expect) { seq.push(s); expect = s.n + 1; }
  if (seq.length < 2) return [];
  return seq.map((s, i) => {
    const nx = seq[i + 1];
    const boxes = [];
    if (!nx || nx.page === s.page) boxes.push({ page: s.page, box: [s.y * 1000, 30, nx ? nx.y * 1000 - 4 : 950, 970] });
    else {
      boxes.push({ page: s.page, box: [s.y * 1000, 30, 950, 970] });
      for (let p = s.page + 1; p < nx.page; p++) boxes.push({ page: p, box: [40, 30, 950, 970] });
      if (nx.y > 0.08) boxes.push({ page: nx.page, box: [40, 30, nx.y * 1000 - 4, 970] });
    }
    return newItem('Q' + s.n, boxes);
  });
}
const newItem = (number, boxes = []) => ({ number, domain: 'general', boxes, ms: [], ctx: [], status: null, conf: 3 });
const rootNum = (n) => (/^\D*(\d+)/.exec(n) || [])[1];

const pdf = { doc: null, title: '', pages: new Map(), items: [], sel: 0, view: 1, mode: 'q', note: '', created: [] };
function addPdf(body) {
  const fileIn = h('input', { type: 'file', accept: 'application/pdf', 'aria-label': 'Exam PDF' });
  const note = h('p', { class: 'small mute' }, pdf.note);
  const work = h('div', { class: 'stack' });
  const setNote = (t) => { pdf.note = t; note.textContent = t; };
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0]; if (!f) return;
    Object.assign(pdf, { doc: null, title: f.name.replace(/\.pdf$/i, ''), pages: new Map(), items: [], sel: 0, view: 1, created: [] });
    try {
      setNote('Loading the PDF reader…');
      const lib = await getPdfjs();
      const doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, useSystemFonts: true }).promise;
      for (let p = 1; p <= doc.numPages; p++) { setNote(`Rendering page ${p} of ${doc.numPages}…`); pdf.pages.set(p, await renderPdfPage(doc, p, 1.5)); }
      pdf.doc = doc;
      setNote('Looking for question numbers in the PDF text…');
      pdf.items = await detectByText(doc);
      setNote(pdf.items.length
        ? `Found ${pdf.items.length} questions from the PDF’s text. Check each box; drag on the page to redraw one.`
        : `Couldn’t find numbered questions in the text (common for scans). Ask ${AI_NAME} to find them, or add them by drawing boxes.`);
      drawWork();
    } catch (e) { console.error(e); setNote(navigator.onLine ? 'Could not open this PDF: ' + (e.message || e) : 'The PDF reader needs a connection the first time — reconnect and try again.'); }
  });
  body.append(h('section', { class: 'pane row' }, h('label', { class: 'f grow' }, h('span', null, 'Exam PDF'), fileIn)), note, work);

  function drawWork() {
    clear(work);
    if (!pdf.doc) return;
    const askBtn = h('button', { class: 'btn', onclick: async () => {
      if (!needAI() || !(await confirmCalls(pdf.pages.size, `Finding questions on ${pdf.pages.size} pages`))) return;
      askBtn.disabled = true;
      const found = new Map();
      try {
        for (const [p, c] of pdf.pages) {
          setNote(`Claude is finding questions on page ${p} of ${pdf.pages.size}…`);
          const r = await askJson('pdf-layout', `This image is page ${p} of an exam paper. Find every question on it (sub-parts like 4a, 4b are separate questions; any setup text above them is "context").
Reply with ONLY JSON: {"questions":[{"number":"Q1","box_2d":[ymin,xmin,ymax,xmax],"context_box":[ymin,xmin,ymax,xmax]|null,"domain":"uworld_mcq"|"math"|"cs"|"general"}]}
Coordinates are 0-1000 relative to the page (y from top). Each box covers the whole stem, any diagram and all answer choices.`, { images: [await canvasBlob(c, 'image/jpeg', 0.85)] });
          for (const q of r?.questions || []) {
            const clamp = (b) => (Array.isArray(b) && b.length === 4 ? b.map((v) => Math.min(1000, Math.max(0, +v))) : null);
            const b = clamp(q.box_2d); if (!b || b[2] - b[0] < 5) continue;
            const norm = (x) => [Math.min(x[0], x[2]), Math.min(x[1], x[3]), Math.max(x[0], x[2]), Math.max(x[1], x[3])];
            const key = String(q.number || `Q${found.size + 1}`);
            const it = found.get(key) || { ...newItem(key), domain: DOMAINS[q.domain] ? q.domain : 'general' };
            it.boxes.push({ page: p, box: norm(b) });
            const cb = clamp(q.context_box); if (cb && cb[2] - cb[0] > 5) it.ctx.push({ page: p, box: norm(cb) });
            found.set(key, it);
          }
        }
        pdf.items = [...found.values()]; pdf.sel = 0;
        setNote(`Claude found ${pdf.items.length} questions. Check each box; drag on the page to redraw.`);
      } catch (e) { setNote(aiErr(e)); }
      askBtn.disabled = false; drawWork();
    } }, `Ask ${AI_NAME} to find questions`);
    work.append(h('section', { class: 'pane row' },
      h('label', { class: 'f grow' }, h('span', null, 'Exam title (also the source name)'), h('input', { type: 'text', value: pdf.title, oninput: (e) => (pdf.title = e.target.value) })),
      askBtn,
      h('button', { class: 'btn', onclick: () => { pdf.items.push(newItem('Q' + (pdf.items.length + 1))); pdf.sel = pdf.items.length - 1; drawWork(); } }, '+ Add question by drawing')));
    if (!pdf.items.length) { work.append(pageViewer()); return; }

    const grid = h('div', { class: 'tri', tabIndex: 0, 'aria-label': 'Triage grid' });
    pdf.items.forEach((it, i) => grid.append(h('button', { type: 'button', class: `tile ${it.status || ''} ${i === pdf.sel ? 'cur' : ''}`, tabIndex: -1,
      title: it.status ? `${TRIAGE[it.status]}, confidence ${it.conf}` : 'Not triaged', onclick: () => { pdf.sel = i; const pg = it.boxes[0]?.page; if (pg) pdf.view = pg; drawWork(); work.querySelector('.tri')?.focus(); } },
      it.number, h('small', null, 'c' + it.conf))));
    grid.addEventListener('keydown', (e) => {
      const it = pdf.items[pdf.sel]; if (!it) return;
      const keys = { 1: 'wrong', 2: 'right_unsure', 3: 'right_slow', 4: 'mastered' };
      if (e.shiftKey && /^Digit[1-5]$/.test(e.code)) { e.preventDefault(); it.conf = +e.code.slice(5); }
      else if (keys[e.key]) { e.preventDefault(); it.status = keys[e.key]; pdf.sel = Math.min(pdf.items.length - 1, pdf.sel + 1); }
      else if (['ArrowRight', 'ArrowDown'].includes(e.key)) { e.preventDefault(); pdf.sel = Math.min(pdf.items.length - 1, pdf.sel + 1); }
      else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) { e.preventDefault(); pdf.sel = Math.max(0, pdf.sel - 1); }
      else return;
      const pg = pdf.items[pdf.sel].boxes[0]?.page; if (pg) pdf.view = pg;
      drawWork(); work.querySelector('.tri')?.focus();
    });
    const cur = pdf.items[pdf.sel];
    const flagged = pdf.items.filter((i) => i.status && i.status !== 'mastered');
    const ready = pdf.items.every((i) => i.status);
    const created = pdf.created.filter((c) => c.id);
    const leftPane = h('section', { class: 'pane stack' },
      h('h2', null, 'Triage'),
      h('p', { class: 'small mute' }, 'Tap the grid, then 1 Wrong · 2 Right-unsure · 3 Right-slow · 4 Mastered (moves on). Shift+1…5 sets confidence.'),
      grid,
      h('div', { class: 'row' }, h('input', { type: 'text', value: cur.number, style: 'width:7em', 'aria-label': 'Question number', onchange: (e) => { cur.number = e.target.value; drawWork(); } }),
        h('button', { class: 'btn small danger', onclick: () => { pdf.items.splice(pdf.sel, 1); pdf.sel = Math.max(0, pdf.sel - 1); drawWork(); } }, 'Remove')),
      h('div', { class: 'row tight' }, Object.entries(TRIAGE).map(([k, v]) => h('button', { class: `chip rose ${cur.status === k ? 'on' : ''}`, onclick: () => { cur.status = k; drawWork(); } }, v))),
      h('div', { class: 'row tight' }, h('span', { class: 'small mute' }, 'Confidence'), [1, 2, 3, 4, 5].map((n) => h('button', { class: `chip sky ${cur.conf === n ? 'on' : ''}`, onclick: () => { cur.conf = n; drawWork(); } }, String(n)))),
      ready ? null : h('p', { class: 'tiny mute' }, `${pdf.items.filter((i) => !i.status).length} still to triage.`),
      h('button', { class: 'btn primary', disabled: !ready, onclick: (e) => createFromPdf(e.currentTarget) }, `Create review items for ${flagged.length} flagged question${flagged.length === 1 ? '' : 's'}`),
      pdf.created.length ? h('div', { class: 'stack' }, h('h3', null, 'Created'),
        h('ul', { class: 'small' }, pdf.created.map((c) => h('li', null, c.id ? h('a', { href: '#q-' + c.id }, c.number) : c.number, c.err ? h('span', { class: c.id ? 'mute' : 'err' }, ' — ' + c.err) : null))),
        created.length ? h('button', { class: 'btn primary', onclick: () => go('q-' + created[0].id) }, 'Start reviewing these →') : null) : null);
    work.append(h('div', { class: 'split' }, leftPane, pageViewer()));
  }

  function pageViewer() {
    const cur = pdf.items[pdf.sel];
    const canvas = pdf.pages.get(pdf.view);
    const box = h('div', { class: 'pagebox' }, canvas);
    const addBx = ([y0, x0, y1, x1], cls) => box.append(h('div', { class: 'bx ' + cls, style: `top:${y0 / 10}%;left:${x0 / 10}%;height:${(y1 - y0) / 10}%;width:${(x1 - x0) / 10}%` }));
    const overlays = () => {
      box.querySelectorAll('.bx').forEach((b) => b.remove());
      for (const it of pdf.items) for (const b of it.boxes) if (b.page === pdf.view) addBx(b.box, it === cur ? '' : 'other');
      if (cur) { for (const b of cur.ms) if (b.page === pdf.view) addBx(b.box, 'ms'); for (const b of cur.ctx) if (b.page === pdf.view) addBx(b.box, 'cx'); }
    };
    let start = null, live = null;
    const pt = (e) => { const r = canvas.getBoundingClientRect(); return [Math.min(1000, Math.max(0, ((e.clientY - r.top) / r.height) * 1000)), Math.min(1000, Math.max(0, ((e.clientX - r.left) / r.width) * 1000))]; };
    box.addEventListener('pointerdown', (e) => { if (!cur) return; start = pt(e); box.setPointerCapture(e.pointerId); live = h('div', { class: 'bx ' + ({ ms: 'ms', ctx: 'cx' }[pdf.mode] || '') }); box.append(live); });
    box.addEventListener('pointermove', (e) => { if (!start) return; const [y, x] = pt(e); const [y0, x0] = start; live.style.cssText = `top:${Math.min(y, y0) / 10}%;left:${Math.min(x, x0) / 10}%;height:${Math.abs(y - y0) / 10}%;width:${Math.abs(x - x0) / 10}%`; });
    box.addEventListener('pointerup', (e) => {
      if (!start) return; const [y, x] = pt(e); const [y0, x0] = start; start = null; live?.remove();
      if (Math.abs(y - y0) < 10 || Math.abs(x - x0) < 10) return;
      const b = { page: pdf.view, box: [Math.min(y, y0), Math.min(x, x0), Math.max(y, y0), Math.max(x, x0)] };
      const key = { q: 'boxes', ms: 'ms', ctx: 'ctx' }[pdf.mode];
      cur[key] = cur[key].filter((bb) => bb.page !== pdf.view).concat(b).sort((a, c) => a.page - c.page);
      if (pdf.mode === 'ctx') {
        // Sub-parts of the same question number (4a, 4b, 4c) share the setup.
        const root = rootNum(cur.number);
        const sibs = pdf.items.filter((it) => it !== cur && root && rootNum(it.number) === root);
        for (const s of sibs) s.ctx = structuredClone(cur.ctx);
        if (sibs.length) setNote(`Shared context also applied to ${sibs.map((s) => s.number).join(', ')}.`);
      }
      overlays();
    });
    overlays();
    const n = pdf.pages.size;
    return h('section', { class: 'pane stack' },
      h('div', { class: 'row between' },
        h('div', { class: 'row tight' }, h('button', { class: 'btn small', disabled: pdf.view <= 1, onclick: () => { pdf.view--; drawWork(); } }, '‹'), h('span', { class: 'small' }, `Page ${pdf.view} / ${n}`), h('button', { class: 'btn small', disabled: pdf.view >= n, onclick: () => { pdf.view++; drawWork(); } }, '›')),
        cur ? h('div', { class: 'row tight' }, h('span', { class: 'small mute' }, 'Drag to draw'),
          [['q', 'Question', 'emerald'], ['ms', 'Mark scheme', 'sky'], ['ctx', 'Shared context', 'amber']].map(([m, l, t]) => h('button', { class: `chip ${t} ${pdf.mode === m ? 'on' : ''}`, onclick: () => { pdf.mode = m; drawWork(); } }, l)),
          h('button', { class: 'link small', onclick: () => { for (const k of ['boxes', 'ms', 'ctx']) cur[k] = cur[k].filter((b) => b.page !== pdf.view); drawWork(); } }, 'Clear page')) : null),
      cur ? h('p', { class: 'tiny mute' }, `${cur.number}: green = question (one box per page; continues across pages), blue = mark scheme, amber = shared setup (copied to sibling parts like 4a/4b). Dashed = other questions.`) : null,
      box);
  }

  async function createFromPdf(btn) {
    const todo = pdf.items.filter((i) => i.status !== 'mastered');
    if (!needAI() || !(await confirmCalls(todo.length, `Reading ${todo.length} questions`))) return;
    btn.disabled = true;
    const exam = { id: 'ex' + hex(4), title: pdf.title || 'Exam', createdAt: new Date().toISOString(), items: pdf.items.map((i) => ({ number: i.number, triage: i.status, confidence: i.conf })) };
    await store.putExam(exam);
    const hi = new Map();
    pdf.created = [];
    for (const [k, it] of todo.entries()) {
      setNote(`${it.number} (${k + 1} of ${todo.length}): cropping and reading…`);
      try {
        if (!it.boxes.length) throw new Error('no box drawn');
        for (const b of [...it.boxes, ...it.ms, ...it.ctx]) if (!hi.has(b.page)) hi.set(b.page, await renderPdfPage(pdf.doc, b.page, 2.5));
        const qBlob = await canvasBlob(cropBoxes(hi, it.boxes));
        const hash = await imageHash(qBlob);
        const dup = findDuplicates({ imgHash: hash, source: { name: pdf.title, externalId: '' } });
        if (dup.length) { pdf.created.push({ number: it.number, err: `skipped — already in your vault as ${dup[0].q.number || 'a question'} (${dup[0].why})` }); drawWork(); continue; }
        const images = [qBlob], roles = ['q'];
        let ctxBlob = null;
        if (it.ms.length) { images.push(await canvasBlob(cropBoxes(hi, it.ms))); roles.push('ms'); }
        if (it.ctx.length) { ctxBlob = await canvasBlob(cropBoxes(hi, it.ctx)); images.push(ctxBlob); roles.push('ctx'); }
        const d = { ...emptyDraft(), number: it.number, domain: it.domain, triage: it.status, confidence: it.conf, source: { name: pdf.title, page: String(it.boxes[0].page) } };
        let err = null;
        try { applyOcr(d, await ocr(images, roles)); d.number = it.number; } catch (e) { err = aiErr(e) + ' Image saved; type the text in the studio.'; }
        const q = await createQuestion(d, { imageBlob: qBlob, contextBlob: ctxBlob, examId: exam.id, imgHash: hash });
        const ei = exam.items.find((x) => x.number === it.number && !x.qid); if (ei) ei.qid = q.id;
        pdf.created.push({ number: it.number, id: q.id, err });
      } catch (e) { pdf.created.push({ number: it.number, err: e.message }); }
      drawWork();
    }
    await store.putExam(exam);
    setNote(`Done: ${pdf.created.filter((c) => c.id).length} review items created.`);
    drawWork();
  }
  drawWork();
}

// Twin problems (with independent verification) and image occlusion.
import { h, clear, put, S, store, askJson, ROOT, DOMAINS, imgSrc, ensureCard, toast } from './core.js';
import { mathEl } from './ui.js';

export function questionContext(q) {
  const ch = q.choices?.length ? '\nChoices:\n' + q.choices.map((c) => `${c.label}. ${c.text}${c.correct ? ' [correct]' : ''}${c.picked ? ' [student’s final answer]' : ''}${c.first && !c.picked ? ' [student’s first answer]' : ''}`).join('\n') : '';
  const s = q.scratch || {};
  return `${q.context?.text ? `SHARED CONTEXT:\n${q.context.text}\n\n` : ''}QUESTION:\n${q.stem || '(the question is only in an image you cannot see; ask the student to describe anything you need)'}${ch}
${q.scheme ? `\nOFFICIAL MARK SCHEME (guide with it; do not paste it):\n${q.scheme}` : ''}
${s.mathLatex ? `\nSTUDENT WORKING (LaTeX): ${s.mathLatex}` : ''}${s.code ? `\nSTUDENT CODE (${s.lang || 'python'}):\n${s.code}` : ''}${s.time || s.space ? `\nSTUDENT COMPLEXITY CLAIM: time ${s.time || '?'}, space ${s.space || '?'}` : ''}${s.trace ? `\nSTUDENT TRACE:\n${s.trace}` : ''}${s.notes ? `\nSTUDENT NOTES:\n${s.notes}` : ''}`;
}

// ───────── Python (Pyodide in a worker, with a time limit) ─────────
const PYO = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
const CMP_SRC = `
import sympy as _sp
def _num(e):
    try: return complex(_sp.N(e))
    except Exception: return None
def _cmp(a, b):
    a = (a or '').strip(); b = (b or '').strip()
    if not a or not b: return False
    try:
        ea = _sp.sympify(a.replace('^', '**')); eb = _sp.sympify(b.replace('^', '**'))
        try:
            if _sp.simplify(ea - eb) == 0: return True
        except Exception: pass
        na, nb = _num(ea), _num(eb)
        if na is not None and nb is not None: return abs(na - nb) <= 1e-6 * max(1.0, abs(nb))
    except Exception: pass
    return a.lower().replace(' ', '') == b.lower().replace(' ', '')
_lines = [l for l in __out.strip().splitlines() if l.strip()]
_cmp(_lines[-1] if _lines else '', __claimed)
`;
let pyWorker = null, pyReady = false;
function pyRun(code, claimed) {
  const src = `importScripts('${PYO}pyodide.js');let py=null;self.onmessage=async(e)=>{if(!py){try{py=await loadPyodide({indexURL:'${PYO}'});await py.loadPackage('sympy');}catch(err){py=null;self.postMessage({ok:false,unavailable:true,error:String(err).slice(-300)});return;}}try{let out='';py.setStdout({batched:(s)=>{out+=s+'\\n';}});await py.runPythonAsync(e.data.code);py.globals.set('__out',out);py.globals.set('__claimed',e.data.claimed);const ok=py.runPython(e.data.cmp);self.postMessage({ok:true,out,match:!!ok});}catch(err){self.postMessage({ok:false,error:String(err).slice(-600)});}};`;
  try { pyWorker ||= new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); }
  catch (e) { return Promise.resolve({ ok: false, unavailable: true, error: String(e) }); }
  return new Promise((res) => {
    const limit = pyReady ? 20000 : 120000;
    const t = setTimeout(() => { pyWorker.terminate(); pyWorker = null; pyReady = false; res({ ok: false, error: 'Python timed out', timeout: true }); }, limit);
    pyWorker.onmessage = (e) => { clearTimeout(t); pyReady = !e.data.unavailable; res(e.data); };
    pyWorker.onerror = (e) => { clearTimeout(t); pyWorker?.terminate(); pyWorker = null; res({ ok: false, error: 'Python could not start: ' + (e.message || 'blocked'), unavailable: true }); };
    pyWorker.postMessage({ code, claimed, cmp: CMP_SRC });
  });
}
function jsCompare(a, b) {
  const n = (s) => String(s ?? '').toLowerCase().replace(/[\s$\\()[\]{}]/g, '');
  const fa = parseFloat(a), fb = parseFloat(b);
  if (Number.isFinite(fa) && Number.isFinite(fb) && /^[\s\d.eE+-]+$/.test(String(a)) && /^[\s\d.eE+-]+$/.test(String(b))) return Math.abs(fa - fb) <= 1e-6 * Math.max(1, Math.abs(fb));
  return n(a) === n(b);
}

// ───────── twins ─────────
export async function generateTwin(q, progress) {
  const attempts = Math.min(3, Math.max(1, S.settings.twinAttempts || 2));
  for (let attempt = 1; attempt <= attempts; attempt++) {
    progress(`Writing a twin problem${attempts > 1 ? ` (attempt ${attempt} of ${attempts})` : ''}…`);
    const t = await askJson('twin', `Create ONE new practice problem (a "twin") that tests exactly the same underlying principle as the original, with different numbers, context or structure so that remembering the original answer does not help.
${questionContext(q)}
Educational objective: ${q.objective || '(not written)'}
Student's root causes: ${(q.rootCauses || []).map((r) => ROOT[r]).join(', ') || 'unknown'}
Reply with ONLY JSON:
{"principle": string, "problem": string, "choices": [{"label":"A","text":string}] | null, "answer": string, "answerPython": string | null, "solution": string, "check": "python" | "choice" | "none"}
- "problem": Markdown, math in \\( \\) and \\[ \\]. Self-contained (include any shared context it needs).
- "choices": only if the original was multiple choice.
- "answer": the final answer only (a value, expression, or the choice letter).
- "answerPython": the final answer as a SymPy expression string (e.g. "Rational(3,4)", "sqrt(2)/2", "42") when it is a number or expression; else null.
- "check": "python" if a short Python program could compute the answer, "choice" for multiple choice, else "none".`, { modelTier: 'complex', cache: false });
    if (!t?.problem || !t?.answer) continue;
    const twin = { principle: String(t.principle || ''), problem: String(t.problem), choices: Array.isArray(t.choices) ? t.choices.map((c) => ({ label: String(c.label), text: String(c.text) })) : null, answer: String(t.answer), solution: String(t.solution || ''), createdAt: new Date().toISOString() };
    let verify = { status: 'unverified', method: 'none', detail: 'Not checkable automatically.' };
    if (t.check === 'python' && t.answerPython) {
      progress('Writing an independent Python solver…');
      const solver = await askJson('twin-check', `Write a Python 3 program that solves this problem from scratch and prints ONLY the final answer on its last line, as a SymPy-parsable expression (e.g. 3/4, sqrt(2)/2, 42). You may import sympy. No input().
PROBLEM:\n${twin.problem}\nReply with ONLY JSON: {"code": string}`, { cache: false });
      progress('Running Python (the first run downloads Python, about 15 s)…');
      const r = await pyRun(String(solver?.code || ''), String(t.answerPython));
      if (r.ok) verify = r.match ? { status: 'pass', method: 'python', detail: `An independently written Python solver printed ${r.out.trim().split('\n').pop()}, matching the answer.` }
        : { status: 'fail', method: 'python', detail: `Python got ${r.out.trim().split('\n').pop() || 'nothing'}, but the twin claims ${t.answerPython}.` };
      else if (!r.unavailable && !r.timeout) verify = { status: 'fail', method: 'python', detail: 'The solver crashed: ' + r.error };
      else verify = await independentSolve(twin, t, progress, '(Python unavailable here) ');
    } else if (t.check === 'choice' || t.check === 'python') {
      verify = await independentSolve(twin, t, progress, '');
    }
    twin.verify = verify;
    if (verify.status !== 'fail' || attempt === attempts) return twin;
  }
  throw { code: 'empty_completion' };
}
async function independentSolve(twin, t, progress, prefix) {
  progress('Solving it again independently…');
  const r = await askJson('twin-check', `Solve this problem from scratch. Reply with ONLY JSON: {"answer": string}. For multiple choice give only the letter.
PROBLEM:\n${twin.problem}${twin.choices ? '\nCHOICES:\n' + twin.choices.map((c) => `${c.label}. ${c.text}`).join('\n') : ''}`, { modelTier: 'complex', cache: false });
  const same = jsCompare(r?.answer, twin.answer) || (t.answerPython && jsCompare(r?.answer, t.answerPython));
  return same ? { status: 'pass', method: 'second-solve', detail: `${prefix}A second, independent solve reached the same answer (${r.answer}).` }
    : { status: 'fail', method: 'second-solve', detail: `${prefix}A second solve got ${r?.answer ?? 'nothing'}, not ${twin.answer}.` };
}
export function verifyBadge(v) {
  if (!v) return null;
  const label = v.status === 'pass' ? '✓ Verified' : v.status === 'fail' ? '✗ Answer not confirmed' : 'Not checked';
  return h('div', { class: 'verify ' + (v.status === 'pass' ? 'pass' : v.status === 'fail' ? 'fail' : 'warn') }, h('b', null, label), ' — ', v.detail);
}
export function twinView(twin, revealed) {
  const box = h('div', { class: 'qv' }, h('span', { class: 'pill sky' }, 'Fresh twin'), mathEl(twin.problem, 'div', 'stem'));
  if (twin.choices?.length) box.append(h('ul', { class: 'choices' }, twin.choices.map((c) => h('li', null, h('div', { class: 'choice' + (revealed && c.label === twin.answer.trim() ? ' right' : '') }, h('b', null, c.label + '.'), mathEl(c.text, 'span'))))));
  if (revealed) put(box, h('div', { class: 'answer' }, h('b', null, 'Answer: '), mathEl(twin.answer, 'span'), twin.solution ? mathEl(twin.solution, 'div', 'small') : null, twin.principle ? h('p', { class: 'small mute' }, 'Principle: ' + twin.principle) : null), verifyBadge(twin.verify));
  return box;
}

// ───────── image occlusion ─────────
export function occlusionEditor(q, onDone) {
  const masks = structuredClone(q.occlusions || []);
  const wrap = h('div', { class: 'stack' });
  const img = h('img', { src: imgSrc(q.image), alt: '', draggable: 'false' });
  const box = h('div', { class: 'occ' }, img);
  const list = h('ol', { class: 'small' });
  const paint = () => {
    box.querySelectorAll('.m').forEach((m) => m.remove());
    masks.forEach((m, i) => box.append(h('div', { class: 'm', style: `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%`, title: `Mask ${i + 1}` })));
    clear(list);
    masks.forEach((m, i) => list.append(h('li', null, h('div', { class: 'row' }, h('input', { type: 'text', value: m.label || '', placeholder: 'What’s hidden (optional)', style: 'flex:1 1 160px;width:auto', oninput: (e) => (m.label = e.target.value) }),
      h('button', { class: 'btn small danger', 'aria-label': 'Remove mask', onclick: () => { masks.splice(i, 1); paint(); } }, '✕')))));
  };
  let st = null, live = null;
  const pt = (e) => { const r = img.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  box.addEventListener('pointerdown', (e) => { st = pt(e); box.setPointerCapture(e.pointerId); live = h('div', { class: 'm t' }); box.append(live); });
  box.addEventListener('pointermove', (e) => { if (!st) return; const [x, y] = pt(e); live.style.cssText = `left:${Math.min(x, st[0]) * 100}%;top:${Math.min(y, st[1]) * 100}%;width:${Math.abs(x - st[0]) * 100}%;height:${Math.abs(y - st[1]) * 100}%`; });
  box.addEventListener('pointerup', (e) => { if (!st) return; const [x, y] = pt(e); const [x0, y0] = st; st = null; live.remove(); if (Math.abs(x - x0) > 0.01 && Math.abs(y - y0) > 0.01) masks.push({ x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0), label: '' }); paint(); });
  wrap.append(h('p', { class: 'small mute' }, 'Drag over each label or part you want to recall. Each box becomes a card: all boxes are covered, and you name the highlighted one.'),
    box, list,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => {
      q.occlusions = masks; store.putQ(q);
      for (const c of [...S.cards.values()]) if (c.qid === q.id && c.kind === 'occ' && c.occ >= masks.length) store.delCard(c.id);
      masks.forEach((_, i) => ensureCard(q, 'occ', { occ: i }));
      toast(`${masks.length} occlusion card${masks.length === 1 ? '' : 's'} saved.`); onDone?.();
    } }, 'Save occlusion cards')));
  paint();
  return wrap;
}
export function occlusionView(q, target, revealed) {
  const box = h('div', { class: 'occ' }, h('img', { src: imgSrc(q.image), alt: '' }));
  (q.occlusions || []).forEach((m, i) => box.append(h('div', { class: 'm ' + (i === target ? (revealed ? 'gone' : 't') : ''), style: `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%` })));
  return box;
}

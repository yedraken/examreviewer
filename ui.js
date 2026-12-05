// Shared UI pieces: math rendering, LaTeX input, question view, badges, small controls.
import { h, clear, imgSrc, TRIAGE, TRIAGE_TONE, isBlind, plainOn } from './core.js';
import { toLatex, compileField, compileMove } from './mathc.js';
import { insertMenu, nextBox } from './mathguide.js';
export { compileField };

const SNIPPETS = Object.entries({
  frac: '\\frac{$1}{$2}', sqrt: '\\sqrt{$1}', sum: '\\sum_{i=$1}^{$2}', prod: '\\prod_{i=$1}^{$2}', int: '\\int_{$1}^{$2}',
  lim: '\\lim_{x \\to $1}', binom: '\\binom{$1}{$2}', vec: '\\vec{$1}', hat: '\\hat{$1}', bar: '\\bar{$1}', mathbb: '\\mathbb{$1}',
  mathcal: '\\mathcal{$1}', mathbf: '\\mathbf{$1}', text: '\\text{$1}', pmatrix: '\\begin{pmatrix} $1 \\end{pmatrix}',
  bmatrix: '\\begin{bmatrix} $1 \\end{bmatrix}', cases: '\\begin{cases} $1 & \\text{if } $2 \\\\ $3 & \\text{otherwise} \\end{cases}',
  pd: '\\frac{\\partial $1}{\\partial $2}', dd: '\\frac{d $1}{d $2}', partial: '\\partial', nabla: '\\nabla', infty: '\\infty',
  implies: '\\implies', iff: '\\iff', forall: '\\forall', exists: '\\exists', in: '\\in', notin: '\\notin', subseteq: '\\subseteq',
  cup: '\\cup', cap: '\\cap', emptyset: '\\emptyset', le: '\\le', ge: '\\ge', neq: '\\neq', approx: '\\approx', equiv: '\\equiv',
  pm: '\\pm', cdot: '\\cdot', times: '\\times', to: '\\to', mapsto: '\\mapsto', ldots: '\\ldots', alpha: '\\alpha', beta: '\\beta',
  gamma: '\\gamma', delta: '\\delta', Delta: '\\Delta', epsilon: '\\varepsilon', theta: '\\theta', lambda: '\\lambda', mu: '\\mu',
  pi: '\\pi', sigma: '\\sigma', Sigma: '\\Sigma', phi: '\\varphi', omega: '\\omega', log: '\\log_{$1}', ln: '\\ln', sin: '\\sin',
  cos: '\\cos', tan: '\\tan', det: '\\det', floor: '\\lfloor $1 \\rfloor', ceil: '\\lceil $1 \\rceil', bigO: '\\mathcal{O}\\left( $1 \\right)',
  left: '\\left( $1 \\right)', mod: '\\pmod{$1}',
});

export function renderMath(el) {
  try {
    window.renderMathInElement?.(el, {
      delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }, { left: '$$', right: '$$', display: true }],
      throwOnError: false, strict: false,
    });
  } catch { /* leave as text */ }
}
export function mathEl(text, tag = 'div', cls = '', { compile = false } = {}) {
  const el = h(tag, { class: 'math ' + cls });
  if (compile) renderChecked(el, compileField(text || ''));
  else { el.textContent = text || ''; renderMath(el); }
  return el;
}
const SEG = /(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/;
/** Render text whose maths is in \( \) / \[ \]; maths KaTeX can't render shows in red. Returns the problems found. */
export function renderChecked(el, text) {
  clear(el);
  const problems = [];
  for (const [k, seg] of String(text || '').split(SEG).entries()) {
    if (k % 2 === 0) { if (seg) el.append(seg); continue; }
    const display = seg.startsWith('\\[');
    const tex = seg.slice(2, -2);
    if (!window.katex) { el.append(seg); continue; }
    try {
      const span = h(display ? 'div' : 'span');
      window.katex.render(tex, span, { throwOnError: true, displayMode: display, strict: false });
      el.append(span);
    } catch (e) {
      problems.push({ tex, error: String(e.message || e).replace(/^KaTeX parse error: /, '') });
      el.append(h('span', { class: 'tex-err', title: String(e.message || e) }, seg));
    }
  }
  return problems;
}
/** Problems KaTeX reports for a field (after compiling plain maths). */
export function checkTex(text, compile = true) {
  if (!window.katex) return [];
  const out = [];
  for (const [k, seg] of String(compile ? compileField(text || '') : text || '').split(SEG).entries()) {
    if (k % 2 === 0) continue;
    try { window.katex.renderToString(seg.slice(2, -2), { throwOnError: true, displayMode: seg.startsWith('\\['), strict: false }); }
    catch (e) { out.push({ tex: seg, error: String(e.message || e).replace(/^KaTeX parse error: /, '') }); }
  }
  return out;
}

/** Alt+M: convert the selection (or the whole field) from plain maths to LaTeX. */
export function convertField(ta) {
  const a = ta.selectionStart, b = ta.selectionEnd;
  if (b > a) {
    const sel = ta.value.slice(a, b);
    let tex;
    try { tex = /^\\\(|^\\\[/.test(sel.trim()) ? sel : `\\(${toLatex(sel)}\\)`; } catch { return false; }
    ta.setRangeText(tex, a, b, 'end');
  } else {
    const next = compileField(ta.value);
    if (next === ta.value) return false;
    ta.value = next;
  }
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

export function latexArea({ value = '', rows = 3, placeholder = '', onInput, onSubmit, preview = false, label, compile = false }) {
  const wrap = h('div', { class: 'la' });
  const ta = h('textarea', { rows, placeholder, value, 'aria-label': label || placeholder || 'Text' });
  const list = h('ul', { class: 'ac', hidden: true });
  const pv = preview ? h('div', { class: 'math pv' }) : null;
  let matches = [], active = 0, jump = false;
  const TRIG = /\\([A-Za-z]{1,12})$/;
  const updPreview = () => {
    if (!pv) return;
    const mode = typeof compile === 'function' ? compile() : compile;
    const shown = mode === 'move' ? compileMove(ta.value) : mode ? compileField(ta.value) : ta.value;
    pv.hidden = !/\\[(\[a-zA-Z]/.test(shown);
    const probs = renderChecked(pv, shown);
    pv.classList.toggle('has-err', probs.length > 0);
    if (probs.length) pv.append(h('div', { class: 'tiny tex-err-note' }, `Won’t render: ${probs[0].error}`));
  };
  function refresh() {
    const m = TRIG.exec(ta.value.slice(0, ta.selectionStart));
    matches = m ? SNIPPETS.filter(([k]) => k.toLowerCase().startsWith(m[1].toLowerCase())).slice(0, 8) : [];
    active = 0; drawList();
  }
  function drawList() {
    clear(list); list.hidden = !matches.length;
    matches.forEach(([, body], i) => list.append(h('li', { class: i === active ? 'on' : '', onmousedown: (e) => { e.preventDefault(); insert(body); } }, body.replace(/\$\d/g, '□'))));
  }
  function insert(body) {
    const caret = ta.selectionStart;
    const m = TRIG.exec(ta.value.slice(0, caret));
    const start = m ? caret - m[0].length : caret;
    const first = body.search(/\$\d/);
    const text = body.replace(/\$\d/g, '');
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(caret);
    const pos = start + (first === -1 ? text.length : first);
    ta.setSelectionRange(pos, pos); ta.focus();
    jump = first !== -1; matches = []; drawList();
    onInput?.(ta.value); updPreview();
  }
  ta.addEventListener('input', () => { refresh(); onInput?.(ta.value); updPreview(); });
  ta.addEventListener('blur', () => setTimeout(() => { matches = []; drawList(); }, 150));
  ta.addEventListener('keydown', (e) => {
    if (!matches.length && e.key === 'Tab' && !e.altKey && ta.value.includes('□') && nextBox(ta, e.shiftKey)) { e.preventDefault(); return; }
    if (matches.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % matches.length; return drawList(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + matches.length) % matches.length; return drawList(); }
      if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); return insert(matches[active][1]); }
      if (e.key === 'Escape') { matches = []; return drawList(); }
    }
    if (jump && e.key === 'Tab') {
      const i = ta.value.indexOf('{}', ta.selectionStart);
      if (i !== -1 && i - ta.selectionStart < 200) { e.preventDefault(); ta.setSelectionRange(i + 1, i + 1); return; }
      jump = false;
    }
    if (onSubmit && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); onSubmit(); }
    if (e.altKey && (e.key === 'm' || e.key === 'M' || e.code === 'KeyM')) { e.preventDefault(); if (!convertField(ta)) wrap.classList.add('nochange'); setTimeout(() => wrap.classList.remove('nochange'), 400); }
  });
  updPreview();
  wrap.append(ta, list);
  if (pv) wrap.append(pv);
  if (preview) {
    // Maths tools under every maths field: insert templates/symbols, convert, and the syntax guide.
    const menu = h('div', { hidden: true });
    const tools = h('div', { class: 'la-tools' },
      h('button', { type: 'button', class: 'link tiny', onmousedown: (e) => e.preventDefault(), onclick: () => { if (!menu.childNodes.length) menu.append(insertMenu(() => ta)); menu.hidden = !menu.hidden; } }, 'Σ Insert'),
      h('button', { type: 'button', class: 'link tiny', title: 'Alt+M', onmousedown: (e) => e.preventDefault(), onclick: () => { if (!convertField(ta)) { wrap.classList.add('nochange'); setTimeout(() => wrap.classList.remove('nochange'), 400); } } }, '→ LaTeX (Alt+M)'),
      h('button', { type: 'button', class: 'link tiny', onmousedown: (e) => e.preventDefault(), onclick: () => dispatchEvent(new CustomEvent('edr:syntax')) }, '? What can I type'));
    wrap.append(tools, menu);
  }
  wrap.textarea = ta;
  return wrap;
}

export function barRow(label, pct, note, tone) {
  return h('div', { class: 'bar' }, h('span', { class: 'ell' }, label), h('span', { class: 't' }, h('i', { class: tone || '', style: `width:${pct}%` })), h('span', { class: 'n' }, note));
}
export const pill = (text, tone = '') => h('span', { class: 'pill ' + tone }, text);
export const kbd = (k) => h('kbd', null, k);
export const triagePill = (q) => pill(TRIAGE[q.triage], TRIAGE_TONE[q.triage]);

/** "UWorld · 2026 · QID 18492 · p.4" */
export function sourceText(src) {
  if (!src) return '';
  return [src.name, src.form, src.externalId && (/^\d+$/.test(src.externalId) ? 'ID ' + src.externalId : src.externalId), src.page && 'p.' + src.page].filter(Boolean).join(' · ');
}
const EXT_LABELS = { uworldQid: (v) => 'QID ' + v, firstAidPage: (v) => 'FA p.' + v, organSystem: (v) => v, discipline: (v) => v, sketchyHook: (v) => 'Sketchy: ' + v };
/** Badges from fields another app keeps under q.extensions (shown, never edited). */
export function extBadges(q) {
  const out = [];
  for (const ns of Object.values(q.extensions || {})) {
    if (!ns || typeof ns !== 'object') continue;
    for (const [k, v] of Object.entries(ns)) {
      if (out.length >= 6) break;
      if (v == null || typeof v === 'object' || String(v).length > 40) continue;
      out.push(pill(EXT_LABELS[k] ? EXT_LABELS[k](String(v)) : `${k}: ${v}`, 'mono'));
    }
  }
  return out;
}
export function metaRow(q) {
  return h('div', { class: 'row meta' }, triagePill(q), isBlind(q) ? pill('Blindspot', 'rose solid') : null,
    q.repeat?.matches?.length ? pill('Repeat offender', 'rose') : null,
    sourceText(q.source) ? pill(sourceText(q.source), 'mono') : null, extBadges(q));
}

export function sentenceRanges(text) {
  const out = []; const re = /(?<=[.?!])\s+(?=[A-Z(\\"'])|\n+/g; let start = 0, m;
  while ((m = re.exec(text))) { const end = m.index + m[0].length; if (end > start) out.push([start, end]); start = end; }
  if (start < text.length) out.push([start, text.length]);
  return out;
}

/** The question as a reader sees it. mode 'review' persists via onChange; 'practice' works on a copy. */
export function questionView(q, { mode, revealed, onChange }) {
  const el = h('div', { class: 'qv' });
  const pm = { compile: plainOn(q) };
  if (q.context?.text || q.context?.image) {
    el.append(h('div', { class: 'ctx' }, h('div', { class: 'tiny mute' }, 'Shared context'),
      q.context.image ? h('img', { class: 'qimg', src: imgSrc(q.context.image), alt: 'Shared context' }) : null,
      q.context.text ? mathEl(q.context.text, 'div', 'stem', pm) : null));
  }
  if (q.image) el.append(h('img', { class: 'qimg', src: imgSrc(q.image), alt: `Question ${q.number || ''}` }));
  if (q.stem) {
    if (q.domain === 'uworld_mcq') {
      const hl = new Set(q.highlights || []);
      const stem = h('div', { class: 'stem' });
      for (const [a, b] of sentenceRanges(q.stem)) {
        const s = mathEl(q.stem.slice(a, b), 'span', 's' + (hl.has(a) ? ' hl' : ''));
        s.title = 'Tap to highlight';
        s.addEventListener('click', () => { hl.has(a) ? hl.delete(a) : hl.add(a); s.classList.toggle('hl'); q.highlights = [...hl]; onChange?.(q); });
        stem.append(s);
      }
      el.append(stem);
    } else el.append(mathEl(q.stem, 'div', 'stem', pm));
  }
  if (q.choices?.length) {
    const ol = h('ul', { class: 'choices' });
    const drawChoices = () => {
      clear(ol);
      q.choices.forEach((c, i) => {
        const cls = ['choice', c.struck && 'x', revealed && c.correct && 'right', revealed && !c.correct && c.picked && 'wrong', !revealed && c.picked && 'sel'].filter(Boolean).join(' ');
        const strike = (e) => { e.preventDefault(); c.struck = !c.struck; onChange?.(q); drawChoices(); };
        let pressT = null, pressed = false;
        ol.append(h('li', null, h('button', { class: cls, type: 'button',
          onclick: (e) => { if (pressed) { pressed = false; return; } if (e.altKey) return strike(e); if (mode === 'practice' && !revealed) { q.choices.forEach((x, j) => (x.picked = j === i)); drawChoices(); } },
          oncontextmenu: strike,
          // long-press on touch screens (iOS has no contextmenu)
          onpointerdown: (e) => { if (e.pointerType !== 'touch') return; pressT = setTimeout(() => { pressed = true; c.struck = !c.struck; onChange?.(q); drawChoices(); }, 550); },
          onpointerup: () => clearTimeout(pressT), onpointercancel: () => clearTimeout(pressT), onpointerleave: () => clearTimeout(pressT),
        }, h('b', null, c.label + '.'), mathEl(c.text, 'span', '', pm),
          revealed && mode === 'review' && c.first && !c.picked ? h('span', { class: 'tiny mute', style: 'margin-left:auto' }, 'first answer') : null)));
      });
    };
    drawChoices();
    el.append(ol, h('p', { class: 'tiny mute' }, 'Long-press (phone), right-click or Alt+click a choice to cross it out.'));
  }
  return el;
}

/** Segmented control. opts: [[value, label]] */
export function segmented(opts, value, onPick, cls = '') {
  return h('div', { class: 'seg ' + cls, role: 'tablist' }, opts.map(([v, l]) => h('button', { role: 'tab', 'aria-selected': String(v === value), class: v === value ? 'on' : '', onclick: () => onPick(v) }, l)));
}
/** Chip group bound to obj[key]. */
export function chipRow(opts, obj, key, tone = '', onChange) {
  const row = h('div', { class: 'row' });
  const paint = () => {
    clear(row);
    for (const [v, label] of opts) row.append(h('button', { type: 'button', class: `chip ${tone} ${obj[key] === v ? 'on' : ''}`, onclick: () => { obj[key] = v; paint(); onChange?.(v); } }, label));
  };
  paint(); return row;
}

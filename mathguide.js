// Maths syntax guide (what plain maths turns into), a live converter, and the insert menu with □ tab stops.
// Every example is compiled live by the same compiler the app uses, so the guide can't drift from reality.
import { h, clear, toast } from './core.js';
import { toLatex, compileField } from './mathc.js';

export const SYNTAX = [
  { group: 'Basics', rows: [
    ['x^2 + 3x - 1', 'powers with ^; 3x needs no *'],
    ['x^(n+1)', 'brackets around a longer power'],
    ['e^-x^2', 'stacked powers work'],
    ['x_n', 'subscript with _'],
    ['a_(i,j)', 'longer subscript in brackets'],
    ['2 * 3', '* becomes a centred dot'],
    ['+-sqrt(b^2 - 4ac)', '+- is ±'],
    ['n!', 'factorial'],
    ["f'(x)", 'prime'],
  ] },
  { group: 'Fractions', rows: [
    ['a/b', 'a fraction'],
    ['sin(x)/x', 'a function call stays whole'],
    ['1/(1+x)', 'brackets make the bottom'],
    ['1/2x', 'no space: one over 2x'],
    ['1/2 x', 'space: a half times x'],
    ['-b/(2a)', 'negative fraction'],
  ] },
  { group: 'Roots, brackets, matrices', rows: [
    ['sqrt(x^2 + 1)', 'square root'],
    ['|x - 1|', 'absolute value (or abs(x))'],
    ['floor(x) <= ceil(x)', 'floor, ceil (also norm(v))'],
    ['n choose k', 'binomial coefficient'],
    ['[[a, b], [c, d]]', 'matrix, row by row'],
    ['vec v + hat i', 'vec, hat, bar, dot, tilde'],
  ] },
  { group: 'Calculus', rows: [
    ['lim x->0 sin x / x', 'limit: lim, variable, ->, target'],
    ['lim x->0+ ln x', 'one-sided limit (0+ or 0-)'],
    ['lim x->inf (1 + 1/x)^x', 'inf or oo is ∞'],
    ['lim_(n->inf) a_n', 'the underscore form works too'],
    ['d/dx x^2', 'derivative'],
    ['dy/dx', 'Leibniz notation'],
    ['d^2y/dx^2', 'second derivative'],
    ['partial f / partial x', 'partial derivative'],
    ['int_0^1 x^2 dx', 'definite integral (dx gets a thin space)'],
    ['int from a to b f(x) dx', 'the same, in words'],
    ['sum i=1 to n i^2', 'sum: lower to upper'],
    ['sum_(k=0)^inf x^k / k!', 'the underscore form'],
    ['prod k=1 to n k', 'product'],
  ] },
  { group: 'Relations and logic', rows: [
    ['x <= 3, y >= 0, a != b', '<=  >=  !='],
    ['a ~= b', 'approximately'],
    ['x -> 0', 'tends to'],
    ['A => B', 'implies'],
    ['A <=> B', 'if and only if'],
    ['x |-> x^2', 'maps to'],
    ['a = b mod n', 'mod'],
    ['forall x exists y', 'quantifiers'],
  ] },
  { group: 'Sets and functions', rows: [
    ['x in RR', 'RR NN ZZ QQ CC are ℝ ℕ ℤ ℚ ℂ'],
    ['f: RR -> RR', 'function signature'],
    ['A subseteq B', 'subset, subseteq, cup, cap, notin'],
    ['x_1 + ... + x_n', '... is an ellipsis'],
    ['sin^2 x + cos^2 x = 1', 'function powers'],
    ['log_2 8 = 3', 'log base'],
  ] },
  { group: 'Greek and symbols', rows: [
    ['alpha, beta, theta, lambda, pi', 'spell the name (Delta, Sigma for capitals)'],
    ['2pi r', 'π next to a letter'],
    ['θ ∈ [0, 2π], x² ≤ 1', 'phone-keyboard symbols are understood'],
    ['partial, nabla, inf, emptyset', 'other named symbols'],
  ] },
];

export const TEMPLATES = [
  ['Fraction', '(□)/(□)'], ['Power', '□^(□)'], ['Root', 'sqrt(□)'], ['Abs', '|□|'],
  ['Limit', 'lim x->□ □'], ['Sum', 'sum i=□ to □ □'], ['Integral', 'int from □ to □ □ dx'], ['d/dx', 'd/dx □'],
  ['Partial', 'partial □ / partial □'], ['Choose', '□ choose □'], ['Matrix', '[[□, □], [□, □]]'], ['Vector', 'vec □'],
  ['Subscript', '□_(□)'], ['In ℝ', '□ in RR'], ['Maths in text', '$□$'],
];
export const SYMBOLS = ['π', 'θ', 'α', 'β', 'λ', 'μ', 'σ', 'Δ', '∞', '≤', '≥', '≠', '≈', '±', '→', '⇒', '⇔', '∈', '∂', '∑', '∫', '√', '²', '³'];

const render = (el, tex, display = false) => {
  if (window.katex) { try { window.katex.render(tex, el, { throwOnError: true, displayMode: display, strict: false }); return true; } catch (e) { el.textContent = String(e.message || e).replace(/^KaTeX parse error: /, ''); el.classList.add('err'); return false; } }
  el.textContent = tex; return true;
};
const texOf = (s) => { try { return toLatex(s); } catch (e) { return null; } };

/** Insert a template at the caret (replacing any selection) and select its first □. */
export function insertTemplate(ta, tpl) {
  const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
  const sel = ta.value.slice(a, b);
  let text = sel && tpl.includes('□') ? tpl.replace('□', sel) : tpl;
  if (a > 0 && /[A-Za-z0-9)\]]/.test(ta.value[a - 1]) && /^[A-Za-z(\[]/.test(text)) text = ' ' + text;
  ta.setRangeText(text, a, b, 'end');
  const box = ta.value.indexOf('□', a);
  if (box !== -1 && box < a + text.length) ta.setSelectionRange(box, box + 1);
  ta.focus();
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}
/** Tab: select the next □ (wrapping). Returns false when there is none. */
export function nextBox(ta, back = false) {
  const v = ta.value;
  if (!v.includes('□')) return false;
  let i = back ? v.lastIndexOf('□', Math.max(0, ta.selectionStart - 1)) : v.indexOf('□', ta.selectionEnd);
  if (i === -1) i = back ? v.lastIndexOf('□') : v.indexOf('□');
  ta.setSelectionRange(i, i + 1);
  return true;
}

// The maths field the person last typed in, so the guide can insert into it.
let lastField = null;
document.addEventListener('focusin', (e) => { if (e.target.matches?.('.la textarea')) lastField = e.target; });
export const targetField = () => (lastField?.isConnected ? lastField : null);

/** The insert menu: templates with □ boxes (Tab jumps between them) and symbols. */
export function insertMenu(getTa) {
  const pick = (tpl) => { const ta = getTa(); if (ta) insertTemplate(ta, tpl); };
  return h('div', { class: 'insert-menu' },
    h('div', { class: 'row tight' }, TEMPLATES.map(([label, tpl]) => h('button', { type: 'button', class: 'chip', title: tpl, onmousedown: (e) => e.preventDefault(), onclick: () => pick(tpl) }, label))),
    h('div', { class: 'row tight sym' }, SYMBOLS.map((s) => h('button', { type: 'button', class: 'chip', onmousedown: (e) => e.preventDefault(), onclick: () => pick(s) }, s))),
    h('p', { class: 'tiny mute' }, 'Tab jumps to the next □. Select text first to wrap it.'));
}

/** "Σ Insert" link that opens the insert menu under it. */
function menuToggle(getTa) {
  const menu = h('div', { hidden: true });
  return h('div', null, h('button', { type: 'button', class: 'link small', onmousedown: (e) => e.preventDefault(), onclick: () => { if (!menu.childNodes.length) menu.append(insertMenu(getTa)); menu.hidden = !menu.hidden; } }, 'Σ Insert a template or symbol'), menu);
}
/** Live converter: type plain maths, see the LaTeX and how it renders. */
export function playground(initial = 'lim x->0 sin x / x') {
  const ta = h('textarea', { rows: 2, class: 'mono', value: initial, 'aria-label': 'Plain maths to convert', spellcheck: false });
  const out = h('div', { class: 'math pv big' });
  const code = h('code', { class: 'tex-code' });
  const note = h('p', { class: 'tiny mute' });
  const upd = () => {
    const v = ta.value.trim();
    clear(out); clear(code); out.classList.remove('err');
    if (!v) { note.textContent = ''; return; }
    // A sentence goes through the prose detector; a bare expression through the parser.
    const sentence = /\s[a-z]{3,}\s/i.test(' ' + v + ' ') && !/^(lim|sum|int|prod|sin|cos|tan|log|ln|sqrt|d\/d|partial|vec|hat|floor|ceil|forall)\b/.test(v) || /\$|\\\(/.test(v);
    let tex;
    if (sentence) {
      tex = compileField(v);
      code.textContent = tex;
      out.textContent = tex;
      window.renderMathInElement?.(out, { delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }], throwOnError: false });
      note.textContent = tex === v ? 'Read as text: no maths found. Wrap the maths in $…$ to force it.' : 'Read as a sentence: only the maths parts were converted.';
      return;
    }
    tex = texOf(v);
    if (tex == null) { out.classList.add('err'); out.textContent = 'Couldn’t read that — check brackets.'; note.textContent = ''; return; }
    code.textContent = tex;
    render(out, tex, true);
    note.textContent = 'Alt+M in any field converts like this; the field keeps what you typed until you do.';
  };
  ta.addEventListener('input', upd);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Tab' && nextBox(ta, e.shiftKey)) e.preventDefault(); });
  upd();
  const wrap = h('div', { class: 'stack playground' },
    h('span', { class: 'lbl' }, 'Try it: type plain maths'), ta,
    out,
    menuToggle(() => ta),
    h('div', { class: 'row between' }, h('span', { class: 'tiny mute' }, 'LaTeX'), h('button', { type: 'button', class: 'link small', onclick: async () => { try { await navigator.clipboard.writeText(code.textContent); toast('LaTeX copied.'); } catch { toast('Select the code and copy it.'); } } }, 'Copy LaTeX')),
    code, note);
  wrap.textarea = ta;
  wrap.set = (v) => { ta.value = v; upd(); ta.focus(); };
  return wrap;
}

/**
 * The guide: every row shows what you type, how it renders and the LaTeX it becomes.
 * onPick(text) is called when a row's "Use" is pressed.
 */
export function syntaxGuide({ filter = '', onPick, compact = false } = {}) {
  const f = filter.trim().toLowerCase();
  const box = h('div', { class: 'syntax' });
  for (const g of SYNTAX) {
    const rows = g.rows.filter(([inp, note]) => !f || (inp + ' ' + note + ' ' + g.group).toLowerCase().includes(f) || (texOf(inp) || '').toLowerCase().includes(f));
    if (!rows.length) continue;
    box.append(h('h3', null, g.group));
    const tb = h('div', { class: 'syn-rows' });
    for (const [inp, note] of rows) {
      const tex = texOf(inp);
      const shown = h('span', { class: 'syn-out' });
      if (tex != null) render(shown, '\\displaystyle ' + tex); else shown.textContent = '—';
      tb.append(h('div', { class: 'syn-row' },
        h('code', { class: 'syn-in' }, inp),
        shown,
        compact ? null : h('code', { class: 'syn-tex tiny' }, tex ?? ''),
        h('span', { class: 'tiny mute syn-note' }, note),
        onPick ? h('button', { type: 'button', class: 'link small', onclick: () => onPick(inp) }, 'Use') : null));
    }
    box.append(tb);
  }
  if (!box.childNodes.length) box.append(h('p', { class: 'small mute' }, 'Nothing matches. Try “limit”, “sum”, “matrix” or “≤”.'));
  box.append(h('h3', null, 'Rules worth knowing'),
    h('ul', { class: 'small rules-list' },
      h('li', null, 'In a sentence, maths is found automatically but carefully — “x-axis”, “and/or”, “p. 294” stay words. If a bit isn’t picked up, wrap it in ', h('code', null, '$…$'), '.'),
      h('li', null, 'Anything already in LaTeX (with a backslash, like ', h('code', null, '\\frac{a}{b}'), ') is left alone, so converting twice is safe.'),
      h('li', null, h('b', null, 'Alt+M'), ' converts the selection (or the whole field) for good; until then the preview just shows it.'),
      h('li', null, 'Type ', h('code', null, '\\'), ' then a name (', h('code', null, '\\frac'), ', ', h('code', null, '\\lim'), ', ', h('code', null, '\\sum'), ') for LaTeX snippets; Tab moves between the gaps.'),
      h('li', null, 'In a maths idea’s move, ', h('code', null, '[[ ]]'), ' around one step makes it the hidden part of the cloze.'),
      h('li', null, 'Exported to Anki as ', h('code', null, '\\( \\)'), ' (Anki’s MathJax ignores $…$).')));
  return box;
}

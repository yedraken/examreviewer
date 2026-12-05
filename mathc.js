// Plain maths → LaTeX. A real tokeniser and recursive-descent parser, plus conservative
// detection of maths inside prose. Anything that already contains a backslash command is left alone,
// so converting twice changes nothing.

const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
  'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega'];
const FN = ['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'det', 'max', 'min', 'gcd', 'deg', 'dim', 'ker', 'arg', 'Pr'];
const BIG = { sum: '\\sum', prod: '\\prod', int: '\\int', iint: '\\iint', oint: '\\oint', lim: '\\lim' };
const WORDS = { inf: '\\infty', infty: '\\infty', infinity: '\\infty', oo: '\\infty', partial: '\\partial', nabla: '\\nabla', emptyset: '\\emptyset', forall: '\\forall', exists: '\\exists',
  RR: '\\mathbb{R}', NN: '\\mathbb{N}', ZZ: '\\mathbb{Z}', QQ: '\\mathbb{Q}', CC: '\\mathbb{C}', degrees: '^\\circ', hbar: '\\hbar', ell: '\\ell' };
/** Relation words: x in RR, A subseteq B. */
const REL_WORDS = { in: '\\in', notin: '\\notin', subset: '\\subset', subseteq: '\\subseteq', supset: '\\supset', cup: '\\cup', cap: '\\cap', times: '\\times', mod: '\\bmod', divides: '\\mid' };
const ACCENTS = { vec: '\\vec', hat: '\\hat', bar: '\\overline', dot: '\\dot', ddot: '\\ddot', tilde: '\\tilde' };
const BRACKET_FN = { floor: ['\\lfloor ', ' \\rfloor'], ceil: ['\\lceil ', ' \\rceil'], norm: ['\\left\\| ', ' \\right\\|'] };
/** Words that end an expression part instead of joining it (sum i=1 to n). */
const STOP = new Set(['to', 'from', 'choose']);
const KNOWN_WORDS = new Set([...GREEK, ...FN, ...Object.keys(BIG), ...Object.keys(WORDS), ...Object.keys(ACCENTS), ...Object.keys(BRACKET_FN), 'sqrt', 'abs']);

const UNI = {
  '−': '-', '–': '-', '—': '-', '×': '*', '·': '*', '⋅': '*', '÷': '/', '≤': '<=', '⩽': '<=', '≥': '>=', '⩾': '>=', '≠': '!=', '→': '->', '⟶': '->',
  '⇒': '=>', '⟹': '=>', '⇔': '<=>', '⟺': '<=>', '↦': '|->', '≈': '~=', '±': '+-', '∞': ' inf ', '√': 'sqrt', '∑': 'sum', '∫': 'int', '∏': 'prod',
  '∂': 'partial', '∇': 'nabla', '∈': '\\in ', '∉': '\\notin ', '⊂': '\\subset ', '⊆': '\\subseteq ', '∪': '\\cup ', '∩': '\\cap ', '∀': '\\forall ', '∃': '\\exists ',
  '∅': '\\emptyset ', '°': '^\\circ ', '□': '\\square ', '…': '\\ldots ', 'ℝ': ' RR ', 'ℕ': ' NN ', 'ℤ': ' ZZ ', 'ℚ': ' QQ ', 'ℂ': ' CC ', '‘': "'", '’': "'", '“': '"', '”': '"', '∘': '\\circ ', '≡': '\\equiv ', '∼': '~',
  'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'ε': 'epsilon', 'ζ': 'zeta', 'η': 'eta', 'θ': 'theta', 'ι': 'iota', 'κ': 'kappa', 'λ': 'lambda', 'μ': 'mu',
  'ν': 'nu', 'ξ': 'xi', 'π': 'pi', 'ρ': 'rho', 'σ': 'sigma', 'τ': 'tau', 'φ': 'phi', 'ϕ': 'phi', 'χ': 'chi', 'ψ': 'psi', 'ω': 'omega',
  'Γ': 'Gamma', 'Δ': 'Delta', 'Θ': 'Theta', 'Λ': 'Lambda', 'Ξ': 'Xi', 'Π': 'Pi', 'Σ': 'Sigma', 'Φ': 'Phi', 'Ψ': 'Psi', 'Ω': 'Omega',
};
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+', 'ⁿ': 'n' };
const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₙ': 'n', 'ᵢ': 'i' };
const UNI_RE = new RegExp('[' + Object.keys(UNI).join('').replace(/[\]\\^-]/g, '\\$&') + ']', 'g');

export function normalise(s) {
  return String(s)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿ]+/g, (m) => '^' + (m.length > 1 ? '(' + [...m].map((c) => SUP[c]).join('') + ')' : SUP[m]))
    .replace(/[₀₁₂₃₄₅₆₇₈₉ₙᵢ]+/g, (m) => '_' + (m.length > 1 ? '(' + [...m].map((c) => SUB[c]).join('') + ')' : SUB[m]))
    .replace(UNI_RE, (c) => (/[a-zA-Z]/.test(UNI[c][0]) && UNI[c].length > 1 ? ' ' + UNI[c] + ' ' : UNI[c]))
    .replace(/ {2,}/g, ' ');
}

// ───────── tokeniser ─────────
const OPS = ['<=>', '|->', '=>', '->', '<=', '>=', '!=', '~=', ':=', '+-', '==', '<-'];
function tokenise(src) {
  const s = normalise(src);
  const out = [];
  let i = 0;
  while (i < s.length) {
    const sp = /\s/.test(s[i]);
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    const before = sp || (out.length === 0);
    const c = s[i];
    let m;
    if ((m = /^\\[a-zA-Z]+|^\\[{}|,;! ]/.exec(s.slice(i)))) { out.push({ t: 'cmd', v: m[0], sp: before }); i += m[0].length; continue; }
    if (s.startsWith('...', i)) { out.push({ t: 'cmd', v: '\\ldots', sp: before }); i += 3; continue; }
    if ((m = /^\d+(?:\.\d+)?/.exec(s.slice(i)))) { out.push({ t: 'num', v: m[0], sp: before }); i += m[0].length; continue; }
    if ((m = /^[A-Za-z]+/.exec(s.slice(i)))) { out.push({ t: 'id', v: m[0], sp: before }); i += m[0].length; continue; }
    const op = OPS.find((o) => s.startsWith(o, i));
    if (op) { out.push({ t: 'op', v: op, sp: before }); i += op.length; continue; }
    out.push({ t: '()[]{}'.includes(c) ? c : '+-*/^_=<>|,!\'~:.;"'.includes(c) ? 'op' : 'other', v: c, sp: before });
    i++;
  }
  return out;
}

// ───────── parser ─────────
const REL = { '=': '=', '==': '=', '<': '<', '>': '>', '<=': '\\le', '>=': '\\ge', '!=': '\\neq', '~=': '\\approx', '->': '\\to', '<-': '\\leftarrow', '=>': '\\implies', '<=>': '\\iff', '|->': '\\mapsto', ':=': ':=', '~': '\\sim', ':': ':' };
const node = (tex, kind = 'atom', inner) => ({ tex, kind, inner });
const strip = (n) => (n.kind === 'paren' ? n.inner : n.tex);
/** Join without a space, except where a command would run into a letter (\pi r, not \pir). */
const cat = (a, b) => (/\\[a-zA-Z]+$/.test(a) && /^[a-zA-Z]/.test(b) ? a + ' ' + b : a + b);

class Parser {
  constructor(tokens) { this.k = tokens; this.i = 0; }
  peek(o = 0) { return this.k[this.i + o]; }
  next() { return this.k[this.i++]; }
  is(v, o = 0) { const t = this.peek(o); return !!t && t.v === v && (t.t === 'op' || t.t === v); }
  expect(v) { if (!this.is(v)) throw new Error(`expected ${v}`); return this.next(); }
  startsOperand(t) { return !!t && (t.t === 'num' || (t.t === 'id' && !REL_WORDS[t.v] && !STOP.has(t.v)) || t.t === 'cmd' || t.t === '(' || t.t === '[' || (t.t === 'op' && t.v === '|' && !this.inAbs)); }

  all() {
    const parts = [this.rel()];
    while (this.peek()) {
      const t = this.peek();
      if (t.v === ',' || t.v === ';') { this.next(); parts.push(t.v + ' '); parts.push(this.rel()); }
      else if (t.t === ')' || t.t === ']' || t.t === '}') throw new Error('unbalanced ' + t.v);
      else if (t.v === '.' && this.i === this.k.length - 1) { this.next(); parts.push('.'); }
      else throw new Error('unexpected ' + t.v);
    }
    return parts.map((p) => (typeof p === 'string' ? p : p.tex)).join('');
  }
  rel() {
    let left = this.add();
    const out = [left.tex];
    for (;;) {
      const t = this.peek();
      if (t && t.t === 'id' && REL_WORDS[t.v]) { this.next(); out.push(' ' + REL_WORDS[t.v] + ' '); out.push(this.add().tex); continue; }
      if (!t || t.t !== 'op' || !(t.v in REL)) break;
      if (t.v === ':' && !this.is('=', 1)) { if (!this.peek(1)) break; this.next(); out.push(' \\colon '); out.push(this.add().tex); continue; }
      this.next();
      out.push(' ' + REL[t.v] + ' ');
      out.push(this.add().tex);
    }
    return out.length === 1 ? left : node(out.join(''), 'expr');
  }
  add() {
    let left = this.mul();
    const out = [left.tex];
    for (;;) {
      const t = this.peek();
      if (!t || t.t !== 'op' || !['+', '-', '+-'].includes(t.v)) break;
      this.next();
      out.push(t.v === '+-' ? ' \\pm ' : ` ${t.v} `);
      out.push(this.mul().tex);
    }
    return out.length === 1 ? left : node(out.join(''), 'expr');
  }
  mul() {
    let left = this.frac();
    const out = [left.tex];
    for (;;) {
      const t = this.peek();
      if (t && t.t === 'op' && t.v === '*') { this.next(); out.push(' \\cdot '); out.push(this.frac().tex); continue; }
      if (t && t.t === 'id' && t.v === 'choose') { this.next(); const top = out.pop(); const bot = this.frac(); out.push(`\\binom{${top.replace(/^\((.*)\)$/, '$1')}}{${strip(bot)}}`); continue; }
      if (t && t.sp && t.t === 'id' && /^d[a-zA-Z]$/.test(t.v) && this.k.slice(0, this.i).some((x) => x.v === 'int' || x.v === 'iint' || x.v === 'oint')) { this.next(); out.push(` \\, d${t.v.slice(1)}`); continue; }
      if (t && t.sp && this.startsOperand(t)) { out.push(' '); out.push(this.frac().tex); continue; }
      break;
    }
    return out.length === 1 && out[0] === left.tex ? left : node(out.join(''), out.length === 1 ? 'atom' : 'expr');
  }
  frac() {
    if (this.is('-') && (this.peek(1)?.t === 'num' || this.peek(1)?.t === 'id')) {
      const save = this.i; this.next();
      const r = this.frac();
      if (r.kind === 'frac') return node('-' + r.tex, 'neg');
      this.i = save;
    }
    let n = this.tight();
    while (this.is('/')) {
      this.next();
      const d = this.tight();
      n = node(`\\frac{${strip(n)}}{${strip(d)}}`, 'frac');
    }
    return n;
  }
  tight() {
    let left = this.unary();
    const out = [left.tex];
    for (;;) {
      const t = this.peek();
      if (!t || t.sp || !this.startsOperand(t)) break;
      out.push(this.power().tex);
    }
    return out.length === 1 ? left : node(out.reduce(cat), 'term');
  }
  unary() {
    if (this.is('-')) { this.next(); return node('-' + this.unary().tex, 'neg'); }
    if (this.is('+-')) { this.next(); return node('\\pm ' + this.unary().tex, 'neg'); }
    if (this.is('+')) { this.next(); return this.unary(); }
    return this.power();
  }
  power() {
    const base = this.postfix();
    if (this.is('^')) {
      this.next();
      const e = this.exponent();
      return node(`${base.kind === 'frac' || base.kind === 'neg' ? `\\left(${base.tex}\\right)` : base.tex}^{${e}}`, 'pow');
    }
    return base;
  }
  exponent() {
    if (this.is('-')) { this.next(); return '-' + this.exponent(); }
    if (this.is('+')) { this.next(); return '+' + this.exponent(); }
    const b = this.postfix();
    if (this.is('^')) { this.next(); return `${b.tex}^{${this.exponent()}}`; }
    return strip(b);
  }
  script() {
    const t = this.peek();
    if (!t) throw new Error('missing script');
    if (t.t === '(' || t.t === '{') { this.next(); const parts = [this.rel().tex]; while (this.is(',')) { this.next(); parts.push(this.rel().tex); } this.expect(t.t === '(' ? ')' : '}'); return parts.join(', '); }
    if (this.is('-')) { this.next(); return '-' + this.script(); }
    return this.primary().tex;
  }
  postfix() {
    let p = this.primary();
    for (;;) {
      const t = this.peek();
      if (!t || t.sp) break;
      if (t.v === '!' && !(this.is('=', 1) && !this.peek(1).sp)) { this.next(); p = node(p.tex + '!', 'atom'); continue; }
      if (t.v === "'") { this.next(); p = node(p.tex + "'", 'atom'); continue; }
      if (t.v === '_') { this.next(); p = node(`${p.tex}_{${this.script()}}`, 'atom'); continue; }
      break;
    }
    return p;
  }
  group(open) {
    const close = { '(': ')', '[': ']', '{': '}' }[open];
    const saveAbs = this.inAbs; this.inAbs = false;
    const inner = this.rel();
    const parts = [inner.tex];
    while (this.is(',')) { this.next(); parts.push(', ' + this.rel().tex); }
    this.inAbs = saveAbs;
    this.expect(close);
    return parts.join('');
  }
  /** [[a, b], [c, d]] → pmatrix (the first [ is already read). */
  matrix() {
    const rows = [];
    for (;;) {
      this.expect('[');
      const cells = [this.rel().tex];
      while (this.is(',')) { this.next(); cells.push(this.rel().tex); }
      this.expect(']');
      rows.push(cells.join(' & '));
      if (this.is(',')) { this.next(); continue; }
      break;
    }
    this.expect(']');
    return node(`\\begin{pmatrix} ${rows.join(' \\\\ ')} \\end{pmatrix}`);
  }
  /** lim x->0, lim (x->0), lim_(x->0); targets like 0+, 0^-, inf. */
  limitBelow() {
    const save = this.i;
    try {
      const paren = this.is('(') || this.peek()?.t === '(';
      if (paren) this.next();
      const v = this.next();
      if (!v || v.t !== 'id' || !this.is('->')) throw 0;
      this.next();
      let target = this.is('-') ? (this.next(), '-' + this.postfix().tex) : this.postfix().tex;
      if (this.is('^') && (this.is('+', 1) || this.is('-', 1))) { this.next(); target += '^{' + this.next().v + '}'; }
      else if ((this.is('+') || this.is('-')) && !this.peek().sp && (!this.peek(1) || this.peek(1).sp)) target += '^{' + this.next().v + '}';
      if (paren) this.expect(')');
      return `_{${v.v} \\to ${target}}`;
    } catch { this.i = save; return null; }
  }
  /** sum i=1 to n, prod k=1 to n, int from 0 to 1, int 0 to 1. */
  rangeBelow() {
    const save = this.i;
    try {
      if (this.peek()?.t === 'id' && this.peek().v === 'from') this.next();
      const lo = this.rel().tex;
      if (!(this.peek()?.t === 'id' && this.peek().v === 'to')) throw 0;
      this.next();
      const hi = this.is('(') ? this.script() : this.exponent();
      return `_{${lo}}^{${hi}}`;
    } catch { this.i = save; return null; }
  }
  primary() {
    const t = this.next();
    if (!t) throw new Error('unexpected end');
    if (t.t === 'num') return node(t.v);
    if (t.t === 'cmd') return node(t.v);
    if (t.t === '(') { const inner = this.group('('); return node(`(${inner})`, 'paren', inner); }
    if (t.t === '[' && this.peek()?.t === '[') return this.matrix();
    if (t.t === '[') { const inner = this.group('['); return node(`[${inner}]`, 'paren', inner); }
    if (t.t === '{') { const inner = this.group('{'); return node(`\\{${inner}\\}`, 'atom'); }
    if (t.t === 'op' && t.v === '|' && !this.inAbs) {
      this.inAbs = true;
      const inner = this.rel();
      this.inAbs = false;
      if (!this.is('|')) throw new Error('unclosed |');
      this.next();
      return node(`\\left|${inner.tex}\\right|`);
    }
    if (t.t === 'id') return this.ident(t.v);
    throw new Error('unexpected ' + t.v);
  }
  ident(w) {
    if (w === 'sqrt') {
      if (this.peek()?.t === '(') { this.next(); return node(`\\sqrt{${this.group('(')}}`); }
      return node(`\\sqrt{${strip(this.postfix())}}`);
    }
    if (ACCENTS[w] && this.peek() && this.startsOperand(this.peek())) return node(`${ACCENTS[w]}{${strip(this.postfix())}}`);
    if (BRACKET_FN[w] && this.peek()?.t === '(') { this.next(); return node(BRACKET_FN[w][0] + this.group('(') + BRACKET_FN[w][1]); }
    if ((w === 'partial' || w === 'nabla') && this.peek() && this.startsOperand(this.peek()) && this.peek().t !== '(') {
      let tex = WORDS[w];
      if (this.is('^') ) { /* handled by power */ }
      return node(cat(tex + ' ', strip(this.postfix())).replace(/ {2,}/g, ' '));
    }
    if (w === 'abs' && this.peek()?.t === '(') { this.next(); return node(`\\left|${this.group('(')}\\right|`); }
    if (BIG[w]) {
      let tex = BIG[w];
      if (w === 'lim' && this.is('_') && !this.peek().sp && (this.peek(1)?.t === 'id' && this.is('->', 2))) { this.next(); const b = this.limitBelow(); if (b) return node(tex + b, 'big'); }
      for (let k = 0; k < 2; k++) {
        if (this.is('_') && !this.peek().sp) { this.next(); tex += `_{${this.script()}}`; }
        else if (this.is('^') && !this.peek().sp) { this.next(); tex += `^{${this.script()}}`; }
      }
      if (tex === BIG[w] && this.peek()) {
        const b = w === 'lim' ? this.limitBelow() : this.rangeBelow();
        if (b) tex += b;
      }
      return node(tex, 'big');
    }
    if (FN.includes(w)) {
      let tex = '\\' + w;
      if (w === 'log' && this.is('_') && !this.peek().sp) { this.next(); tex += `_{${this.script()}}`; }
      if (this.is('^') && !this.peek().sp) { this.next(); tex += `^{${this.exponent()}}`; }
      const nx = this.peek();
      if (nx?.t === '(' && !nx.sp) { this.next(); return node(`${tex}(${this.group('(')})`); }
      if (nx && this.startsOperand(nx)) return node(`${tex} ${this.power().tex}`);
      return node(tex);
    }
    if (GREEK.includes(w)) return node('\\' + w);
    if (WORDS[w]) return node(WORDS[w]);
    if (w.length >= 4) return node(`\\text{${w}}`);
    return node(w);
  }
}

/** Compile one plain-maths expression to LaTeX (no delimiters). Throws on malformed input. */
export function toLatex(src) {
  const s = String(src).trim();
  if (!s) return '';
  if (/\\[a-zA-Z]/.test(s) && !/[√π≤≥≠→⇒∞∑∫²³]/.test(s)) return s; // already LaTeX
  const p = new Parser(tokenise(s));
  return p.all().replace(/\s+/g, ' ').replace(/\s+([,;])/g, '$1').trim();
}

// ───────── maths inside prose ─────────
const OP_CHUNK = /^(=|==|<|>|<=|>=|!=|~=|->|=>|<=>|\|->|\+|-|\*|\/|\+-|:=|[≤≥≠→⇒⇔↦≈±×÷·−∈⊂⊆∪∩])$/;
const MATHY = /[=<>^_*/+|!~≤≥≠→⇒⇔↦≈±×÷·−√π∞∑∫∏∂∇∈∉⊂⊆∪∩∀∃²³¹⁰⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/;
const FN_CALL = new RegExp(`^(${[...FN, 'sqrt', 'abs', ...Object.keys(BRACKET_FN)].join('|')})\\(.*\\)$`);
/** Words that start a maths run when followed by maths (sin x, lim x->0, sum i=1 to n, hat i). */
const FNLIKE = (w) => FN.includes(w) || !!BIG[w] || !!ACCENTS[w];
const SETWORD = /^(RR|NN|ZZ|QQ|CC|[A-Z])$/;
function classify(raw) {
  const c = raw;
  if (!c) return 'P';
  if (/\\[a-zA-Z]/.test(c)) return 'L';
  if (/^\$\d/.test(c)) return 'P';                                            // $5
  if (/^[A-Za-z]{2,}(?:-[A-Za-z]{2,})+$/.test(c)) return 'P';                  // Cauchy-Schwarz, AM-GM, edge-case
  if (/^[A-Za-z]-[A-Za-z]{3,}$/.test(c)) return 'P';                           // x-axis
  if (/^[A-Za-z]{2,}\/[A-Za-z]{2,}$/.test(c) && !FN.includes(c.split('/')[0])) return 'P'; // and/or
  if (/^(p|pp|pg|ch|sec|eq|fig|no|vol|ex)\.$/i.test(c)) return 'P';            // p.
  if (OP_CHUNK.test(c)) return 'O';
  if (/^\d+(\.\d+)?$/.test(c) || /^[A-Za-z]$/.test(c) || KNOWN_WORDS.has(c) || /^[α-ωΑ-Ω]$/.test(c)) return 'A';
  if (/^d[a-z]$/.test(c)) return 'D';                                          // dx, du (differentials)
  if (MATHY.test(c) || FN_CALL.test(c)) return 'M';
  if (/^[A-Za-z]\([^()]*\)$/.test(c)) return 'M';                              // f(x)
  if (/^\d+[A-Za-z]$|^[A-Za-z]\d+$/.test(c)) return 'M';                       // 2x, x2
  if (/^[A-Za-z0-9()]+-[A-Za-z0-9(]+$/.test(c) && /(^|-)([0-9]|[A-Za-z](?![A-Za-z]))/.test(c)) return 'M'; // x-1, n-1, 2-x
  return 'P';
}
/** Split leading "(" / trailing ")" and punctuation that belong to the sentence, not the maths. */
function trimChunk(c) {
  let pre = '', post = '';
  for (;;) {
    const open = (c.match(/\(/g) || []).length, close = (c.match(/\)/g) || []).length;
    if (/[,;:?]$/.test(c) || (/\.$/.test(c) && !/\d\.$/.test(c.slice(-3)) && c.length > 1) || (/\.$/.test(c) && /\d\.$/.test(c))) { post = c.slice(-1) + post; c = c.slice(0, -1); continue; }
    if (c.endsWith(')') && close > open) { post = ')' + post; c = c.slice(0, -1); continue; }
    if (c.startsWith('(') && open > close) { pre += '('; c = c.slice(1); continue; }
    if (/^["'“‘]/.test(c)) { pre += c[0]; c = c.slice(1); continue; }
    if (/["'”’]$/.test(c) && !/[A-Za-z0-9)]'$/.test(c)) { post = c.slice(-1) + post; c = c.slice(0, -1); continue; }
    break;
  }
  return { pre, core: c, post };
}

/** A bracket that starts a word and is glued to maths when it closes: (1 - cos x)/x^2, (a + b)^2, (n + 1)!. */
function closesIntoMaths(seg, i) {
  let d = 0;
  for (let k = i; k < seg.length && k < i + 120; k++) {
    if (seg[k] === '(') d++;
    else if (seg[k] === ')' && --d === 0) return /^[/^_!'*]/.test(seg.slice(k + 1)) && /[=+\-*/^<>]/.test(seg.slice(i, k));
    else if (seg[k] === '\n') return false;
  }
  return false;
}
/** Split on whitespace, except inside a bracket opened straight after a name (sqrt(a^2 - x^2), f(x + 1)) or glued to maths after it closes. */
function splitWords(seg) {
  const out = []; let cur = '', ws = '', depth = 0;
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (/\s/.test(c) && depth === 0) { ws += c; continue; }
    if (ws) { out.push(cur, ws); cur = ''; ws = ''; }
    if (c === '(' && (depth > 0 || /[A-Za-z0-9_^]$/.test(cur) || (cur === '' && closesIntoMaths(seg, i)))) depth++;
    else if (c === ')' && depth > 0) depth--;
    cur += c;
  }
  out.push(cur, ws);
  return out;
}

function compilePlain(seg, report) {
  if (/\\[a-zA-Z]/.test(seg)) return seg; // finished LaTeX: leave alone
  const parts = splitWords(seg); // words and whitespace, alternating
  const words = [];
  for (let i = 0; i < parts.length; i += 2) {
    const { pre, core, post } = trimChunk(parts[i]);
    words.push({ pre, core, post, ws: parts[i + 1] || '', k: classify(core) });
  }
  // A "!" that ends a sentence is punctuation, not a factorial.
  words.forEach((w, i) => {
    const nx = words[i + 1];
    if (w.core.length > 1 && w.core.endsWith('!') && !w.post && (!nx || /^[A-Z]/.test(nx.pre + nx.core))) { w.core = w.core.slice(0, -1); w.post = '!' + w.post; w.k = classify(w.core); }
  });
  /** Is word j a connector word (to, choose, mod, in, subseteq…) between maths, for a run that starts at i? */
  const conn = (j, start) => {
    const a = words[j - 1], b = words[j], c = words[j + 1];
    if (!a || !b || !c || a.post || b.pre || b.post || c.pre || !['A', 'M'].includes(c.k) || !['A', 'M', 'O'].includes(a.k)) return false;
    if (b.core === 'to') return words.slice(start, j).some((w) => BIG[w.core] && w.core !== 'lim');
    if (b.core === 'in') return SETWORD.test(c.core);
    return b.core === 'choose' || (!!REL_WORDS[b.core] && b.core !== 'times' && j - 1 > start - 1);
  };
  const out = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    const startsRun = w.k === 'M' || (['A', 'D'].includes(w.k) && words[i + 1]?.k === 'O' && !w.post && !words[i + 1].pre) || (w.k === 'A' && FNLIKE(w.core) && words[i + 1] && ['A', 'M'].includes(words[i + 1].k)) || (['A', 'M'].includes(w.k) && conn(i + 1, i));
    if (!startsRun) { out.push(w.pre + w.core + w.post + w.ws); i++; continue; }
    let j = i, hasOp = words[i].k === 'O' || words[i].k === 'M';
    while (j + 1 < words.length && !words[j].post && !words[j + 1].pre) {
      if (conn(j + 1, i)) { words[j + 1].k = 'O'; hasOp = true; j++; continue; }
      const a = words[j], b = words[j + 1];
      if (words[j - 1]?.core === 'to' && words[j - 1].k === 'O' && ['A', 'M'].includes(b.k)) { j++; continue; }
      const ok = (hasOp && ((a.k === 'A' && b.k === 'M') || (a.k === 'M' && b.k === 'A' && b.core.length === 1))) || (['M', 'A', 'D'].includes(a.k) && b.k === 'O') || (a.k === 'O' && ['A', 'M', 'D'].includes(b.k)) || (a.k === 'M' && b.k === 'M') || (a.k === 'A' && FNLIKE(a.core) && ['A', 'M'].includes(b.k)) || (a.k === 'M' && b.k === 'A' && FNLIKE(b.core)) || (['M', 'A'].includes(a.k) && b.k === 'D');
      if (!ok) break;
      if (b.k === 'O') hasOp = true;
      j++;
    }
    while (j > i && words[j].k === 'O') j--;
    const run = words.slice(i, j + 1);
    if (run.every((r) => r.k === 'A' || r.k === 'D') && !(run.length > 1 && FNLIKE(run[0].core))) { out.push(w.pre + w.core + w.post + w.ws); i++; continue; }
    const text = run.map((r, k) => r.core + (k < run.length - 1 ? r.ws : '')).join('');
    try {
      const tex = toLatex(text);
      out.push(run[0].pre + `\\(${tex}\\)` + run[run.length - 1].post + run[run.length - 1].ws);
    } catch (e) {
      report?.push({ text, error: e.message });
      out.push(run.map((r) => r.pre + r.core + r.post + r.ws).join(''));
    }
    i = j + 1;
  }
  return out.join('');
}

const DELIM = /(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]+?\$\$)/;
/**
 * Compile a field that mixes prose, plain maths and LaTeX. Existing \( \), \[ \] and $$ $$ are kept;
 * $…$ becomes \( … \) (Anki doesn't read $). Safe to run twice.
 */
export function compileField(text, report) {
  if (!text) return text || '';
  return String(text).split(DELIM).map((seg, k) => {
    if (k % 2 === 1) return seg.startsWith('$$') ? `\\[${seg.slice(2, -2)}\\]` : seg;
    return convertDollars(seg).split(DELIM).map((s2, k2) => (k2 % 2 === 1 ? s2 : compilePlain(s2, report))).join('');
  }).join('');
}
/** $x^2$ → \( x^2 \); "$5 and $6" stays text (a math $ is not followed by a space, its closing $ not preceded by one or followed by a digit). */
export function convertDollars(s) {
  return s.replace(/\$(?=\S)([^$\n]*?\S)\$(?!\d)/g, (m, inner) => {
    if (/^\d[\d.,]*\s/.test(inner) && /\s[A-Za-z]{2,}\s/.test(' ' + inner + ' ')) return m;
    let tex;
    try { tex = toLatex(inner); } catch { tex = inner; }
    return `\\(${tex}\\)`;
  });
}

/** Compile a move, keeping its [[cloze]] markers and compiling inside them too. */
export const compileMove = (text, report) => String(text || '').split(/(\[\[[\s\S]+?\]\])/).map((p, k) => (k % 2 ? '[[' + compileField(p.slice(2, -2), report) + ']]' : compileField(p, report))).join('');

/** Anki: cloze ends at }}, so split it inside maths. */
export const ankiSafe = (s) => String(s || '').replace(/\}\}/g, '} }');

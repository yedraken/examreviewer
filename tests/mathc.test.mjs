import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLatex, compileField, ankiSafe } from '../mathc.js';

const cases = [
  ['sin(x)/x', '\\frac{\\sin(x)}{x}'],
  ['x^3/3!', '\\frac{x^{3}}{3!}'],
  ['e^-x^2', 'e^{-x^{2}}'],
  ['A => B', 'A \\implies B'],
  ['x |-> x^2', 'x \\mapsto x^{2}'],
  ['1/2x', '\\frac{1}{2x}'],
  ['1/2 x', '\\frac{1}{2} x'],
  ['(a+b)/c', '\\frac{a + b}{c}'],
  ['x <= 3', 'x \\le 3'],
  ['a != b', 'a \\neq b'],
  ['sqrt(x+1)', '\\sqrt{x + 1}'],
  ['|x - 1| < 2', '\\left|x - 1\\right| < 2'],
  ['x_1 + x_2', 'x_{1} + x_{2}'],
  ['a_(n-1)', 'a_{n - 1}'],
  ['sin^2(x) + cos^2(x) = 1', '\\sin^{2}(x) + \\cos^{2}(x) = 1'],
  ['lim_(x->0) sin(x)/x = 1', '\\lim_{x \\to 0} \\frac{\\sin(x)}{x} = 1'],
  ['sum_(i=1)^n i = n(n+1)/2', '\\sum_{i = 1}^{n} i = \\frac{n(n + 1)}{2}'],
  ['πr²', '\\pi r^{2}'],
  ['x ≤ 3', 'x \\le 3'],
  ['2 − x', '2 - x'],
  ['f(x) = x^2 + 1', 'f(x) = x^{2} + 1'],
  ['int_0^1 x dx', '\\int_{0}^{1} x \\, dx'],
  ['n! / (k!(n-k)!)', '\\frac{n!}{k!(n - k)!}'],
  ['e^(i pi) + 1 = 0', 'e^{i \\pi} + 1 = 0'],
];
test('toLatex', () => { for (const [i, o] of cases) assert.equal(toLatex(i), o, i); });

const prose = [
  ['Cauchy-Schwarz', 'Cauchy-Schwarz'], ['AM-GM', 'AM-GM'], ['the x-axis', 'the x-axis'], ['and/or', 'and/or'],
  ['see p. 294', 'see p. 294'], ['costs $5 and $6', 'costs $5 and $6'], ['an edge-case', 'an edge-case'],
  ['Let a be positive', 'Let a be positive'],
];
test('prose stays prose', () => { for (const [i, o] of prose) assert.equal(compileField(i), o, i); });

test('maths in prose', () => {
  assert.equal(compileField('a = b'), '\\(a = b\\)');
  assert.equal(compileField('Use sin(x)/x -> 1 as x -> 0.'), 'Use \\(\\frac{\\sin(x)}{x} \\to 1\\) as \\(x \\to 0\\).');
  assert.equal(compileField('If f(x) = x^2 + 1 for x > 0, then'), 'If \\(f(x) = x^{2} + 1\\) for \\(x > 0\\), then');
  assert.equal(compileField('the root is $x^2$ here'), 'the root is \\(x^{2}\\) here');
  assert.equal(compileField('substitute u = x^2 (so du = 2x dx)'), 'substitute \\(u = x^{2}\\) (so \\(du = 2x dx\\))');
  assert.equal(compileField('check n-1 terms'), 'check \\(n-1\\) terms'.replace('n-1', 'n - 1'));
});

test('idempotent', () => {
  for (const s of ['Use sin(x)/x -> 1 as x -> 0.', '\\forall x \\to y', 'a = b and e^-x^2', 'costs $5 and $6', 'x |-> x^2']) {
    const once = compileField(s); assert.equal(compileField(once), once, s);
  }
  assert.equal(compileField('\\forall x \\to y'), '\\forall x \\to y');
});

test('anki safe', () => assert.equal(ankiSafe('\\frac{a}{b^{2}}'), '\\frac{a}{b^{2} }'));

import { createRequire } from 'node:module';
const katex = (() => { try { return createRequire(import.meta.url)('katex'); } catch { return null; } })();
test('every compiled case renders in KaTeX', { skip: !katex && 'npm install katex to run' }, () => {
  const extra = ['x² + y² = r²', 'θ ∈ [0, 2π]', "f'(x) = 2x", 'a/b/c', '|x| <= 1', '-1/2 x', 'n! / (k!(n-k)!)', 'x -> inf', 'e^x - 1 ~= x', 'lim_(x->0) sin(x)/x = 1'];
  for (const s of [...cases.map((c) => c[0]), ...extra]) katex.renderToString(toLatex(s), { throwOnError: true });
});
test('negative fraction', () => assert.equal(toLatex('-1/2'), '-\\frac{1}{2}'));
test('bracketed spaces and sentence !', () => {
  assert.equal(compileField('substitute x = a sin(t).'), 'substitute \\(x = a \\sin(t)\\).');
  assert.equal(compileField('needs x > 0!'), 'needs \\(x > 0\\)!');
  assert.equal(compileField('has sqrt(a^2 - x^2), so'), 'has \\(\\sqrt{a^{2} - x^{2}}\\), so');
});

test('v6 syntax', () => {
  const cases = [
    ['lim x->0 sin x / x', '\\lim_{x \\to 0} \\frac{\\sin x}{x}'],
    ['lim (x->0) f(x)', '\\lim_{x \\to 0} f(x)'],
    ['lim x->0+ ln x', '\\lim_{x \\to 0^{+}} \\ln x'],
    ['lim x->inf f(x)', '\\lim_{x \\to \\infty} f(x)'],
    ['sum i=1 to n i^2', '\\sum_{i = 1}^{n} i^{2}'],
    ['int from 0 to 1 x dx', '\\int_{0}^{1} x \\, dx'],
    ['n choose k', '\\binom{n}{k}'],
    ['x in RR', 'x \\in \\mathbb{R}'],
    ['vec v', '\\vec{v}'],
    ['partial f / partial x', '\\frac{\\partial f}{\\partial x}'],
    ['[[a,b],[c,d]]', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}'],
    ['a_(i,j)', 'a_{i, j}'],
    ['floor(x)', '\\lfloor x \\rfloor'],
    ['x_1 + ... + x_n', 'x_{1} + \\ldots + x_{n}'],
  ];
  for (const [a, b] of cases) assert.strictEqual(toLatex(a), b, a);
  for (const p of ['I went to the shop to buy n items.', 'We choose a team.', 'Let a be positive and x in the set.', 'go from a to b'])
    assert.strictEqual(compileField(p), p, p);
  assert.strictEqual(compileField('The trick: sum i=1 to n i = n(n+1)/2 always.'), 'The trick: \\(\\sum_{i = 1}^{n} i = \\frac{n(n + 1)}{2}\\) always.');
});
test('v6 renders in KaTeX', { skip: !katex && 'npm install katex to run' }, () => {
  for (const s of ['lim x->0 sin x / x', 'lim x->0+ ln x', 'sum i=1 to n i^2', 'int from 0 to 1 x dx', 'n choose k', 'x in RR', 'vec v', 'hat i + hat j', 'partial f / partial x', '[[a,b],[c,d]]', 'a_(i,j)', 'floor(x) <= x', 'ceil(x)', 'norm(v)', 'x_1 + ... + x_n', 'a = b mod n', 'f: RR -> RR', 'forall x exists y', 'A subseteq B', 'sqrt(□)/□', 'd^2y/dx^2 + y = 0'])
    katex.renderToString(toLatex(s), { throwOnError: true });
});

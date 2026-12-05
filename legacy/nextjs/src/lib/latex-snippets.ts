/**
 * Backslash autocomplete snippets. `$1`, `$2`… mark tab stops; most stops sit inside `{}`,
 * so Tab jumps to the next empty `{}` after inserting.
 */
export const LATEX_SNIPPETS: { trigger: string; body: string }[] = [
  ['frac', '\\frac{$1}{$2}'], ['dfrac', '\\dfrac{$1}{$2}'], ['sqrt', '\\sqrt{$1}'], ['nthroot', '\\sqrt[$1]{$2}'],
  ['sum', '\\sum_{i=$1}^{$2}'], ['prod', '\\prod_{i=$1}^{$2}'], ['int', '\\int_{$1}^{$2}'], ['iint', '\\iint_{$1}'],
  ['oint', '\\oint_{$1}'], ['lim', '\\lim_{x \\to $1}'], ['limsup', '\\limsup_{n \\to \\infty}'], ['liminf', '\\liminf_{n \\to \\infty}'],
  ['binom', '\\binom{$1}{$2}'], ['vec', '\\vec{$1}'], ['hat', '\\hat{$1}'], ['bar', '\\bar{$1}'], ['overline', '\\overline{$1}'],
  ['dot', '\\dot{$1}'], ['ddot', '\\ddot{$1}'], ['tilde', '\\tilde{$1}'], ['mathbb', '\\mathbb{$1}'], ['mathcal', '\\mathcal{$1}'],
  ['mathbf', '\\mathbf{$1}'], ['mathrm', '\\mathrm{$1}'], ['text', '\\text{$1}'], ['operatorname', '\\operatorname{$1}'],
  ['left(', '\\left( $1 \\right)'], ['left[', '\\left[ $1 \\right]'], ['left|', '\\left| $1 \\right|'],
  ['pmatrix', '\\begin{pmatrix} $1 \\end{pmatrix}'], ['bmatrix', '\\begin{bmatrix} $1 \\end{bmatrix}'],
  ['vmatrix', '\\begin{vmatrix} $1 \\end{vmatrix}'], ['cases', '\\begin{cases} $1 & \\text{if } $2 \\\\ $3 & \\text{otherwise} \\end{cases}'],
  ['aligned', '\\begin{aligned} $1 &= $2 \\end{aligned}'], ['partial', '\\partial'], ['pd', '\\frac{\\partial $1}{\\partial $2}'],
  ['dd', '\\frac{d $1}{d $2}'], ['nabla', '\\nabla'], ['infty', '\\infty'], ['implies', '\\implies'], ['iff', '\\iff'],
  ['forall', '\\forall'], ['exists', '\\exists'], ['in', '\\in'], ['notin', '\\notin'], ['subset', '\\subset'],
  ['subseteq', '\\subseteq'], ['cup', '\\cup'], ['cap', '\\cap'], ['emptyset', '\\emptyset'], ['setminus', '\\setminus'],
  ['le', '\\le'], ['ge', '\\ge'], ['neq', '\\neq'], ['approx', '\\approx'], ['equiv', '\\equiv'], ['sim', '\\sim'],
  ['propto', '\\propto'], ['pm', '\\pm'], ['cdot', '\\cdot'], ['times', '\\times'], ['div', '\\div'], ['circ', '\\circ'],
  ['to', '\\to'], ['mapsto', '\\mapsto'], ['rightarrow', '\\rightarrow'], ['leftrightarrow', '\\leftrightarrow'],
  ['ldots', '\\ldots'], ['cdots', '\\cdots'], ['alpha', '\\alpha'], ['beta', '\\beta'], ['gamma', '\\gamma'],
  ['delta', '\\delta'], ['Delta', '\\Delta'], ['epsilon', '\\varepsilon'], ['theta', '\\theta'], ['lambda', '\\lambda'],
  ['mu', '\\mu'], ['pi', '\\pi'], ['sigma', '\\sigma'], ['Sigma', '\\Sigma'], ['phi', '\\varphi'], ['omega', '\\omega'],
  ['Omega', '\\Omega'], ['log', '\\log_{$1}'], ['ln', '\\ln'], ['sin', '\\sin'], ['cos', '\\cos'], ['tan', '\\tan'],
  ['det', '\\det'], ['mod', '\\pmod{$1}'], ['floor', '\\lfloor $1 \\rfloor'], ['ceil', '\\lceil $1 \\rceil'],
  ['bigO', '\\mathcal{O}\\left( $1 \\right)'],
].map(([trigger, body]) => ({ trigger, body }));

/** Remove `$n` markers; return the text and the offset of the first stop (or end). */
export function expandSnippet(body: string): { text: string; caret: number } {
  const first = body.search(/\$\d/);
  const text = body.replace(/\$\d/g, '');
  return { text, caret: first === -1 ? text.length : first };
}

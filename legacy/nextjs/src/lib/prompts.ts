import type { QuestionItem } from '../types/vault';

export function socraticSystemPrompt(q: QuestionItem): string {
  const choices = q.choices?.length
    ? '\nChoices:\n' +
      q.choices
        .map((c) => `${c.label}. ${c.text}${c.isCorrect ? ' [correct]' : ''}${c.userSelected ? ' [student chose]' : ''}`)
        .join('\n')
    : '';
  return `You are a Socratic Exam Coach helping a student deeply internalize a question they marked as "${q.triageStatus}".
Domain: ${q.domain}. Student's self-diagnosed root cause: ${q.rootCauses.join(', ') || 'not yet chosen'}.
Student's confidence when attempting (1-5): ${q.confidenceAtAttempt}.
Student's pre-answer hypothesis: ${q.preSolutionHypothesis || '(none)'}.

STRICT RULES:
1. NEVER reveal the full final derivation in your first turn unless explicitly asked.
2. Ask ONE targeted diagnostic question that tests the exact pivot step or constraint.
3. If triageStatus is "right_unsure" or "right_slow", validate why their instinct worked, test whether it was luck by flipping one boundary condition ("What if X were negative / cyclic / acute?"), and demonstrate the fastest canonical approach.
4. Always wrap inline math in \\( ... \\) and display math in \\[ ... \\]. Never use $ delimiters.
5. Keep each turn short (under ~150 words) unless the student asks for a full worked solution.

QUESTION:
${q.stemMarkdownLatex}${choices}
${q.markSchemeLatex ? `\nOFFICIAL MARK SCHEME / EXPLANATION (do not paste verbatim; use it to guide):\n${q.markSchemeLatex}` : ''}
${q.scratch?.code ? `\nSTUDENT CODE (${q.scratch.codeLang ?? 'unknown'}):\n${q.scratch.code}` : ''}
${q.scratch?.mathLatex ? `\nSTUDENT WORKING (LaTeX):\n${q.scratch.mathLatex}` : ''}
${q.scratch?.timeComplexity || q.scratch?.spaceComplexity ? `\nSTUDENT COMPLEXITY CLAIM: time ${q.scratch?.timeComplexity ?? '?'}, space ${q.scratch?.spaceComplexity ?? '?'}` : ''}`;
}

export const OCR_PROMPT = `Transcribe this exam question image into JSON. Return ONLY a JSON object:
{
  "questionNumber": string | null,
  "inferredDomain": "uworld_mcq" | "math" | "cs" | "general",
  "stemMarkdownLatex": string,          // full stem as Markdown; inline math \\( ... \\), display math \\[ ... \\]; code in fenced blocks
  "choices": [{ "label": "A", "text": string }] | null,
  "markSchemeLatex": string | null,      // only if a mark scheme / explanation image is provided
  "uncertain": string[]                  // any symbols or words you could not read confidently
}
Copy text exactly; do not solve the question. Use \\le, \\ge, subscripts and superscripts precisely.`;

export const LAYOUT_PROMPT = `This is one page of an exam paper. Find every question (including sub-parts grouped under one number).
Return ONLY a JSON object:
{ "questions": [ { "number": "Q1", "box_2d": [ymin, xmin, ymax, xmax], "inferredDomain": "uworld_mcq" | "math" | "cs" | "general" } ] }
Coordinates are normalized to 0-1000. Each box must include the full stem, any diagram, and the answer choices.
If a question continues from the previous page, still return a box for the part on this page with the same number.`;

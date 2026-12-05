import { readAsset } from './vault-fs';
import type { CardKind, QuestionItem } from '../types/vault';

const url = () => process.env.ANKI_CONNECT_URL || 'http://127.0.0.1:8765';

export async function anki<T = unknown>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url(), { method: 'POST', body: JSON.stringify({ action, version: 6, params }) });
  } catch {
    throw new Error('Could not reach AnkiConnect. Is desktop Anki open with the AnkiConnect add-on (2055492159)?');
  }
  const data = (await res.json()) as { result: T; error: string | null };
  if (data.error) throw new Error(`AnkiConnect ${action}: ${data.error}`);
  return data.result;
}

/** Escape HTML but leave \( \) \[ \] math intact for Anki's MathJax. */
export function toAnkiHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

function tagSafe(s: string) {
  return s.trim().replace(/\s+/g, '_');
}

export function buildNoteFields(q: QuestionItem, kind: CardKind, imageName?: string) {
  const img = imageName ? `<img src="${imageName}"><br>` : '';
  const takeaway = [
    q.educationalObjective && `<b>Objective:</b> ${toAnkiHtml(q.educationalObjective)}`,
    q.mentalTriggerRule && `<b>Trigger:</b> ${toAnkiHtml(q.mentalTriggerRule)}`,
  ]
    .filter(Boolean)
    .join('<br>');

  if (kind === 'concept_cloze') {
    const snippet = q.stemMarkdownLatex.slice(0, 300) + (q.stemMarkdownLatex.length > 300 ? '…' : '');
    return {
      Front: `<b>What is the key takeaway / trigger rule?</b><br><br>${img}${toAnkiHtml(snippet)}`,
      Back: takeaway || '(no takeaway written yet)',
    };
  }

  const choices = q.choices?.length
    ? '<br><br>' + q.choices.map((c) => `${c.label}. ${toAnkiHtml(c.text)}`).join('<br>')
    : '';
  const correct = q.choices?.filter((c) => c.isCorrect).map((c) => c.label).join(', ');
  return {
    Front: `${img}${toAnkiHtml(q.stemMarkdownLatex)}${choices}`,
    Back: [
      correct && `<b>Answer:</b> ${correct}`,
      takeaway,
      q.markSchemeLatex && `<hr>${toAnkiHtml(q.markSchemeLatex)}`,
    ]
      .filter(Boolean)
      .join('<br>'),
  };
}

export async function pushQuestionToAnki(q: QuestionItem, kind: CardKind): Promise<number> {
  let imageName: string | undefined;
  if (q.stemImageRelPath) {
    const name = q.stemImageRelPath.split('/').pop()!;
    const { data } = await readAsset(name);
    imageName = await anki<string>('storeMediaFile', { filename: name, data: data.toString('base64') });
  }
  const deckRoot = process.env.ANKI_DECK || 'ExamReview';
  const deckName = `${deckRoot}::${q.domain}`;
  await anki('createDeck', { deck: deckName });
  return anki<number>('addNote', {
    note: {
      deckName,
      modelName: process.env.ANKI_MODEL || 'Basic',
      fields: buildNoteFields(q, kind, imageName),
      tags: ['exam-deep-review', tagSafe(q.triageStatus), ...q.tags.map(tagSafe)],
      options: { allowDuplicate: false },
    },
  });
}

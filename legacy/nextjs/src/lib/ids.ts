import { customAlphabet } from 'nanoid';

const hex = customAlphabet('0123456789abcdef', 8);

export const newQuestionId = () => `q_${hex()}`;

export function newExamId(title: string) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `ex_${slug || 'exam'}_${hex().slice(0, 4)}`;
}

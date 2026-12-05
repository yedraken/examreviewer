import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stableStringify } from '../src/lib/stable-json';
import { expandSnippet } from '../src/lib/latex-snippets';
import { computeStats } from '../src/lib/stats';
import { buildNoteFields, toAnkiHtml } from '../src/lib/anki-connect';
import * as vault from '../src/lib/vault-fs';
import type { QuestionItem } from '../src/types/vault';

async function freshVault() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'vault-'));
  process.env.VAULT_PATH = dir;
  process.env.DEVICE_NAME = 'test';
  vault._resetVaultInit();
  return dir;
}

const q = (over: Partial<QuestionItem> = {}): QuestionItem => ({
  id: 'q_abc123',
  questionNumber: 'Q1',
  domain: 'math',
  triageStatus: 'wrong',
  confidenceAtAttempt: 5,
  tags: ['calculus'],
  stemMarkdownLatex: 'Find \\(\\int_0^1 x\\,dx\\) <b>now</b>',
  rootCauses: ['misread_stem'],
  socraticThread: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

test('stableStringify sorts keys at every level and drops undefined', () => {
  const s = stableStringify({ b: 1, a: { d: [{ z: 1, y: 2 }], c: undefined } });
  assert.equal(s, '{\n  "a": {\n    "d": [\n      {\n        "y": 2,\n        "z": 1\n      }\n    ]\n  },\n  "b": 1\n}\n');
});

test('expandSnippet removes tab stops and puts caret at the first one', () => {
  assert.deepEqual(expandSnippet('\\frac{$1}{$2}'), { text: '\\frac{}{}', caret: 6 });
  assert.deepEqual(expandSnippet('\\nabla'), { text: '\\nabla', caret: 6 });
});

test('ensureVault creates folders, union-merge .gitattributes and config', async () => {
  const dir = await freshVault();
  await vault.ensureVault();
  assert.match(await readFile(path.join(dir, '.gitattributes'), 'utf8'), /srs\/revlog\.jsonl merge=union/);
  assert.equal((await vault.getConfig()).desiredRetention, 0.9);
});

test('questions round-trip with sorted keys and safe ids', async () => {
  const dir = await freshVault();
  await vault.saveQuestion(q());
  const back = await vault.getQuestion('q_abc123');
  assert.equal(back?.questionNumber, 'Q1');
  const raw = await readFile(path.join(dir, 'questions', 'q_abc123.json'), 'utf8');
  const keys = Object.keys(JSON.parse(raw));
  assert.deepEqual(keys, [...keys].sort());
  await assert.rejects(() => vault.getQuestion('../../etc/passwd'), /Invalid id/);
  assert.equal((await vault.listQuestions()).length, 1);
});

test('atomicWrite leaves no .tmp file behind', async () => {
  const dir = await freshVault();
  const f = path.join(dir, 'x.json');
  await vault.atomicWrite(f, 'hello');
  assert.equal(await readFile(f, 'utf8'), 'hello');
  await assert.rejects(() => readFile(f + '.tmp'));
});

test('assets: data URL saved, bad names refused', async () => {
  await freshVault();
  const png = 'data:image/png;base64,' + Buffer.from('fakepng').toString('base64');
  const rel = await vault.saveAssetFromDataUrl('q_abc123', 'stem', png);
  assert.equal(rel, 'questions/assets/q_abc123_stem.png');
  const { data, type } = await vault.readAsset('q_abc123_stem.png');
  assert.equal(data.toString(), 'fakepng');
  assert.equal(type, 'image/png');
  await assert.rejects(() => vault.readAsset('../vault.config.json'));
  await assert.rejects(() => vault.saveAssetFromDataUrl('q_abc123', 'stem', 'data:text/html;base64,AAAA'));
});

test('revlog: de-duplicates, sorts by time, skips conflict markers', async () => {
  const dir = await freshVault();
  await vault.appendRevlog({ cardId: 'a_retest', grade: 3, reviewedAt: '2026-01-02T00:00:00Z', source: 'app', device: 'x' });
  await vault.appendRevlog({ cardId: 'a_retest', grade: 1, reviewedAt: '2026-01-01T00:00:00Z', source: 'app', device: 'y' });
  const file = path.join(dir, 'srs', 'revlog.jsonl');
  const text = await readFile(file, 'utf8');
  await writeFile(file, text + '<<<<<<< HEAD\n' + text.split('\n')[0] + '\n>>>>>>> other\n');
  const log = await vault.readRevlog();
  assert.equal(log.length, 2);
  assert.equal(log[0].device, 'y');
});

test('listCards reports unparsable card files as broken', async () => {
  const dir = await freshVault();
  await vault.saveCard({ id: 'q_abc123_retest', questionId: 'q_abc123', kind: 'problem_retest', fsrs: { due: '2026-01-01T00:00:00Z' }, scheduler: 'app', createdAt: '2026-01-01T00:00:00Z' });
  await writeFile(path.join(dir, 'srs', 'cards', 'q_def456_retest.json'), '<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> x\n');
  const { cards, broken } = await vault.listCards();
  assert.equal(cards.length, 1);
  assert.deepEqual(broken, ['q_def456_retest']);
});

test('computeStats: calibration, blindspots, root-cause Pareto', () => {
  const s = computeStats(
    [q(), q({ id: 'q_2', triageStatus: 'right_unsure', confidenceAtAttempt: 1, rootCauses: ['misread_stem', 'lucky_guess'] })],
    [{ id: 'ex_1', title: 't', createdAt: '', items: [{ questionNumber: 'Q9', triageStatus: 'mastered', confidence: 5 }] }]
  );
  assert.deepEqual(s.calibration[4], { confidence: 5, attempts: 2, correctPct: 50 });
  assert.equal(s.blindspots, 1);
  assert.equal(s.illusionsOfSafety, 1);
  assert.deepEqual(s.rootCauses[0], { cause: 'misread_stem', count: 2, pct: 67 });
});

test('Anki fields escape HTML but keep MathJax delimiters', () => {
  assert.equal(toAnkiHtml('a < b \\(x\\)\nnext'), 'a &lt; b \\(x\\)<br>next');
  const f = buildNoteFields(q({ choices: [{ label: 'A', text: '1/2', isCorrect: true }], mentalTriggerRule: 'When X, check Y' }), 'problem_retest', 'q_abc123_stem.png');
  assert.match(f.Front, /^<img src="q_abc123_stem.png">/);
  assert.match(f.Front, /&lt;b&gt;now/);
  assert.match(f.Back, /<b>Answer:<\/b> A/);
  assert.match(f.Back, /Trigger:<\/b> When X, check Y/);
});

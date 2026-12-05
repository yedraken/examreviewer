import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFile, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runGitSync } from '../src/lib/git-sync';

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'sync-'));
  const remote = path.join(root, 'remote.git');
  git(root, 'init', '--bare', '-b', 'main', remote);
  const clones = ['laptop', 'desktop'].map((n) => path.join(root, n));
  for (const c of clones) {
    git(root, 'clone', remote, c);
    git(c, 'config', 'user.email', 't@t');
    git(c, 'config', 'user.name', 't');
    git(c, 'checkout', '-B', 'main');
  }
  const [a, b] = clones;
  await writeFile(path.join(a, '.gitattributes'), 'srs/revlog.jsonl merge=union\n');
  execFileSync('mkdir', ['-p', path.join(a, 'srs')]);
  await writeFile(path.join(a, 'srs', 'revlog.jsonl'), '{"n":0}\n');
  git(a, 'add', '-A');
  git(a, 'commit', '-m', 'init');
  git(a, 'push', '-u', 'origin', 'main');
  git(b, 'pull', 'origin', 'main');
  git(b, 'branch', '--set-upstream-to=origin/main', 'main');
  return { a, b };
}

test('revlog appends from two machines merge cleanly via merge=union', async () => {
  const { a, b } = await setup();
  await appendFile(path.join(a, 'srs', 'revlog.jsonl'), '{"n":"laptop"}\n');
  await appendFile(path.join(b, 'srs', 'revlog.jsonl'), '{"n":"desktop"}\n');

  const r1 = await runGitSync(a);
  assert.ok(r1.ok, JSON.stringify(r1, null, 2));
  const r2 = await runGitSync(b);
  assert.ok(r2.ok, JSON.stringify(r2, null, 2));
  await runGitSync(a);

  for (const c of [a, b]) {
    const lines = (await readFile(path.join(c, 'srs', 'revlog.jsonl'), 'utf8')).trim().split('\n');
    assert.equal(lines.length, 3);
    assert.ok(lines.includes('{"n":"laptop"}') && lines.includes('{"n":"desktop"}'));
  }
});

test('a real conflict aborts the rebase and reports the file', async () => {
  const { a, b } = await setup();
  await writeFile(path.join(a, 'note.json'), '{"v":"laptop"}\n');
  await writeFile(path.join(b, 'note.json'), '{"v":"desktop"}\n');
  assert.ok((await runGitSync(a)).ok);
  const r = await runGitSync(b);
  assert.equal(r.ok, false);
  assert.deepEqual(r.conflicts, ['note.json']);
  // Not left mid-rebase:
  assert.throws(() => git(b, 'rev-parse', '--verify', 'REBASE_HEAD'));
  assert.match(git(b, 'log', '-1', '--format=%s'), /vault sync/);
});

test('non-repo folder gives a clear error', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'norepo-'));
  const r = await runGitSync(dir);
  assert.equal(r.ok, false);
  assert.match(r.error!, /not a Git repository/);
});

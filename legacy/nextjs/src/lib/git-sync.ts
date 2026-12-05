import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface GitStep {
  cmd: string;
  ok: boolean;
  output: string;
}

export interface GitSyncResult {
  ok: boolean;
  steps: GitStep[];
  conflicts?: string[];
  error?: string;
}

async function git(cwd: string, args: string[]): Promise<GitStep & { code: number }> {
  try {
    const { stdout, stderr } = await run('git', args, { cwd, maxBuffer: 10 * 1024 * 1024 });
    return { cmd: `git ${args.join(' ')}`, ok: true, output: (stdout + stderr).trim(), code: 0 };
  } catch (e: any) {
    return {
      cmd: `git ${args.join(' ')}`,
      ok: false,
      output: `${e.stdout ?? ''}${e.stderr ?? ''}`.trim() || String(e.message),
      code: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

/** add → commit (if anything staged) → pull --rebase → push. Aborts a failed rebase so the vault is never left mid-rebase. */
export async function runGitSync(vaultPath: string, opts: { push?: boolean } = {}): Promise<GitSyncResult> {
  const steps: GitStep[] = [];
  const record = (s: GitStep) => (steps.push({ cmd: s.cmd, ok: s.ok, output: s.output }), s);

  const isRepo = record(await git(vaultPath, ['rev-parse', '--is-inside-work-tree']));
  if (!isRepo.ok) return { ok: false, steps, error: 'The vault folder is not a Git repository. Run `git init` there and add a remote.' };

  const add = record(await git(vaultPath, ['add', '-A']));
  if (!add.ok) return { ok: false, steps, error: 'git add failed' };

  const diff = await git(vaultPath, ['diff', '--cached', '--quiet']);
  if (diff.code === 1) {
    const commit = record(await git(vaultPath, ['commit', '-m', `vault sync: ${new Date().toISOString()}`]));
    if (!commit.ok) return { ok: false, steps, error: 'git commit failed (is user.name / user.email set?)' };
  }

  const remotes = await git(vaultPath, ['remote']);
  if (!remotes.output.trim()) return { ok: true, steps, error: 'No remote configured — committed locally only.' };

  const pull = record(await git(vaultPath, ['pull', '--rebase', '--autostash']));
  if (!pull.ok) {
    const conflicted = await git(vaultPath, ['diff', '--name-only', '--diff-filter=U']);
    record(await git(vaultPath, ['rebase', '--abort']));
    return {
      ok: false,
      steps,
      conflicts: conflicted.output.split('\n').filter(Boolean),
      error: 'Pull failed (conflict or network). The rebase was aborted; your local commit is intact.',
    };
  }

  if (opts.push !== false) {
    const push = record(await git(vaultPath, ['push']));
    if (!push.ok) return { ok: false, steps, error: 'git push failed' };
  }
  return { ok: true, steps };
}

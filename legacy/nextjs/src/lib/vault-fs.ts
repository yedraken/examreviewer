import { mkdir, open, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stableStringify } from './stable-json';
import type { ExamRecord, QuestionItem, RevlogEntry, VaultCard, VaultConfig } from '../types/vault';

const SAFE_ID = /^[a-z0-9_]{3,64}$/;

export function assertSafeId(id: string): string {
  if (!SAFE_ID.test(id)) throw new Error(`Invalid id: ${id}`);
  return id;
}

export function getVaultPath(): string {
  const raw = process.env.VAULT_PATH;
  if (!raw) throw new Error('VAULT_PATH is not set (see .env.example)');
  return path.resolve(raw.startsWith('~') ? path.join(os.homedir(), raw.slice(1)) : raw);
}

export function getDeviceName(): string {
  return process.env.DEVICE_NAME || os.hostname();
}

const p = {
  config: () => path.join(getVaultPath(), 'vault.config.json'),
  question: (id: string) => path.join(getVaultPath(), 'questions', `${assertSafeId(id)}.json`),
  questionsDir: () => path.join(getVaultPath(), 'questions'),
  assetsDir: () => path.join(getVaultPath(), 'questions', 'assets'),
  card: (id: string) => path.join(getVaultPath(), 'srs', 'cards', `${assertSafeId(id)}.json`),
  cardsDir: () => path.join(getVaultPath(), 'srs', 'cards'),
  revlog: () => path.join(getVaultPath(), 'srs', 'revlog.jsonl'),
  params: () => path.join(getVaultPath(), 'srs', 'fsrs.params.json'),
  exam: (id: string) => path.join(getVaultPath(), 'exams', assertSafeId(id), 'exam.json'),
  examsDir: () => path.join(getVaultPath(), 'exams'),
};

/** Write to .tmp, fsync, rename over the target, then fsync the directory (POSIX). */
export async function atomicWrite(file: string, data: string | Uint8Array): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fh = await open(tmp, 'w');
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
  await rename(tmp, file);
  if (process.platform !== 'win32') {
    const dir = await open(path.dirname(file), 'r');
    try {
      await dir.sync();
    } finally {
      await dir.close();
    }
  }
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch (e: any) {
    if (e?.code === 'ENOENT') return null;
    throw e;
  }
}

const writeJson = (file: string, data: unknown) => atomicWrite(file, stableStringify(data));

let initialised = false;
/** Create the vault folders, .gitattributes and default config if missing. */
export async function ensureVault(): Promise<void> {
  if (initialised) return;
  const root = getVaultPath();
  for (const d of ['questions/assets', 'srs/cards', 'exams']) {
    await mkdir(path.join(root, d), { recursive: true });
  }
  const ga = path.join(root, '.gitattributes');
  const gaLine = 'srs/revlog.jsonl merge=union';
  const existing = await readFile(ga, 'utf8').catch(() => '');
  if (!existing.includes(gaLine)) {
    await writeFile(ga, (existing && !existing.endsWith('\n') ? existing + '\n' : existing) + gaLine + '\n');
  }
  if (!(await readJson(p.config()))) {
    await writeJson(p.config(), { desiredRetention: 0.9 } satisfies VaultConfig);
  }
  initialised = true;
}

/** For tests: forget that the vault was initialised. */
export function _resetVaultInit() {
  initialised = false;
}

// ---------- config ----------
export async function getConfig(): Promise<VaultConfig> {
  await ensureVault();
  return (await readJson<VaultConfig>(p.config())) ?? { desiredRetention: 0.9 };
}

export async function readParams(): Promise<{ fsrsVersion?: number; w: number[] } | null> {
  return readJson(p.params());
}

// ---------- questions ----------
export async function getQuestion(id: string): Promise<QuestionItem | null> {
  await ensureVault();
  return readJson<QuestionItem>(p.question(id));
}

export async function saveQuestion(q: QuestionItem): Promise<QuestionItem> {
  await ensureVault();
  const next = { ...q, updatedAt: new Date().toISOString() };
  await writeJson(p.question(q.id), next);
  return next;
}

export async function listQuestions(): Promise<QuestionItem[]> {
  await ensureVault();
  const files = (await readdir(p.questionsDir())).filter((f) => f.endsWith('.json'));
  const out: QuestionItem[] = [];
  for (const f of files) {
    try {
      const q = await readJson<QuestionItem>(path.join(p.questionsDir(), f));
      if (q) out.push(q);
    } catch {
      // Unparsable (e.g. merge conflict markers): skip; surfaced by /api/vault/health.
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ---------- assets ----------
const IMAGE_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** Save a data-URL image as questions/assets/<questionId>_<kind>.<ext>; returns the vault-relative path. */
export async function saveAssetFromDataUrl(questionId: string, kind: 'stem' | 'work' | 'scheme', dataUrl: string) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('Expected a base64 PNG/JPEG/WebP data URL');
  const ext = IMAGE_EXT[m[1]];
  const name = `${assertSafeId(questionId)}_${kind}.${ext}`;
  await atomicWrite(path.join(p.assetsDir(), name), Buffer.from(m[2], 'base64'));
  return `questions/assets/${name}`;
}

/** Read a file from questions/assets only. */
export async function readAsset(name: string): Promise<{ data: Buffer; type: string }> {
  if (!/^[a-z0-9_]+\.(png|jpg|webp)$/.test(name)) throw new Error('Invalid asset name');
  const data = await readFile(path.join(p.assetsDir(), name));
  const ext = name.split('.').pop()!;
  return { data, type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}` };
}

// ---------- cards ----------
export async function getCard(id: string): Promise<VaultCard | null> {
  return readJson<VaultCard>(p.card(id));
}

export async function saveCard(card: VaultCard): Promise<void> {
  await ensureVault();
  await writeJson(p.card(card.id), card);
}

/** Returns parsed cards plus ids of card files that failed to parse (e.g. merge conflicts). */
export async function listCards(): Promise<{ cards: VaultCard[]; broken: string[] }> {
  await ensureVault();
  const files = (await readdir(p.cardsDir())).filter((f) => f.endsWith('.json'));
  const cards: VaultCard[] = [];
  const broken: string[] = [];
  for (const f of files) {
    try {
      const c = await readJson<VaultCard>(path.join(p.cardsDir(), f));
      if (c) cards.push(c);
    } catch {
      broken.push(f.replace(/\.json$/, ''));
    }
  }
  return { cards, broken };
}

// ---------- revlog ----------
export async function appendRevlog(entry: RevlogEntry): Promise<void> {
  await ensureVault();
  const fh = await open(p.revlog(), 'a');
  try {
    await fh.write(JSON.stringify(entry) + '\n');
    await fh.sync();
  } finally {
    await fh.close();
  }
}

/** All review lines, de-duplicated on (cardId, reviewedAt, device) and sorted by time. Bad lines are skipped. */
export async function readRevlog(): Promise<RevlogEntry[]> {
  await ensureVault();
  const text = await readFile(p.revlog(), 'utf8').catch(() => '');
  const seen = new Set<string>();
  const out: RevlogEntry[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as RevlogEntry;
      const key = `${e.cardId}|${e.reviewedAt}|${e.device}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    } catch {
      /* skip malformed or conflict-marker lines */
    }
  }
  return out.sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
}

// ---------- exams ----------
export async function saveExam(exam: ExamRecord): Promise<void> {
  await ensureVault();
  await writeJson(p.exam(exam.id), exam);
}

export async function getExam(id: string): Promise<ExamRecord | null> {
  await ensureVault();
  return readJson<ExamRecord>(p.exam(id));
}

export async function listExams(): Promise<ExamRecord[]> {
  await ensureVault();
  const dirs = await readdir(p.examsDir());
  const out: ExamRecord[] = [];
  for (const d of dirs) {
    if (!SAFE_ID.test(d)) continue;
    const e = await readJson<ExamRecord>(p.exam(d)).catch(() => null);
    if (e) out.push(e);
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function vaultExists(): Promise<boolean> {
  try {
    return (await stat(getVaultPath())).isDirectory();
  } catch {
    return false;
  }
}

// Other AI providers (DeepSeek, Gemini, OpenRouter, OpenAI, Anthropic, Groq, Mistral, Ollama, any OpenAI-compatible API).
// They only work in the LOCAL copy of the app (node serve.mjs): the Claude-hosted page is sandboxed and can reach Claude only.
// Keys are kept in this browser on this computer (localStorage), never in the synced vault.

export const PRESETS = {
  claude: { label: 'Claude (Claude-hosted page only)', type: 'claude' },
  deepseek: { label: 'DeepSeek', type: 'openai', base: 'https://api.deepseek.com', models: ['deepseek-v4-flash', 'deepseek-v4-pro'], vision: false, keyUrl: 'https://platform.deepseek.com/api_keys' },
  gemini: { label: 'Google Gemini', type: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', models: ['gemini-3.7-flash', 'gemini-3.5-flash-lite'], vision: true, keyUrl: 'https://aistudio.google.com/apikey' },
  openrouter: { label: 'OpenRouter (many models)', type: 'openai', base: 'https://openrouter.ai/api/v1', models: [], vision: true, keyUrl: 'https://openrouter.ai/keys' },
  openai: { label: 'OpenAI', type: 'openai', base: 'https://api.openai.com/v1', models: [], vision: true, keyUrl: 'https://platform.openai.com/api-keys' },
  anthropic: { label: 'Anthropic API', type: 'anthropic', base: 'https://api.anthropic.com/v1', models: [], vision: true, keyUrl: 'https://console.anthropic.com/settings/keys' },
  groq: { label: 'Groq', type: 'openai', base: 'https://api.groq.com/openai/v1', models: [], vision: false },
  mistral: { label: 'Mistral', type: 'openai', base: 'https://api.mistral.ai/v1', models: [], vision: false },
  ollama: { label: 'Ollama (on this computer)', type: 'openai', base: 'http://localhost:11434/v1', models: [], vision: true, noKey: true },
  custom: { label: 'Other OpenAI-compatible', type: 'openai', base: '', models: [], vision: true },
};
export const ROUTES = {
  fast: 'Everyday — tutor, tags, repeat checks, rubric splits, hints',
  deep: 'Deep — twins and their checks, “think harder”, card drafts',
  vision: 'Images — reading screenshots and PDF pages',
};

const KEY = 'edr-ai-v1';
export const SANDBOX = !!window.claude || /claudeusercontent\.com$|claude\.ai$/.test(location.hostname);
/** What the UI calls the assistant: Claude on the hosted page, “AI” in the local copy. */
export const AI_NAME = SANDBOX ? 'Claude' : 'AI';
let proxy = false;
/** The local server (serve.mjs) relays calls so browsers don't block them (CORS). */
export async function detectLocalServer() {
  if (SANDBOX) return false;
  try { const r = await fetch('/__edr_local', { cache: 'no-store' }); proxy = r.ok; } catch { proxy = false; }
  return proxy;
}
export const hasProxy = () => proxy;

export function loadAI() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') || defaults(); } catch { return defaults(); }
}
function defaults() { return { routes: { fast: { preset: 'claude' }, deep: { preset: 'claude' }, vision: { preset: 'claude' } } }; }
export function saveAI(cfg) { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* ignore */ } }

/** Route for a call: images → vision; complex tier → deep; everything else → fast. */
export function routeFor(opts = {}) {
  const cfg = loadAI();
  const name = opts.images ? 'vision' : opts.route || (opts.modelTier === 'complex' ? 'deep' : 'fast');
  const r = cfg.routes?.[name] || { preset: 'claude' };
  if (r.preset === 'claude' || SANDBOX) return null; // use Claude
  const p = PRESETS[r.preset];
  if (!p || !r.model || (!r.key && !p.noKey)) return null;
  return { name, type: p.type, base: (r.base || p.base).replace(/\/+$/, ''), key: r.key || '', model: r.model, label: p.label };
}
export function externalReady() {
  if (SANDBOX) return false;
  const cfg = loadAI();
  return Object.values(cfg.routes || {}).some((r) => r.preset && r.preset !== 'claude' && r.model && (r.key || PRESETS[r.preset]?.noKey));
}

// ───────── calls ─────────
const turnsOf = (input) => (typeof input === 'string' ? [{ role: 'user', content: input }] : input.map((t) => ({ role: t.role, content: String(t.content) })));
async function prepImages(images) {
  const list = !images ? [] : images instanceof Blob ? [images] : [...images];
  const out = [];
  for (const b of list) {
    const bmp = await createImageBitmap(b);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.88);
    out.push({ mime: 'image/jpeg', b64: url.split(',')[1], url });
  }
  return out;
}
function viaProxy(url, init) {
  if (!proxy) return fetch(url, init);
  return fetch('/__edr_proxy?u=' + encodeURIComponent(url), init);
}
async function readSSE(res, pick, onDelta, signal) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let j; try { j = JSON.parse(payload); } catch { continue; }
        if (j.error) throw { code: 'upstream_error', message: j.error.message || JSON.stringify(j.error), text };
        const d = pick(j);
        if (d) { text += d; onDelta?.(text, d); }
      }
    }
  } catch (e) {
    if (signal?.aborted) throw { code: 'cancelled', text };
    throw e?.code ? { ...e, text } : { code: 'network', message: String(e?.message || e), text };
  }
  return text;
}
async function fail(res, label) {
  let msg = '';
  try { const j = await res.json(); msg = j.error?.message || j.message || JSON.stringify(j).slice(0, 300); } catch { msg = res.statusText; }
  const code = res.status === 401 || res.status === 403 ? 'auth' : res.status === 429 ? 'rate_limited' : res.status === 404 ? 'model' : 'upstream_error';
  throw { code, message: `${label} ${res.status}: ${msg}` };
}

/** Same contract as Claude's sample(): resolves { text, truncated }, streams through onText, rejects { code, message, text? }. */
export async function callProvider(r, input, opts = {}) {
  const turns = turnsOf(input);
  const imgs = await prepImages(opts.images);
  const signal = opts.signal;
  const onDelta = (text, delta) => opts.onText?.({ text, delta });
  let res;
  try {
    if (r.type === 'openai') {
      const msgs = turns.map((t, i) => (i === turns.length - 1 && imgs.length && t.role === 'user'
        ? { role: 'user', content: [{ type: 'text', text: t.content }, ...imgs.map((im) => ({ type: 'image_url', image_url: { url: im.url } }))] }
        : t));
      res = await viaProxy(`${r.base}/chat/completions`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(r.key ? { Authorization: `Bearer ${r.key}` } : {}) }, body: JSON.stringify({ model: r.model, messages: msgs, stream: true }) });
      if (!res.ok) await fail(res, r.label);
      const text = await readSSE(res, (j) => j.choices?.[0]?.delta?.content || '', onDelta, signal);
      return { text, truncated: false };
    }
    if (r.type === 'gemini') {
      const contents = mergeRoles(turns).map((t, i, arr) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }, ...(i === arr.length - 1 ? imgs.map((im) => ({ inline_data: { mime_type: im.mime, data: im.b64 } })) : [])] }));
      res = await viaProxy(`${r.base}/models/${encodeURIComponent(r.model)}:streamGenerateContent?alt=sse`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': r.key }, body: JSON.stringify({ contents }) });
      if (!res.ok) await fail(res, r.label);
      const text = await readSSE(res, (j) => (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''), onDelta, signal);
      return { text, truncated: false };
    }
    if (r.type === 'anthropic') {
      const messages = mergeRoles(turns).map((t, i, arr) => ({ role: t.role, content: [{ type: 'text', text: t.content }, ...(i === arr.length - 1 ? imgs.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.b64 } })) : [])] }));
      res = await viaProxy(`${r.base}/messages`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-api-key': r.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: r.model, max_tokens: 4096, stream: true, messages }) });
      if (!res.ok) await fail(res, r.label);
      const text = await readSSE(res, (j) => (j.type === 'content_block_delta' && j.delta?.type === 'text_delta' ? j.delta.text : ''), onDelta, signal);
      return { text, truncated: false };
    }
  } catch (e) {
    if (signal?.aborted) throw { code: 'cancelled', text: e?.text };
    if (e?.code) throw e;
    throw { code: 'network', message: String(e?.message || e) };
  }
  throw { code: 'invalid_request', message: 'Unknown provider type' };
}
/** Gemini and Anthropic need alternating roles; consecutive same-role turns are joined. */
function mergeRoles(turns) {
  const out = [];
  for (const t of turns) { const last = out[out.length - 1]; if (last && last.role === t.role) last.content += '\n\n' + t.content; else out.push({ ...t }); }
  if (out[0]?.role !== 'user') out.unshift({ role: 'user', content: '(continue)' });
  return out;
}
/** Read JSON the way Claude's sample.json does: whole reply, else a fenced block, else first { or [ to last } or ]. */
export function parseJsonLoose(text) {
  const t = String(text || '').trim();
  try { return JSON.parse(t); } catch { /* next */ }
  const f = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  if (f) { try { return JSON.parse(f[1]); } catch { /* next */ } }
  const a = t.search(/[[{]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (a !== -1 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ } }
  throw { code: 'invalid_json', text: t };
}
export async function callProviderJson(r, input, opts = {}) {
  const tail = '\n\nReply with only the JSON value, no other text.';
  const inp = typeof input === 'string' ? input + tail : input.map((t, i) => (i === input.length - 1 ? { ...t, content: t.content + tail } : t));
  const { text } = await callProvider(r, inp, opts);
  return parseJsonLoose(text);
}

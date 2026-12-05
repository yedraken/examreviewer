#!/usr/bin/env node
// Exam Deep Review — local copy.
// Serves this folder at http://localhost:5317 and relays AI calls so the browser isn't blocked (CORS).
// No dependencies: needs Node 18 or newer. Run:  node serve.mjs   (then open the address it prints)
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { exec } from 'node:child_process';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 5317);
const HOST = '127.0.0.1'; // only this computer can open it

// The relay only talks to AI providers (add your own host with EDR_EXTRA_HOSTS=host1,host2).
const ALLOWED = new Set([
  'api.deepseek.com', 'generativelanguage.googleapis.com', 'openrouter.ai', 'api.openai.com', 'api.anthropic.com',
  'api.groq.com', 'api.mistral.ai', 'api.together.xyz', 'api.fireworks.ai', 'api.x.ai', 'api.moonshot.ai', 'api.cerebras.ai',
  'dashscope-intl.aliyuncs.com', 'api.perplexity.ai',
  ...(process.env.EDR_EXTRA_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean),
]);
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // Pages from other sites must not use this relay.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403).end('Forbidden'); return; } // DNS-rebinding guard
    const origin = req.headers.origin;
    if (origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) { res.writeHead(403).end('Forbidden'); return; }

    if (url.pathname === '/__edr_local') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end('{"relay":true}'); return; }
    if (url.pathname === '/__edr_proxy') return relay(req, res, url.searchParams.get('u'));

    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) || /(^|[\\/])\./.test(path) || file.endsWith('serve.mjs')) { res.writeHead(404).end(); return; }
    const st = await stat(file).catch(() => null);
    if (!st?.isFile()) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(await readFile(file));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

async function relay(req, res, target) {
  let t;
  try { t = new URL(target); } catch { res.writeHead(400).end('Bad target'); return; }
  const local = LOCAL.has(t.hostname);
  if (!(t.protocol === 'https:' && ALLOWED.has(t.hostname)) && !(local && t.protocol === 'http:' && Number(t.port) !== PORT)) {
    res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message: `The relay doesn't call ${t.hostname}. Add it with EDR_EXTRA_HOSTS=${t.hostname} when starting serve.mjs.` } }));
    return;
  }
  const headers = {};
  for (const k of ['content-type', 'authorization', 'x-api-key', 'x-goog-api-key', 'anthropic-version', 'anthropic-beta', 'anthropic-dangerous-direct-browser-access', 'http-referer', 'x-title', 'accept'])
    if (req.headers[k]) headers[k] = req.headers[k];
  if (t.hostname === 'openrouter.ai') { headers['http-referer'] ||= 'http://localhost'; headers['x-title'] ||= 'Exam Deep Review'; }
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req);
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableFinished) ac.abort(); });
  try {
    const up = await fetch(t, { method: req.method, headers, body, duplex: 'half', signal: ac.signal });
    const out = { 'Content-Type': up.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'no-store' };
    res.writeHead(up.status, out);
    if (!up.body) { res.end(); return; }
    for await (const chunk of up.body) res.write(chunk);
    res.end();
  } catch (e) {
    if (ac.signal.aborted) return;
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: `Relay couldn't reach ${t.hostname}: ${e.cause?.code || e.message}` } }));
  }
}

server.listen(PORT, HOST, () => {
  const addr = `http://localhost:${PORT}/`;
  console.log(`\n  Exam Deep Review is running at ${addr}\n  Keep this window open while you study. Press Ctrl+C to stop.\n`);
  if (!process.env.EDR_NO_OPEN) {
    const cmd = process.platform === 'win32' ? `start "" "${addr}"` : process.platform === 'darwin' ? `open "${addr}"` : `xdg-open "${addr}"`;
    exec(cmd, () => {});
  }
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is busy — maybe the app is already running? Open http://localhost:${PORT}/ or start with PORT=5318 node serve.mjs`);
  else console.error(e);
  process.exit(1);
});

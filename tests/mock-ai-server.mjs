import http from 'node:http';
const sse = (res, events) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const e of events) res.write(`data: ${JSON.stringify(e)}\n\n`); res.end(); };
http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const j = body ? JSON.parse(body) : {};
  const log = { path: req.url, auth: req.headers.authorization || req.headers['x-api-key'] || req.headers['x-goog-api-key'] };
  console.log(JSON.stringify(log));
  const all = JSON.stringify(j);
  const hasImg = /image_url|inline_data|"type":"image"/.test(all);
  const reply = hasImg ? '427' : /JSON/.test(all) ? 'Sure:\n```json\n{"tags":["calculus","limits"]}\n```' : 'OK from mock';
  const parts = [reply.slice(0, 3), reply.slice(3)];
  if (req.url === '/v1/models') return res.writeHead(200, {'Content-Type':'application/json'}).end(JSON.stringify({ data: [{ id: 'mock-a' }, { id: 'mock-b' }] }));
  if (req.url === '/bad/chat/completions') return res.writeHead(401, {'Content-Type':'application/json'}).end(JSON.stringify({ error: { message: 'Invalid API key' } }));
  if (req.url.endsWith('/chat/completions')) return sse(res, [...parts.map((p) => ({ choices: [{ delta: { content: p } }] })), 'DONE'].slice(0, -1)), void 0;
  if (req.url.includes(':streamGenerateContent')) return sse(res, parts.map((p) => ({ candidates: [{ content: { parts: [{ text: p }] } }] })));
  if (req.url.endsWith('/messages')) return sse(res, [{ type: 'message_start' }, ...parts.map((p) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: p } })), { type: 'message_stop' }]);
  res.writeHead(404).end();
}).listen(9123, '127.0.0.1', () => console.log('mock up'));

import { getRoute, type RouteName } from './ai-router';

type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export type LlmMessage = { role: 'system' | 'user' | 'assistant'; content: string | ContentPart[] };

function endpoint(baseURL: string) {
  return baseURL.replace(/\/+$/, '') + '/chat/completions';
}

async function post(route: RouteName, body: Record<string, unknown>) {
  const r = getRoute(route);
  const res = await fetch(endpoint(r.baseURL), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${r.apiKey}` },
    body: JSON.stringify({ model: r.model, ...(r.extraBody ?? {}), ...body }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${route} (${r.model}) HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  return { res, model: r.model };
}

/** One-shot completion. With json=true, asks for a JSON object and parses it. */
export async function complete(route: RouteName, messages: LlmMessage[], opts: { json?: boolean } = {}) {
  const { res, model } = await post(route, {
    messages,
    ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
  });
  const data = await res.json();
  const text: string = data?.choices?.[0]?.message?.content ?? '';
  return { text, model, json: opts.json ? parseJsonLoose(text) : undefined };
}

/** Parse JSON even when wrapped in ```json fences. */
export function parseJsonLoose(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.search(/[[{]/);
  return JSON.parse(start > 0 ? body.slice(start) : body);
}

/** Streaming completion → a plain-text ReadableStream of the answer (reasoning content is dropped). */
export async function stream(route: RouteName, messages: LlmMessage[]) {
  const { res, model } = await post(route, { messages, stream: true });
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = res.body!.getReader();
  let buffer = '';
  const out = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith('data:')) continue;
        const payload = t.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const delta = JSON.parse(payload)?.choices?.[0]?.delta?.content;
          if (delta) controller.enqueue(encoder.encode(delta));
        } catch {
          /* keep-alive or partial line */
        }
      }
    },
    cancel() {
      reader.cancel();
    },
  });
  return { stream: out, model };
}

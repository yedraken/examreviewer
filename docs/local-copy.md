# Exam Deep Review: local copy

This is the same app as the Claude-hosted page, running on your computer so it can use any AI provider: DeepSeek, Gemini, OpenRouter, OpenAI, Anthropic's API, Groq, Mistral, a local Ollama, or any OpenAI-compatible API.

## Start it

1. Install **Node.js 18 or newer** (https://nodejs.org) if you don't have it.
2. Start the app:
   - **Windows:** double-click `start-windows.bat`
   - **Mac:** double-click `start-mac.command` (the first time, right-click → Open)
   - **Any system:** open a terminal in this folder and run `node serve.mjs`
3. Your browser opens **http://localhost:5317**. Keep the window open while you study, and press Ctrl+C to stop.

Always use `http://localhost:5317`. The address `127.0.0.1:5317` is the same app, but the browser keeps a separate copy of your data and keys there.

## Set up AI

Go to **Settings → AI providers**. Each of three jobs has its own provider and model:

| Job | Used for | Good cheap choice |
|---|---|---|
| Everyday | tutor, tags, repeat-offender checks, rubric splits, fastest-method hints, cheat sheets | DeepSeek `deepseek-v4-flash` or Gemini Flash |
| Deep | twin problems and their checks, "Think harder", card drafts | DeepSeek `deepseek-v4-pro` or a Gemini/Claude/GPT top model |
| Images | reading screenshots and finding questions in PDFs | Gemini Flash (DeepSeek can't read images) |

Paste your API key, use **List models** to pick a model name, and then press **Test**. Keys are stored only in this browser on this computer. They never go into backups, sync packets or Anki exports.

Through OpenRouter, a single key reaches nearly every model; enter model names like `google/gemini-2.5-flash` or `deepseek/deepseek-chat`.

**Ollama** (free, runs on your own machine): `ollama pull qwen2.5vl`, then choose "Ollama" with that model name. You don't need a key.

## How it relates to the Claude-hosted page

- The two copies keep **separate data**. To move everything across, use Settings → Backup → **Download backup** in one copy and **Restore** in the other. Restoring merges: questions present in both copies keep the newer version.
- Data in this copy is stored in the browser's IndexedDB on this computer. Download a backup now and then.
- Anki "flag" and "studio" links still open the Claude-hosted page.

## The relay

`serve.mjs` passes the app's AI calls through to the provider. Without it, most providers block calls made straight from a browser (CORS). It:
- only listens on this computer (127.0.0.1)
- only forwards calls to known AI provider hosts and to `localhost`. To add another provider, start it with `EDR_EXTRA_HOSTS=api.example.com node serve.mjs`
- stores nothing and logs no keys

You can change the port with `PORT=5400 node serve.mjs`. To stop it opening a browser automatically, set `EDR_NO_OPEN=1`.

# AgentView

A Chrome extension that turns any web page into a clean "AI view" and lets an AI agent do tasks in your real tabs.

- **Page map:** see exactly what the agent sees on any page: page type, main text, tables, and every button, link and field with a stable ID. It also shows how much smaller the AI view is than the raw page.
- **Agent:** type or speak a task. The agent reads the page map, picks one action at a time (click, type, choose, scroll, go to a page) and works in your open tab while you watch.
- **Safety:** it never types passwords, and it asks for your OK before buying, sending, posting, deleting, signing in or anything similar.

## Install (2 minutes)

1. Download `agentview.zip` from the [latest release](../../releases/latest) and unzip it somewhere permanent (Chrome loads it from there).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `agentview` folder.
5. Pin AgentView from the puzzle-piece menu so the icon stays visible.

Open it with the toolbar icon or **Ctrl+Shift+Y** (Mac: **Cmd+Shift+Y**). You can change the shortcut at `chrome://extensions/shortcuts`.

## Set up the AI model

Open the **Settings** tab in the panel.

| Provider | What to enter |
|---|---|
| Anthropic (Claude) | Your API key. Model defaults to `claude-sonnet-5-5`; `claude-haiku-5-5` is cheaper and faster. |
| OpenAI | Provider "OpenAI-compatible", your key, a model name. Base URL stays `https://api.openai.com/v1`. |
| Ollama (local, free) | Provider "OpenAI-compatible", base URL `http://localhost:11434/v1`, model e.g. `qwen3:8b`, no key. Start Ollama with `OLLAMA_ORIGINS="chrome-extension://*" ollama serve` so Chrome is allowed to reach it. |
| Your own server (vLLM etc.) | Provider "OpenAI-compatible" and your server's `/v1` address. |

The key is stored only in this browser (`chrome.storage.local`). Page text is sent to the provider only while a task is running. The Page map tab works without any model.

## Use it

**Page map tab:** open any website, click Refresh (it also updates when you switch tabs). Hover an action in the list to highlight it on the page. "Copy AI text" copies exactly what the agent would receive.

**Agent tab:** type a task and press Run (or Ctrl/Cmd+Enter). Examples:
- "Find the population of Canada and its source"
- "Search this shop for a red mug under $20 and tell me the cheapest one"
- "Fill this form with name Jane Doe and email jane@example.com, but don't submit"

Each step shows what the agent thought, what it did, and whether it worked. Press **Stop** at any time.

**Voice:** press 🎤 and speak. The first time, a tab opens asking for microphone access: allow it, close the tab, and press 🎤 again. By default the task runs as soon as you stop speaking (switch this off in Settings).

## What it can't do (yet)

- Chrome blocks extensions on `chrome://` pages, the Chrome Web Store and the built-in PDF viewer.
- Content inside iframes (embedded frames) and canvas-drawn apps isn't read yet.
- Local `file://` pages need "Allow access to file URLs" turned on for AgentView in `chrome://extensions`.
- No always-on wake word yet; use the shortcut or the 🎤 button.

## Files

| File | What it does |
|---|---|
| `content.js` | The page-map engine: builds the AI view of a page and performs actions on element IDs. |
| `sidepanel.html/.css/.js` | The panel: Page map view, the agent loop, model connections, approvals, voice. |
| `background.js` | Opens the panel from the toolbar button or shortcut. |
| `mic.html/.js` | One-time microphone permission page. |
| `manifest.json` | Extension settings and permissions. |

## Next step: measure it

Pick about 20 everyday tasks (find a price, fill a form, collect numbers from 3 sites). Run each with AgentView and with a screenshot-based or raw-HTML agent using the same model, and compare success rate, time, and tokens used. The Page map tab's token numbers show the size difference per page.

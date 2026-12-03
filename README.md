# Noodle

A Chrome extension that teaches you with the real web. Talk to it, and Noodle opens real pages and videos, lights up the part you need, points at things, and explains them out loud. It can also do tasks on websites for you.

## What it does

- **Talk naturally.** Say “Hey Noodle” (or tap the mic) and ask anything. Noodle waits while you think, so pausing mid-sentence is fine.
- **Teaches on real pages.** It opens the best docs, articles and diagrams, dims everything except the paragraph that matters, highlights the exact words, and moves its pointer to what it’s talking about.
- **Conversation style.** It explains one small idea at a time, then waits. Tap a suggestion (“Next”, “Simpler please”) or just say it. If you go quiet for a while, it checks in once.
- **Learning paths.** Ask “teach me …” and it asks a few quick questions (your level, goal, time), then builds a short path of stops: read, picture, watch, try, check.
- **Video moments.** On a video page it can play just the useful seconds and pause at the end.
- **Does tasks too.** Clicking, typing and filling forms in your real tabs. It always asks before buying, sending, posting, deleting or signing in, and never types passwords.
- **Page map.** See exactly what Noodle reads on any page.

## Install (2 minutes)

1. Download `noodle.zip` from the [latest release](../../releases/latest) and unzip it somewhere permanent (Chrome loads it from there).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the unzipped folder.
4. Pin Noodle from the puzzle-piece menu. Open it with the icon or **Ctrl+Shift+Y** (Mac: **Cmd+Shift+Y**).
5. The first time, click **Allow microphone** so you can talk to it.

Updating from an older version: remove the old one in `chrome://extensions` first, then load the new folder.

## Set up the AI model

Open **Settings** in the panel.

| Provider | What to enter |
|---|---|
| Anthropic (Claude) | Your API key. Model defaults to `claude-sonnet-5-5`; `claude-haiku-5-5` is cheaper and faster. |
| OpenAI | Provider “OpenAI-compatible”, your key, a model name. |
| Ollama (local, free) | Provider “OpenAI-compatible”, base URL `http://localhost:11434/v1`, a model like `qwen3:8b`, no key. Start Ollama with `OLLAMA_ORIGINS="chrome-extension://*" ollama serve`. |
| Your own server | Provider “OpenAI-compatible” and your server’s `/v1` address. |

## Voice settings

- **Hey Noodle:** listens for the wake word while the Noodle panel is open. Switch it off to only listen when you tap the mic.
- **Thinking time:** how long Noodle waits after you stop talking before it answers (1.5 to 6 seconds).
- **Check in when you’re quiet:** never, or after 20 seconds to 1 minute.
- **Voice and speed:** pick any voice installed on your computer. On a Mac, voices marked “Premium” or “Enhanced” sound the most natural (add them in System Settings → Accessibility → Spoken Content).
- **Interrupt by voice:** with headphones on, you can talk over Noodle to interrupt. Without headphones, tap the mic or Noodle to jump in.

## Good to know

- “Hey Noodle” only works while the side panel is open (a Chrome rule for extensions).
- Speech recognition is Chrome’s built-in service, which may send audio to Google to turn it into text.
- Chrome blocks extensions on `chrome://` pages, the Chrome Web Store and the built-in PDF viewer.
- Video clips need a page with a regular video player. If a site blocks autoplay, press play once.

## Files

| File | What it does |
|---|---|
| `content.js` | Reads pages into a small AI view, and draws Noodle’s spotlight, highlights and pointer. |
| `sidepanel.html/.css/.js` | The Noodle panel: conversation, voice, lesson path, page map, settings. |
| `background.js` | Opens the panel from the icon or shortcut. |
| `mic.html/.js` | One-time microphone permission page. |
| `fonts/` | The Nunito font used in the panel. |

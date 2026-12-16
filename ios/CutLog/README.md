# Cut Log for iPhone (xtool)

Native SwiftUI port of the Cut Log web app, built with [xtool](https://github.com/xtool-org/xtool) (SwiftPM, no Xcode project).

**Status: written but never compiled** (no Swift toolchain was available where it was authored). Expect to fix a few build errors on first `xtool dev`; paste them back and they'll get fixed.

## Features
Day navigation and meters, snap-a-meal (camera/gallery) with follow-up chat, food lookup, quick-add, dinner→next-day-lunch copy, coach chat, weight/waist/gym, progress chart, 14-day history, JSON import/export.

## Chat with any AI
Settings → AI: pick **Claude**, **ChatGPT (OpenAI)**, **Gemini**, or **Other (OpenAI-compatible)** (OpenRouter, Groq, Together, local servers…). Enter that provider's API key and, optionally, a model name. Keys are stored in the iOS Keychain and sent only to the chosen provider. Photo estimates need a vision-capable model. API usage is billed by the provider.

## Install
1. Install xtool: macOS `brew install xtool-org/tap/xtool`; Linux/WSL see https://xtool.sh (needs Swift toolchain, usbmuxd, Xcode.xip) then `xtool setup`.
2. Edit `bundleID` in `xtool.yml` to something unique to you.
3. Plug in the iPhone, then in this folder: `xtool dev`.
4. On the phone: trust the developer (Settings → General → VPN & Device Management) and enable Developer Mode if asked.
A free Apple ID signature lasts 7 days; re-run `xtool dev` to refresh.

## Your data
Stored on the phone only. To bring over the existing web log, AirDrop/Files the exported `cutlog-export.json` and use Settings → Your data → Import. Never commit exports (this repo is public; they're git-ignored).

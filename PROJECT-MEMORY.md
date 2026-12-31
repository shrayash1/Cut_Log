# Project memory: Cut Log

Read this and `CLAUDE.md` first in a new chat. Last updated 30 December 2026.

## Where it stands
- The live artifact runs the new app (`web/`, artifact build), since 31 Dec 2026. Root `index.html` is the old page, kept for reference; restore it from the artifact's version history (`1798045332-4852`) if needed.

## How the artifact move works
- The database keeps the old shape, so the old page can be restored from version history, and the Health sync chat and food-photo skill still work. New-app extras sit under `app` keys.
- Nothing is written before the real diary has loaded, only changed fields are written, and photos stay on the device.
- Checked against a private backup of the real diary: opening it writes nothing and the totals match.
- The artifact page has no network: no Gemini, no server calls. The live camera uses the declared `camera` capability: it works on claude.ai in a browser, not in the Claude mobile app, where the shutter opens the phone's camera.
- Publishing: slug `592d8373-8211-4bcb-997f-5ceb699bec5f`, check the live version first, replace the files, leave capabilities alone. Build with `npm run build:artifact`, which lists the files (add `icon-192.png`). After updating, read the live `index.html`: if the host wrapped it in a base `<style>` (white page, 14px font), delete that style with `edit_version`.

## AI
- Artifact: Claude is built in, no key.
- Web and Android: a person's own Gemini, ChatGPT or Claude key works now. Automatic Gemini needs a one-time setup by the owner (Firebase AI Logic, or the Supabase server with `GEMINI_API_KEY`). Neither is done. Signing in can't use each person's own Gemini.

## Decisions
- Tab bar: liquid blob, chosen by the owner from three animations. The centre scan button becomes the shutter.
- Body figure: MakeHuman's CC0 human, morphed by tape measurements (`scripts/body-model.py` rebuilds `ui/bodyModel.json`), a solid, matte mannequin in shorts (and a top) with a blank face; the owner found the glowing version ghostly. Range bars with a "You" marker (after their Nixtio reference) use only published ranges: NICE waist-to-height, WHO BMI.

## Still open
- Sharing ("Cut_Log Circle") and fuller smart reminders; flying mascot; live accounts and Google sign-in; web hosting (ask first); web push; security review; setup docs and `.env.example`; Android preview build.

## Token tools (checked 30 December 2026)
- **Ponytail:** its rules are folded into `CLAUDE.md`. Full plugin, on your own computer: `/plugin marketplace add DietrichGebert/ponytail`, then `/plugin install ponytail@ponytail`.
- **Graphify:** builds a code map in seconds with no AI key. At this size a lookup costs about the same as grep, so use it only for impact checks. Don't install its hooks.
- **TokenEconomizer** (Microsoft Research, MIT): learns facts per repository across sessions and keeps them in `~/.tokeneconomizer`, so a wiped cloud container learns nothing. Worth trying on your own computer: its authors report 18 to 31% lower cost on SWE-Bench. Tested with Claude Code 2.1.300 to 2.1.329. Install steps are in its [README](https://github.com/microsoft/TokenEconomizer#quick-start).
- **[context-mode](https://github.com/mksglu/context-mode)** (Elastic License 2.0): keeps large tool output out of the context. Read, not run: it needs Node 24.15 or newer (cloud sessions have 22), and its hooks redirect large reads and web fetches to a tool that runs code as you, so keep permission prompts on. Worth trying on your own computer if you work with big logs or pages. Its hosted Gateway is a separate paid service that your requests pass through; not set up.
- **[effortless](https://github.com/HeyCubit/effortless)** (MIT, Claude Code plugin): sets the reasoning effort for each prompt and shows cache time and context fullness. Read first: its code is in `hooks/register.tsx` (about 5,400 lines). Worth a trial on your own computer, with these settings:
  - Judge: **haiku**. Without a key, prompts stay on your own Claude login. The optional **jev** judge sends your prompts to TypeSafe's service, so don't add a key while working on diary or health data.
  - Never below: **medium**. A wrong low effort on nutrition code costs more than the saving.
  - Cheaper model when it can: **off**. Its own benchmark shows that switching models mid-chat costs more.
  - Handoff Full writes `HANDOFF.md` into the repo. Don't commit that file if it holds diary data.
  - Its 21% saving comes from its own benchmark of 4 tasks, 3 runs each, on API prices. Expect less on a plan.
  - Its bug form posts a public GitHub issue. Never paste diary data there.
- **[caveman](https://github.com/juliusbrussee/caveman)** (Apache-2.0 / MIT): makes replies terse and includes "read less" tools. **Verdict: skip for now.** Its savings headline comes from Auto, which needs a Caveman account and sends your latest asks, your CLAUDE.md and memory to its cloud. On this public repo with health data, that is a privacy risk. Its CLI telemetry (IP address, install ID) is on by default. Its numbers are the author's own and partly unresolved. Revisit only the terse-reply mode, on your own computer, with `caveman telemetry off` and Auto never signed in. Context-mode already covers the "read less" side.
- **[token-optimizer](https://github.com/alexgreensh/token-optimizer)** (PolyForm Noncommercial, Claude Code plugin): audits context use and compresses command output. **Verdict: try on your own computer, not in this repo's cloud sessions, with these caveats.** Local only, with no telemetry per its PRIVACY.md. But it stores the first 120 characters of each session's first message and up to 300 characters of prompts on disk, and a diary chat can hold health details. It also rewrites Bash output before the agent reads it, so a compressed test or build log can hide an error. Check failures still show before trusting a green run. The license allows personal use only; ask the owner before any commercial release. Its savings figures are the author's and depend on how much output a session has.
- Turn off connectors and plugins this project doesn't need: their descriptions are loaded into every session.

## Android preview
- `.github/workflows/android-preview.yml` builds `web/` as "Cut Log New" (`com.cutlog.preview`), beside the old app, to release `apk-preview`. Waiting for the owner to test it.
- Server: `.github/workflows/server.yml` sets up the owner's Supabase project from `web/supabase` (secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `GEMINI_API_KEY`). The preview APK reads the public URL and key at build time. Google sign-in is on since 31 Dec 2026 (secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; consent screen in testing mode); not yet tried on a phone.
- Server is live and answered a test question (31 Dec 2026). `ANDROID_KEYSTORE_B64` is not set, so no APK can install over an earlier one.

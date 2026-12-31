# Cut Log

A food and macro tracker. **This repo is public: never commit health data, screenshots, keys, email addresses or the keystore.**
New chat? Read `PROJECT-MEMORY.md` first, not the whole codebase.

## The apps
- The artifact https://claude.ai/artifact/C1hYkSmQ4QEZqQkdzC1saE is built from `web/` (`npm run build:artifact`); root `index.html` is the old page, no longer published. Logged data lives in its database (`days/<date>`, `config/main`), not in this repo.
- `web/`: the new app (React, TypeScript, Vite, Capacitor, Supabase) for web and Android, with a preview build. It runs on the artifact too.
- `app/`: old Android wrapper. `ios/CutLog`: SwiftUI port, never compiled.

## Artifact rules
- Publish with the Artifact tool using that `url`. Omit `capabilities` so the stored ones (db, sample with images, user) carry forward.
- Every time the artifact is updated, commit and push the same change here.
- If it may have changed elsewhere, read it first and sync the source before editing.

## Commands (in `web/`)
- `npx tsc --noEmit` · `npx vitest run [file]` · `npm run build` · `npm run test:e2e` (after a build) · `npm run build:demo` · `npm run build:artifact`
- Cloud sessions have Playwright and Chromium, but no Android SDK.

## Where things live (`web/src/`)
- `core/`: pure logic (types, nutrition, dates, food matching, goals, score, reminders). `data/`: on-device store and sync.
- `services/`: AI (`ai.ts`; `ownAi.ts` is a person's own key; `backend.ts` and `live.ts` are the server), photos, account.
- `features/`: screens and sheets. `ui/`: shared parts (`kit.tsx`), tab bar, motion. `platform/`: web or Android.
- `artifact/`: saved days ↔ app rows (`format.ts`), live database link (`store.ts`), Claude client (`ai.ts`).
- `../supabase/functions/_shared/scan.ts`: scan and coach prompts, shared by server and app.

## Owner's rules (binding)
- Food scanning comes first, and it must be fast.
- App and website default to Gemini, with other AIs available in settings. The artifact uses Claude.
- Nobody should have to paste an API key: AI keys belong on the server. A person's own key stays on their device only.
- Keep the warm original palette, quick add and the big ring.
- Never invent nutrition data, never overwrite saved data silently, never share or notify without opt-in.
- Ask before destructive changes. No pull request unless asked.

## Working lean (tokens matter)
- Grep, then read only the lines you need. Don't re-read files you just wrote.
- Keep command output small: filter with grep, head or tail instead of printing whole logs or large files.
- A separate implementation job: a fresh Sonnet agent, briefed with this file plus the task. Reports under 150 words.
- Write only what the task needs (adapted from [Ponytail](https://github.com/DietrichGebert/ponytail), MIT). Take the first that works:
  skip it → reuse what's here → standard library or platform → installed dependency → one line → the minimum code.
- Before a bug fix, grep every caller and fix the shared code once. New logic leaves one small test.
- Never cut: input checks, protection against data loss, security, accessibility, anything the owner asked for.
- Say in a line what you skipped or did not check.
- Before changing a widely used function (optional), from the repo root:
  `uvx --from graphifyy==0.9.139 graphify update . && uvx --from graphifyy==0.9.139 graphify affected "functionName"`

# Unison Mobile Client

The mobile client for [Unison](https://unisonlabs.ai) — an Expo / React Native
app (New Architecture) that talks to the Unison API over REST + SSE, with
real-time transcription over WebSocket. This repository is a standalone extract
of the client; the backend is closed-source.

## Stack

- **Expo SDK 56** / **React Native 0.85** (New Architecture, React Compiler)
- **expo-router** for navigation
- **TanStack Query** (+ AsyncStorage persistence) for data
- **Supabase** for auth, **Google Sign-In** for OAuth
- **Bun** workspace; shared `@unison/contracts` (wire types) and
  `@unison/client-core` (SSE + transcription) are vendored under `packages/`.

## Getting started

```bash
bun install
cp .env.example .env.local      # local dev overrides (optional)
bun run start                   # Expo dev server (dev client)
bun run ios                     # or: bun run android
```

A development build / dev client is required (this app uses custom native
modules and config plugins). See the Expo docs on development builds.

## Scripts

| Command | What it does |
|---|---|
| `bun run start` | Expo dev server (`--dev-client`) |
| `bun run ios` / `bun run android` | Native run |
| `bun run typecheck` | `tsc --noEmit` |
| `bun run test` | Unit tests (Bun test runner) |
| `bun run build` | `expo export` (web/JS bundle) |

## Configuration

Runtime config is read from `EXPO_PUBLIC_*` env vars (see `.env.example`). For
EAS builds, these are set per build profile in `eas.json`. All `EXPO_PUBLIC_*`
values ship inside the app binary by design — they are not secrets (public API
URLs, the Supabase publishable/anon key, and Google OAuth client IDs, all of
which are required client-side).

## Builds & releases

Native builds and store submissions are run **manually** via the EAS CLI:

```bash
eas build   --profile production --platform all
eas submit  --profile production --platform all
```

Build profiles live in `eas.json` (`development`, `preview`, `staging`,
`production`). CI here runs typecheck + tests only — it does not build or
release.

# LAST LOCAL

> "Everyone has a destination. Nobody tells the truth."

A multiplayer late-night Indian railway mystery and social deception browser game built with React, TypeScript, Tailwind CSS, Express, and WebSockets.

## Key Features

- **Real-time server-authoritative multiplayer** over WebSockets (`/ws`) with strict separation between public room broadcasts and private player packets (`role`, `trueDestination`, `objective`, `privateClues`).
- **Dynamic player-count balancing** (`2` to `24` configurable players per room) — role distributions, clues, accusation limits, and phase timings adapt automatically to the actual number of participants.
- **Original railway mechanics**:
  - Destination misdirection & ticket swapping
  - Engine-section announcement manipulation
  - 5 isolated virtual compartments (`General`, `Reserved`, `Luggage`, `Cabin`, `Engine`)
  - Modular station stop events (Ticket Inspection, Unexpected Announcement, Power Failure, Compartment Change, Lost Luggage, Delayed Train, Emergency Stop)
  - Formal accusations with defenses, voting, and false-accusation penalties
- **4 Game Modes**: Normal Journey, Chaos Journey, No Trust Mode, and Friends Mode (custom house rules).
- **Zero fake data**: Leaderboards, match highlights, player stats, and achievements are recorded strictly from genuine completed matches.
- **Optional accounts & guest identity**: Play immediately as a guest or register a username/password (salted `scrypt` hashes). Session cookies use `HttpOnly; Secure; SameSite=None; Partitioned`.

## Running Locally

```bash
npm install
npm run dev
```

The server listens on port `3000` (HTTP + WebSocket `/ws`).

## Optional Supabase / PostgreSQL Setup

The built-in server runs live multiplayer out of the box with file-backed persistence (`data/last_local_store.json`). If you want to deploy persistence on Supabase/PostgreSQL:

1. Create a Supabase project.
2. Apply `supabase/migrations/001_initial_schema.sql` in the SQL Editor.
3. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in your server environment (never expose the service role key to client bundles).

## Vercel Frontend CI

The Vercel project serves the Vite frontend; run the Express/WebSocket server on a separate long-running host. Import the repository into Vercel with the project root directory set to `last-local (1)`. The included `vercel.json` configures the Bun build and `dist` output.

Add these GitHub Actions repository secrets for preview and production deployments:

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`

The workflow type-checks and builds on pull requests and pushes to `main`, deploys previews for pull requests from this repository, and deploys production from `main`. In the Vercel project settings, configure `VITE_API_URL` to the backend's HTTPS origin and `VITE_WS_URL` to its secure WebSocket endpoint (for example, `wss://api.example.com/ws`). Configure the backend's `ALLOWED_ORIGINS` to include the Vercel production and preview origins that should be allowed.

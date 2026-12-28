# Friendslop Time!

Real-time multiplayer co-op game decider web app paired with a lightweight Discord slash-command bot (`/friendslop`). No logins or passwords—just a 4-letter room code and a display name.

## Architecture
- **`web/`** — Static SPA (Vite + React + TypeScript + Tailwind CSS) using hash routing (`/#/lobby/CODE`) for GitHub Pages or Cloudflare Pages.
- **`supabase/`** — Mode-agnostic SQL schema (`catalog_items`, `lobbies`, `lobby_votes`) with Supabase Realtime & Presence.
- **`sync/`** — Python 3 Steam catalog sync script (`SteamSpy` tags + Steam `featuredcategories` + paced single-appid `appdetails` enrichment, including HLS trailers) run on a schedule via `.github/workflows/sync-games.yml`.
- **`bot/`** — Cloudflare Worker handling Discord HTTP Interactions (`/friendslop`) with Web Crypto Ed25519 signature verification.

## Local Development

### Web App
```bash
pnpm --dir web install
# Optional: copy .env.example to web/.env.local and add your Supabase URL + anon key
# (Without Supabase keys, the app runs in local single-browser demo mode.)
pnpm --dir web dev
```

### Steam Catalog Sync
```bash
pip install -r sync/requirements.txt
# Quick test run (12 games)
python sync/sync_games.py --limit 12 --delay 1.0 --no-supabase --output web/public/catalog/games.json
# Full catalog (~200 games, respects Steam rate limits)
python sync/sync_games.py --limit 200 --output web/public/catalog/games.json
```

### Verification & Tests
```bash
pnpm --dir web typecheck && pnpm --dir web test && pnpm --dir web build
pnpm --dir bot typecheck && pnpm --dir bot test
```

## Live Deployment Checklist
1. **Supabase:** Run `supabase/migrations/001_init.sql` in the Supabase SQL Editor. Copy your project URL and anon key into `web/.env.local` (and your Pages build environment variables).
2. **Static Hosting (GitHub Pages or Cloudflare Pages):** Build `web/` (`pnpm --dir web build`) and publish `web/dist`.
3. **Discord Bot (Cloudflare Workers):**
   - Set `APP_BASE_URL` in `bot/wrangler.toml` to your deployed web app URL.
   - Configure secrets:
     ```bash
     cd bot
     npx wrangler secret put DISCORD_PUBLIC_KEY
     npx wrangler secret put SUPABASE_URL
     npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
     npx wrangler deploy
     ```
   - Point Discord's **Interactions Endpoint URL** to your deployed Worker URL.
   - Register the `/friendslop` command:
     ```bash
     DISCORD_APPLICATION_ID=... DISCORD_BOT_TOKEN=... pnpm --dir bot register
     ```
4. **Scheduled Sync (GitHub Actions):** Optional—add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` repository secrets if you also want the weekly workflow to upsert into `public.catalog_items` in addition to committing `web/public/catalog/games.json`.

# Friendslop Time!

A live, no-login multiplayer co-op game decider for game nights, paired with a lightweight Discord slash-command bot (`/friendslop`). Spin up a room, pick your avatar, swipe through Steam trailers and screenshots, and let the group converge on a Top 5.

**Live Web App:** [https://alekkdev.github.io/coop-picker/](https://alekkdev.github.io/coop-picker/)
**Architecture & Codebase Guide:** [https://alekkdev.github.io/coop-picker/how-it-works.html](https://alekkdev.github.io/coop-picker/how-it-works.html) ([printable PDF](https://alekkdev.github.io/coop-picker/how-it-works.pdf))

## What It Does

- **No-login 4-letter lobbies:** Enter a display name, pick a goofy avatar, and share the room code. Joining takes seconds.
- **Waiting Lobby + Ready-Up:** The host opens the room; players join and mark themselves ready before the carousel starts.
- **Synced auto-advancing carousel:** A shared 30-second per-game timer with 10s and 5..1s countdown alerts keeps everyone on the same screen, wherever they are.
- **Rich media previews:** Autoplay Steam trailers, wheel-scroll through screenshots, and click any image for a lightbox view.
- **Steam review context:** Review summaries plus top positive and negative comments help the group judge fast.
- **Smooth recommendation weighting:** Likes and dislikes feed a smooth like-percentage weighting rather than a blunt majority vote.
- **Live Top 5 leaderboard:** Results update in real time as votes land.
- **Pull-out filter drawer:** A right-side drawer lets players narrow by tags, player count, and more, with owner avatars shown per filter.
- **Discord bot:** The `/friendslop` Cloudflare Worker command spins up a lobby from Discord.

## Tech Stack & Repo Layout

| Path | Purpose |
| --- | --- |
| `web/` | Static SPA built with Vite, React, TypeScript, and Tailwind CSS. Hash routing (`/#/lobby/CODE`) keeps it hostable on GitHub Pages or Cloudflare Pages. |
| `supabase/` | Mode-agnostic SQL schema (`catalog_items`, `lobbies`, `lobby_votes`) using Supabase Realtime and Presence for live sync. |
| `sync/` | Python 3 Steam catalog sync (SteamSpy tags, Steam `featuredcategories`, paced single-appid `appdetails` enrichment, and HLS trailers). Runs on a schedule via `.github/workflows/sync-games.yml`. |
| `bot/` | Cloudflare Worker handling Discord HTTP Interactions (`/friendslop`) with Web Crypto Ed25519 signature verification. |
| `.github/workflows/` | Scheduled catalog sync plus static site build and Pages deployment. |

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

## Deployment Overview

1. **Supabase:** Run `supabase/migrations/001_init.sql` in the Supabase SQL Editor. Add your project URL and anon key to `web/.env.local` and to the Pages build environment variables.
2. **Static Hosting (GitHub Pages or Cloudflare Pages):** Build `web/` with `pnpm --dir web build` and publish `web/dist`. The GitHub Actions workflow handles this automatically on push.
3. **Discord Bot (Cloudflare Workers):**
   - Set `APP_BASE_URL` in `bot/wrangler.toml` to the deployed web app URL.
   - Configure secrets and deploy:
     ```bash
     cd bot
     npx wrangler secret put DISCORD_PUBLIC_KEY
     npx wrangler secret put SUPABASE_URL
     npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
     npx wrangler deploy
     ```
   - Point Discord's **Interactions Endpoint URL** at the deployed Worker.
   - Register the `/friendslop` command:
     ```bash
     DISCORD_APPLICATION_ID=... DISCORD_BOT_TOKEN=... pnpm --dir bot register
     ```
4. **Scheduled Sync (GitHub Actions):** Optional. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as repository secrets so the weekly workflow also upserts into `public.catalog_items` alongside committing `web/public/catalog/games.json`.

## License

Personal project. See the repository for details.

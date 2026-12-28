# Friendslop Time! — Project Instructions

## Overview & Scope
Build **Friendslop Time!**, a real-time multiplayer co-op game ("friendslop") decider web app paired with a lightweight Discord slash-command bot.
- **v1 scope:** Co-op games only.
- **Future extensibility:** Design the logic and data structures to be mode-agnostic (games vs. movies) so a Movie Night mode can be added later without major refactoring.
- **Accounts & privacy:** No login or passwords. Players join using a 4-letter room code and a display name (saved locally in the browser).
- **Ephemeral state:** Votes exist only for the active lobby and wipe when a new round starts or the lobby closes.
- **Visual vibe:** Dark, high-contrast "Discord night" aesthetic.

## Hosting Targets (Free Tiers)
- **Web app:** Static SPA using hash routing (`/#/lobby/CODE`), hosted on GitHub Pages or Cloudflare Pages.
- **Realtime & data sync:** Supabase (for live lobby state, votes, and Presence).
- **Scheduled game sync:** GitHub Actions running a Python script daily or weekly to keep the game catalog fresh.
- **Discord bot:** Cloudflare Workers using Discord HTTP Interactions (no 24/7 gateway/WebSocket server).

## Game Discovery & Media APIs
- **Discovery:** Use SteamSpy tag endpoints (`Online Co-Op`, `Funny`, `Comedy`, `Horror`, `Physics`, `Party`, `Co-op`) plus Steam's `featuredcategories` endpoint to discover popular and trending co-op titles. Do **not** use `ISteamApps/GetAppList` (requires a Steamworks key / returns 404).
- **Enrichment (Screenshots, Trailers, Metadata):** Use Steam Store `appdetails` (`?appids={APPID}&cc=US&l=en`) for the top ~150–250 candidate games:
  - Send **one `appid` per request** (comma-separated IDs return HTTP 400) and pace requests to respect Steam's rate limit (~200 requests per 5 minutes).
  - Always check `success` before reading `data`.
  - Free-to-play games (`is_free: true`) omit `price_overview`; display `"Free"`.
  - Use `final_formatted` for prices (`initial_formatted` is empty when discount is 0).
  - Extract full-size and thumbnail `screenshots`, plus playable HTML5 video URLs from `movies` for trailers.
  - Parse release dates safely (handle "Coming soon" or unparseable strings gracefully) and normalize ratings to a `0.0–10.0` scale.

## Voting Rules
- Three vote options on every game: **`like`**, **`played`**, and **`dislike`**.
- **No `never` / hard-veto option.**
- Clicking the same active vote clears/removes it.
- Votes update live counts across everyone in the lobby immediately and do **not** trigger an auto-reroll on click—the group clicks **Reroll** when ready.
- **Reset Votes / New Round** clears all votes for that lobby and resets seen games.

## 2-Phase Recommendation System
1. **Optional Quick Vibe Check (Calibration):**
   - Host can start a quick 6-card calibration (or skip straight to rolling).
   - Pick 6 diverse games mixing **recent releases** (last 12 months) and **recognizable co-op hits**.
   - Everyone in the lobby votes `like`, `played`, or `dislike` on those same 6 cards to seed the room's vibe.
2. **Weighted Recency + Tag Affinity Rolling:**
   - Avoid repeating games already seen in the current round until the filtered pool is exhausted.
   - Bias strongly toward **newer friendslop releases** and tags the lobby liked:
     - `BaseScore = 10`
     - `RecencyBonus`: `+8` (last 6 months), `+5` (last 12 months), `+2` (last 24 months), `0` (older/unknown)
     - `TagAffinity`: `+1.5` per matching tag on any game the lobby liked, `-1.0` per matching tag on any game the lobby disliked
     - `VoteMultiplier` (per player vote on this specific game): `like = 1.6`, `neutral = 1.0`, `played = 0.45`, `dislike = 0.2`
     - `FinalWeight = max(0.5, BaseScore + RecencyBonus + TagAffinity) * product(VoteMultipliers)`
   - Pick the next game using weighted-random selection across the filtered pool.

## Web App Screens & Features
- **Home:** Display name input, **Create Lobby** (generates unique 4-letter uppercase code), and **Join Lobby** by code.
- **Live Lobby:**
  - Header showing the copyable room code + invite link, current phase, and a **live Presence bar** of everyone currently connected.
  - Collapsible **Filters**: tag chips, Free-to-Play only toggle, minimum rating.
  - **Rich Media Viewer:** Tab switcher between **Trailer** (HTML5 `<video controls>` for Steam URLs or `youtube-nocookie.com` embed for YouTube) and **Screenshots** (thumbnail strip + clickable fullscreen lightbox with arrow-key navigation). If a game has no trailer, default straight to Screenshots.
  - **Game Info & Actions:** Release date, price, rating, genre tags, short description, Steam store link, live `like` / `played` / `dislike` buttons with counts, plus **Start Vibe Check**, **Reroll**, **Lock In**, **Reset Votes / New Round**, and **Close Lobby**.
- **Locked State:** Shows the chosen game hero card, trailer, Steam link, and options to start a new round or close the lobby.

## Discord Bot (`Friendslop Time!`)
- Single slash command: **`/friendslop`**.
- Verify Discord's `X-Signature-Ed25519` and `X-Signature-Timestamp` headers against the raw request body (reject invalid requests with `401`) and respond properly to Discord `PING` checks.
- When `/friendslop` is run: create a new open game lobby with a random 4-letter code and reply with an embed titled **"Friendslop Time!"** plus a clickable **Join Lobby** link button pointing directly to `/#/lobby/CODE`.

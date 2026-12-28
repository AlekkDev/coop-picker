#!/usr/bin/env python3
"""Steam co-op "friendslop" game catalog sync for Friendslop Time!

Discovery sources (in priority order):
  1. Steam Store Search API (infinite scroll) filtered by Games + Online Co-op
     category, across friendslop tag combos (Indie, Funny, Horror, Psychological
     Horror, Physics, Party, Simulation, Comedy), with both default trending
     ordering and Released_DESC for the newest viral titles.
  2. SteamSpy tag endpoints (Online Co-Op, Funny, Comedy, Horror, Physics, Party,
     Co-op) with logarithmic popularity scoring.
  3. Steam featured categories (specials, top sellers, new releases, coming soon).

Hard gates applied per candidate during `appdetails` enrichment:
  - `type == "game"`
  - Steam categories MUST contain an official Co-op category ID
    (`{9, 38, 39, 48}`). PvP-only `Multi-player` (category 1/36/37/47/49) is
    rejected, eliminating competitive/esports titles.
  - NSFW content descriptors (`{1, 3, 4}`) rejected; violence/gore (`{2, 5}`)
    kept.
  - SteamSpy blocklist tags (Anime, Visual Novel, Dating Sim, Hentai, Sexual
    Content, eSports, MOBA, MMORPG, Fighting, Grand Strategy, Soccer, Football).
  - Title/description word-boundary NSFW/anime/barbie regex.
  - Pre-2016 non-indie AAA games skipped unless in a short curated co-op
    classics allowlist. 2022-2026 Indie co-op gets a popularity boost.

Incremental sync: if `--existing` (defaults to `--output`) exists, valid cached
entries with `syncedAt` within `--max-age-days` are preserved and only new or
stale candidates are enriched. A checkpoint is written to `--output` every
`--checkpoint-every` newly enriched games.
"""

import argparse
import json
import logging
import math
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

import requests

STEAMSPY_TAGS = [
    "Online Co-Op",
    "Funny",
    "Comedy",
    "Horror",
    "Physics",
    "Party",
    "Co-op",
]

COOP_TAGS = {"Online Co-Op", "Co-op"}
VIBE_TAGS = {"Funny", "Comedy", "Horror", "Physics", "Party", "Simulation"}

# SteamSpy community tags used to build exclusion sets:
#  - NSFW/anime/visual novel genre filters
#  - Legacy competitive/esports filters
BLOCKED_STEAMSPY_TAGS = [
    # NSFW / anime / dating sim
    "Anime",
    "Visual Novel",
    "Dating Sim",
    "Hentai",
    "Sexual Content",
    # Competitive / esports legacy bloat
    "eSports",
    "MOBA",
    "MMORPG",
    "Fighting",
    "Grand Strategy",
    "Soccer",
    "Football",
]

# Steam content_descriptors.ids: reject ONLY sexual/nudity descriptors.
# 1 = Some Nudity or Sexual Content
# 3 = Adult Only Sexual Content
# 4 = Frequent Nudity or Sexual Content
# NOTE: 2 (Frequent Violence or Gore) and 5 (General Mature Content) are KEPT.
NSFW_DESCRIPTOR_IDS = {1, 3, 4}

# Case-insensitive tag/genre blocklist.
BLOCKED_TAGS_AND_GENRES = {
    "anime",
    "hentai",
    "nsfw",
    "sexual content",
    "nudity",
    "dating sim",
    "visual novel",
    "otome",
    "eroge",
    "waifu",
    "barbie",
    "dress-up",
    "ecchi",
    "yuri",
    "yaoi",
    "esports",
    "e-sports",
    "moba",
    "mmorpg",
    "fighting",
    "grand strategy",
}

# Word-boundary keyword check applied to title and short description.
BLOCKED_TEXT_PATTERN = re.compile(
    r"\b(hentai|porn|eroge|waifu|barbie|nekopara|dating sim|visual novel|anime|nsfw|sex with|succubus)\b",
    re.IGNORECASE,
)

# Official Steam store category IDs for co-op play.
# 9  = Co-op (local/remote shared coop bucket per storefront)
# 38 = Online Co-op
# 39 = Shared/Split Screen Co-op
# 48 = LAN Co-op
COOP_CATEGORY_IDS = {9, 38, 39, 48}
MULTIPLAYER_ONLY_CATEGORY_IDS = {1, 36, 37, 47, 49}

# Pre-2016 AAA/non-indie games are skipped unless on this curated allowlist of
# beloved co-op classics (all of which are valid co-op titles).
CLASSIC_COOP_ALLOWLIST = {
    "portal 2",
    "garry's mod",
    "castle crashers",
    "killing floor",
    "killing floor 2",
    "left 4 dead",
    "left 4 dead 2",
    "borderlands 2",
    "borderlands 3",
    "overcooked",
    "overcooked! 2",
    "overcooked! all you can eat",
    "human: fall flat",
    "payday 2",
    "payday: the heist",
    "rocket league",
    "stardew valley",
    "terraria",
    "minecraft dungeons",
    "deep rock galactic",
    "dungeon defenders 2",
    "the forest",
    "dying light",
    "dying light 2 stay human",
    "sea of thieves",
    "warframe",
    "destiny 2",
    "satisfactory",
    "factorio",
    "a way out",
    "it takes two",
    "saints row: the third",
    "saints row iv",
    "tabletop simulator",
    "pulsar: lost colony",
    "among us",
    "team fortress 2",
}

# Year before which non-indie games are skipped (except classic allowlist).
PRECLASSIC_YEAR = 2016
# Years that receive a strong modern-indie ranking boost.
MODERN_YEARS = {2022, 2023, 2024, 2025, 2026}

STEAMSPY_URL = "https://steamspy.com/api.php"
FEATURED_URL = "https://store.steampowered.com/api/featuredcategories"
STORE_SEARCH_URL = "https://store.steampowered.com/search/results/"
APPDETAILS_URL = "https://store.steampowered.com/api/appdetails"
APPREVIEWS_URL = "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/"

# Steam store search tag IDs used in friendslop discovery.
#   492  = Indie
#   4136 = Funny
#   1667 = Horror
#   1721 = Psychological Horror
#   3968 = Physics
#   7178 = Party
#   599  = Simulation
#   1719 = Comedy
STORE_SEARCH_QUERIES: List[Tuple[str, str, List[int]]] = [
    # (tag query string, sort_by, start offsets)
    ("492", "", [0, 100, 200]),
    ("492", "Released_DESC", [0, 100]),
    ("492,4136", "", [0, 100]),
    ("492,1667", "", [0, 100]),
    ("492,1721", "", [0, 100]),
    ("492,3968", "", [0, 100]),
    ("492,7178", "", [0, 100]),
    ("492,599", "", [0, 100]),
    ("492,1719", "", [0, 100]),
]

DS_APPID_PATTERN = re.compile(r'data-ds-appid="(\d+)"')

DATE_FORMATS = [
    "%d %b, %Y",
    "%b %d, %Y",
    "%d %B, %Y",
    "%B %d, %Y",
    "%Y-%m-%d",
    "%b %Y",
    "%Y",
]

USER_AGENT = "FriendslopTimeCatalogSync/2.0 (+https://friendslop.time)"
REQUEST_TIMEOUT = 30

REVIEW_MAX_LEN = 260
BBCode_TAG_PATTERN = re.compile(r"\[/?[a-zA-Z0-9_*=:/.\-\s]+\]")

# Adaptive 429 backoff schedule (seconds).
RATE_LIMIT_BACKOFF = [15.0, 30.0, 60.0]

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("sync_games")


def make_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(
        {
            "User-Agent": USER_AGENT,
            "Accept": "application/json, text/html;q=0.9",
        }
    )
    return session


def request_json(
    session: requests.Session,
    url: str,
    params: Optional[Dict[str, Any]] = None,
    retries: int = 3,
) -> Optional[Any]:
    """GET JSON with adaptive backoff on 429 / transient errors."""
    backoff_idx = 0
    base_backoff = 2.0
    for attempt in range(retries + 1):
        try:
            resp = session.get(url, params=params, timeout=REQUEST_TIMEOUT)
            if resp.status_code == 429:
                if attempt < retries:
                    wait = RATE_LIMIT_BACKOFF[min(backoff_idx, len(RATE_LIMIT_BACKOFF) - 1)]
                    backoff_idx += 1
                    log.warning("HTTP 429 from %s; waiting %.0fs before retry", url, wait)
                    time.sleep(wait)
                    continue
                log.error("HTTP 429 from %s; giving up after retries", url)
                return None
            if resp.status_code >= 500:
                if attempt < retries:
                    log.warning(
                        "HTTP %s from %s; retrying in %.1fs",
                        resp.status_code,
                        url,
                        base_backoff,
                    )
                    time.sleep(base_backoff)
                    base_backoff *= 2
                    continue
                log.error("HTTP %s from %s; giving up", resp.status_code, url)
                return None
            resp.raise_for_status()
            return resp.json()
        except (requests.RequestException, ValueError) as exc:
            if attempt < retries:
                log.warning("Request error for %s (%s); retrying in %.1fs", url, exc, base_backoff)
                time.sleep(base_backoff)
                base_backoff *= 2
                continue
            log.error("Request failed for %s: %s", url, exc)
            return None
    return None


def request_text(
    session: requests.Session,
    url: str,
    params: Optional[Dict[str, Any]] = None,
    retries: int = 3,
) -> Optional[str]:
    """GET text/HTML with adaptive backoff on 429 / transient errors."""
    backoff_idx = 0
    base_backoff = 2.0
    for attempt in range(retries + 1):
        try:
            resp = session.get(url, params=params, timeout=REQUEST_TIMEOUT)
            if resp.status_code == 429:
                if attempt < retries:
                    wait = RATE_LIMIT_BACKOFF[min(backoff_idx, len(RATE_LIMIT_BACKOFF) - 1)]
                    backoff_idx += 1
                    log.warning("HTTP 429 from %s; waiting %.0fs before retry", url, wait)
                    time.sleep(wait)
                    continue
                log.error("HTTP 429 from %s; giving up after retries", url)
                return None
            if resp.status_code >= 500:
                if attempt < retries:
                    log.warning(
                        "HTTP %s from %s; retrying in %.1fs",
                        resp.status_code,
                        url,
                        base_backoff,
                    )
                    time.sleep(base_backoff)
                    base_backoff *= 2
                    continue
                log.error("HTTP %s from %s; giving up", resp.status_code, url)
                return None
            resp.raise_for_status()
            return resp.text
        except requests.RequestException as exc:
            if attempt < retries:
                log.warning("Request error for %s (%s); retrying in %.1fs", url, exc, base_backoff)
                time.sleep(base_backoff)
                base_backoff *= 2
                continue
            log.error("Request failed for %s: %s", url, exc)
            return None
    return None


def parse_owners_range(owners: Any) -> int:
    """Parse SteamSpy owners range like '1,000,000 .. 2,000,000' -> midpoint."""
    if isinstance(owners, (int, float)):
        return int(owners)
    if not isinstance(owners, str):
        return 0
    nums = [int(n.replace(",", "")) for n in re.findall(r"[\d,]+", owners) if n.strip(",")]
    if not nums:
        return 0
    if len(nums) == 1:
        return nums[0]
    return (nums[0] + nums[1]) // 2


def to_int(value: Any) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _new_candidate(appid: int) -> Dict[str, Any]:
    return {
        "appid": appid,
        "tags": set(),
        "featured": False,
        "owners": 0,
        "reviews": 0,
        "positive": 0,
        "negative": 0,
        "ccu": 0,
        "store_rank": 0,
        "newest_boost": False,
        "indie_boost": False,
    }


def discover_store_search(
    session: requests.Session, candidates: Dict[int, Dict[str, Any]]
) -> None:
    """Primary discovery: Steam Store Search API with infinite scroll.

    Runs each friendslop tag combo with category1=998 (Games) and category3=38
    (Online Co-op). Uses both default relevance ordering and Released_DESC for
    newest viral titles. Keeps global rank order so top hits score highest.
    """
    global_rank = 0
    total_found = 0

    for tags_str, sort_by, starts in STORE_SEARCH_QUERIES:
        for start in starts:
            params: Dict[str, Any] = {
                "query": "",
                "start": start,
                "count": 100,
                "infinite": 1,
                "category1": 998,
                "category3": 38,
                "tags": tags_str,
                "cc": "US",
                "l": "english",
            }
            if sort_by:
                params["sort_by"] = sort_by

            log.info(
                "Store search tags=%s sort=%s start=%d",
                tags_str,
                sort_by or "default",
                start,
            )
            text = request_text(session, STORE_SEARCH_URL, params)
            if not text:
                log.warning("  store search returned no body")
                continue
            results_html = text
            try:
                parsed = json.loads(text)
                if isinstance(parsed, dict) and isinstance(parsed.get("results_html"), str):
                    results_html = parsed["results_html"]
            except ValueError:
                # Fall back to parsing raw HTML body directly.
                pass

            appids = DS_APPID_PATTERN.findall(results_html)
            count = 0
            seen_local: Set[int] = set()
            for appid_str in appids:
                try:
                    appid = int(appid_str)
                except ValueError:
                    continue
                if appid in seen_local:
                    continue
                seen_local.add(appid)
                entry = candidates.setdefault(appid, _new_candidate(appid))
                global_rank += 1
                if entry.get("store_rank", 0) == 0 or global_rank < entry["store_rank"]:
                    entry["store_rank"] = global_rank
                if sort_by == "Released_DESC":
                    entry["newest_boost"] = True
                if tags_str == "492" or tags_str.startswith("492,"):
                    entry["indie_boost"] = True
                count += 1
            total_found += count
            log.info("  -> %d appids", count)
            # Small delay to be polite to store endpoints.
            time.sleep(0.3)

    log.info("Store search discovered %d total unique appids", total_found)


def discover_steamspy(
    session: requests.Session, candidates: Dict[int, Dict[str, Any]]
) -> None:
    for tag in STEAMSPY_TAGS:
        log.info("Querying SteamSpy tag: %s", tag)
        payload = request_json(session, STEAMSPY_URL, {"request": "tag", "tag": tag})
        if not isinstance(payload, dict):
            log.warning("SteamSpy tag %s returned no data", tag)
            continue
        count = 0
        for appid_str, info in payload.items():
            try:
                appid = int(appid_str)
            except (TypeError, ValueError):
                continue
            if not isinstance(info, dict):
                continue
            entry = candidates.setdefault(appid, _new_candidate(appid))
            entry["tags"].add(tag)
            entry["owners"] = max(entry["owners"], parse_owners_range(info.get("owners")))
            pos = to_int(info.get("positive"))
            neg = to_int(info.get("negative"))
            entry["positive"] = max(entry["positive"], pos)
            entry["negative"] = max(entry["negative"], neg)
            entry["reviews"] = max(entry["reviews"], pos + neg)
            entry["ccu"] = max(entry["ccu"], to_int(info.get("ccu")))
            count += 1
        log.info("  -> %d entries for tag %s", count, tag)


def discover_blocked_appids(session: requests.Session) -> Set[int]:
    """Query SteamSpy blocked-tag endpoints once to build a precise exclusion set."""
    blocked: Set[int] = set()
    for tag in BLOCKED_STEAMSPY_TAGS:
        log.info("Querying SteamSpy blocklist tag: %s", tag)
        payload = request_json(session, STEAMSPY_URL, {"request": "tag", "tag": tag})
        if not isinstance(payload, dict):
            log.warning("SteamSpy blocklist tag %s returned no data", tag)
            continue
        count = 0
        for appid_str, info in payload.items():
            if not isinstance(info, dict):
                continue
            try:
                appid = int(appid_str)
            except (TypeError, ValueError):
                continue
            if appid not in blocked:
                blocked.add(appid)
                count += 1
        log.info("  -> %d new blocked appids for tag %s", count, tag)
    log.info("Total blocklisted appids from SteamSpy: %d", len(blocked))
    return blocked


def discover_featured(
    session: requests.Session, candidates: Dict[int, Dict[str, Any]]
) -> None:
    log.info("Querying Steam featured categories")
    payload = request_json(session, FEATURED_URL, {"cc": "US", "l": "en"})
    if not isinstance(payload, dict):
        log.warning("Featured categories returned no data")
        return
    sections = ("specials", "coming_soon", "top_sellers", "new_releases")
    added = 0
    for section in sections:
        block = payload.get(section)
        if not isinstance(block, dict):
            continue
        items = block.get("items") or []
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            item_type = item.get("type")
            raw_id = item.get("id")
            if item_type != 0 and not isinstance(raw_id, int):
                continue
            try:
                appid = int(raw_id)
            except (TypeError, ValueError):
                continue
            entry = candidates.setdefault(appid, _new_candidate(appid))
            entry["featured"] = True
            added += 1
    log.info("  -> %d featured entries", added)


def compute_discovery_score(entry: Dict[str, Any]) -> int:
    """Friendslop-weighted score used for candidate prioritization and catalog sorting.

    Uses logarithmic scaling for owners/reviews/ccu so decade-old giant F2P
    esports titles don't drown out actual co-op friendslop gems. Boosts newer
    titles (Released_DESC store hits + Indie tag) heavily.
    """
    owners = entry.get("owners", 0)
    reviews = entry.get("reviews", 0)
    ccu = entry.get("ccu", 0)
    tags: Set[str] = entry.get("tags", set())

    score = 0.0

    # Logarithmic popularity scaling (log1p keeps small values meaningful).
    if owners > 0:
        score += math.log1p(owners) * 100.0
    if reviews > 0:
        score += math.log1p(reviews) * 70.0
    if ccu > 0:
        score += math.log1p(ccu) * 50.0

    # Store search rank bonus: top hits get the highest boost.
    rank = entry.get("store_rank", 0)
    if rank > 0:
        # Linear-ish decay across top 400 ranks; 400+ get tiny residual.
        score += max(0.0, 400.0 - rank) * 5.0

    # Strong friendslop multi-tag bonus: co-op + vibe tags.
    has_coop = bool(tags & COOP_TAGS)
    vibe_hits = len(tags & VIBE_TAGS)
    if has_coop:
        score += 2500.0
        if "Online Co-Op" in tags:
            score += 1200.0
        if vibe_hits >= 1:
            score += 1500.0 * vibe_hits
        if vibe_hits >= 2:
            score += 1000.0
    elif vibe_hits >= 2:
        score += 400.0 * vibe_hits

    # Boost modern indie co-op (the friendslop heartland).
    if entry.get("indie_boost"):
        score += 900.0
    if entry.get("newest_boost"):
        score += 1200.0

    if entry.get("featured"):
        score += 800.0

    return int(round(score))


def _is_eligible(entry: Dict[str, Any]) -> bool:
    """Eligible if it has a co-op tag, came from featured, had a store search
    hit, or has at least 2 vibe tags."""
    tags = entry.get("tags", set())
    if bool(tags & COOP_TAGS):
        return True
    if entry.get("featured"):
        return True
    if entry.get("store_rank", 0) > 0:
        return True
    if len(tags & VIBE_TAGS) >= 2:
        return True
    return False


def select_candidates(
    candidates: Dict[int, Dict[str, Any]],
    limit: int,
    blocked_appids: Optional[Set[int]] = None,
    already_have: Optional[Set[int]] = None,
) -> List[Dict[str, Any]]:
    """Select candidates to enrich, skipping ones already in cache."""
    blocked = blocked_appids or set()
    already = already_have or set()
    eligible: List[Dict[str, Any]] = []
    for entry in candidates.values():
        if entry["appid"] in blocked:
            continue
        if entry["appid"] in already:
            continue
        entry["score"] = compute_discovery_score(entry)
        if _is_eligible(entry):
            eligible.append(entry)

    eligible.sort(key=lambda e: e["score"], reverse=True)
    if limit >= 0:
        return eligible[:limit]
    return eligible


def parse_release_date(
    release: Dict[str, Any]
) -> Tuple[Optional[str], str]:
    """Return (ISO date or None, display label)."""
    if not isinstance(release, dict):
        return None, "Coming soon"
    raw = (release.get("date") or "").strip()
    coming_soon = bool(release.get("coming_soon", False))

    if coming_soon:
        return None, raw or "Coming soon"

    if not raw:
        return None, "Coming soon"

    for fmt in DATE_FORMATS:
        try:
            dt = datetime.strptime(raw, fmt)
            return dt.strftime("%Y-%m-%d"), raw
        except ValueError:
            continue

    return None, raw


def _release_year(release_iso: Optional[str]) -> Optional[int]:
    if not release_iso:
        return None
    try:
        return int(release_iso[:4])
    except ValueError:
        return None


def compute_rating(
    entry: Dict[str, Any], data: Dict[str, Any]
) -> Optional[float]:
    positive = entry.get("positive", 0)
    negative = entry.get("negative", 0)
    total = positive + negative
    if total >= 20:
        return round((positive / total) * 10.0, 1)

    metacritic = data.get("metacritic")
    if isinstance(metacritic, dict):
        score = metacritic.get("score")
        if isinstance(score, (int, float)) and score > 0:
            return round(float(score) / 10.0, 1)
    return None


def extract_tags(entry: Dict[str, Any], data: Dict[str, Any]) -> List[str]:
    tags: List[str] = []
    seen: Set[str] = set()

    def add(tag: Any) -> None:
        if not isinstance(tag, str):
            return
        clean = tag.strip()
        if not clean:
            return
        key = clean.lower()
        if key in seen:
            return
        seen.add(key)
        tags.append(clean)

    for tag in sorted(entry.get("tags", set())):
        add(tag)

    for genre in data.get("genres") or []:
        if isinstance(genre, dict):
            add(genre.get("description"))

    return tags


def extract_screenshots(data: Dict[str, Any]) -> List[Dict[str, str]]:
    result: List[Dict[str, str]] = []
    for shot in data.get("screenshots") or []:
        if not isinstance(shot, dict):
            continue
        full = shot.get("path_full")
        thumb = shot.get("path_thumbnail")
        if not full or not thumb:
            continue
        result.append({"full": full, "thumb": thumb})
        if len(result) >= 10:
            break
    return result


def _ensure_https(url: str) -> str:
    if url.startswith("http://"):
        return "https://" + url[len("http://") :]
    return url


def _extract_movie_url(movie: Dict[str, Any]) -> Optional[str]:
    """Pick the best available video URL for a Steam movie object.

    Priority: mp4.max, mp4.480, webm.max, webm.480, hls_h264.
    """
    for container_key in ("mp4", "webm"):
        container = movie.get(container_key)
        if not isinstance(container, dict):
            continue
        for quality in ("max", "480"):
            candidate = container.get(quality)
            if isinstance(candidate, str) and candidate.strip():
                return candidate.strip()

    hls = movie.get("hls_h264")
    if isinstance(hls, str) and hls.strip():
        return hls.strip()

    return None


def extract_trailers(data: Dict[str, Any]) -> List[Dict[str, str]]:
    movies = [m for m in (data.get("movies") or []) if isinstance(m, dict)]
    # Prefer highlight movies first, preserving original order within each group.
    movies.sort(key=lambda m: 0 if m.get("highlight") else 1)

    trailers: List[Dict[str, str]] = []
    for movie in movies:
        url = _extract_movie_url(movie)
        if not url:
            continue
        url = _ensure_https(url)
        poster = movie.get("thumbnail", "") or ""
        if isinstance(poster, str) and poster:
            poster = _ensure_https(poster)
        trailers.append(
            {
                "type": "steam",
                "url": url,
                "poster": poster,
                "name": movie.get("name", "") or "",
            }
        )
        if len(trailers) >= 3:
            break
    return trailers


def has_steam_coop_category(data: Dict[str, Any]) -> bool:
    """True ONLY if Steam store categories include an official Co-op category.

    Co-op IDs: 9 (Co-op), 38 (Online Co-op), 39 (Shared/Split Screen Co-op),
    48 (LAN Co-op). PvP-only Multi-player (1/36/37/47/49) is rejected so
    Rainbow Six Siege, Street Fighter V, RaceRoom, eFootball, Day of Defeat,
    etc. are all filtered out.
    """
    for category in data.get("categories") or []:
        if not isinstance(category, dict):
            continue
        cat_id = to_int(category.get("id"))
        if cat_id in COOP_CATEGORY_IDS:
            return True
    return False


def is_coop_game(entry: Dict[str, Any], data: Dict[str, Any]) -> bool:
    """Strict co-op verification from Steam store categories."""
    return has_steam_coop_category(data)


def has_nsfw_descriptor(data: Dict[str, Any]) -> bool:
    """True if Steam content descriptors include sexual/nudity IDs.

    Descriptor 2 (Frequent Violence or Gore) and 5 (General Mature Content)
    are intentionally kept so shooters, gore, and horror games remain.
    """
    descriptors = data.get("content_descriptors")
    if not isinstance(descriptors, dict):
        return False
    ids = descriptors.get("ids")
    if not isinstance(ids, list):
        return False
    for raw_id in ids:
        if to_int(raw_id) in NSFW_DESCRIPTOR_IDS:
            return True
    return False


def _collect_tag_and_genre_lower(data: Dict[str, Any]) -> Set[str]:
    values: Set[str] = set()
    for key in ("genres", "categories", "tags"):
        for item in data.get(key) or []:
            if isinstance(item, dict):
                desc = item.get("description") or item.get("name")
            else:
                desc = item
            if isinstance(desc, str):
                clean = desc.strip().lower()
                if clean:
                    values.add(clean)
    return values


def _is_indie(data: Dict[str, Any]) -> bool:
    for genre in data.get("genres") or []:
        if isinstance(genre, dict):
            if (genre.get("description") or "").strip().lower() == "indie":
                return True
        elif isinstance(genre, str) and genre.strip().lower() == "indie":
            return True
    return False


def _should_reject_preclassic_aaa(
    data: Dict[str, Any], release_iso: Optional[str]
) -> bool:
    """Skip pre-2016 non-indie AAA games unless on the curated classic allowlist."""
    year = _release_year(release_iso)
    if year is None or year >= PRECLASSIC_YEAR:
        return False
    if _is_indie(data):
        return False
    title = (data.get("name") or "").strip().lower()
    if title in CLASSIC_COOP_ALLOWLIST:
        return False
    return True


def is_blocked_game(
    entry: Dict[str, Any],
    data: Dict[str, Any],
    blocked_appids: Optional[Set[int]] = None,
) -> bool:
    """Reject anime / dating-sim / barbie / dress-up / sexual NSFW games and
    legacy competitive/esports titles.

    Shooters, gore, violence, and horror games are explicitly KEPT.
    """
    appid = entry["appid"]

    if blocked_appids and appid in blocked_appids:
        log.info("  blocklist: %s was tagged with a blocked SteamSpy tag", appid)
        return True

    if has_nsfw_descriptor(data):
        log.info("  blocklist: %s has an NSFW content descriptor", appid)
        return True

    entry_tags = {str(t).strip().lower() for t in (entry.get("tags") or set()) if str(t).strip()}
    steam_values = _collect_tag_and_genre_lower(data)

    all_values = entry_tags | steam_values
    hits = all_values & BLOCKED_TAGS_AND_GENRES
    if hits:
        log.info("  blocklist: %s blocked tag/genre %s", appid, sorted(hits))
        return True

    title = data.get("name") or ""
    description = data.get("short_description") or ""
    if BLOCKED_TEXT_PATTERN.search(title) or BLOCKED_TEXT_PATTERN.search(description):
        log.info("  blocklist: %s matched blocked text keyword", appid)
        return True

    return False


def clean_review_text(raw: str, max_len: int = REVIEW_MAX_LEN) -> str:
    """Strip Steam BBCode, collapse whitespace, drop junk, and truncate."""
    if not isinstance(raw, str):
        return ""
    text = BBCode_TAG_PATTERN.sub("", raw)
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return ""

    # Skip ASCII-art-only reviews (no meaningful alphanumeric words).
    if not re.search(r"[A-Za-z0-9]{2,}", text):
        return ""

    if len(text) > max_len:
        cut = text[:max_len].rstrip()
        # Avoid cutting mid-word when a nearby space exists.
        last_space = cut.rfind(" ")
        if last_space > max_len * 0.6:
            cut = cut[:last_space]
        text = cut.rstrip() + "…"
    return text


def _extract_review_items(payload: Dict[str, Any], voted_up: bool) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    reviews = payload.get("reviews")
    if not isinstance(reviews, list):
        return items
    for review in reviews:
        if not isinstance(review, dict):
            continue
        # Strictly enforce the voted_up polarity for this bucket.
        if review.get("voted_up") is not voted_up:
            continue
        rec_id = review.get("recommendationid")
        if rec_id is None:
            continue
        text = clean_review_text(review.get("review") or "")
        if not text:
            continue
        author = review.get("author")
        playtime = 0
        if isinstance(author, dict):
            playtime = to_int(author.get("playtime_forever"))
        items.append(
            {
                "id": str(rec_id),
                "votedUp": voted_up,
                "text": text,
                "playtimeHours": round(playtime / 60.0, 1),
                "votesUp": to_int(review.get("votes_up")),
            }
        )
        if len(items) >= 2:
            break
    return items


def fetch_steam_reviews(
    session: requests.Session, appid: int
) -> Optional[Dict[str, Any]]:
    """Fetch Steam review summary + top 2 positive / top 2 negative comments.

    Uses Valve's official IUserReviewsService endpoint (the legacy
    store.steampowered.com/appreviews URL now 302 redirects).
    Fail-safe: returns None on any error so the catalog sync never crashes.
    """
    try:
        params = {
            "appid": appid,
            "language": "english",
            "filter": "all",
            "purchase_type": "all",
            "num_per_page": 20,
        }

        # At most 1 retry for reviews so the sync stays fast.
        payload = request_json(session, APPREVIEWS_URL, params, retries=1)
        if not isinstance(payload, dict):
            return None

        # Official endpoint wraps the payload under "response".
        data = payload.get("response", {})
        if not isinstance(data, dict):
            data = {}

        summary = data.get("query_summary")
        if not isinstance(summary, dict):
            summary = {}

        total_pos = to_int(summary.get("total_positive"))
        total_neg = to_int(summary.get("total_negative"))
        total = to_int(summary.get("total_reviews"))
        if total <= 0:
            total = total_pos + total_neg

        positive_pct = round((total_pos / total) * 100) if total > 0 else 0

        # Strictly split the mixed review list by voted_up polarity.
        top_positive: List[Dict[str, Any]] = []
        top_negative: List[Dict[str, Any]] = []
        raw_reviews = data.get("reviews")
        if isinstance(raw_reviews, list):
            for review in raw_reviews:
                if not isinstance(review, dict):
                    continue
                voted_up = review.get("voted_up")
                if voted_up is True:
                    if len(top_positive) < 2:
                        top_positive.extend(_extract_review_items({"reviews": [review]}, True))
                elif voted_up is False:
                    if len(top_negative) < 2:
                        top_negative.extend(_extract_review_items({"reviews": [review]}, False))

        reviews = {
            "scoreDesc": str(summary.get("review_score_desc") or ""),
            "positivePct": positive_pct,
            "totalReviews": total,
            "topPositive": top_positive,
            "topNegative": top_negative,
        }

        if not reviews["scoreDesc"] and reviews["totalReviews"] == 0:
            return None
        return reviews
    except Exception as exc:  # noqa: BLE001 - fail-safe by design
        log.warning("  reviews fetch failed for %s: %s", appid, exc)
        return None


def build_catalog_item(
    entry: Dict[str, Any], data: Dict[str, Any]
) -> Dict[str, Any]:
    appid = entry["appid"]
    is_free = bool(data.get("is_free", False))

    if is_free:
        price_display = "Free"
    else:
        price_overview = data.get("price_overview") or {}
        price_display = price_overview.get("final_formatted") or "Unknown"

    release_date, release_label = parse_release_date(data.get("release_date") or {})

    return {
        "id": f"steam-{appid}",
        "mode": "game",
        "externalId": str(appid),
        "title": data.get("name", "") or "",
        "shortDescription": (data.get("short_description", "") or "").strip(),
        "isFree": is_free,
        "priceDisplay": price_display,
        "releaseDate": release_date,
        "releaseDateLabel": release_label,
        "rating": compute_rating(entry, data),
        "tags": extract_tags(entry, data),
        "headerImage": data.get("header_image", "") or "",
        "screenshots": extract_screenshots(data),
        "trailers": extract_trailers(data),
        "storeUrl": f"https://store.steampowered.com/app/{appid}",
        "popularityScore": entry.get("score", 0),
    }


def _modern_indie_boost(entry: Dict[str, Any], data: Dict[str, Any]) -> int:
    """Compute extra sort bonus for 2022-2026 Indie co-op games."""
    release_iso, _ = parse_release_date(data.get("release_date") or {})
    year = _release_year(release_iso)
    if year is None:
        return 0
    if year in MODERN_YEARS and _is_indie(data):
        return 3000
    if year in MODERN_YEARS:
        return 1000
    if year >= PRECLASSIC_YEAR and _is_indie(data):
        return 500
    return 0


def enrich_candidates(
    session: requests.Session,
    selected: List[Dict[str, Any]],
    delay: float,
    blocked_appids: Optional[Set[int]] = None,
    skip_reviews: bool = False,
) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    total = len(selected)
    for idx, entry in enumerate(selected, start=1):
        appid = entry["appid"]
        log.info("[%d/%d] Fetching appdetails for %s", idx, total, appid)
        payload = request_json(session, APPDETAILS_URL, {"appids": appid, "cc": "US", "l": "en"})
        time.sleep(delay)

        if not isinstance(payload, dict):
            log.warning("  no payload for %s", appid)
            continue
        node = payload.get(str(appid))
        if not isinstance(node, dict) or node.get("success") is not True:
            log.info("  appdetails unsuccessful for %s", appid)
            continue
        data = node.get("data")
        if not isinstance(data, dict):
            continue
        if data.get("type") != "game":
            log.info("  skipping %s (type=%s)", appid, data.get("type"))
            continue
        if is_blocked_game(entry, data, blocked_appids):
            continue
        if not is_coop_game(entry, data):
            log.info("  skipping %s (no Steam co-op category)", appid)
            continue
        release_iso, _ = parse_release_date(data.get("release_date") or {})
        if _should_reject_preclassic_aaa(data, release_iso):
            log.info("  skipping %s (pre-2016 non-indie AAA)", appid)
            continue

        item = build_catalog_item(entry, data)

        # Apply modern indie boost to final score for ranking.
        item["popularityScore"] = item["popularityScore"] + _modern_indie_boost(entry, data)

        if not skip_reviews:
            reviews = fetch_steam_reviews(session, appid)
            if reviews is not None:
                item["reviews"] = reviews

        item["syncedAt"] = datetime.now(timezone.utc).isoformat()
        items.append(item)
        log.info("  -> %s (%s)", item["title"], item["id"])

    return items


def write_output(items: List[Dict[str, Any]], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_suffix(output_path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        json.dump(items, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    tmp_path.replace(output_path)
    log.info("Wrote %d items to %s", len(items), output_path)


def load_existing(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    try:
        with path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError) as exc:
        log.warning("Could not load existing catalog from %s: %s", path, exc)
        return []
    if not isinstance(data, list):
        log.warning("Existing catalog %s is not a list; ignoring", path)
        return []
    return [item for item in data if isinstance(item, dict)]


def _is_stale(item: Dict[str, Any], max_age_days: int) -> bool:
    if max_age_days <= 0:
        return False
    synced_raw = item.get("syncedAt")
    if not isinstance(synced_raw, str) or not synced_raw:
        return True
    try:
        synced_dt = datetime.fromisoformat(synced_raw.replace("Z", "+00:00"))
    except ValueError:
        return True
    if synced_dt.tzinfo is None:
        synced_dt = synced_dt.replace(tzinfo=timezone.utc)
    cutoff = datetime.now(timezone.utc) - timedelta(days=max_age_days)
    return synced_dt < cutoff


def partition_existing(
    existing: List[Dict[str, Any]],
    max_age_days: int,
    blocked_appids: Set[int],
) -> Tuple[List[Dict[str, Any]], Set[int]]:
    """Split existing entries into (fresh_kept, stale_appids).

    Fresh entries are retained as-is. Stale entries (and any whose externalId
    was newly blocklisted) are returned as appids to re-enrich.
    """
    fresh: List[Dict[str, Any]] = []
    stale: Set[int] = set()
    for item in existing:
        ext = item.get("externalId")
        if not isinstance(ext, str):
            continue
        appid = to_int(ext)
        if appid <= 0:
            continue
        if appid in blocked_appids:
            stale.add(appid)
            continue
        if _is_stale(item, max_age_days):
            stale.add(appid)
            continue
        fresh.append(item)
    return fresh, stale


def to_supabase_row(item: Dict[str, Any]) -> Dict[str, Any]:
    # NOTE: deliberately omits `reviews` and `syncedAt` — catalog_items
    # has no reviews column and syncedAt is local-sync metadata only.
    return {
        "id": item["id"],
        "mode": item["mode"],
        "external_id": item["externalId"],
        "title": item["title"],
        "short_description": item["shortDescription"],
        "is_free": item["isFree"],
        "price_display": item["priceDisplay"],
        "release_date": item["releaseDate"],
        "release_date_label": item["releaseDateLabel"],
        "rating": item["rating"],
        "tags": item["tags"],
        "header_image": item["headerImage"],
        "screenshots": item["screenshots"],
        "trailers": item["trailers"],
        "store_url": item["storeUrl"],
        "popularity_score": item["popularityScore"],
    }


def push_to_supabase(items: List[Dict[str, Any]]) -> None:
    supabase_url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not supabase_url or not service_key:
        log.info("Supabase env vars not set; skipping Supabase sync")
        return

    rows = [to_supabase_row(item) for item in items]
    url = f"{supabase_url}/rest/v1/catalog_items?on_conflict=id"
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    }

    batch_size = 100
    for start in range(0, len(rows), batch_size):
        batch = rows[start : start + batch_size]
        try:
            resp = requests.post(url, headers=headers, json=batch, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            log.info("Upserted %d rows to Supabase", len(batch))
        except requests.RequestException as exc:
            log.error("Supabase upsert failed: %s", exc)
            raise


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Sync Steam co-op game catalog")
    parser.add_argument("--limit", type=int, default=550, help="Max new candidates to enrich")
    parser.add_argument(
        "--delay",
        type=float,
        default=0.55,
        help="Delay between appdetails requests",
    )
    parser.add_argument(
        "--output",
        type=str,
        default="web/public/catalog/games.json",
        help="Output JSON path",
    )
    parser.add_argument(
        "--existing",
        type=str,
        default="",
        help="Existing catalog to merge from (defaults to --output if it exists)",
    )
    parser.add_argument(
        "--max-age-days",
        type=int,
        default=14,
        help="Keep existing entries synced within this many days (0 disables)",
    )
    parser.add_argument(
        "--checkpoint-every",
        type=int,
        default=25,
        help="Write checkpoint to --output every N newly enriched games (0 disables)",
    )
    parser.add_argument(
        "--force-refresh",
        action="store_true",
        help="Ignore existing cache and re-enrich everything",
    )
    parser.add_argument(
        "--skip-reviews",
        action="store_true",
        help="Skip fetching Steam reviews",
    )
    parser.add_argument("--no-supabase", action="store_true", help="Skip Supabase sync")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and parse without writing files or pushing to Supabase",
    )
    return parser.parse_args(argv)


def main(argv: Optional[List[str]] = None) -> int:
    args = parse_args(argv)
    session = make_session()

    output_path = Path(args.output)
    existing_path = Path(args.existing) if args.existing else output_path

    # 1) Build blocklist first so we can prune stale existing entries accurately.
    blocked_appids = discover_blocked_appids(session)

    # 2) Load existing cache (incremental sync).
    existing_items: List[Dict[str, Any]] = []
    already_have: Set[int] = set()
    if not args.force_refresh:
        existing_items = load_existing(existing_path)
        if existing_items:
            fresh_existing, stale_appids = partition_existing(
                existing_items, args.max_age_days, blocked_appids
            )
            existing_items = fresh_existing
            for item in fresh_existing:
                appid = to_int(item.get("externalId"))
                if appid > 0:
                    already_have.add(appid)
            log.info(
                "Loaded %d existing entries (%d fresh, %d stale)",
                len(fresh_existing) + len(stale_appids),
                len(fresh_existing),
                len(stale_appids),
            )

    # 3) Discover candidates from all sources.
    candidates: Dict[int, Dict[str, Any]] = {}
    discover_store_search(session, candidates)
    discover_steamspy(session, candidates)
    discover_featured(session, candidates)
    log.info("Total unique candidates discovered: %d", len(candidates))

    selected = select_candidates(candidates, args.limit, blocked_appids, already_have)
    log.info("Selected %d new candidates for enrichment", len(selected))

    # 4) Enrich, checkpointing every N newly enriched games.
    new_items: List[Dict[str, Any]] = []
    all_items: List[Dict[str, Any]] = list(existing_items)
    total = len(selected)
    checkpoint_every = args.checkpoint_every if args.checkpoint_every > 0 else 0

    for idx, entry in enumerate(selected, start=1):
        appid = entry["appid"]
        log.info("[%d/%d] Fetching appdetails for %s", idx, total, appid)
        payload = request_json(session, APPDETAILS_URL, {"appids": appid, "cc": "US", "l": "en"})
        time.sleep(args.delay)

        if not isinstance(payload, dict):
            log.warning("  no payload for %s", appid)
            continue
        node = payload.get(str(appid))
        if not isinstance(node, dict) or node.get("success") is not True:
            log.info("  appdetails unsuccessful for %s", appid)
            continue
        data = node.get("data")
        if not isinstance(data, dict):
            continue
        if data.get("type") != "game":
            log.info("  skipping %s (type=%s)", appid, data.get("type"))
            continue
        if is_blocked_game(entry, data, blocked_appids):
            continue
        if not is_coop_game(entry, data):
            log.info("  skipping %s (no Steam co-op category)", appid)
            continue
        release_iso, _ = parse_release_date(data.get("release_date") or {})
        if _should_reject_preclassic_aaa(data, release_iso):
            log.info("  skipping %s (pre-2016 non-indie AAA)", appid)
            continue

        item = build_catalog_item(entry, data)
        item["popularityScore"] = item["popularityScore"] + _modern_indie_boost(entry, data)

        if not args.skip_reviews:
            reviews = fetch_steam_reviews(session, appid)
            if reviews is not None:
                item["reviews"] = reviews

        item["syncedAt"] = datetime.now(timezone.utc).isoformat()
        new_items.append(item)
        all_items.append(item)
        log.info("  -> %s (%s)", item["title"], item["id"])

        if (
            checkpoint_every > 0
            and not args.dry_run
            and len(new_items) % checkpoint_every == 0
        ):
            sorted_now = sorted(
                all_items, key=lambda i: i.get("popularityScore", 0), reverse=True
            )
            write_output(sorted_now, output_path)
            log.info(
                "Checkpoint written: %d total items (%d new so far)",
                len(sorted_now),
                len(new_items),
            )

    # 5) Final sort + write.
    all_items.sort(key=lambda i: i.get("popularityScore", 0), reverse=True)

    if args.dry_run:
        log.info(
            "Dry run complete: %d new items parsed, %d total catalog items",
            len(new_items),
            len(all_items),
        )
        for item in all_items[:10]:
            log.info(
                "  %s | %s | score=%s | rating=%s",
                item["id"],
                item["title"],
                item["popularityScore"],
                item["rating"],
            )
        return 0

    write_output(all_items, output_path)

    if not args.no_supabase:
        push_to_supabase(all_items)

    log.info("Sync complete: %d items (%d new)", len(all_items), len(new_items))
    return 0


if __name__ == "__main__":
    sys.exit(main())

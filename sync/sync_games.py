#!/usr/bin/env python3
"""Steam co-op game catalog sync for Friendslop Time!"""

import argparse
import json
import logging
import math
import os
import re
import sys
import time
from datetime import datetime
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
VIBE_TAGS = {"Funny", "Comedy", "Horror", "Physics", "Party"}

# SteamSpy community tags used to build an accurate anime/NSFW/dating-sim
# exclusion set during discovery. These are queried once and never touch
# shooters, gore, violence, or horror games.
BLOCKED_STEAMSPY_TAGS = [
    "Anime",
    "Visual Novel",
    "Dating Sim",
    "Hentai",
    "Sexual Content",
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
}

# Word-boundary keyword check applied to title and short description.
BLOCKED_TEXT_PATTERN = re.compile(
    r"\b(hentai|porn|eroge|waifu|barbie|nekopara|dating sim|visual novel|anime|nsfw|sex with|succubus)\b",
    re.IGNORECASE,
)

# Official Steam store category IDs for multiplayer / co-op play.
COOP_CATEGORY_IDS = {9, 38, 39, 48}
MULTIPLAYER_CATEGORY_IDS = {1, 36, 37, 47, 49}
MULTIPLAYER_CATEGORY_IDS_ALL = COOP_CATEGORY_IDS | MULTIPLAYER_CATEGORY_IDS
MULTIPLAYER_CATEGORY_KEYWORDS = (
    "co-op",
    "coop",
    "multi-player",
    "multiplayer",
)

STEAMSPY_URL = "https://steamspy.com/api.php"
FEATURED_URL = "https://store.steampowered.com/api/featuredcategories"
APPDETAILS_URL = "https://store.steampowered.com/api/appdetails"
APPREVIEWS_URL = "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/"

DATE_FORMATS = [
    "%d %b, %Y",
    "%b %d, %Y",
    "%d %B, %Y",
    "%B %d, %Y",
    "%Y-%m-%d",
    "%b %Y",
    "%Y",
]

USER_AGENT = "FriendslopTimeCatalogSync/1.0 (+https://friendslop.time)"
REQUEST_TIMEOUT = 30

FEATURED_SLOT_RATIO = 0.25

REVIEW_MAX_LEN = 260
BBCode_TAG_PATTERN = re.compile(r"\[/?[a-zA-Z0-9_*=:/.\-\s]+\]")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("sync_games")


def make_session() -> requests.Session:
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json"})
    return session


def request_json(
    session: requests.Session,
    url: str,
    params: Optional[Dict[str, Any]] = None,
    retries: int = 3,
) -> Optional[Any]:
    """GET JSON with exponential backoff on 429 / transient errors."""
    backoff = 2.0
    for attempt in range(retries + 1):
        try:
            resp = session.get(url, params=params, timeout=REQUEST_TIMEOUT)
            if resp.status_code == 429:
                if attempt < retries:
                    log.warning("HTTP 429 from %s; retrying in %.1fs", url, backoff)
                    time.sleep(backoff)
                    backoff *= 2
                    continue
                log.error("HTTP 429 from %s; giving up after retries", url)
                return None
            if resp.status_code >= 500:
                if attempt < retries:
                    log.warning(
                        "HTTP %s from %s; retrying in %.1fs",
                        resp.status_code,
                        url,
                        backoff,
                    )
                    time.sleep(backoff)
                    backoff *= 2
                    continue
                log.error("HTTP %s from %s; giving up", resp.status_code, url)
                return None
            resp.raise_for_status()
            return resp.json()
        except (requests.RequestException, ValueError) as exc:
            if attempt < retries:
                log.warning("Request error for %s (%s); retrying in %.1fs", url, exc, backoff)
                time.sleep(backoff)
                backoff *= 2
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
    }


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
    esports titles don't drown out actual co-op friendslop gems.
    """
    owners = entry.get("owners", 0)
    reviews = entry.get("reviews", 0)
    ccu = entry.get("ccu", 0)
    tags: Set[str] = entry.get("tags", set())

    score = 0.0

    # Logarithmic popularity scaling (log1p keeps small values meaningful).
    if owners > 0:
        score += math.log1p(owners) * 120.0  # ~1.9k at 5M owners
    if reviews > 0:
        score += math.log1p(reviews) * 80.0  # ~1.1k at 500k reviews
    if ccu > 0:
        score += math.log1p(ccu) * 60.0  # ~690 at 100k ccu

    # Strong friendslop multi-tag bonus: co-op + vibe tags.
    has_coop = bool(tags & COOP_TAGS)
    vibe_hits = len(tags & VIBE_TAGS)
    if has_coop:
        score += 2500.0
        if "Online Co-Op" in tags:
            score += 1200.0  # extra boost for online co-op friendslop
        if vibe_hits >= 1:
            score += 1500.0 * vibe_hits  # 1500 per vibe tag
        if vibe_hits >= 2:
            score += 1000.0  # extra bonus for stacking multiple vibes
    elif vibe_hits >= 2:
        # Non-co-op but strongly friendslop-flavored (still eligible via featured).
        score += 400.0 * vibe_hits

    if entry.get("featured"):
        score += 800.0

    return int(round(score))


def _is_eligible(entry: Dict[str, Any]) -> bool:
    """Eligible if it has a co-op tag OR came from featured categories."""
    return bool(entry.get("tags", set()) & COOP_TAGS) or bool(entry.get("featured"))


def select_candidates(
    candidates: Dict[int, Dict[str, Any]],
    limit: int,
    blocked_appids: Optional[Set[int]] = None,
) -> List[Dict[str, Any]]:
    """Select candidates with a reserved quota for featured co-op/friendslop titles."""
    blocked = blocked_appids or set()
    eligible: List[Dict[str, Any]] = []
    for entry in candidates.values():
        if entry["appid"] in blocked:
            continue
        entry["score"] = compute_discovery_score(entry)
        if _is_eligible(entry):
            eligible.append(entry)

    featured_pool = [
        e for e in eligible if e.get("featured") and (e["tags"] & COOP_TAGS or e["tags"] & VIBE_TAGS)
    ]
    featured_pool.sort(key=lambda e: e["score"], reverse=True)

    featured_quota = max(1, int(round(limit * FEATURED_SLOT_RATIO))) if limit > 0 else 0
    featured_selected = featured_pool[:featured_quota]
    featured_ids = {e["appid"] for e in featured_selected}

    remaining_pool = [e for e in eligible if e["appid"] not in featured_ids]
    remaining_pool.sort(key=lambda e: e["score"], reverse=True)

    selected = list(featured_selected)
    remaining_slots = max(0, limit - len(selected))
    selected.extend(remaining_pool[:remaining_slots])

    # If we still have room (e.g. featured pool was small), top up from eligible.
    if len(selected) < limit:
        already = {e["appid"] for e in selected}
        for e in remaining_pool:
            if e["appid"] in already:
                continue
            selected.append(e)
            if len(selected) >= limit:
                break

    return selected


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


def has_steam_multiplayer_category(data: Dict[str, Any]) -> bool:
    """True only if Steam store categories include a multiplayer/co-op category.

    This is a hard gate: SteamSpy community tags alone cannot satisfy it.
    """
    for category in data.get("categories") or []:
        if not isinstance(category, dict):
            continue
        cat_id = to_int(category.get("id"))
        if cat_id in MULTIPLAYER_CATEGORY_IDS_ALL:
            return True
        desc = (category.get("description") or "").lower()
        if any(keyword in desc for keyword in MULTIPLAYER_CATEGORY_KEYWORDS):
            return True
    return False


def is_coop_game(entry: Dict[str, Any], data: Dict[str, Any]) -> bool:
    """Strict multiplayer/co-op verification from Steam store categories."""
    return has_steam_multiplayer_category(data)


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


def is_blocked_game(
    entry: Dict[str, Any],
    data: Dict[str, Any],
    blocked_appids: Optional[Set[int]] = None,
) -> bool:
    """Reject anime / dating-sim / barbie / dress-up / sexual NSFW games.

    Shooters, gore, violence, and horror games are explicitly KEPT.
    """
    appid = entry["appid"]

    if blocked_appids and appid in blocked_appids:
        log.info("  blocklist: %s was tagged with a blocked SteamSpy tag", appid)
        return True

    if has_nsfw_descriptor(data):
        log.info("  blocklist: %s has an NSFW content descriptor", appid)
        return True

    # SteamSpy matched tags for this candidate.
    entry_tags = {str(t).strip().lower() for t in (entry.get("tags") or set()) if str(t).strip()}

    # Steam genres, categories, and tags.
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


def enrich_candidates(
    session: requests.Session,
    selected: List[Dict[str, Any]],
    delay: float,
    blocked_appids: Optional[Set[int]] = None,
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
            log.info("  skipping %s (no Steam multiplayer/co-op category)", appid)
            continue

        item = build_catalog_item(entry, data)
        reviews = fetch_steam_reviews(session, appid)
        if reviews is not None:
            item["reviews"] = reviews
        items.append(item)
        log.info("  -> %s (%s)", item["title"], item["id"])

    return items


def write_output(items: List[Dict[str, Any]], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as fh:
        json.dump(items, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    log.info("Wrote %d items to %s", len(items), output_path)


def to_supabase_row(item: Dict[str, Any]) -> Dict[str, Any]:
    # NOTE: deliberately omits `reviews` — catalog_items has no reviews column.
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
    parser.add_argument("--limit", type=int, default=200, help="Max candidates to enrich")
    parser.add_argument("--delay", type=float, default=1.6, help="Delay between appdetails requests")
    parser.add_argument(
        "--output",
        type=str,
        default="web/public/catalog/games.json",
        help="Output JSON path",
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

    candidates: Dict[int, Dict[str, Any]] = {}
    discover_steamspy(session, candidates)
    discover_featured(session, candidates)
    blocked_appids = discover_blocked_appids(session)
    log.info("Total unique candidates discovered: %d", len(candidates))

    selected = select_candidates(candidates, args.limit, blocked_appids)
    log.info("Selected %d candidates for enrichment", len(selected))

    items = enrich_candidates(session, selected, args.delay, blocked_appids)
    items.sort(key=lambda i: i["popularityScore"], reverse=True)

    if args.dry_run:
        log.info("Dry run complete: %d catalog items parsed", len(items))
        for item in items[:10]:
            log.info(
                "  %s | %s | score=%s | rating=%s",
                item["id"],
                item["title"],
                item["popularityScore"],
                item["rating"],
            )
        return 0

    write_output(items, Path(args.output))

    if not args.no_supabase:
        push_to_supabase(items)

    log.info("Sync complete: %d items", len(items))
    return 0


if __name__ == "__main__":
    sys.exit(main())


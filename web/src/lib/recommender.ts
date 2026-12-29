import type { CatalogItem, LobbyFilters, LobbyVote, PickerMode } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

const VOTE_MULTIPLIERS: Record<'like' | 'played' | 'dislike', number> = {
  like: 1.6,
  played: 0.45,
  dislike: 0.2,
};

const BASE_SCORE = 10;
const TAG_AFFINITY_MIN = -6;
const TAG_AFFINITY_MAX = 9;
const INDIE_FRIENDSLOP_BOOST = 2.5;

const FRIENDSLOP_VIBE_TAGS: ReadonlySet<string> = new Set([
  'funny',
  'comedy',
  'horror',
  'psychological horror',
  'physics',
  'party',
  'simulation',
]);

export function filterCatalog(
  items: CatalogItem[],
  filters: LobbyFilters,
  mode?: PickerMode,
): CatalogItem[] {
  const normalizedTags = filters.tags.map((t) => t.toLowerCase());

  return items.filter((item) => {
    if (mode && item.mode !== mode) return false;
    if (filters.freeOnly && item.isFree !== true) return false;
    if (filters.minRating > 0 && (item.rating === null || item.rating < filters.minRating)) {
      return false;
    }
    if (normalizedTags.length > 0) {
      const itemTags = item.tags.map((t) => t.toLowerCase());
      const hasMatch = itemTags.some((tag) => normalizedTags.includes(tag));
      if (!hasMatch) return false;
    }
    return true;
  });
}

export function computeRecencyBonus(releaseDate: string | null, now: Date = new Date()): number {
  if (!releaseDate) return 0;

  const parsed = new Date(releaseDate);
  if (Number.isNaN(parsed.getTime())) return 0;

  const ageMs = now.getTime() - parsed.getTime();
  if (ageMs < 0) return 0;

  const ageDays = ageMs / DAY_MS;

  if (ageDays <= 183) return 12;
  if (ageDays <= 366) return 9;
  if (ageDays <= 731) return 5;
  if (ageDays <= 1462) return 2;
  return 0;
}

function normalizeTagSet(tags: string[]): Set<string> {
  return new Set(tags.map((t) => t.toLowerCase()));
}

function countOverlap(a: Set<string>, b: Set<string>): number {
  let count = 0;
  for (const tag of a) {
    if (b.has(tag)) count++;
  }
  return count;
}

function computeIndieFriendslopBoost(itemTags: Set<string>): number {
  if (!itemTags.has('indie')) return 0;
  for (const tag of itemTags) {
    if (FRIENDSLOP_VIBE_TAGS.has(tag)) return INDIE_FRIENDSLOP_BOOST;
  }
  return 0;
}

type VotedItemSentiment = {
  item: CatalogItem;
  likes: number;
  played: number;
  dislikes: number;
  total: number;
};

function groupVotesByItem(
  votes: readonly LobbyVote[],
  allItemsById: ReadonlyMap<string, CatalogItem>,
): VotedItemSentiment[] {
  const byItem = new Map<string, VotedItemSentiment>();
  for (const vote of votes) {
    const votedItem = allItemsById.get(vote.itemId);
    if (!votedItem) continue;
    let entry = byItem.get(vote.itemId);
    if (!entry) {
      entry = { item: votedItem, likes: 0, played: 0, dislikes: 0, total: 0 };
      byItem.set(vote.itemId, entry);
    }
    if (vote.vote === 'like') entry.likes++;
    else if (vote.vote === 'played') entry.played++;
    else if (vote.vote === 'dislike') entry.dislikes++;
    entry.total++;
  }
  return [...byItem.values()];
}

export function computeItemWeight(
  item: CatalogItem,
  allItemsById: ReadonlyMap<string, CatalogItem>,
  votes: readonly LobbyVote[],
  now: Date = new Date(),
): number {
  const recencyBonus = computeRecencyBonus(item.releaseDate, now);

  const itemTags = normalizeTagSet(item.tags);
  let tagAffinity = 0;

  for (const voted of groupVotesByItem(votes, allItemsById)) {
    if (voted.total <= 0) continue;

    const overlap = countOverlap(itemTags, normalizeTagSet(voted.item.tags));
    if (overlap === 0) continue;

    const likeRatio = voted.likes / voted.total;
    const dislikeRatio = voted.dislikes / voted.total;
    const netSentiment = likeRatio - dislikeRatio;
    const confidence = Math.min(1, voted.total / 3);

    const contribution =
      netSentiment >= 0
        ? 1.8 * netSentiment * confidence * overlap
        : 1.5 * netSentiment * confidence * overlap;

    tagAffinity += contribution;
  }

  tagAffinity = Math.max(TAG_AFFINITY_MIN, Math.min(TAG_AFFINITY_MAX, tagAffinity));

  let voteMultiplier = 1;
  for (const vote of votes) {
    if (vote.itemId !== item.id) continue;
    if (vote.vote === 'like') voteMultiplier *= VOTE_MULTIPLIERS.like;
    else if (vote.vote === 'played') voteMultiplier *= VOTE_MULTIPLIERS.played;
    else if (vote.vote === 'dislike') voteMultiplier *= VOTE_MULTIPLIERS.dislike;
  }

  const indieBoost = computeIndieFriendslopBoost(itemTags);

  const base = Math.max(0.5, BASE_SCORE + recencyBonus + tagAffinity + indieBoost);
  return base * voteMultiplier;
}

export interface RankedGame {
  item: CatalogItem;
  likes: number;
  played: number;
  dislikes: number;
  totalVotes: number;
  likePct: number;
}

export function computeTopRankedGames(
  items: readonly CatalogItem[],
  votes: readonly LobbyVote[],
  limit = 5,
): RankedGame[] {
  if (limit <= 0) return [];

  const ranked: RankedGame[] = [];

  for (const item of items) {
    if (item.mode !== 'game') continue;
    const counts = countVotesForItem(votes, item.id);
    const totalVotes = counts.like + counts.played + counts.dislike;
    if (counts.like <= 0 || totalVotes <= 0) continue;

    ranked.push({
      item,
      likes: counts.like,
      played: counts.played,
      dislikes: counts.dislike,
      totalVotes,
      likePct: Math.round((counts.like / totalVotes) * 100),
    });
  }

  ranked.sort((a, b) => {
    if (b.likes !== a.likes) return b.likes - a.likes;
    if (b.likePct !== a.likePct) return b.likePct - a.likePct;
    if (a.dislikes !== b.dislikes) return a.dislikes - b.dislikes;
    return b.item.popularityScore - a.item.popularityScore;
  });

  return ranked.slice(0, limit);
}

export function computeAllShownRankedGames(
  items: readonly CatalogItem[],
  seenItemIds: readonly string[],
  votes: readonly LobbyVote[],
): RankedGame[] {
  const itemsById = new Map<string, CatalogItem>();
  for (const item of items) itemsById.set(item.id, item);

  const ids = new Set<string>();
  for (const id of seenItemIds) ids.add(id);
  for (const vote of votes) ids.add(vote.itemId);

  const ranked: RankedGame[] = [];

  for (const id of ids) {
    const item = itemsById.get(id);
    if (!item) continue;

    const counts = countVotesForItem(votes, id);
    const totalVotes = counts.like + counts.played + counts.dislike;

    ranked.push({
      item,
      likes: counts.like,
      played: counts.played,
      dislikes: counts.dislike,
      totalVotes,
      likePct: totalVotes > 0 ? Math.round((counts.like / totalVotes) * 100) : 0,
    });
  }

  ranked.sort((a, b) => {
    if (b.likes !== a.likes) return b.likes - a.likes;
    if (a.dislikes !== b.dislikes) return a.dislikes - b.dislikes;
    if (b.likePct !== a.likePct) return b.likePct - a.likePct;
    if (a.played !== b.played) return a.played - b.played;
    return b.item.popularityScore - a.item.popularityScore;
  });

  return ranked;
}

function pickDiverseCandidate(
  candidates: CatalogItem[],
  pickedTagSet: Set<string>,
  rng: () => number,
): CatalogItem | null {
  if (candidates.length === 0) return null;

  const scored = candidates.map((item) => {
    const novelTagCount = item.tags.reduce(
      (acc, tag) => (pickedTagSet.has(tag.toLowerCase()) ? acc : acc + 1),
      0,
    );
    return { item, novelTagCount, tieBreak: rng() };
  });

  scored.sort((a, b) => {
    if (b.novelTagCount !== a.novelTagCount) return b.novelTagCount - a.novelTagCount;
    return a.tieBreak - b.tieBreak;
  });

  return scored[0]?.item ?? null;
}

export function pickVibeCheckItems(
  items: CatalogItem[],
  count = 6,
  now: Date = new Date(),
  rng: () => number = Math.random,
): CatalogItem[] {
  if (items.length === 0 || count <= 0) return [];

  const targetTotal = Math.min(count, items.length);
  const recentTarget = Math.min(Math.ceil(targetTotal / 2), targetTotal);
  const hitsTarget = targetTotal - recentTarget;

  const recentPool = items
    .filter((item) => computeRecencyBonus(item.releaseDate, now) >= 5)
    .sort((a, b) => b.popularityScore - a.popularityScore);

  const classicHitsPool = items
    .filter((item) => computeRecencyBonus(item.releaseDate, now) < 5)
    .sort((a, b) => b.popularityScore - a.popularityScore);

  const picked: CatalogItem[] = [];
  const pickedIds = new Set<string>();
  const pickedTags = new Set<string>();

  const addItem = (item: CatalogItem) => {
    picked.push(item);
    pickedIds.add(item.id);
    for (const tag of item.tags) pickedTags.add(tag.toLowerCase());
  };

  const takeFromPool = (pool: CatalogItem[], target: number) => {
    let taken = 0;
    while (taken < target && picked.length < targetTotal) {
      const available = pool.filter((item) => !pickedIds.has(item.id));
      if (available.length === 0) break;
      // Add slight randomness: pick among top candidates with novelty preference
      const candidate = pickDiverseCandidate(available.slice(0, Math.min(available.length, 8)), pickedTags, rng);
      if (!candidate) break;
      addItem(candidate);
      taken++;
    }
  };

  takeFromPool(recentPool, recentTarget);
  takeFromPool(classicHitsPool, hitsTarget);

  // Fill remaining slots from all remaining items if either pool was short
  if (picked.length < targetTotal) {
    const remaining = items
      .filter((item) => !pickedIds.has(item.id))
      .sort((a, b) => b.popularityScore - a.popularityScore);
    for (const item of remaining) {
      if (picked.length >= targetTotal) break;
      addItem(item);
    }
  }

  return picked;
}

export function pickNextItem(
  items: CatalogItem[],
  seenItemIds: readonly string[],
  votes: readonly LobbyVote[],
  filters: LobbyFilters,
  options?: { mode?: PickerMode; now?: Date; rng?: () => number; excludeId?: string | null },
): { item: CatalogItem | null; resetSeen: boolean; weight: number } {
  const mode = options?.mode;
  const now = options?.now ?? new Date();
  const rng = options?.rng ?? Math.random;
  const excludeId = options?.excludeId ?? null;

  const filtered = filterCatalog(items, filters, mode);
  if (filtered.length === 0) {
    return { item: null, resetSeen: false, weight: 0 };
  }

  const seenSet = new Set(seenItemIds);
  let pool = filtered.filter((item) => !seenSet.has(item.id));
  let resetSeen = false;

  if (pool.length === 0) {
    pool = filtered.slice();
    resetSeen = true;
  }

  if (excludeId && pool.length > 1) {
    const withoutExcluded = pool.filter((item) => item.id !== excludeId);
    if (withoutExcluded.length > 0) {
      pool = withoutExcluded;
    }
  }

  const allItemsById = new Map<string, CatalogItem>();
  for (const item of items) allItemsById.set(item.id, item);

  const weighted = pool.map((item) => ({
    item,
    weight: computeItemWeight(item, allItemsById, votes, now),
  }));

  const totalWeight = weighted.reduce((acc, entry) => acc + entry.weight, 0);
  if (totalWeight <= 0) {
    return { item: null, resetSeen, weight: 0 };
  }

  const threshold = rng() * totalWeight;
  let cumulative = 0;
  for (const entry of weighted) {
    cumulative += entry.weight;
    if (threshold < cumulative) {
      return { item: entry.item, resetSeen, weight: entry.weight };
    }
  }

  // Fallback for floating point edge cases
  const last = weighted[weighted.length - 1];
  return { item: last.item, resetSeen, weight: last.weight };
}

export function countVotesForItem(
  votes: readonly LobbyVote[],
  itemId: string,
): { like: number; played: number; dislike: number } {
  const counts = { like: 0, played: 0, dislike: 0 };
  for (const vote of votes) {
    if (vote.itemId !== itemId) continue;
    if (vote.vote === 'like') counts.like++;
    else if (vote.vote === 'played') counts.played++;
    else if (vote.vote === 'dislike') counts.dislike++;
  }
  return counts;
}

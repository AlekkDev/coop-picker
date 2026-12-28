import { describe, it, expect } from 'vitest';
import {
  computeRecencyBonus,
  computeItemWeight,
  filterCatalog,
  pickVibeCheckItems,
  pickNextItem,
  countVotesForItem,
} from './recommender';
import type { CatalogItem, LobbyFilters, LobbyVote } from './types';

const NOW = new Date('2025-01-01T00:00:00Z');

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'item-1',
    mode: 'game',
    externalId: 'ext-1',
    title: 'Test Game',
    shortDescription: 'desc',
    releaseDate: '2024-12-01',
    releaseDateLabel: 'Dec 2024',
    priceDisplay: 'Free',
    isFree: true,
    rating: 8.5,
    tags: ['action', 'co-op'],
    headerImage: 'header.jpg',
    screenshots: [],
    trailers: [],
    storeUrl: 'https://store.example/1',
    popularityScore: 100,
    ...overrides,
  };
}

function makeVote(overrides: Partial<LobbyVote> = {}): LobbyVote {
  return {
    lobbyCode: 'LOBBY',
    itemId: 'item-1',
    playerId: 'p1',
    playerName: 'Player',
    vote: 'like',
    ...overrides,
  };
}

function daysAgoIso(days: number): string {
  const d = new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

describe('computeRecencyBonus', () => {
  it('returns +8 for 3 months old', () => {
    expect(computeRecencyBonus(daysAgoIso(90), NOW)).toBe(8);
  });

  it('returns +5 for 9 months old', () => {
    expect(computeRecencyBonus(daysAgoIso(270), NOW)).toBe(5);
  });

  it('returns +2 for 18 months old', () => {
    expect(computeRecencyBonus(daysAgoIso(550), NOW)).toBe(2);
  });

  it('returns 0 for 36 months old', () => {
    expect(computeRecencyBonus(daysAgoIso(1095), NOW)).toBe(0);
  });

  it('returns 0 for null', () => {
    expect(computeRecencyBonus(null, NOW)).toBe(0);
  });

  it('returns 0 for invalid date', () => {
    expect(computeRecencyBonus('not-a-date', NOW)).toBe(0);
  });

  it('returns 0 for future date', () => {
    const future = new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    expect(computeRecencyBonus(future, NOW)).toBe(0);
  });
});

describe('computeItemWeight', () => {
  it('computes BaseScore + RecencyBonus with no votes', () => {
    const item = makeItem({ releaseDate: daysAgoIso(90) });
    const map = new Map([[item.id, item]]);
    // Base 10 + recency 8 = 18, no votes => multiplier 1
    expect(computeItemWeight(item, map, [], NOW)).toBeCloseTo(18, 5);
  });

  it('adds +1.5 per matching tag for like votes', () => {
    const item = makeItem({ id: 'a', tags: ['action', 'co-op'] });
    const liked = makeItem({ id: 'liked', tags: ['action'] });
    const map = new Map([
      [item.id, item],
      [liked.id, liked],
    ]);
    const votes = [makeVote({ itemId: 'liked', vote: 'like' })];
    // Base 10 + recency 8 + 1.5*1 = 19.5
    expect(computeItemWeight(item, map, votes, NOW)).toBeCloseTo(19.5, 5);
  });

  it('subtracts -1.0 per matching tag for dislike votes', () => {
    const item = makeItem({ id: 'a', tags: ['action', 'co-op'] });
    const disliked = makeItem({ id: 'disliked', tags: ['action', 'co-op'] });
    const map = new Map([
      [item.id, item],
      [disliked.id, disliked],
    ]);
    const votes = [makeVote({ itemId: 'disliked', vote: 'dislike' })];
    // Base 10 + 8 - 2.0 = 16
    expect(computeItemWeight(item, map, votes, NOW)).toBeCloseTo(16, 5);
  });

  it('ignores played votes for tag affinity', () => {
    const item = makeItem({ id: 'a', tags: ['action'] });
    const played = makeItem({ id: 'played', tags: ['action'] });
    const map = new Map([
      [item.id, item],
      [played.id, played],
    ]);
    const votes = [makeVote({ itemId: 'played', vote: 'played' })];
    // Base 10 + 8 = 18
    expect(computeItemWeight(item, map, votes, NOW)).toBeCloseTo(18, 5);
  });

  it('floors the base at 0.5', () => {
    const item = makeItem({ id: 'a', tags: ['action'], releaseDate: null });
    const disliked = makeItem({ id: 'disliked', tags: ['action'] });
    const map = new Map([
      [item.id, item],
      [disliked.id, disliked],
    ]);
    // 10 dislikes all matching => -10, base 0, floored to 0.5
    const votes = Array.from({ length: 20 }, (_, i) =>
      makeVote({ itemId: 'disliked', vote: 'dislike', playerId: `p${i}` }),
    );
    // Base 10 - 20 = -10 => floor 0.5
    expect(computeItemWeight(item, map, votes, NOW)).toBeCloseTo(0.5, 5);
  });

  it('multiplies per-player vote multipliers on the item', () => {
    const item = makeItem({ id: 'a', releaseDate: null, tags: [] });
    const map = new Map([[item.id, item]]);
    // Base 10, one like = 1.6 => 16
    expect(
      computeItemWeight(item, map, [makeVote({ itemId: 'a', vote: 'like' })], NOW),
    ).toBeCloseTo(16, 5);

    // one played = 0.45 => 4.5
    expect(
      computeItemWeight(item, map, [makeVote({ itemId: 'a', vote: 'played' })], NOW),
    ).toBeCloseTo(4.5, 5);

    // one dislike = 0.2 => 2
    expect(
      computeItemWeight(item, map, [makeVote({ itemId: 'a', vote: 'dislike' })], NOW),
    ).toBeCloseTo(2, 5);

    // like + played = 1.6 * 0.45 = 0.72 => 7.2
    expect(
      computeItemWeight(
        item,
        map,
        [
          makeVote({ itemId: 'a', vote: 'like', playerId: 'p1' }),
          makeVote({ itemId: 'a', vote: 'played', playerId: 'p2' }),
        ],
        NOW,
      ),
    ).toBeCloseTo(7.2, 5);
  });
});

describe('filterCatalog', () => {
  const items = [
    makeItem({ id: 'free-high', mode: 'game', isFree: true, rating: 9, tags: ['Action', 'RPG'] }),
    makeItem({ id: 'paid-high', mode: 'game', isFree: false, rating: 8, tags: ['Action'] }),
    makeItem({ id: 'free-low', mode: 'game', isFree: true, rating: 5, tags: ['Puzzle'] }),
    makeItem({ id: 'movie-1', mode: 'movie', isFree: true, rating: 9, tags: ['Action'] }),
    makeItem({ id: 'no-rating', mode: 'game', isFree: true, rating: null, tags: ['Action'] }),
  ];

  it('filters by mode', () => {
    const result = filterCatalog(items, { tags: [], freeOnly: false, minRating: 0 }, 'game');
    expect(result.map((i) => i.id)).toEqual(['free-high', 'paid-high', 'free-low', 'no-rating']);
  });

  it('filters by freeOnly', () => {
    const result = filterCatalog(
      items,
      { tags: [], freeOnly: true, minRating: 0 },
      'game',
    );
    expect(result.map((i) => i.id)).toEqual(['free-high', 'free-low', 'no-rating']);
  });

  it('filters by minRating, excluding null ratings', () => {
    const result = filterCatalog(
      items,
      { tags: [], freeOnly: false, minRating: 8 },
      'game',
    );
    expect(result.map((i) => i.id)).toEqual(['free-high', 'paid-high']);
  });

  it('filters by tags case-insensitively (any match)', () => {
    const result = filterCatalog(
      items,
      { tags: ['action'], freeOnly: false, minRating: 0 },
      'game',
    );
    expect(result.map((i) => i.id)).toEqual(['free-high', 'paid-high', 'no-rating']);
  });
});

describe('pickVibeCheckItems', () => {
  function makeCatalog(count: number): CatalogItem[] {
    const recent = Math.ceil(count / 2);
    const arr: CatalogItem[] = [];
    for (let i = 0; i < count; i++) {
      const isRecent = i < recent;
      arr.push(
        makeItem({
          id: `item-${i}`,
          title: `Game ${i}`,
          releaseDate: isRecent ? daysAgoIso(30) : daysAgoIso(1000),
          popularityScore: count - i,
          tags: [`tag-${i % 5}`, `unique-${i}`],
        }),
      );
    }
    return arr;
  }

  it('returns 6 unique items mixing recent releases and popular hits', () => {
    const catalog = makeCatalog(12);
    const picked = pickVibeCheckItems(catalog, 6, NOW, () => 0.5);
    expect(picked).toHaveLength(6);
    const ids = new Set(picked.map((i) => i.id));
    expect(ids.size).toBe(6);

    const recentCount = picked.filter((i) => computeRecencyBonus(i.releaseDate, NOW) >= 5).length;
    expect(recentCount).toBeGreaterThanOrEqual(2);
    expect(recentCount).toBeLessThanOrEqual(4);
  });

  it('handles catalogs smaller than 6 items', () => {
    const catalog = makeCatalog(3);
    const picked = pickVibeCheckItems(catalog, 6, NOW, () => 0.5);
    expect(picked).toHaveLength(3);
    expect(new Set(picked.map((i) => i.id)).size).toBe(3);
  });

  it('handles an empty catalog', () => {
    expect(pickVibeCheckItems([], 6, NOW, () => 0.5)).toEqual([]);
  });
});

describe('pickNextItem', () => {
  const filters: LobbyFilters = { tags: [], freeOnly: false, minRating: 0 };

  it('skips seen items', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' }), makeItem({ id: 'c' })];
    const result = pickNextItem(items, ['a', 'b'], [], filters, {
      now: NOW,
      rng: () => 0,
    });
    expect(result.item?.id).toBe('c');
    expect(result.resetSeen).toBe(false);
  });

  it('resets seen pool when all items are exhausted', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const result = pickNextItem(items, ['a', 'b'], [], filters, {
      now: NOW,
      rng: () => 0,
    });
    expect(result.item).not.toBeNull();
    expect(result.resetSeen).toBe(true);
  });

  it('returns null when filter pool is empty', () => {
    const items = [makeItem({ id: 'a', isFree: false })];
    const result = pickNextItem(items, [], [], { tags: [], freeOnly: true, minRating: 0 }, {
      now: NOW,
      rng: () => 0,
    });
    expect(result.item).toBeNull();
    expect(result.weight).toBe(0);
    expect(result.resetSeen).toBe(false);
  });

  it('respects weights deterministically via fixed rng', () => {
    const high = makeItem({
      id: 'high',
      releaseDate: daysAgoIso(30),
      tags: [],
      rating: 9,
      popularityScore: 100,
    });
    const low = makeItem({
      id: 'low',
      releaseDate: null,
      tags: [],
      rating: 5,
      popularityScore: 1,
    });
    // high weight = 10+8 = 18, low weight = 10. Total 28.
    // rng=0.5 => threshold = 14 => picks high (18 >= 14)
    const resultHigh = pickNextItem([high, low], [], [], filters, {
      now: NOW,
      rng: () => 0.5,
    });
    expect(resultHigh.item?.id).toBe('high');
    expect(resultHigh.weight).toBeCloseTo(18, 5);

    // rng=0.1 => threshold = 2.8 => picks first item.
    // Order: high then low. threshold 2.8 < 18 => high.
    const resultFirst = pickNextItem([high, low], [], [], filters, {
      now: NOW,
      rng: () => 0.1,
    });
    expect(resultFirst.item?.id).toBe('high');

    // rng=0.99 => threshold = 27.72 => high (18) then low (10) -> low
    const resultLow = pickNextItem([high, low], [], [], filters, {
      now: NOW,
      rng: () => 0.99,
    });
    expect(resultLow.item?.id).toBe('low');
    expect(resultLow.weight).toBeCloseTo(10, 5);
  });

  it('excludes excludeId from immediate repeat when pool has >1 item', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const result = pickNextItem(items, [], [], filters, {
      now: NOW,
      rng: () => 0,
      excludeId: 'a',
    });
    expect(result.item?.id).toBe('b');
  });
});

describe('countVotesForItem', () => {
  it('counts votes for a specific item', () => {
    const votes = [
      makeVote({ itemId: 'a', vote: 'like', playerId: 'p1' }),
      makeVote({ itemId: 'a', vote: 'like', playerId: 'p2' }),
      makeVote({ itemId: 'a', vote: 'played', playerId: 'p3' }),
      makeVote({ itemId: 'a', vote: 'dislike', playerId: 'p4' }),
      makeVote({ itemId: 'b', vote: 'like', playerId: 'p5' }),
    ];
    expect(countVotesForItem(votes, 'a')).toEqual({ like: 2, played: 1, dislike: 1 });
    expect(countVotesForItem(votes, 'b')).toEqual({ like: 1, played: 0, dislike: 0 });
    expect(countVotesForItem(votes, 'missing')).toEqual({ like: 0, played: 0, dislike: 0 });
  });
});

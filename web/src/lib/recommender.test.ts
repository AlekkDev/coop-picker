import { describe, it, expect } from 'vitest';
import {
  filterCatalog,
  computeRecencyBonus,
  computeItemWeight,
  computeTopRankedGames,
  computeAllShownRankedGames,
  pickVibeCheckItems,
  pickNextItem,
  countVotesForItem,
} from './recommender';
import type { CatalogItem, LobbyVote } from './types';
import { DEFAULT_FILTERS } from './types';

function makeItem(overrides: Partial<CatalogItem> & { id: string }): CatalogItem {
  return {
    mode: 'game',
    externalId: overrides.id,
    title: `Game ${overrides.id}`,
    shortDescription: '',
    releaseDate: null,
    releaseDateLabel: '',
    priceDisplay: '$0',
    isFree: false,
    rating: null,
    tags: [],
    headerImage: '',
    screenshots: [],
    trailers: [],
    storeUrl: '',
    popularityScore: 50,
    ...overrides,
  };
}

function makeVote(itemId: string, vote: LobbyVote['vote'], playerId = 'p1'): LobbyVote {
  return {
    lobbyCode: 'ABC123',
    itemId,
    playerId,
    playerName: playerId,
    vote,
  };
}

const NOW = new Date('2026-01-01T00:00:00Z');

describe('filterCatalog', () => {
  it('filters by mode, freeOnly, minRating, and tags', () => {
    const items = [
      makeItem({ id: 'a', mode: 'game', isFree: true, rating: 90, tags: ['Action'] }),
      makeItem({ id: 'b', mode: 'movie', isFree: true, rating: 90, tags: ['Action'] }),
      makeItem({ id: 'c', mode: 'game', isFree: false, rating: 80, tags: ['Horror'] }),
      makeItem({ id: 'd', mode: 'game', isFree: true, rating: null, tags: ['action'] }),
    ];

    expect(filterCatalog(items, DEFAULT_FILTERS, 'game').map((i) => i.id)).toEqual(['a', 'c', 'd']);
    expect(
      filterCatalog(items, { ...DEFAULT_FILTERS, freeOnly: true }, 'game').map((i) => i.id),
    ).toEqual(['a', 'd']);
    expect(
      filterCatalog(items, { ...DEFAULT_FILTERS, minRating: 85 }, 'game').map((i) => i.id),
    ).toEqual(['a']);
    expect(
      filterCatalog(items, { ...DEFAULT_FILTERS, tags: ['action'] }, 'game').map((i) => i.id),
    ).toEqual(['a', 'd']);
  });
});

describe('computeRecencyBonus', () => {
  it('gives step bonuses based on age', () => {
    expect(computeRecencyBonus('2025-12-01', NOW)).toBe(12);
    expect(computeRecencyBonus('2025-01-15', NOW)).toBe(9);
    expect(computeRecencyBonus('2024-06-01', NOW)).toBe(5);
    expect(computeRecencyBonus('2022-06-01', NOW)).toBe(2);
    expect(computeRecencyBonus('2020-01-01', NOW)).toBe(0);
    expect(computeRecencyBonus(null, NOW)).toBe(0);
  });

  it('returns 0 for invalid or future dates', () => {
    expect(computeRecencyBonus('not-a-date', NOW)).toBe(0);
    expect(computeRecencyBonus('2026-06-01', NOW)).toBe(0);
  });
});

describe('computeItemWeight', () => {
  it('applies vote multipliers to the item itself', () => {
    const item = makeItem({ id: 'x' });
    const map = new Map([[item.id, item]]);
    expect(computeItemWeight(item, map, [makeVote('x', 'like')], NOW)).toBeCloseTo(16);
    expect(computeItemWeight(item, map, [makeVote('x', 'played')], NOW)).toBeCloseTo(4.5);
    expect(computeItemWeight(item, map, [makeVote('x', 'dislike')], NOW)).toBeCloseTo(2);
  });

  it('lowers matching-tag games after 4/4 dislikes but keeps weight well above 0', () => {
    const forest = makeItem({ id: 'forest', tags: ['Survival', 'Horror'] });
    const otherSurvival = makeItem({ id: 'other', tags: ['Survival', 'Horror'] });
    const comedy = makeItem({ id: 'comedy', tags: ['Comedy'] });
    const map = new Map([
      [forest.id, forest],
      [otherSurvival.id, otherSurvival],
      [comedy.id, comedy],
    ]);

    const votes: LobbyVote[] = [
      makeVote('forest', 'dislike', 'p1'),
      makeVote('forest', 'dislike', 'p2'),
      makeVote('forest', 'dislike', 'p3'),
      makeVote('forest', 'dislike', 'p4'),
    ];

    const survivalWeight = computeItemWeight(otherSurvival, map, votes, NOW);
    const comedyWeight = computeItemWeight(comedy, map, votes, NOW);

    expect(survivalWeight).toBeLessThan(comedyWeight);
    // Light/gradual: reduced but not hard-banned, still far above 0 above confidence 4/3
    expect(survivalWeight).toBeGreaterThan(2);
    expect(comedyWeight).toBeCloseTo(10);
  });

  it('gently boosts matching-tag games after high like percentage', () => {
    const likesGame = makeItem({ id: 'loved', tags: ['Survival', 'Horror'] });
    const similar = makeItem({ id: 'similar', tags: ['Survival', 'Horror'] });
    const unrelated = makeItem({ id: 'unrelated', tags: ['Comedy'] });
    const map = new Map([
      [likesGame.id, likesGame],
      [similar.id, similar],
      [unrelated.id, unrelated],
    ]);

    const votes: LobbyVote[] = [
      makeVote('loved', 'like', 'p1'),
      makeVote('loved', 'like', 'p2'),
      makeVote('loved', 'like', 'p3'),
      makeVote('loved', 'like', 'p4'),
    ];

    const similarWeight = computeItemWeight(similar, map, votes, NOW);
    const unrelatedWeight = computeItemWeight(unrelated, map, votes, NOW);

    expect(similarWeight).toBeGreaterThan(unrelatedWeight);
    expect(unrelatedWeight).toBeCloseTo(10);
  });

  it('adds a +2.5 boost for indie friendslop items', () => {
    const friendslop = makeItem({ id: 'fs', tags: ['Indie', 'Physics', 'Party'] });
    const indieOnly = makeItem({ id: 'io', tags: ['Indie', 'Action'] });
    const friendslopOnly = makeItem({ id: 'fo', tags: ['Physics', 'Party'] });
    const map = new Map([
      [friendslop.id, friendslop],
      [indieOnly.id, indieOnly],
      [friendslopOnly.id, friendslopOnly],
    ]);

    expect(computeItemWeight(friendslop, map, [], NOW)).toBeCloseTo(12.5);
    expect(computeItemWeight(indieOnly, map, [], NOW)).toBeCloseTo(10);
    expect(computeItemWeight(friendslopOnly, map, [], NOW)).toBeCloseTo(10);
  });

  it('matches indie friendslop tags case-insensitively', () => {
    const item = makeItem({ id: 'fs', tags: ['indie', 'psychological horror'] });
    const map = new Map([[item.id, item]]);
    expect(computeItemWeight(item, map, [], NOW)).toBeCloseTo(12.5);
  });

  it('stacks recency bonus with indie friendslop boost', () => {
    const item = makeItem({
      id: 'fresh',
      releaseDate: '2025-12-01',
      tags: ['Indie', 'Funny'],
    });
    const map = new Map([[item.id, item]]);
    expect(computeItemWeight(item, map, [], NOW)).toBeCloseTo(24.5);
  });
});

describe('countVotesForItem', () => {
  it('counts votes per option', () => {
    const votes = [
      makeVote('a', 'like'),
      makeVote('a', 'played', 'p2'),
      makeVote('b', 'dislike'),
    ];
    expect(countVotesForItem(votes, 'a')).toEqual({ like: 1, played: 1, dislike: 0 });
    expect(countVotesForItem(votes, 'b')).toEqual({ like: 0, played: 0, dislike: 1 });
  });
});

describe('computeTopRankedGames', () => {
  it('returns at most 5 games ordered by likes then likePct then fewer dislikes', () => {
    const items = [
      makeItem({ id: 'g1', popularityScore: 10 }),
      makeItem({ id: 'g2', popularityScore: 20 }),
      makeItem({ id: 'g3', popularityScore: 30 }),
      makeItem({ id: 'g4', popularityScore: 40 }),
      makeItem({ id: 'g5', popularityScore: 50 }),
      makeItem({ id: 'g6', popularityScore: 60 }),
    ];

    const votes: LobbyVote[] = [
      // g1: 2 likes, 2 dislikes -> 50%
      makeVote('g1', 'like', 'p1'),
      makeVote('g1', 'like', 'p2'),
      makeVote('g1', 'dislike', 'p3'),
      makeVote('g1', 'dislike', 'p4'),
      // g2: 2 likes, 1 played -> 66.7%
      makeVote('g2', 'like', 'p1'),
      makeVote('g2', 'like', 'p2'),
      makeVote('g2', 'played', 'p3'),
      // g3: 2 likes, 0 dislikes + popularity 30
      makeVote('g3', 'like', 'p1'),
      makeVote('g3', 'like', 'p2'),
      // g4: 1 like
      makeVote('g4', 'like', 'p1'),
      // g5: 0 likes (only played)
      makeVote('g5', 'played', 'p1'),
      // g6: 3 likes
      makeVote('g6', 'like', 'p1'),
      makeVote('g6', 'like', 'p2'),
      makeVote('g6', 'like', 'p3'),
    ];

    const ranked = computeTopRankedGames(items, votes);

    expect(ranked).toHaveLength(5);
    expect(ranked[0]?.item.id).toBe('g6');
    // g2 has 67% likePct, beats g3 (100% likePct but tie-break first by likes then likePct...
    // g2 and g3 both have 2 likes; likePct: g3=100 > g2=67, so g3 second.
    expect(ranked[1]?.item.id).toBe('g3');
    expect(ranked[2]?.item.id).toBe('g2');
    // g1: 2 likes, 50% likePct, 2 dislikes
    expect(ranked[3]?.item.id).toBe('g1');
    expect(ranked[4]?.item.id).toBe('g4');
    expect(ranked.some((r) => r.item.id === 'g5')).toBe(false);
  });

  it('breaks ties by fewer dislikes when likes and likePct are equal', () => {
    const items = [
      makeItem({ id: 'a' }),
      makeItem({ id: 'b' }),
    ];
    const votes: LobbyVote[] = [
      // a: 1 like, 1 dislike -> 50%
      makeVote('a', 'like', 'p1'),
      makeVote('a', 'dislike', 'p2'),
      // b: 1 like, 1 played -> 50%
      makeVote('b', 'like', 'p1'),
      makeVote('b', 'played', 'p2'),
    ];
    const ranked = computeTopRankedGames(items, votes);
    expect(ranked[0]?.item.id).toBe('b');
    expect(ranked[1]?.item.id).toBe('a');
    expect(ranked[0]?.likePct).toBe(50);
  });

  it('returns empty array when no likes exist', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const votes: LobbyVote[] = [makeVote('a', 'played'), makeVote('b', 'dislike')];
    expect(computeTopRankedGames(items, votes)).toEqual([]);
  });
});

describe('computeAllShownRankedGames', () => {
  it('includes all seen games even with 0 votes or only dislikes', () => {
    const items = [
      makeItem({ id: 'liked' }),
      makeItem({ id: 'unvoted' }),
      makeItem({ id: 'disliked' }),
    ];
    const votes: LobbyVote[] = [
      makeVote('liked', 'like', 'p1'),
      makeVote('disliked', 'dislike', 'p1'),
      makeVote('disliked', 'dislike', 'p2'),
    ];

    const ranked = computeAllShownRankedGames(items, ['liked', 'unvoted', 'disliked'], votes);

    expect(ranked).toHaveLength(3);
    expect(ranked.map((r) => r.item.id)).toEqual(['liked', 'unvoted', 'disliked']);
    expect(ranked[1]?.totalVotes).toBe(0);
    expect(ranked[1]?.likePct).toBe(0);
    expect(ranked[2]?.likes).toBe(0);
    expect(ranked[2]?.dislikes).toBe(2);
  });

  it('sorts strictly from most likes to unvoted to most dislikes', () => {
    const items = [
      makeItem({ id: 'a' }),
      makeItem({ id: 'b' }),
      makeItem({ id: 'c' }),
      makeItem({ id: 'd' }),
    ];
    const votes: LobbyVote[] = [
      // a: 3 likes
      makeVote('a', 'like', 'p1'),
      makeVote('a', 'like', 'p2'),
      makeVote('a', 'like', 'p3'),
      // b: 1 like, 1 dislike
      makeVote('b', 'like', 'p1'),
      makeVote('b', 'dislike', 'p2'),
      // c: 0 likes, 1 dislike
      makeVote('c', 'dislike', 'p1'),
      // d: 1 like, 0 dislikes
      makeVote('d', 'like', 'p1'),
    ];

    const ranked = computeAllShownRankedGames(items, ['a', 'b', 'c', 'd'], votes);

    expect(ranked.map((r) => r.item.id)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('deduplicates repeated IDs in seenItemIds', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const votes: LobbyVote[] = [makeVote('a', 'like', 'p1')];

    const ranked = computeAllShownRankedGames(items, ['a', 'a', 'b', 'b', 'a'], votes);

    expect(ranked).toHaveLength(2);
    expect(ranked.map((r) => r.item.id)).toEqual(['a', 'b']);
  });
});

describe('pickVibeCheckItems', () => {
  it('picks up to count items including recent and classic hits', () => {
    const items = [
      makeItem({ id: 'r1', releaseDate: '2025-12-01', popularityScore: 90, tags: ['Action'] }),
      makeItem({ id: 'r2', releaseDate: '2025-11-01', popularityScore: 80, tags: ['Comedy'] }),
      makeItem({ id: 'c1', releaseDate: '2010-01-01', popularityScore: 95, tags: ['Drama'] }),
      makeItem({ id: 'c2', releaseDate: '2012-01-01', popularityScore: 70, tags: ['Horror'] }),
    ];
    const picked = pickVibeCheckItems(items, 4, NOW);
    expect(picked).toHaveLength(4);
    expect(new Set(picked.map((p) => p.id)).size).toBe(4);
    expect(picked.some((p) => computeRecencyBonus(p.releaseDate, NOW) >= 5)).toBe(true);
  });
});

describe('pickNextItem', () => {
  it('resets seen pool when everything has been seen', () => {
    const items = [
      makeItem({ id: 'a' }),
      makeItem({ id: 'b' }),
    ];
    const result = pickNextItem(
      items,
      ['a', 'b'],
      [],
      DEFAULT_FILTERS,
      { mode: 'game', now: NOW, rng: () => 0 },
    );
    expect(result.resetSeen).toBe(true);
    expect(result.item).not.toBeNull();
  });

  it('excludes already seen items when possible', () => {
    const items = [
      makeItem({ id: 'a' }),
      makeItem({ id: 'b' }),
    ];
    const result = pickNextItem(
      items,
      ['a'],
      [],
      DEFAULT_FILTERS,
      { mode: 'game', now: NOW, rng: () => 0 },
    );
    expect(result.resetSeen).toBe(false);
    expect(result.item?.id).toBe('b');
  });

  it('avoids calling the same item via excludeId when alternatives exist', () => {
    const items = [
      makeItem({ id: 'a' }),
      makeItem({ id: 'b' }),
    ];
    const result = pickNextItem(
      items,
      [],
      [],
      DEFAULT_FILTERS,
      { mode: 'game', now: NOW, rng: () => 0, excludeId: 'a' },
    );
    expect(result.item?.id).toBe('b');
  });
});

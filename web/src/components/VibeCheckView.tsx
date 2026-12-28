import { useMemo } from 'react';
import {
  CheckCircle2,
  Dice5,
  Gamepad2,
  SkipForward,
  Star,
  Users,
} from 'lucide-react';
import type { CatalogItem, LobbyVote, VoteOption } from '../lib/types';
import VoteBar from './VoteBar';

interface VibeCheckViewProps {
  items: CatalogItem[];
  votes: LobbyVote[];
  currentPlayerId: string;
  onVote: (itemId: string, vote: VoteOption) => void;
  onFinishVibeCheck: () => void;
  onSkip: () => void;
}

export default function VibeCheckView({
  items,
  votes,
  currentPlayerId,
  onVote,
  onFinishVibeCheck,
  onSkip,
}: VibeCheckViewProps) {
  const votesByItem = useMemo(() => {
    const map = new Map<string, LobbyVote[]>();
    for (const item of items) {
      map.set(item.id, []);
    }
    for (const vote of votes) {
      const list = map.get(vote.itemId);
      if (list) list.push(vote);
    }
    return map;
  }, [items, votes]);

  const myVotedCount = useMemo(() => {
    const votedIds = new Set<string>();
    for (const vote of votes) {
      if (vote.playerId === currentPlayerId) votedIds.add(vote.itemId);
    }
    return items.filter((item) => votedIds.has(item.id)).length;
  }, [items, votes, currentPlayerId]);

  const totalVotesCast = useMemo(
    () => items.reduce((sum, item) => sum + (votesByItem.get(item.id)?.length ?? 0), 0),
    [items, votesByItem],
  );

  const progressPct = items.length > 0 ? Math.round((myVotedCount / items.length) * 100) : 0;
  const allVoted = items.length > 0 && myVotedCount === items.length;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 pb-32 pt-6 sm:px-6">
      {/* Header */}
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#F3F4F6]">
          Quick vibe check
        </h1>
        <p className="text-sm text-[#9CA3AF]">
          Vote on these 6 games so we can tune tonight&apos;s picks to the group.
        </p>
      </header>

      {/* Cards */}
      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#2A2E37] bg-[#16181D] p-10 text-center text-sm text-[#9CA3AF]">
          Loading the vibe-check lineup…
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const itemVotes = votesByItem.get(item.id) ?? [];
            const iVoted = itemVotes.some((vote) => vote.playerId === currentPlayerId);

            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#2A2E37] bg-[#16181D]"
              >
                {/* Header image */}
                <div className="relative aspect-[460/215] w-full overflow-hidden bg-black">
                  {item.headerImage ? (
                    <img
                      src={item.headerImage}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#4B5563]">
                      <Gamepad2 className="h-10 w-10" />
                    </div>
                  )}

                  <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-1 text-xs font-semibold tabular-nums ${
                        item.isFree
                          ? 'bg-black/75 text-[#34D399]'
                          : 'bg-black/75 text-[#F3F4F6]'
                      }`}
                    >
                      {item.isFree ? 'Free' : item.priceDisplay}
                    </span>
                    {item.rating !== null && (
                      <span className="flex items-center gap-1 rounded-md bg-black/75 px-2 py-1 text-xs font-semibold tabular-nums text-[#F3F4F6]">
                        <Star className="h-3 w-3 fill-[#F5A524] text-[#F5A524]" />
                        {item.rating.toFixed(1)}
                      </span>
                    )}
                  </div>

                  {iVoted && (
                    <span className="absolute right-3 top-3 flex items-center gap-1 rounded-md bg-black/75 px-2 py-1 text-xs font-semibold text-[#34D399]">
                      <CheckCircle2 className="h-3 w-3" />
                      Voted
                    </span>
                  )}
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2
                      className="line-clamp-1 text-base font-semibold text-[#F3F4F6]"
                      title={item.title}
                    >
                      {item.title}
                    </h2>
                    <span className="shrink-0 text-xs text-[#9CA3AF]">
                      {item.releaseDateLabel}
                    </span>
                  </div>

                  {item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-[#1F2229] px-2 py-0.5 text-[11px] font-medium text-[#D1D5DB]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="line-clamp-2 text-sm leading-relaxed text-[#9CA3AF]">
                    {item.shortDescription}
                  </p>
                </div>

                {/* Vote bar */}
                <div className="border-t border-[#2A2E37] p-3">
                  <VoteBar
                    itemId={item.id}
                    votes={itemVotes}
                    currentPlayerId={currentPlayerId}
                    onVote={(vote) => onVote(item.id, vote)}
                    compact
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Docked action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#2A2E37] bg-[#16181D]">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="tabular-nums text-[#D1D5DB]">
                {allVoted ? (
                  <span className="font-semibold text-[#34D399]">
                    All {items.length} voted
                  </span>
                ) : (
                  <>
                    <span className="font-semibold text-[#F3F4F6]">{myVotedCount}</span> of{' '}
                    {items.length} voted
                  </>
                )}
              </span>
              <span className="flex items-center gap-1 tabular-nums text-[#9CA3AF]">
                <Users className="h-3.5 w-3.5" />
                {totalVotesCast} total {totalVotesCast === 1 ? 'vote' : 'votes'}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1F2229]">
              <div
                className="h-full rounded-full bg-[#F5A524] transition-[width] duration-200 ease-[var(--ease-out)]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onSkip}
              className="btn-press flex items-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3.5 py-2.5 text-sm font-medium text-[#D1D5DB] hover:text-white"
            >
              <SkipForward className="h-4 w-4" />
              Skip
            </button>
            <button
              type="button"
              onClick={onFinishVibeCheck}
              className="btn-press flex items-center gap-1.5 rounded-lg bg-[#F5A524] px-4 py-2.5 text-sm font-semibold text-[#111215] hover:bg-[#fbbf49]"
            >
              <Dice5 className="h-4 w-4" />
              Start rolling
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

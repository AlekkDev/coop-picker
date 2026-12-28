import { useMemo } from 'react';
import {
  CheckCircle2,
  Dice5,
  Gamepad2,
  SkipForward,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import type { CatalogItem, LobbyVote, VoteOption } from '../lib/types';
import VoteBar from './VoteBar';
import { getRecencyBadge } from './SlopBrand';

interface VibeCheckViewProps {
  items: CatalogItem[];
  votes: LobbyVote[];
  currentPlayerId: string;
  onVote: (itemId: string, vote: VoteOption) => void;
  onFinishVibeCheck: () => void;
  onSkip: () => void;
}

const RECENCY_TONE_CLASSES: Record<'fresh' | 'recent' | 'classic', string> = {
  fresh: 'border-[#a3e635]/50 bg-[#a3e635]/15 text-[#a3e635]',
  recent: 'border-[#5865f2]/50 bg-[#5865f2]/15 text-[#8b95ff]',
  classic: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
};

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
      <header className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#131622]/90 p-5 shadow-2xl shadow-black/40 backdrop-blur sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#5865f2]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-16 h-64 w-64 rounded-full bg-[#a3e635]/10 blur-3xl"
        />

        <div className="relative flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#5865f2]/40 bg-[#5865f2]/15 text-[#8b95ff] shadow-lg shadow-[#5865f2]/20">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Quick Vibe Check
              </h1>
              <span className="inline-flex -rotate-2 items-center rounded-full border border-[#a3e635]/50 bg-[#a3e635]/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#a3e635] shadow-sm">
                6-Card Calibration
              </span>
            </div>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
              Vote on the same 6 games so we calibrate the room&apos;s collective braincell.
            </p>
          </div>
        </div>
      </header>

      {/* Cards */}
      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-3xl border border-dashed border-white/10 bg-[#131622]/60 p-10 text-center text-sm text-slate-400">
          Loading the vibe-check lineup…
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item, index) => {
            const itemVotes = votesByItem.get(item.id) ?? [];
            const iVoted = itemVotes.some((vote) => vote.playerId === currentPlayerId);
            const recency = getRecencyBadge(item.releaseDate);

            return (
              <article
                key={item.id}
                style={{ animationDelay: `${index * 45}ms` }}
                className="animate-slop-pop flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#131622]/90 shadow-xl shadow-black/40 backdrop-blur transition-all duration-200 hover:-translate-y-0.5 hover:border-[#5865f2]/60 hover:shadow-2xl hover:shadow-[#5865f2]/15"
              >
                {/* Header image */}
                <div className="relative aspect-[460/215] w-full overflow-hidden bg-[#1b1f2e]">
                  {item.headerImage ? (
                    <img
                      src={item.headerImage}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-600">
                      <Gamepad2 className="h-10 w-10" />
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#131622] to-transparent" />

                  <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-lg px-2 py-1 text-xs font-bold shadow-sm backdrop-blur ${
                        item.isFree
                          ? 'bg-[#a3e635] text-[#0b0d14]'
                          : 'bg-black/70 text-slate-100'
                      }`}
                    >
                      {item.isFree ? 'Free' : item.priceDisplay}
                    </span>
                    {item.rating !== null && (
                      <span className="flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-xs font-bold text-amber-300 backdrop-blur">
                        <Star className="h-3 w-3 fill-amber-300" />
                        {item.rating.toFixed(1)}
                      </span>
                    )}
                  </div>

                  <div className="absolute right-3 top-3 flex flex-col items-end gap-1.5">
                    {iVoted && (
                      <span className="flex items-center gap-1 rounded-lg bg-[#5865f2] px-2 py-1 text-xs font-bold text-white shadow-sm">
                        <CheckCircle2 className="h-3 w-3" />
                        Voted
                      </span>
                    )}
                    {recency && (
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider backdrop-blur ${
                          RECENCY_TONE_CLASSES[recency.tone]
                        }`}
                      >
                        {recency.label}
                      </span>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="line-clamp-1 text-base font-bold text-white" title={item.title}>
                      {item.title}
                    </h2>
                    <span className="shrink-0 text-xs font-medium text-slate-500">
                      {item.releaseDateLabel}
                    </span>
                  </div>

                  {item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="line-clamp-2 text-sm leading-relaxed text-slate-400">
                    {item.shortDescription}
                  </p>
                </div>

                {/* Vote bar */}
                <div className="border-t border-white/10 bg-black/20 p-3">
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

      {/* Sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-[#131622]/95 shadow-[0_-12px_32px_rgba(0,0,0,0.45)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3 text-xs font-medium">
              <span className="text-slate-300">
                {allVoted ? (
                  <span className="font-bold text-[#a3e635]">
                    All {items.length} cards voted — nice.
                  </span>
                ) : (
                  <>
                    You&apos;ve voted on{' '}
                    <span className="font-bold text-white">
                      {myVotedCount}/{items.length}
                    </span>{' '}
                    cards
                  </>
                )}
              </span>
              <span className="flex items-center gap-1 text-slate-500">
                <Users className="h-3.5 w-3.5" />
                {totalVotesCast} lobby {totalVotesCast === 1 ? 'vote' : 'votes'} cast
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#a3e635] via-[#5865f2] to-[#8b95ff] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onSkip}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3.5 py-2.5 text-sm font-semibold text-slate-400 transition-colors hover:border-slate-500 hover:bg-white/5 hover:text-slate-200"
            >
              <SkipForward className="h-4 w-4" />
              Skip Vibe Check
            </button>
            <button
              type="button"
              onClick={onFinishVibeCheck}
              className="flex items-center gap-1.5 rounded-xl bg-[#5865f2] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition-all hover:-translate-y-0.5 hover:bg-[#4752c4] hover:shadow-xl hover:shadow-[#5865f2]/40"
            >
              <Dice5 className="h-4 w-4" />
              Start Rolling with This Vibe
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

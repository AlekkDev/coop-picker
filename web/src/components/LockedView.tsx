import { useMemo } from 'react';
import {
  ExternalLink,
  Gamepad2,
  RefreshCw,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { CatalogItem, LobbyVote, VoteOption } from '../lib/types';
import MediaViewer from './MediaViewer';
import { SlopMascot } from './SlopBrand';

interface LockedViewProps {
  item: CatalogItem;
  votes: LobbyVote[];
  onNewRound: () => void;
  onCloseLobby: () => void;
}

const VOTE_META: Record<
  VoteOption,
  { label: string; icon: typeof ThumbsUp; accent: string }
> = {
  like: {
    label: 'Like',
    icon: ThumbsUp,
    accent: 'text-[#34D399]',
  },
  played: {
    label: 'Played',
    icon: Gamepad2,
    accent: 'text-[#60A5FA]',
  },
  dislike: {
    label: 'Dislike',
    icon: ThumbsDown,
    accent: 'text-[#F87171]',
  },
};

export default function LockedView({
  item,
  votes,
  onNewRound,
  onCloseLobby,
}: LockedViewProps) {
  const counts = useMemo(() => {
    const tally: Record<VoteOption, number> = { like: 0, played: 0, dislike: 0 };
    for (const vote of votes) {
      if (vote.itemId === item.id) tally[vote.vote] += 1;
    }
    return tally;
  }, [votes, item.id]);

  const totalVotes = counts.like + counts.played + counts.dislike;

  return (
    <div className="animate-stage-enter mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      {/* Header band */}
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <SlopMascot className="h-9 w-9" />
          <span className="inline-flex items-center rounded-full border border-[#34D399]/30 bg-[#34D399]/10 px-2.5 py-1 text-xs font-medium text-[#34D399]">
            Locked in for tonight
          </span>
        </div>

        <h1 className="font-display text-3xl font-bold tracking-tight text-[#F3F4F6] sm:text-4xl">
          {item.title}
        </h1>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#9CA3AF]">
          <span>{item.releaseDateLabel}</span>
          <span aria-hidden="true" className="text-[#4B5563]">
            •
          </span>
          <span className={item.isFree ? 'text-[#34D399]' : 'text-[#D1D5DB]'}>
            {item.isFree ? 'Free' : item.priceDisplay}
          </span>
          {item.rating !== null && (
            <>
              <span aria-hidden="true" className="text-[#4B5563]">
                •
              </span>
              <span className="flex items-center gap-1 tabular-nums text-[#D1D5DB]">
                <Star className="h-3.5 w-3.5 fill-[#F5A524] text-[#F5A524]" />
                {item.rating.toFixed(1)}
              </span>
            </>
          )}
        </div>
      </header>

      {/* Asymmetric stage */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="min-w-0 overflow-hidden rounded-xl border border-[#2A2E37] bg-black">
          <MediaViewer
            title={item.title}
            headerImage={item.headerImage}
            trailers={item.trailers}
            screenshots={item.screenshots}
          />
        </div>

        <div className="min-w-0 space-y-5 rounded-xl border border-[#2A2E37] bg-[#16181D] p-5">
          {item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {item.tags.slice(0, 6).map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-[#1F2229] px-2 py-0.5 text-[11px] font-medium text-[#D1D5DB]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          <p className="text-sm leading-relaxed text-[#9CA3AF]">{item.shortDescription}</p>

          {/* Final vote tally */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-[#9CA3AF]">
              <span className="font-medium text-[#D1D5DB]">Final vote tally</span>
              <span className="tabular-nums">
                {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(VOTE_META) as VoteOption[]).map((option) => {
                const meta = VOTE_META[option];
                const Icon = meta.icon;
                return (
                  <div
                    key={option}
                    className="flex flex-col items-center gap-1 rounded-lg bg-[#1F2229] px-2 py-2.5 text-center"
                  >
                    <Icon className={`h-4 w-4 ${meta.accent}`} />
                    <span className="text-xl font-bold leading-none tabular-nums text-[#F3F4F6]">
                      {counts[option]}
                    </span>
                    <span className="text-[11px] font-medium text-[#9CA3AF]">{meta.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Primary external action */}
          {item.storeUrl ? (
            <a
              href={item.storeUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-press flex items-center justify-center gap-2 rounded-lg bg-[#F5A524] px-4 py-3 text-sm font-semibold text-[#111215] hover:bg-[#fbbf49]"
            >
              Open on Steam
              <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <span className="flex items-center justify-center rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-3 text-sm font-medium text-[#9CA3AF]">
              No store link available
            </span>
          )}
        </div>
      </div>

      {/* Quiet footer actions */}
      <div className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onCloseLobby}
          className="btn-press flex items-center justify-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-2.5 text-sm font-medium text-[#D1D5DB] hover:text-white"
        >
          <X className="h-4 w-4" />
          Close lobby
        </button>
        <button
          type="button"
          onClick={onNewRound}
          className="btn-press flex items-center justify-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-2.5 text-sm font-medium text-[#D1D5DB] hover:text-white"
        >
          <RefreshCw className="h-4 w-4" />
          Start new round
        </button>
      </div>
    </div>
  );
}

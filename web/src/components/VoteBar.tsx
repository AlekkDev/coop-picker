import { CheckCircle2, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { LobbyVote, VoteOption } from '../lib/types';
import { getPlayerBadge } from './SlopBrand';

interface VoteBarProps {
  itemId: string;
  votes: LobbyVote[];
  currentPlayerId: string;
  onVote: (vote: VoteOption) => void;
  compact?: boolean;
}

const VOTE_OPTIONS: {
  value: VoteOption;
  label: string;
  shortLabel: string;
  Icon: typeof ThumbsUp;
  activeClass: string;
  idleClass: string;
  countActiveClass: string;
  dotClass: string;
}[] = [
  {
    value: 'like',
    label: 'Down to Play',
    shortLabel: 'Like',
    Icon: ThumbsUp,
    activeClass:
      'border-emerald-400/70 bg-emerald-400/15 text-emerald-200 shadow-[0_0_20px_-6px_rgba(52,211,153,0.9)]',
    idleClass:
      'border-white/10 bg-white/5 text-slate-300 hover:border-emerald-400/50 hover:bg-emerald-400/10 hover:text-emerald-200',
    countActiveClass: 'bg-emerald-400 text-[#0b0d14]',
    dotClass: 'bg-emerald-400',
  },
  {
    value: 'played',
    label: 'Played It',
    shortLabel: 'Played',
    Icon: CheckCircle2,
    activeClass:
      'border-amber-400/70 bg-amber-400/15 text-amber-200 shadow-[0_0_20px_-6px_rgba(251,191,36,0.9)]',
    idleClass:
      'border-white/10 bg-white/5 text-slate-300 hover:border-amber-400/50 hover:bg-amber-400/10 hover:text-amber-200',
    countActiveClass: 'bg-amber-400 text-[#0b0d14]',
    dotClass: 'bg-amber-400',
  },
  {
    value: 'dislike',
    label: 'Nah',
    shortLabel: 'Nah',
    Icon: ThumbsDown,
    activeClass:
      'border-rose-400/70 bg-rose-400/15 text-rose-200 shadow-[0_0_20px_-6px_rgba(251,113,133,0.9)]',
    idleClass:
      'border-white/10 bg-white/5 text-slate-300 hover:border-rose-400/50 hover:bg-rose-400/10 hover:text-rose-200',
    countActiveClass: 'bg-rose-400 text-[#0b0d14]',
    dotClass: 'bg-rose-400',
  },
];

export default function VoteBar({
  itemId,
  votes,
  currentPlayerId,
  onVote,
  compact = false,
}: VoteBarProps) {
  const itemVotes = votes.filter((vote) => vote.itemId === itemId);
  const myVote = itemVotes.find((vote) => vote.playerId === currentPlayerId)?.vote ?? null;

  const countFor = (option: VoteOption) =>
    itemVotes.filter((vote) => vote.vote === option).length;

  return (
    <div className="space-y-2.5">
      <div className={compact ? 'grid grid-cols-3 gap-1.5' : 'flex flex-wrap gap-2 sm:gap-2.5'}>
        {VOTE_OPTIONS.map(
          ({ value, label, shortLabel, Icon, activeClass, idleClass, countActiveClass }) => {
            const active = myVote === value;
            const count = countFor(value);
            return (
              <button
                key={value}
                type="button"
                onClick={() => onVote(value)}
                aria-pressed={active}
                className={
                  compact
                    ? `inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
                        active ? activeClass : idleClass
                      }`
                    : `inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-2 text-sm font-semibold transition-all duration-150 active:scale-95 ${
                        active ? activeClass : idleClass
                      }`
                }
              >
                <Icon className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} />
                <span>{compact ? shortLabel : label}</span>
                <span
                  className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold transition ${
                    active ? countActiveClass : 'bg-[#0b0d14] text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          },
        )}
      </div>

      {!compact && itemVotes.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {VOTE_OPTIONS.map(({ value, label, Icon, dotClass }) => {
            const voters = itemVotes.filter((vote) => vote.vote === value);
            if (voters.length === 0) return null;
            return (
              <div key={value} className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400">
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </span>
                {voters.map((vote) => {
                  const badge = getPlayerBadge(vote.playerName);
                  return (
                    <span
                      key={vote.playerId}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 py-0.5 pl-0.5 pr-2 text-xs text-slate-300"
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ring-1 ${badge.bgClass}`}
                        aria-hidden="true"
                      >
                        {badge.emoji}
                      </span>
                      <span className="max-w-[8rem] truncate">{vote.playerName}</span>
                      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

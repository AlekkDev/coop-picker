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
  Icon: typeof ThumbsUp;
  activeClass: string;
  countActiveClass: string;
  dotClass: string;
}[] = [
  {
    value: 'like',
    label: 'Like',
    Icon: ThumbsUp,
    activeClass: 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]',
    countActiveClass: 'bg-[#34D399] text-[#0E0F12]',
    dotClass: 'bg-[#34D399]',
  },
  {
    value: 'played',
    label: 'Played',
    Icon: CheckCircle2,
    activeClass: 'border-[#60A5FA] bg-[#60A5FA]/15 text-[#60A5FA]',
    countActiveClass: 'bg-[#60A5FA] text-[#0E0F12]',
    dotClass: 'bg-[#60A5FA]',
  },
  {
    value: 'dislike',
    label: 'Dislike',
    Icon: ThumbsDown,
    activeClass: 'border-[#F87171] bg-[#F87171]/15 text-[#F87171]',
    countActiveClass: 'bg-[#F87171] text-[#0E0F12]',
    dotClass: 'bg-[#F87171]',
  },
];

const IDLE_CLASS =
  'border-[#2A2E37] bg-[#1F2229] text-[#D1D5DB] hover:border-[#3F4554] hover:text-[#F3F4F6]';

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
    <div className="space-y-2">
      <div className={compact ? 'grid grid-cols-3 gap-1.5' : 'grid grid-cols-3 gap-2'}>
        {VOTE_OPTIONS.map(({ value, label, Icon, activeClass, countActiveClass }) => {
          const active = myVote === value;
          const count = countFor(value);
          return (
            <button
              key={value}
              type="button"
              onClick={() => onVote(value)}
              aria-pressed={active}
              className={`btn-press inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-semibold ${
                compact ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm'
              } ${active ? activeClass : IDLE_CLASS}`}
            >
              <Icon className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} />
              <span>{label}</span>
              <span
                className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-md px-1.5 py-0.5 font-mono-code text-xs font-bold tabular-nums ${
                  active ? countActiveClass : 'bg-[#0E0F12] text-[#9CA3AF]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {!compact && itemVotes.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {VOTE_OPTIONS.map(({ value, label, dotClass }) => {
            const voters = itemVotes.filter((vote) => vote.vote === value);
            if (voters.length === 0) return null;
            return (
              <div key={value} className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
                <span className="font-medium text-[#9CA3AF]">{label}:</span>
                <span className="flex flex-wrap items-center gap-1 text-[#D1D5DB]">
                  {voters.map((vote, index) => {
                    const badge = getPlayerBadge(vote.playerName);
                    return (
                      <span key={vote.playerId} className="inline-flex items-center gap-1">
                        <span aria-hidden="true">{badge.emoji}</span>
                        <span className="max-w-[8rem] truncate">{vote.playerName}</span>
                        {index < voters.length - 1 && (
                          <span className="text-[#9CA3AF]" aria-hidden="true">
                            ,
                          </span>
                        )}
                      </span>
                    );
                  })}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

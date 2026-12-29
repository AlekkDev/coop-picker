import { CheckCircle2, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { LobbyVote, PresencePlayer, VoteOption } from '../lib/types';
import { getPlayerBadge } from './SlopBrand';

interface PlayerSidebarProps {
  players: PresencePlayer[];
  currentPlayerId: string;
  currentItemId: string | null;
  votes: LobbyVote[];
}

const VOTE_META: Record<
  VoteOption,
  { label: string; color: string; Icon: typeof ThumbsUp }
> = {
  like: { label: 'Liked', color: '#34D399', Icon: ThumbsUp },
  played: { label: 'Played', color: '#60A5FA', Icon: CheckCircle2 },
  dislike: { label: 'Disliked', color: '#F87171', Icon: ThumbsDown },
};

export function PlayerSidebar({
  players,
  currentPlayerId,
  currentItemId,
  votes,
}: PlayerSidebarProps) {
  const voteByPlayerId = new Map<string, VoteOption>();
  if (currentItemId) {
    for (const v of votes) {
      if (v.itemId === currentItemId) {
        voteByPlayerId.set(v.playerId, v.vote);
      }
    }
  }

  return (
    <aside className="rounded-xl border border-[#2A2E37] bg-[#16181D] p-3">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full bg-[#34D399]"
        />
        <span className="text-xs font-semibold text-[#9CA3AF] tabular-nums">
          Players ({players.length})
        </span>
      </div>

      <ul className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-0 lg:space-y-1.5 lg:overflow-visible lg:pb-0">
        {players.map((player) => {
          const isYou = player.playerId === currentPlayerId;
          const badge = getPlayerBadge(player.playerName, player.avatar);
          const vote = voteByPlayerId.get(player.playerId);
          const voteMeta = vote ? VOTE_META[vote] : null;
          const isAfk = Boolean(player.afk);

          return (
            <li
              key={player.playerId}
              className={`flex shrink-0 items-center gap-2 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-2 py-1.5 lg:shrink lg:border-transparent lg:bg-transparent lg:px-1.5 lg:py-1 ${
                isAfk ? 'opacity-60' : ''
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base leading-none ${badge.bgClass}`}
              >
                {badge.emoji}
              </span>

              <span className="flex min-w-0 items-center gap-1">
                <span className="max-w-[10rem] truncate text-sm font-medium text-[#F3F4F6]">
                  {player.playerName}
                </span>
                {isYou && (
                  <span className="shrink-0 text-[11px] font-medium text-[#9CA3AF]">
                    (you)
                  </span>
                )}
                {isAfk && (
                  <span
                    className="shrink-0 rounded bg-[#1F2229] border border-[#2A2E37] px-1.5 py-0.5 text-[10px] font-semibold text-[#9CA3AF]"
                    title={`${player.playerName} is AFK`}
                  >
                    AFK
                  </span>
                )}
              </span>

              {voteMeta && (
                <span
                  className="ml-auto flex shrink-0 items-center"
                  title={`${player.playerName} ${voteMeta.label.toLowerCase()} this game`}
                >
                  <voteMeta.Icon
                    className="h-3.5 w-3.5"
                    style={{ color: voteMeta.color }}
                    aria-label={voteMeta.label}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

export default PlayerSidebar;


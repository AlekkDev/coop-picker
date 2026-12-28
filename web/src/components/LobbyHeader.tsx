import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Home, Link2 } from 'lucide-react';
import type { LobbyStatus, PresencePlayer } from '../lib/types';
import { SlopMascot, getPlayerBadge } from './SlopBrand';

interface LobbyHeaderProps {
  code: string;
  status: LobbyStatus;
  roundNumber: number;
  players: PresencePlayer[];
  currentPlayerId: string;
  isLocalDemo: boolean;
  onLeave: () => void;
}

const STATUS_META: Record<LobbyStatus, { label: string; className: string }> = {
  open: {
    label: 'Vibe check',
    className: 'bg-[#1F2229] text-[#9CA3AF] border-[#2A2E37]',
  },
  vibe_check: {
    label: 'Vibe check',
    className: 'bg-[#1F2229] text-[#9CA3AF] border-[#2A2E37]',
  },
  locked: {
    label: 'Locked in',
    className: 'bg-[#F5A524]/15 text-[#F5A524] border-[#F5A524]/40',
  },
  closed: {
    label: 'Closed',
    className: 'bg-[#1F2229] text-[#9CA3AF] border-[#2A2E37]',
  },
};

function statusLabel(status: LobbyStatus, roundNumber: number): string {
  if (status === 'open' || status === 'vibe_check') return `Round ${roundNumber}`;
  return STATUS_META[status].label;
}

export default function LobbyHeader({
  code,
  status,
  roundNumber,
  players,
  currentPlayerId,
  isLocalDemo,
  onLeave,
}: LobbyHeaderProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const flashCopied = (kind: 'code' | 'link') => {
    setCopied(kind);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(null), 1600);
  };

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      flashCopied(kind);
    } catch {
      // Clipboard unavailable (e.g. insecure context) — fail silently.
    }
  };

  const inviteLink = `${window.location.origin}${window.location.pathname}#/lobby/${code}`;
  const meta = STATUS_META[status];

  return (
    <header className="sticky top-0 z-30 border-b border-[#2A2E37] bg-[#16181D]">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <SlopMascot className="h-7 w-7 shrink-0" />
          <h1 className="whitespace-nowrap font-display text-base font-bold leading-none text-[#F3F4F6]">
            Friendslop Time!
          </h1>
          <span
            className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${meta.className}`}
          >
            {statusLabel(status, roundNumber)}
          </span>
          {isLocalDemo && (
            <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#2A2E37] bg-[#1F2229] px-2 py-0.5 text-xs font-medium text-[#9CA3AF]">
              Local demo
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => copyText(code, 'code')}
            aria-label={`Copy room code ${code}`}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A2E37] bg-[#0E0F12] px-2.5 py-1.5 hover:border-[#3F4554]"
          >
            <span className="font-mono-code text-sm font-bold tracking-[0.2em] text-[#F5A524]">
              {code}
            </span>
            {copied === 'code' ? (
              <Check className="h-3.5 w-3.5 text-[#34D399]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#9CA3AF]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => copyText(inviteLink, 'link')}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A2E37] bg-[#1F2229] px-2.5 py-1.5 text-xs font-medium text-[#F3F4F6] hover:bg-[#2A2E37]"
          >
            {copied === 'link' ? (
              <Check className="h-3.5 w-3.5 text-[#34D399]" />
            ) : (
              <Link2 className="h-3.5 w-3.5 text-[#9CA3AF]" />
            )}
            {copied === 'link' ? 'Copied' : 'Copy invite'}
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#9CA3AF] hover:border-[#2A2E37] hover:bg-[#1F2229] hover:text-[#F87171]"
          >
            <Home className="h-3.5 w-3.5" />
            Leave
          </button>
        </div>
      </div>

      <div className="border-t border-[#2A2E37]/70 bg-[#121419]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2">
          <div className="mr-1 inline-flex items-center gap-2 text-xs font-medium text-[#9CA3AF]">
            <span className="h-2 w-2 rounded-full bg-[#34D399]" aria-hidden="true" />
            Online ({players.length})
          </div>
          {players.length === 0 ? (
            <span className="text-xs text-[#9CA3AF]">No one here yet</span>
          ) : (
            players.map((player) => {
              const isYou = player.playerId === currentPlayerId;
              const badge = getPlayerBadge(player.playerName, player.avatar);
              return (
                <span
                  key={player.playerId}
                  className={`inline-flex items-center gap-1.5 rounded-md border py-1 pl-1 pr-2 text-xs ${
                    isYou
                      ? 'border-[#F5A524]/40 bg-[#1F2229] text-[#F3F4F6]'
                      : 'border-[#2A2E37] bg-[#1F2229] text-[#D1D5DB]'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ring-1 ${badge.bgClass}`}
                    aria-hidden="true"
                  >
                    {badge.emoji}
                  </span>
                  <span className="max-w-[10rem] truncate font-medium">{player.playerName}</span>
                  {isYou && <span className="text-[#9CA3AF]">(you)</span>}
                </span>
              );
            })
          )}
        </div>
      </div>
    </header>
  );
}

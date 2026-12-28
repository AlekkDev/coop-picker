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
    label: 'Rolling',
    className: 'bg-sky-500/15 text-sky-300 ring-sky-400/30',
  },
  vibe_check: {
    label: 'Vibe Check',
    className: 'bg-sky-500/15 text-sky-300 ring-sky-400/30',
  },
  locked: {
    label: 'Locked In',
    className: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/30',
  },
  closed: {
    label: 'Closed',
    className: 'bg-rose-500/15 text-rose-300 ring-rose-400/30',
  },
};

function statusLabel(status: LobbyStatus, roundNumber: number): string {
  if (status === 'open') return `Rolling · R${roundNumber}`;
  if (status === 'locked') return `Locked In · R${roundNumber}`;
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
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#131622]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <SlopMascot className="h-7 w-7 shrink-0 drop-shadow-[0_0_12px_rgba(163,230,53,0.35)]" />
          <div className="flex flex-wrap items-center gap-1.5">
            <h1 className="whitespace-nowrap font-display text-base font-extrabold leading-none tracking-tight text-white">
              Friendslop Time!
            </h1>
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${meta.className}`}
            >
              {statusLabel(status, roundNumber)}
            </span>
            {isLocalDemo && (
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-400 ring-1 ring-white/10">
                Local Demo
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-[#0b0d14]/80 px-2.5 py-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Room
            </span>
            <span className="font-mono-code text-xs font-bold tracking-widest text-[#a3e635]">
              {code}
            </span>
          </div>

          <button
            type="button"
            onClick={() => copyText(code, 'code')}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition active:scale-95 ${
              copied === 'code'
                ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                : 'border-white/10 bg-white/5 text-slate-200 hover:border-[#5865f2]/60 hover:bg-[#5865f2]/15 hover:text-white'
            }`}
          >
            {copied === 'code' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied === 'code' ? 'Copied!' : 'Copy Code'}
          </button>

          <button
            type="button"
            onClick={() => copyText(inviteLink, 'link')}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition active:scale-95 ${
              copied === 'link'
                ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                : 'border-white/10 bg-white/5 text-slate-200 hover:border-[#5865f2]/60 hover:bg-[#5865f2]/15 hover:text-white'
            }`}
          >
            {copied === 'link' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            {copied === 'link' ? 'Copied!' : 'Copy Invite'}
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-300 active:scale-95"
          >
            <Home className="h-3.5 w-3.5" />
            Leave
          </button>
        </div>
      </div>

      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 border-t border-white/5 px-4 py-2.5">
        <div className="mr-1 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
          </span>
          Squad Online ({players.length})
        </div>
        {players.length === 0 ? (
          <span className="text-sm text-slate-500">No one here yet…</span>
        ) : (
          players.map((player) => {
            const isYou = player.playerId === currentPlayerId;
            const badge = getPlayerBadge(player.playerName);
            return (
              <span
                key={player.playerId}
                className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-sm transition ${
                  isYou
                    ? 'border-[#5865f2]/50 bg-[#5865f2]/15 text-white shadow-[0_0_16px_-6px_rgba(88,101,242,0.9)]'
                    : 'border-white/10 bg-white/5 text-slate-300'
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-sm ring-1 ${badge.bgClass}`}
                  aria-hidden="true"
                >
                  {badge.emoji}
                </span>
                <span className="max-w-[10rem] truncate font-medium">{player.playerName}</span>
                {isYou && <span className="text-xs text-slate-400">(you)</span>}
              </span>
            );
          })
        )}
      </div>
    </header>
  );
}

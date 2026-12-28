import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Copy, Link2, Play, Sparkles, X } from 'lucide-react';
import type { PresencePlayer } from '../lib/types';
import { getPlayerBadge } from './SlopBrand';

interface WaitingLobbyViewProps {
  code: string;
  players: PresencePlayer[];
  currentPlayerId: string;
  isReady: boolean;
  busy: boolean;
  onToggleReady: () => void;
  onStartCarousel: () => void;
  onStartVibeCheck: () => void;
  onCloseLobby: () => void;
}

type CopyTarget = 'code' | 'link' | null;

function buildInviteLink(code: string): string {
  if (typeof window === 'undefined') return code;
  return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy path
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function WaitingLobbyView({
  code,
  players,
  currentPlayerId,
  isReady,
  busy,
  onToggleReady,
  onStartCarousel,
  onStartVibeCheck,
  onCloseLobby,
}: WaitingLobbyViewProps) {
  const [copied, setCopied] = useState<CopyTarget>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const readyCount = useMemo(
    () => players.filter((p) => p.ready === true).length,
    [players],
  );
  const allReady = players.length > 0 && players.every((p) => Boolean(p.ready));
  const canStart = allReady && !busy;

  const handleCopy = async (target: Exclude<CopyTarget, null>) => {
    const payload = target === 'code' ? code : buildInviteLink(code);
    const ok = await copyText(payload);
    if (!ok) return;
    setCopied(target);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 animate-stage-enter">
      {/* Invite card */}
      <section className="rounded-2xl border border-[#2A2E37] bg-[#16181D] p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <h1 className="font-display text-2xl font-bold text-[#F3F4F6] sm:text-3xl">
              Waiting for the squad
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-[#9CA3AF]">
              Share the room code below. Everyone readies up, then we roll multiplayer co-op
              games.
            </p>
          </div>

          <div className="shrink-0 space-y-3">
            <div className="flex items-center gap-2">
              <div
                className="flex items-center justify-center rounded-xl border border-[#2A2E37] bg-[#0E0F12] px-4 py-3"
                aria-label={`Room code ${code}`}
              >
                <span className="font-mono-code text-3xl font-bold tracking-[0.25em] text-[#F5A524] tabular-nums">
                  {code}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('code')}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2 text-sm font-medium text-[#F3F4F6] hover:bg-[#2A2E37]"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {copied === 'code' ? 'Copied' : 'Copy code'}
              </button>
              <button
                type="button"
                onClick={() => handleCopy('link')}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2 text-sm font-medium text-[#F3F4F6] hover:bg-[#2A2E37]"
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
                {copied === 'link' ? 'Copied' : 'Copy invite link'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Squad roster */}
      <section className="rounded-2xl border border-[#2A2E37] bg-[#16181D] p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#F3F4F6]">
            Players in lobby ({players.length})
          </h2>
          <span
            className={`text-sm font-medium tabular-nums ${
              allReady ? 'text-[#34D399]' : 'text-[#9CA3AF]'
            }`}
          >
            {readyCount} of {players.length} ready
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {players.map((player) => {
            const isYou = player.playerId === currentPlayerId;
            const isPlayerReady = player.ready === true;
            const badge = getPlayerBadge(player.playerName, player.avatar);

            return (
              <div
                key={player.playerId}
                className={`flex items-center gap-3 rounded-xl border bg-[#1F2229] p-3 ${
                  isPlayerReady ? 'border-[#34D399]/40' : 'border-[#2A2E37]'
                }`}
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-2xl ${badge.bgClass}`}
                  aria-hidden="true"
                >
                  {badge.emoji}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#F3F4F6]">
                    {player.playerName}
                    {isYou && <span className="text-[#9CA3AF]"> (you)</span>}
                  </p>
                  <span
                    className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${
                      isPlayerReady
                        ? 'border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]'
                        : 'border-[#2A2E37] bg-[#1F2229] text-[#9CA3AF]'
                    }`}
                  >
                    {isPlayerReady ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Clock className="h-3 w-3" aria-hidden="true" />
                    )}
                    {isPlayerReady ? 'Ready' : 'Waiting'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Ready & start controls */}
      <section className="space-y-4 rounded-2xl border border-[#2A2E37] bg-[#16181D] p-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          {!isReady ? (
            <button
              type="button"
              onClick={onToggleReady}
              disabled={busy}
              className="btn-press inline-flex items-center justify-center gap-2 rounded-xl bg-[#34D399] px-4 py-3 text-sm font-semibold text-[#0E0F12] hover:bg-[#4ade80] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              I&apos;m ready
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleReady}
              disabled={busy}
              className="btn-press inline-flex items-center justify-center gap-2 rounded-xl border border-[#34D399]/50 bg-[#1F2229] px-4 py-3 text-sm font-semibold text-[#34D399] hover:bg-[#2A2E37] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Ready (click to cancel)
            </button>
          )}

          <button
            type="button"
            onClick={onStartCarousel}
            disabled={!canStart}
            className="btn-press inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#F5A524] px-4 py-3 text-sm font-semibold text-[#111215] hover:bg-[#fbbf49] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Start carousel
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2E37] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-[#9CA3AF]">
              {allReady
                ? 'Everyone is ready to roll.'
                : 'Waiting for everyone to ready up before starting.'}
            </span>
            {!allReady && (
              <button
                type="button"
                onClick={onStartCarousel}
                disabled={busy}
                className="btn-press text-sm font-medium text-[#9CA3AF] underline decoration-[#2A2E37] underline-offset-4 hover:text-[#F3F4F6] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Start anyway
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onStartVibeCheck}
              disabled={!canStart}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2 text-sm font-medium text-[#F3F4F6] hover:bg-[#2A2E37] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Start with vibe check
            </button>

            <button
              type="button"
              onClick={onCloseLobby}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2 text-sm font-medium text-[#F3F4F6] hover:border-[#F87171]/50 hover:bg-[#F87171]/15 hover:text-[#F87171]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Close lobby
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

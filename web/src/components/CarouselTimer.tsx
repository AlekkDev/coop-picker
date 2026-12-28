import { CheckCircle2, Pause, Play, Timer } from "lucide-react";
import { getPlayerBadge } from "./SlopBrand";
import type { FilterOwner } from "../lib/types";

interface CarouselTimerProps {
  secondsLeft: number;
  totalSeconds: number;
  paused: boolean;
  pausedBy?: FilterOwner | null;
  allVotedAdvancing?: boolean;
  onTogglePause: () => void;
}

export default function CarouselTimer({
  secondsLeft,
  totalSeconds,
  paused,
  pausedBy,
  allVotedAdvancing = false,
  onTogglePause,
}: CarouselTimerProps) {
  const safeSeconds = Math.max(0, secondsLeft);
  const showAllVoted = allVotedAdvancing && !paused;
  const isFinalFive = !paused && !showAllVoted && safeSeconds <= 5 && safeSeconds > 0;
  const isWarning = !paused && !showAllVoted && safeSeconds <= 10 && safeSeconds > 5;

  const borderClass = showAllVoted
    ? "border-[#34D399]/70"
    : isFinalFive
      ? "border-[#F87171]"
      : isWarning
        ? "border-[#F5A524]/70"
        : "border-[#2A2E37]";

  const urgencyAnimClass = paused || showAllVoted
    ? ""
    : isFinalFive
      ? "animate-timer-shake"
      : safeSeconds === 10
        ? "animate-timer-nudge"
        : "";

  const urgencyKey = paused
    ? "paused"
    : showAllVoted
      ? "all-voted"
      : isFinalFive
        ? `shake-${safeSeconds}`
        : safeSeconds === 10
          ? "warn-10"
          : "normal";

  const progressPercent =
    totalSeconds > 0
      ? Math.max(0, Math.min(100, (safeSeconds / totalSeconds) * 100))
      : 0;

  const progressColor = showAllVoted
    ? "#34D399"
    : isFinalFive
      ? "#F87171"
      : safeSeconds <= 10
        ? "#F5A524"
        : "#9CA3AF";

  const pausedBadge = pausedBy
    ? getPlayerBadge(pausedBy.playerName, pausedBy.avatar)
    : null;

  return (
    <div
      key={urgencyKey}
      className={`rounded-xl border bg-[#16181D] px-4 py-2.5 ${borderClass} ${urgencyAnimClass}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {showAllVoted ? (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[#34D399]"
              aria-hidden="true"
            />
          ) : (
            <Timer
              className={`h-4 w-4 shrink-0 ${
                isFinalFive
                  ? "text-[#F87171]"
                  : isWarning
                    ? "text-[#F5A524]"
                    : "text-[#9CA3AF]"
              }`}
              aria-hidden="true"
            />
          )}

          {showAllVoted ? (
            <span className="truncate text-sm font-semibold text-[#34D399]">
              Everyone voted — next game...
            </span>
          ) : paused ? (
            <div className="flex min-w-0 items-center gap-2">
              {pausedBadge ? (
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm leading-none ${pausedBadge.bgClass}`}
                  aria-hidden="true"
                >
                  {pausedBadge.emoji}
                </span>
              ) : null}
              <span className="truncate text-sm font-medium text-[#9CA3AF]">
                {pausedBy ? `Paused by ${pausedBy.playerName}` : "Timer paused"}
              </span>
            </div>
          ) : isFinalFive ? (
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-display text-sm font-bold text-[#F87171]">
                Vote now — {safeSeconds}s left!
              </span>
              <span
                key={safeSeconds}
                className="animate-countdown-pop rounded-md bg-[#F87171] px-2.5 py-0.5 font-mono-code text-sm font-bold tabular-nums text-[#0E0F12]"
              >
                {safeSeconds}
              </span>
            </div>
          ) : safeSeconds <= 10 ? (
            <span className="truncate text-sm font-semibold text-[#F5A524]">
              {safeSeconds === 10
                ? "10 seconds left to vote"
                : `${safeSeconds}s left to vote`}
            </span>
          ) : (
            <span className="truncate text-sm font-medium text-[#9CA3AF]">
              Next game in
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span
            className={`font-mono-code text-sm font-semibold tabular-nums ${
              showAllVoted
                ? "text-[#34D399]"
                : isFinalFive
                  ? "text-[#F87171]"
                  : safeSeconds <= 10
                    ? "text-[#F5A524]"
                    : "text-[#F3F4F6]"
            }`}
            aria-live="off"
          >
            {safeSeconds}s
          </span>

          <button
            type="button"
            onClick={onTogglePause}
            aria-pressed={paused}
            aria-label={paused ? "Resume timer" : "Pause timer"}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-2.5 py-1 text-xs font-medium text-[#F3F4F6] hover:border-[#3A3F4B] hover:bg-[#2A2E37] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A524]"
          >
            {paused ? (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0E0F12]">
        <div
          className="h-full rounded-full transition-[width,background-color] duration-300 ease-linear"
          style={{
            width: `${showAllVoted ? 100 : progressPercent}%`,
            backgroundColor: progressColor,
          }}
        />
      </div>
    </div>
  );
}

import { ExternalLink, RotateCcw, Sparkles, Trophy, X } from 'lucide-react';
import type { RankedGame } from '../lib/recommender';

interface RankingPanelProps {
  rankedGames: RankedGame[];
  currentItemId: string | null;
  onSelectGame: (itemId: string) => void;
}

interface QueueSummaryViewProps {
  rankedGames: RankedGame[];
  onResumeQueue: () => void;
  onNewRound: () => void;
  onCloseLobby: () => void;
}

function formatRating(rating: number | null | undefined): string {
  if (rating === null || rating === undefined) return '—';
  return rating.toFixed(1);
}

export default function RankingPanel({
  rankedGames,
  currentItemId,
  onSelectGame,
}: RankingPanelProps) {
  const topFive = rankedGames.slice(0, 5);

  return (
    <aside className="rounded-xl border border-[#2A2E37] bg-[#16181D] p-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#F5A524]" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-[#F3F4F6]">Top 5 so far</h2>
        </div>
        <span className="rounded-full border border-[#2A2E37] bg-[#1F2229] px-2 py-0.5 font-mono-code text-xs tabular-nums text-[#9CA3AF]">
          {rankedGames.length}
        </span>
      </header>

      {topFive.length === 0 ? (
        <p className="text-xs leading-relaxed text-[#9CA3AF]">
          Games with likes appear here as the carousel runs.
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {topFive.map((entry, index) => {
            const rank = index + 1;
            const isCurrent = entry.item.id === currentItemId;
            return (
              <li key={entry.item.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectGame(entry.item.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectGame(entry.item.id);
                    }
                  }}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#F5A524]/60 ${
                    isCurrent
                      ? 'border-[#F5A524]/50 bg-[#1F2229]'
                      : 'border-transparent bg-transparent hover:border-[#2A2E37] hover:bg-[#1F2229]'
                  }`}
                >
                  <span
                    className={`w-6 shrink-0 font-mono-code text-xs font-bold tabular-nums ${
                      rank === 1 ? 'text-[#F5A524]' : 'text-[#9CA3AF]'
                    }`}
                  >
                    #{rank}
                  </span>

                  {entry.item.headerImage ? (
                    <img
                      src={entry.item.headerImage}
                      alt=""
                      loading="lazy"
                      className="h-10 w-16 shrink-0 rounded bg-black object-cover"
                    />
                  ) : (
                    <div className="h-10 w-16 shrink-0 rounded bg-black" aria-hidden="true" />
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#F3F4F6]">
                      {entry.item.title}
                    </p>
                    <p className="mt-0.5 flex items-center gap-2 font-mono-code text-xs tabular-nums">
                      <span className="text-[#34D399]">{entry.likes} likes</span>
                      <span className="text-[#9CA3AF]">{entry.likePct}%</span>
                    </p>
                  </div>

                  {entry.item.storeUrl && (
                    <a
                      href={entry.item.storeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${entry.item.title} on Steam`}
                      title="Open on Steam"
                      onClick={(e) => e.stopPropagation()}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9CA3AF] hover:bg-[#1F2229] hover:text-[#F3F4F6]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}

function RankedGameRow({
  entry,
  rank,
  highlighted,
}: {
  entry: RankedGame;
  rank: number;
  highlighted: boolean;
}) {
  const isFirst = rank === 1;
  const pct = Math.max(0, Math.min(100, entry.likePct));
  const isTopFive = highlighted || entry.likes > 0;

  return (
    <li
      className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center ${
        isTopFive
          ? isFirst
            ? 'border-[#F5A524]/70 bg-[#1F2229]'
            : 'border-[#F5A524]/40 bg-[#1F2229]'
          : 'border-[#2A2E37] bg-[#16181D]'
      }`}
    >
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`w-8 font-mono-code text-lg font-bold tabular-nums ${
            isFirst
              ? 'text-[#F5A524]'
              : isTopFive
                ? 'text-[#F3F4F6]'
                : 'text-[#9CA3AF]'
          }`}
        >
          #{rank}
        </span>
        {isTopFive && (
          <span
            className={`rounded-full px-2 py-0.5 font-mono-code text-[10px] font-bold uppercase tracking-wide ${
              isFirst
                ? 'bg-[#F5A524] text-[#0E0F12]'
                : 'border border-[#F5A524]/50 text-[#F5A524]'
            }`}
          >
            Top 5
          </span>
        )}
      </div>

      {entry.item.headerImage ? (
        <img
          src={entry.item.headerImage}
          alt=""
          loading="lazy"
          className="h-20 w-36 shrink-0 rounded-lg bg-black object-cover"
        />
      ) : (
        <div
          className="h-20 w-36 shrink-0 rounded-lg bg-black"
          aria-hidden="true"
        />
      )}

      <div className="min-w-0 flex-1">
        <h3 className="truncate font-display text-base font-bold text-[#F3F4F6]">
          {entry.item.title}
        </h3>
        <p className="mt-0.5 font-mono-code text-xs tabular-nums text-[#9CA3AF]">
          {entry.item.isFree ? 'Free' : entry.item.priceDisplay} ·{' '}
          {formatRating(entry.item.rating)} rating
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-3 font-mono-code text-xs tabular-nums">
          <span className="text-[#34D399]">{entry.likes} Like</span>
          <span className="text-[#60A5FA]">{entry.played} Played</span>
          <span className="text-[#F87171]">{entry.dislikes} Dislike</span>
          <span className="text-[#9CA3AF]">{entry.likePct}%</span>
        </div>

        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0E0F12]"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${entry.item.title} like percentage`}
        >
          <div
            className="h-full rounded-full bg-[#34D399]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {entry.item.storeUrl ? (
        <a
          href={entry.item.storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`btn-press inline-flex shrink-0 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
            isFirst
              ? 'bg-[#F5A524] text-[#0E0F12] hover:bg-[#F5A524]/90'
              : 'border border-[#2A2E37] bg-[#1F2229] text-[#F3F4F6] hover:border-[#F5A524]/60'
          }`}
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open on Steam
        </a>
      ) : null}
    </li>
  );
}

export function QueueSummaryView({
  rankedGames,
  onResumeQueue,
  onNewRound,
  onCloseLobby,
}: QueueSummaryViewProps) {
  const topFive = rankedGames.slice(0, 5);
  const rest = rankedGames.slice(5);

  return (
    <section className="mx-auto max-w-4xl animate-stage-enter">
      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-2xl font-bold text-[#F3F4F6]">
            Round summary
          </h2>
          <span className="rounded-full border border-[#2A2E37] bg-[#1F2229] px-2.5 py-1 font-mono-code text-xs tabular-nums text-[#9CA3AF]">
            {rankedGames.length} games shown
          </span>
        </div>
        <p className="mt-1 text-sm text-[#9CA3AF]">
          Every game from this round, sorted from most liked to least liked.
        </p>
      </header>

      {rankedGames.length === 0 ? (
        <div className="rounded-xl border border-[#2A2E37] bg-[#16181D] p-8 text-center">
          <p className="text-sm text-[#9CA3AF]">
            No games were shown in this round yet.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onResumeQueue}
              className="btn-press inline-flex items-center gap-2 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-2 text-sm font-medium text-[#F3F4F6] hover:border-[#F5A524]/60"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Resume carousel
            </button>
            <button
              type="button"
              onClick={onNewRound}
              className="btn-press inline-flex items-center gap-2 rounded-lg bg-[#F5A524] px-4 py-2 text-sm font-semibold text-[#0E0F12] hover:bg-[#F5A524]/90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Start new round
            </button>
            <button
              type="button"
              onClick={onCloseLobby}
              className="btn-press inline-flex items-center gap-2 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-2 text-sm font-medium text-[#F3F4F6] hover:border-[#F87171]/50 hover:bg-[#F87171]/15 hover:text-[#F87171]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Close lobby
            </button>
          </div>
        </div>
      ) : (
        <>
          <ol className="flex flex-col gap-3">
            {topFive.map((entry, index) => (
              <RankedGameRow
                key={entry.item.id}
                entry={entry}
                rank={index + 1}
                highlighted
              />
            ))}
          </ol>

          {rest.length > 0 && (
            <>
              <div className="my-6 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#2A2E37]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[#9CA3AF]">
                  Rest of the queue
                </h3>
                <div className="h-px flex-1 bg-[#2A2E37]" aria-hidden="true" />
              </div>

              <ol className="flex flex-col gap-3">
                {rest.map((entry, index) => (
                  <RankedGameRow
                    key={entry.item.id}
                    entry={entry}
                    rank={index + 6}
                    highlighted={false}
                  />
                ))}
              </ol>
            </>
          )}

          <footer className="mt-6 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onResumeQueue}
              className="btn-press inline-flex items-center gap-2 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-2 text-sm font-medium text-[#F3F4F6] hover:border-[#F5A524]/60"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Resume carousel
            </button>
            <button
              type="button"
              onClick={onNewRound}
              className="btn-press inline-flex items-center gap-2 rounded-lg bg-[#F5A524] px-4 py-2 text-sm font-semibold text-[#0E0F12] hover:bg-[#F5A524]/90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Start new round
            </button>
            <button
              type="button"
              onClick={onCloseLobby}
              className="btn-press inline-flex items-center gap-2 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-2 text-sm font-medium text-[#F3F4F6] hover:border-[#F87171]/50 hover:bg-[#F87171]/15 hover:text-[#F87171]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Close lobby
            </button>
          </footer>
        </>
      )}
    </section>
  );
}

import { useMemo } from 'react';
import {
  ExternalLink,
  Gamepad2,
  PartyPopper,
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
  { label: string; icon: typeof ThumbsUp; className: string }
> = {
  like: {
    label: 'Like',
    icon: ThumbsUp,
    className: 'border-[#a3e635]/40 bg-[#a3e635]/10 text-[#a3e635]',
  },
  played: {
    label: 'Played',
    icon: Gamepad2,
    className: 'border-[#5865f2]/40 bg-[#5865f2]/10 text-[#8b95ff]',
  },
  dislike: {
    label: 'Dislike',
    icon: ThumbsDown,
    className: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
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
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      {/* Locked hero */}
      <section className="relative overflow-hidden rounded-3xl border border-[#a3e635]/30 bg-[#131622]/90 p-6 shadow-2xl shadow-black/50 backdrop-blur sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#5865f2]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-[#a3e635]/15 blur-3xl"
        />

        <div className="relative flex flex-col items-center gap-3 text-center">
          <div className="flex items-center gap-3">
            <SlopMascot className="animate-slop-wobble h-14 w-14 drop-shadow-[0_0_18px_rgba(163,230,53,0.35)]" />
            <span className="inline-flex -rotate-2 items-center gap-1.5 rounded-full border border-[#a3e635]/50 bg-[#a3e635]/15 px-3 py-1 text-xs font-black uppercase tracking-widest text-[#a3e635] shadow-sm">
              <PartyPopper className="h-3.5 w-3.5" />
              Locked In for Tonight!
            </span>
          </div>

          <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            {item.title}
          </h1>

          <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="text-slate-400">{item.releaseDateLabel}</span>
            <span className="text-slate-600">•</span>
            <span
              className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                item.isFree
                  ? 'bg-[#a3e635] text-[#0b0d14]'
                  : 'border border-white/10 bg-white/5 text-slate-200'
              }`}
            >
              {item.isFree ? 'Free' : item.priceDisplay}
            </span>
            {item.rating !== null && (
              <span className="flex items-center gap-1 rounded-lg bg-black/50 px-2 py-0.5 text-xs font-bold text-amber-300">
                <Star className="h-3 w-3 fill-amber-300" />
                {item.rating.toFixed(1)}
              </span>
            )}
          </div>
        </div>

        {/* Media + details */}
        <div className="relative mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-black/40 shadow-xl shadow-black/40">
            <MediaViewer
              title={item.title}
              headerImage={item.headerImage}
              trailers={item.trailers}
              screenshots={item.screenshots}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {item.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {item.tags.slice(0, 6).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <p className="text-sm leading-relaxed text-slate-400">{item.shortDescription}</p>

            {/* Final vote tally */}
            <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span>Final Vote Tally</span>
                <span>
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
                      className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-center ${meta.className}`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-xl font-black leading-none">{counts[option]}</span>
                      <span className="text-[11px] font-medium opacity-80">{meta.label}</span>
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
                className="flex items-center justify-center gap-2 rounded-xl bg-[#5865f2] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition-all hover:-translate-y-0.5 hover:bg-[#4752c4] hover:shadow-xl hover:shadow-[#5865f2]/40"
              >
                Open on Steam
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <span className="flex items-center justify-center rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-slate-500">
                No store link available
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Actions */}
      <div className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onCloseLobby}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-400 transition-colors hover:border-slate-500 hover:bg-white/5 hover:text-slate-200"
        >
          <X className="h-4 w-4" />
          Close Lobby
        </button>
        <button
          type="button"
          onClick={onNewRound}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-[#5865f2]/50 bg-[#5865f2]/10 px-4 py-2.5 text-sm font-bold text-[#8b95ff] transition-colors hover:bg-[#5865f2] hover:text-white"
        >
          <RefreshCw className="h-4 w-4" />
          Start New Round
        </button>
      </div>
    </div>
  );
}

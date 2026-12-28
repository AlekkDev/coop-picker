import { ExternalLink, Star, ThumbsDown, ThumbsUp } from "lucide-react";
import type { SteamReview, SteamReviewSummary } from "../lib/types";

interface ReviewsSectionProps {
  rating: number | null;
  reviews?: SteamReviewSummary;
  storeUrl?: string;
}

function verdictTone(positivePct: number): string {
  if (positivePct >= 70) return "border-[#34D399]/40 bg-[#34D399]/10 text-[#34D399]";
  if (positivePct >= 40) return "border-[#F5A524]/40 bg-[#F5A524]/10 text-[#F5A524]";
  return "border-[#F87171]/40 bg-[#F87171]/10 text-[#F87171]";
}

function ReviewCard({ review }: { review: SteamReview }) {
  return (
    <div className="rounded-lg border border-[#2A2E37] bg-[#0E0F12]/70 p-3">
      <p className="text-xs leading-relaxed text-[#D1D5DB]">{review.text}</p>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-[#9CA3AF]">
        <span className="tabular-nums">{review.playtimeHours} hrs</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">{review.votesUp} helpful</span>
      </div>
    </div>
  );
}

export default function ReviewsSection({
  rating,
  reviews,
  storeUrl,
}: ReviewsSectionProps) {
  if (!reviews) {
    return (
      <section className="rounded-xl border border-[#2A2E37] bg-[#16181D] p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm font-bold text-[#F3F4F6]">
            Steam reviews
          </h2>
          {rating !== null ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#2A2E37] bg-[#1F2229] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#F3F4F6]">
              <Star className="h-3.5 w-3.5 text-[#F5A524]" aria-hidden="true" />
              {rating.toFixed(1)} / 10
            </span>
          ) : null}
        </div>
        {storeUrl ? (
          <a
            href={storeUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-press inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] underline-offset-2 hover:text-[#F3F4F6] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A524] rounded"
          >
            View reviews on Steam
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : (
          <p className="text-xs text-[#9CA3AF]">No Steam reviews yet.</p>
        )}
      </section>
    );
  }

  const positive = reviews.topPositive.slice(0, 2);
  const negative = reviews.topNegative.slice(0, 2);

  return (
    <section className="rounded-xl border border-[#2A2E37] bg-[#16181D] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-sm font-bold text-[#F3F4F6]">
            Steam reviews
          </h2>
          <span
            className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${verdictTone(
              reviews.positivePct,
            )}`}
          >
            {reviews.scoreDesc}
          </span>
          <span className="text-xs tabular-nums text-[#9CA3AF]">
            {reviews.totalReviews.toLocaleString()} reviews
          </span>
        </div>

        <div className="flex items-center gap-3">
          {rating !== null ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-[#2A2E37] bg-[#1F2229] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#F3F4F6]">
              <Star className="h-3.5 w-3.5 text-[#F5A524]" aria-hidden="true" />
              {rating.toFixed(1)} / 10
            </span>
          ) : null}
          <span className="text-xs font-medium tabular-nums text-[#34D399]">
            {reviews.positivePct}% positive
          </span>
        </div>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F87171]/35">
        <div
          className="h-full rounded-full bg-[#34D399]"
          style={{ width: `${Math.max(0, Math.min(100, reviews.positivePct))}%` }}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F4F6]">
            <ThumbsUp className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
            Top positive
          </div>
          {positive.length > 0 ? (
            positive.map((r) => <ReviewCard key={r.id} review={r} />)
          ) : (
            <p className="text-xs text-[#9CA3AF]">No positive comments yet.</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F4F6]">
            <ThumbsDown className="h-3.5 w-3.5 text-[#F87171]" aria-hidden="true" />
            Top negative
          </div>
          {negative.length > 0 ? (
            negative.map((r) => <ReviewCard key={r.id} review={r} />)
          ) : (
            <p className="text-xs text-[#9CA3AF]">No negative comments yet.</p>
          )}
        </div>
      </div>

      {storeUrl ? (
        <a
          href={storeUrl}
          target="_blank"
          rel="noreferrer"
          className="btn-press inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] underline-offset-2 hover:text-[#F3F4F6] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5A524] rounded"
        >
          View all reviews on Steam
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      ) : null}
    </section>
  );
}

import { useState } from 'react';
import { ChevronDown, Filter, RotateCcw, Star } from 'lucide-react';
import type { LobbyFilters } from '../lib/types';

interface FilterPanelProps {
  filters: LobbyFilters;
  availableTags: string[];
  matchingCount: number;
  totalCount: number;
  onChange: (next: LobbyFilters) => void;
}

const RATING_OPTIONS: { label: string; value: number }[] = [
  { label: 'Any', value: 0 },
  { label: '6.0+', value: 6 },
  { label: '7.0+', value: 7 },
  { label: '8.0+', value: 8 },
  { label: '9.0+', value: 9 },
];

export default function FilterPanel({
  filters,
  availableTags,
  matchingCount,
  totalCount,
  onChange,
}: FilterPanelProps) {
  const [expanded, setExpanded] = useState(false);

  const activeCount =
    (filters.freeOnly ? 1 : 0) + (filters.minRating > 0 ? 1 : 0) + filters.tags.length;
  const hasActiveFilters = activeCount > 0;

  const toggleTag = (tag: string) => {
    const nextTags = filters.tags.includes(tag)
      ? filters.tags.filter((t) => t !== tag)
      : [...filters.tags, tag];
    onChange({ ...filters, tags: nextTags });
  };

  const clearFilters = () => {
    onChange({ tags: [], freeOnly: false, minRating: 0 });
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#131622]/80 shadow-lg shadow-black/40 backdrop-blur-xl">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-4 w-4 text-[#5865f2]" />
          <span className="text-sm font-semibold text-white">Filters</span>
          {hasActiveFilters && (
            <span className="inline-flex items-center rounded-full bg-[#5865f2]/20 px-2 py-0.5 text-xs font-semibold text-[#8b95f7] ring-1 ring-[#5865f2]/40">
              {activeCount} active
            </span>
          )}
          <span className="text-xs text-slate-400">
            {matchingCount} / {totalCount} games
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {expanded && (
        <div className="space-y-5 border-t border-white/10 px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-200">Free-to-Play only</p>
              <p className="text-xs text-slate-500">Hide paid games from the pool</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={filters.freeOnly}
              aria-label="Free-to-Play only"
              onClick={() => onChange({ ...filters, freeOnly: !filters.freeOnly })}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                filters.freeOnly
                  ? 'bg-gradient-to-r from-lime-400 to-emerald-400 shadow-[0_0_16px_-4px_rgba(163,230,53,0.9)]'
                  : 'bg-white/10'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  filters.freeOnly ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div>
            <div className="mb-2 flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 text-amber-400" />
              <p className="text-sm font-medium text-slate-200">Minimum Rating</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {RATING_OPTIONS.map((option) => {
                const active = filters.minRating === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onChange({ ...filters, minRating: option.value })}
                    className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition active:scale-95 ${
                      active
                        ? 'border-[#5865f2] bg-[#5865f2] text-white shadow-[0_0_20px_-6px_rgba(88,101,242,0.9)]'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-200">Tags</p>
            {availableTags.length === 0 ? (
              <p className="text-xs text-slate-500">No tags available.</p>
            ) : (
              <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto pr-1">
                {availableTags.map((tag) => {
                  const active = filters.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      aria-pressed={active}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition active:scale-95 ${
                        active
                          ? 'border-[#5865f2] bg-[#5865f2] text-white shadow-[0_0_16px_-6px_rgba(88,101,242,0.9)]'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {hasActiveFilters && (
            <div className="flex justify-end border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm font-medium text-slate-300 transition hover:border-rose-400/50 hover:bg-rose-500/10 hover:text-rose-300 active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear Filters
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

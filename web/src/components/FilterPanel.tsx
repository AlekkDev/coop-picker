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
    <section className="overflow-hidden rounded-xl border border-[#2A2E37] bg-[#16181D]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 hover:bg-[#1F2229]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Filter
            className={`h-4 w-4 ${hasActiveFilters ? 'text-[#F5A524]' : 'text-[#9CA3AF]'}`}
          />
          <span className="text-sm font-medium text-[#F3F4F6]">Filters</span>
          {hasActiveFilters && (
            <span className="inline-flex items-center rounded-md bg-[#F5A524]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#F5A524]">
              {activeCount}
            </span>
          )}
          <span className="text-xs tabular-nums text-[#9CA3AF]">
            {matchingCount} of {totalCount} games
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#9CA3AF] transition-[transform] duration-200 ease-[var(--ease-out)] ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      <div className="filter-drawer" data-open={expanded ? 'true' : 'false'}>
        <div className="overflow-hidden">
          <div className="grid grid-cols-1 gap-5 border-t border-[#2A2E37] p-4 md:grid-cols-[auto_auto_1fr]">
            <div className="flex items-center justify-between gap-3 md:justify-start">
              <div>
                <p className="text-sm font-medium text-[#F3F4F6]">Free to play</p>
                <p className="text-xs text-[#9CA3AF]">Hide paid games</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={filters.freeOnly}
                aria-label="Free to play only"
                onClick={() => onChange({ ...filters, freeOnly: !filters.freeOnly })}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 ${
                  filters.freeOnly
                    ? 'border-[#F5A524] bg-[#F5A524]'
                    : 'border-[#2A2E37] bg-[#1F2229]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full transition-[transform] duration-150 ease-[var(--ease-out)] ${
                    filters.freeOnly
                      ? 'translate-x-6 bg-[#111215]'
                      : 'translate-x-1 bg-[#9CA3AF]'
                  }`}
                />
              </button>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5 text-[#F5A524]" />
                <p className="text-sm font-medium text-[#F3F4F6]">Minimum rating</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RATING_OPTIONS.map((option) => {
                  const active = filters.minRating === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => onChange({ ...filters, minRating: option.value })}
                      aria-pressed={active}
                      className={`btn-press rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums ${
                        active
                          ? 'border-[#F5A524] bg-[#F5A524] text-[#111215]'
                          : 'border-[#2A2E37] bg-[#1F2229] text-[#D1D5DB] hover:border-[#3F4554] hover:text-[#F3F4F6]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-[#F3F4F6]">Tags</p>
              {availableTags.length === 0 ? (
                <p className="text-xs text-[#9CA3AF]">No tags available</p>
              ) : (
                <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {availableTags.map((tag) => {
                    const active = filters.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        aria-pressed={active}
                        className={`btn-press rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          active
                            ? 'border-[#F5A524] bg-[#F5A524] text-[#111215]'
                            : 'border-[#2A2E37] bg-[#1F2229] text-[#D1D5DB] hover:border-[#3F4554] hover:text-[#F3F4F6]'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex justify-end border-t border-[#2A2E37] px-4 py-2.5">
              <button
                type="button"
                onClick={clearFilters}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear filters
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

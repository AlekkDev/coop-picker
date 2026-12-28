import { useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { FilterOwner, FilterOwners, LobbyFilters } from '../lib/types';
import { getPlayerBadge } from './SlopBrand';

interface FilterDrawerProps {
  open: boolean;
  onClose: () => void;
  filters: LobbyFilters;
  availableTags: string[];
  matchingCount: number;
  totalCount: number;
  currentOwner: FilterOwner;
  onChange: (next: LobbyFilters) => void;
}

const RATING_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0, label: 'Any' },
  { value: 6, label: '6.0+' },
  { value: 7, label: '7.0+' },
  { value: 8, label: '8.0+' },
  { value: 9, label: '9.0+' },
];

function ratingLabel(value: number): string {
  return value > 0 ? `Rating ${value.toFixed(1)}+` : '';
}

function OwnerAvatar({ owner }: { owner?: FilterOwner }) {
  if (!owner) return null;
  const badge = getPlayerBadge(owner.playerName, owner.avatar);

  return (
    <span
      className="group/owner relative inline-flex shrink-0 items-center justify-center"
      title={owner.playerName}
    >
      <span
        aria-hidden="true"
        className={`flex h-5 w-5 items-center justify-center rounded-full border border-[#2A2E37] bg-[#0E0F12] text-xs leading-none ${badge.bgClass}`}
      >
        {badge.emoji}
      </span>
      <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border border-[#2A2E37] bg-[#0E0F12] px-2 py-0.5 text-[11px] font-medium text-[#F3F4F6] opacity-0 transition-[opacity] duration-150 group-hover/owner:opacity-100">
        {owner.playerName}
      </span>
    </span>
  );
}

export function FilterDrawer({
  open,
  onClose,
  filters,
  availableTags,
  matchingCount,
  totalCount,
  currentOwner,
  onChange,
}: FilterDrawerProps) {
  const owners = filters.owners ?? {};
  const tagOwners = owners.tags ?? {};

  const activeTags = filters.tags.filter((tag) => availableTags.includes(tag));
  const hasRating = filters.minRating > 0;
  const hasAnyFilter = filters.freeOnly || hasRating || activeTags.length > 0;

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const toggleFreeOnly = useCallback(() => {
    const nextOwners = { ...owners };
    let nextFreeOnly: boolean;
    if (filters.freeOnly) {
      nextFreeOnly = false;
      delete nextOwners.freeOnly;
    } else {
      nextFreeOnly = true;
      nextOwners.freeOnly = currentOwner;
    }
    onChange({ ...filters, freeOnly: nextFreeOnly, owners: nextOwners });
  }, [filters, owners, currentOwner, onChange]);

  const setRating = useCallback(
    (value: number) => {
      const nextOwners = { ...owners };
      if (value > 0) {
        nextOwners.minRating = currentOwner;
      } else {
        delete nextOwners.minRating;
      }
      onChange({ ...filters, minRating: value, owners: nextOwners });
    },
    [filters, owners, currentOwner, onChange],
  );

  const toggleTag = useCallback(
    (tag: string) => {
      const nextOwners: FilterOwners = { ...owners, tags: { ...tagOwners } };
      let nextTags: string[];
      if (tagOwners[tag] !== undefined || filters.tags.includes(tag)) {
        nextTags = filters.tags.filter((t) => t !== tag);
        nextOwners.tags = Object.fromEntries(
          Object.entries(tagOwners).filter(([k]) => k !== tag),
        );
      } else {
        nextTags = [...filters.tags, tag];
        nextOwners.tags![tag] = currentOwner;
      }
      if (nextOwners.tags && Object.keys(nextOwners.tags).length === 0) {
        delete nextOwners.tags;
      }
      onChange({ ...filters, tags: nextTags, owners: nextOwners });
    },
    [filters, owners, tagOwners, currentOwner, onChange],
  );

  const clearAll = useCallback(() => {
    onChange({ tags: [], freeOnly: false, minRating: 0, owners: {} });
  }, [onChange]);

  if (!open) return null;

  const content = (
    <div className="fixed inset-0 z-[90]">
      <button
        type="button"
        aria-label="Close filters"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/60"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filters"
        className="fixed top-0 right-0 bottom-0 z-[90] flex w-full max-w-sm flex-col border-l border-[#2A2E37] bg-[#16181D] transition-[transform] duration-200 ease-[var(--ease-out)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-[#2A2E37] px-4 py-3.5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#F3F4F6]">Filters</h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF] tabular-nums">
              {matchingCount} of {totalCount} games
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="btn-press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#2A2E37] bg-[#1F2229] text-[#9CA3AF] hover:bg-[#232730] hover:text-[#F3F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4">
          {hasAnyFilter && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-[#9CA3AF]">Active filters</h3>
              <div className="flex flex-wrap gap-1.5">
                {filters.freeOnly && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5A524]/40 bg-[#F5A524]/10 py-1 pr-1 pl-2 text-xs font-medium text-[#F3F4F6]">
                    Free to play
                    <OwnerAvatar owner={owners.freeOnly} />
                    <button
                      type="button"
                      onClick={toggleFreeOnly}
                      aria-label="Remove Free to play filter"
                      className="btn-press flex h-4 w-4 items-center justify-center rounded text-[#9CA3AF] hover:text-[#F3F4F6]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
                {hasRating && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5A524]/40 bg-[#F5A524]/10 py-1 pr-1 pl-2 text-xs font-medium text-[#F3F4F6] tabular-nums">
                    {ratingLabel(filters.minRating)}
                    <OwnerAvatar owner={owners.minRating} />
                    <button
                      type="button"
                      onClick={() => setRating(0)}
                      aria-label="Remove minimum rating filter"
                      className="btn-press flex h-4 w-4 items-center justify-center rounded text-[#9CA3AF] hover:text-[#F3F4F6]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
                {activeTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5A524]/40 bg-[#F5A524]/10 py-1 pr-1 pl-2 text-xs font-medium text-[#F3F4F6]"
                  >
                    {tag}
                    <OwnerAvatar owner={tagOwners[tag]} />
                    <button
                      type="button"
                      onClick={() => toggleTag(tag)}
                      aria-label={`Remove ${tag} filter`}
                      className="btn-press flex h-4 w-4 items-center justify-center rounded text-[#9CA3AF] hover:text-[#F3F4F6]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-[#F3F4F6]">Free to play</span>
                <OwnerAvatar owner={filters.freeOnly ? owners.freeOnly : undefined} />
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={filters.freeOnly}
                aria-label="Free to play"
                onClick={toggleFreeOnly}
                className={`btn-press relative h-6 w-11 shrink-0 rounded-full border ${
                  filters.freeOnly
                    ? 'border-[#F5A524] bg-[#F5A524]/80'
                    : 'border-[#2A2E37] bg-[#1F2229]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[#F3F4F6] transition-[transform] duration-150 ${
                    filters.freeOnly ? 'left-[26px]' : 'left-[3px]'
                  }`}
                />
              </button>
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-medium text-[#F3F4F6]">Minimum rating</h3>
              {hasRating && <OwnerAvatar owner={owners.minRating} />}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {RATING_OPTIONS.map((opt) => {
                const isSelected = filters.minRating === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setRating(opt.value)}
                    className={`btn-press rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums ${
                      isSelected
                        ? 'border-[#F5A524] bg-[#F5A524]/15 text-[#F5A524]'
                        : 'border-[#2A2E37] bg-[#1F2229] text-[#9CA3AF] hover:border-[#3A3F4B] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-medium text-[#F3F4F6]">Tags</h3>
            {availableTags.length === 0 ? (
              <p className="text-xs text-[#9CA3AF]">No tags available yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {availableTags.map((tag) => {
                  const isActive = filters.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => toggleTag(tag)}
                      className={`btn-press inline-flex items-center gap-1.5 rounded-lg border py-1 pr-2.5 pl-2 text-xs font-medium ${
                        isActive
                          ? 'border-[#F5A524] bg-[#F5A524]/15 text-[#F5A524]'
                          : 'border-[#2A2E37] bg-[#1F2229] text-[#9CA3AF] hover:border-[#3A3F4B] hover:text-[#F3F4F6]'
                      }`}
                    >
                      {tag}
                      {isActive && <OwnerAvatar owner={tagOwners[tag]} />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {hasAnyFilter && (
          <footer className="border-t border-[#2A2E37] px-4 py-3">
            <button
              type="button"
              onClick={clearAll}
              className="btn-press w-full rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2 text-sm font-medium text-[#F3F4F6] hover:border-[#3A3F4B] hover:bg-[#232730]"
            >
              Clear all filters
            </button>
          </footer>
        )}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}

export default FilterDrawer;

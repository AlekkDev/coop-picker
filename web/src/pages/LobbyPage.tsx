import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_FILTERS,
  type CatalogItem,
  type Lobby,
  type LobbyFilters,
  type LobbyVote,
  type PresencePlayer,
  type VoteOption,
} from '../lib/types';
import { getPlayerId, getSavedPlayerName, isSupabaseConfigured, savePlayerName } from '../lib/supabase';
import { extractAvailableTags, loadCatalog } from '../lib/catalog';
import {
  closeLobby,
  getLobby,
  getLobbyVotes,
  resetRound,
  subscribeToLobby,
  toggleVote,
  updateLobby,
} from '../lib/lobbyStore';
import { filterCatalog, pickNextItem, pickVibeCheckItems } from '../lib/recommender';
import LobbyHeader from '../components/LobbyHeader';
import FilterPanel from '../components/FilterPanel';
import MediaViewer from '../components/MediaViewer';
import VoteBar from '../components/VoteBar';
import VibeCheckView from '../components/VibeCheckView';
import LockedView from '../components/LockedView';
import { SlopMascot, getRecencyBadge, getPlayerBadge } from '../components/SlopBrand';

interface LobbyPageProps {
  code: string;
  onLeave: () => void;
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.6 6.1 20.7l1.2-6.6L2.5 9.5l6.6-.9L12 2.5z" />
    </svg>
  );
}

function DicesIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function SparklesIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2z" />
      <path d="M19 14l.9 2.6L22.5 17.5l-2.6.9L19 21l-.9-2.6L15.5 17.5l2.6-.9L19 14z" />
    </svg>
  );
}

const RECENCY_TONE_CLASSES: Record<'fresh' | 'recent' | 'classic', string> = {
  fresh: 'bg-[#a3e635]/15 text-[#a3e635] ring-1 ring-[#a3e635]/40',
  recent: 'bg-[#5865f2]/20 text-[#8b93ff] ring-1 ring-[#5865f2]/50',
  classic: 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/40',
};

export default function LobbyPage({ code, onLeave }: LobbyPageProps) {
  const normalizedCode = useMemo(() => code.trim().toUpperCase(), [code]);

  const [playerId] = useState<string>(() => getPlayerId());
  const [playerName, setPlayerName] = useState<string>(() => getSavedPlayerName());
  const [nameDraft, setNameDraft] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [lobbyLoaded, setLobbyLoaded] = useState(false);
  const [votes, setVotes] = useState<LobbyVote[]>([]);
  const [presence, setPresence] = useState<PresencePlayer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const autoRolledRef = useRef(false);
  const lobbyRef = useRef<Lobby | null>(null);
  lobbyRef.current = lobby;

  const hasName = playerName.trim().length > 0;

  // -------------------------------------------------------------------------
  // Load catalog
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    void loadCatalog('game')
      .then((items) => {
        if (cancelled) return;
        setCatalog(items);
        setCatalogLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setCatalog([]);
        setCatalogLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Load lobby + votes
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!normalizedCode) {
      setLobbyLoaded(true);
      return;
    }
    let cancelled = false;
    void Promise.all([getLobby(normalizedCode), getLobbyVotes(normalizedCode)])
      .then(([loadedLobby, loadedVotes]) => {
        if (cancelled) return;
        setLobby(loadedLobby);
        setVotes(loadedVotes);
        setLobbyLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setLobby(null);
        setLobbyLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [normalizedCode]);

  // -------------------------------------------------------------------------
  // Realtime subscription
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!normalizedCode || !hasName) return;
    const unsubscribe = subscribeToLobby({
      code: normalizedCode,
      playerId,
      playerName: playerName.trim(),
      onLobbyChange: (next) => setLobby(next),
      onVotesChange: (next) => setVotes(next),
      onPresenceChange: (next) => setPresence(next),
    });
    return unsubscribe;
  }, [normalizedCode, playerId, playerName, hasName]);

  // -------------------------------------------------------------------------
  // Auto-roll first game
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (autoRolledRef.current) return;
    if (!lobby || !catalogLoaded || catalog.length === 0) return;
    if (lobby.status !== 'open' || lobby.currentItemId !== null) return;

    autoRolledRef.current = true;
    const { item: picked } = pickNextItem(catalog, lobby.seenItemIds, votes, lobby.filters, {
      mode: lobby.mode,
    });
    if (!picked) return;

    void updateLobby(normalizedCode, {
      currentItemId: picked.id,
      seenItemIds: [picked.id],
    })
      .then((updated) => setLobby(updated))
      .catch(() => {
        autoRolledRef.current = false;
      });
  }, [lobby, catalogLoaded, catalog, votes, normalizedCode]);

  // -------------------------------------------------------------------------
  // Derived data
  // -------------------------------------------------------------------------
  const availableTags = useMemo(() => extractAvailableTags(catalog), [catalog]);

  const filters: LobbyFilters = lobby?.filters ?? DEFAULT_FILTERS;

  const filteredCatalog = useMemo(
    () => filterCatalog(catalog, filters),
    [catalog, filters],
  );

  const currentItem = useMemo<CatalogItem | null>(() => {
    if (!lobby?.currentItemId) return null;
    return catalog.find((item) => item.id === lobby.currentItemId) ?? null;
  }, [lobby, catalog]);

  const vibeCheckItems = useMemo<CatalogItem[]>(() => {
    if (!lobby) return [];
    const ids = lobby.vibeCheckItemIds ?? [];
    const byId = new Map(catalog.map((item) => [item.id, item]));
    return ids.map((id) => byId.get(id)).filter((item): item is CatalogItem => Boolean(item));
  }, [lobby, catalog]);

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------
  const handleNameSubmit = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      const trimmed = nameDraft.trim();
      if (!trimmed) {
        setNameError('Please enter a display name.');
        return;
      }
      savePlayerName(trimmed);
      setPlayerName(trimmed);
      setNameError(null);
    },
    [nameDraft],
  );

  const handleVoteForItem = useCallback(
    (itemId: string, vote: VoteOption) => {
      const existing = votes.find((v) => v.itemId === itemId && v.playerId === playerId);
      const currentVote = existing?.vote ?? null;

      // Optimistic update
      setVotes((prev) => {
        const idx = prev.findIndex((v) => v.itemId === itemId && v.playerId === playerId);
        if (currentVote === vote) {
          if (idx < 0) return prev;
          const next = prev.slice();
          next.splice(idx, 1);
          return next;
        }
        const nextVote: LobbyVote = {
          lobbyCode: normalizedCode,
          itemId,
          playerId,
          playerName: playerName.trim(),
          vote,
        };
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = nextVote;
          return next;
        }
        return [...prev, nextVote];
      });

      void toggleVote({
        lobbyCode: normalizedCode,
        itemId,
        playerId,
        playerName: playerName.trim(),
        vote,
        currentVote,
      }).catch(() => {
        // Revert on failure by refetching
        void getLobbyVotes(normalizedCode).then(setVotes);
      });
    },
    [votes, playerId, playerName, normalizedCode],
  );

  const handleFilterChange = useCallback(
    (nextFilters: LobbyFilters) => {
      const current = lobbyRef.current;
      if (!current) return;

      setLobby({ ...current, filters: nextFilters });

      const matching = filterCatalog(catalog, nextFilters);
      const currentStillMatches =
        !current.currentItemId || matching.some((item) => item.id === current.currentItemId);

      if (currentStillMatches) {
        void updateLobby(normalizedCode, { filters: nextFilters })
          .then((updated) => setLobby(updated))
          .catch(() => setError('Failed to save filters.'));
        return;
      }

      const { item: picked } = pickNextItem(catalog, current.seenItemIds, votes, nextFilters, {
        mode: current.mode,
        excludeId: current.currentItemId ?? undefined,
      });

      const patch = picked
        ? {
            filters: nextFilters,
            currentItemId: picked.id,
            seenItemIds: current.seenItemIds.includes(picked.id)
              ? current.seenItemIds
              : [...current.seenItemIds, picked.id],
          }
        : { filters: nextFilters, currentItemId: null };

      void updateLobby(normalizedCode, patch)
        .then((updated) => setLobby(updated))
        .catch(() => setError('Failed to save filters.'));
    },
    [catalog, votes, normalizedCode],
  );

  const handleReroll = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    setBusy(true);

    const { item: picked, resetSeen } = pickNextItem(
      catalog,
      current.seenItemIds,
      votes,
      current.filters,
      {
        mode: current.mode,
        excludeId: current.currentItemId ?? undefined,
      },
    );

    if (!picked) {
      setBusy(false);
      setError('No more games match these filters — try clearing a filter.');
      return;
    }

    const nextSeen = resetSeen
      ? [picked.id]
      : current.seenItemIds.includes(picked.id)
        ? current.seenItemIds
        : [...current.seenItemIds, picked.id];

    void updateLobby(normalizedCode, {
      currentItemId: picked.id,
      seenItemIds: nextSeen,
    })
      .then((updated) => {
        setLobby(updated);
        setError(null);
      })
      .catch(() => setError('Failed to reroll.'))
      .finally(() => setBusy(false));
  }, [catalog, votes, busy, normalizedCode]);

  const handleLockIn = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || !current.currentItemId || busy) return;
    setBusy(true);
    void updateLobby(normalizedCode, { status: 'locked' })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to lock in.'))
      .finally(() => setBusy(false));
  }, [busy, normalizedCode]);

  const handleStartVibeCheck = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    setBusy(true);
    const items = pickVibeCheckItems(catalog, 6);
    if (items.length === 0) {
      setBusy(false);
      setError('No games available for a vibe check.');
      return;
    }
    void updateLobby(normalizedCode, {
      status: 'vibe_check',
      vibeCheckItemIds: items.map((item) => item.id),
    })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to start vibe check.'))
      .finally(() => setBusy(false));
  }, [catalog, busy, normalizedCode]);

  const handleFinishVibeCheck = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    setBusy(true);
    const { item: picked } = pickNextItem(catalog, [], votes, current.filters, {
      mode: current.mode,
    });
    void updateLobby(normalizedCode, {
      status: 'open',
      currentItemId: picked?.id ?? null,
      seenItemIds: picked ? [picked.id] : [],
    })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to finish vibe check.'))
      .finally(() => setBusy(false));
  }, [catalog, votes, busy, normalizedCode]);

  const handleResetRound = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    setBusy(true);
    const { item: picked } = pickNextItem(catalog, [], votes, current.filters, {
      mode: current.mode,
    });
    void resetRound(normalizedCode, current.roundNumber + 1, picked?.id ?? null)
      .then((updated) => {
        setLobby(updated);
        setVotes([]);
        setError(null);
      })
      .catch(() => setError('Failed to reset round.'))
      .finally(() => setBusy(false));
  }, [catalog, votes, busy, normalizedCode]);

  const handleCloseLobby = useCallback(() => {
    if (busy) return;
    setBusy(true);
    void closeLobby(normalizedCode)
      .then((updated) => {
        setLobby(updated);
        setVotes([]);
      })
      .catch(() => setError('Failed to close lobby.'))
      .finally(() => setBusy(false));
  }, [busy, normalizedCode]);

  // -------------------------------------------------------------------------
  // Render: name gate
  // -------------------------------------------------------------------------
  if (!hasName) {
    const draftBadge = getPlayerBadge(nameDraft || 'slop');
    return (
      <div className="min-h-screen bg-[#0b0d14] text-slate-100 flex items-center justify-center p-6">
        <form
          onSubmit={handleNameSubmit}
          className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#131622]/90 p-6 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex flex-col items-center text-center">
            <SlopMascot className="h-16 w-16 animate-slop-wobble" />
            <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-white">
              Who&apos;s Entering the Slop?
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Pick a display name so your friends know who&apos;s voting.
            </p>
          </div>

          <label className="mt-5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
            Display name
          </label>
          <div className="mt-2 flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl ring-1 ${draftBadge.bgClass}`}
              aria-hidden="true"
            >
              {draftBadge.emoji}
            </div>
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              autoFocus
              maxLength={32}
              placeholder="e.g. Alex"
              className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-[#5865f2] focus:ring-2 focus:ring-[#5865f2]/40"
            />
          </div>
          {nameError && <p className="mt-2 text-xs text-rose-400">{nameError}</p>}

          <button
            type="submit"
            className="mt-5 w-full rounded-xl bg-[#5865f2] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition hover:-translate-y-0.5 hover:bg-[#6b76f5] active:translate-y-0"
          >
            Drop In
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="mt-2 w-full rounded-xl px-4 py-2 text-sm text-slate-400 transition hover:text-slate-200"
          >
            Back to Home
          </button>
        </form>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: loading
  // -------------------------------------------------------------------------
  if (!lobbyLoaded) {
    return (
      <div className="min-h-screen bg-[#0b0d14] text-slate-100 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <SlopMascot className="h-14 w-14 animate-slop-wobble" />
          <p className="text-sm text-slate-400">Loading lobby…</p>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: lobby not found
  // -------------------------------------------------------------------------
  if (!lobby) {
    return (
      <div className="min-h-screen bg-[#0b0d14] text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#131622]/90 p-6 text-center shadow-2xl backdrop-blur-xl">
          <SlopMascot className="mx-auto h-14 w-14 animate-slop-wobble" />
          <h1 className="mt-3 font-display text-xl font-extrabold text-white">Lobby not found</h1>
          <p className="mt-2 text-sm text-slate-400">
            We couldn&apos;t find a lobby with code{' '}
            <span className="font-mono text-slate-200">{normalizedCode || '—'}</span>.
          </p>
          <button
            type="button"
            onClick={onLeave}
            className="mt-5 w-full rounded-xl bg-[#5865f2] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition hover:-translate-y-0.5 hover:bg-[#6b76f5] active:translate-y-0"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: closed
  // -------------------------------------------------------------------------
  if (lobby.status === 'closed') {
    return (
      <div className="min-h-screen bg-[#0b0d14] text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#131622]/90 p-6 text-center shadow-2xl backdrop-blur-xl">
          <SlopMascot className="mx-auto h-14 w-14 animate-slop-wobble" />
          <h1 className="mt-3 font-display text-xl font-extrabold text-white">Lobby Closed</h1>
          <p className="mt-2 text-sm text-slate-400">
            This lobby has been closed by the host.
          </p>
          <button
            type="button"
            onClick={onLeave}
            className="mt-5 w-full rounded-xl bg-[#5865f2] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition hover:-translate-y-0.5 hover:bg-[#6b76f5] active:translate-y-0"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  const header = (
    <LobbyHeader
      code={lobby.code}
      status={lobby.status}
      roundNumber={lobby.roundNumber}
      players={presence}
      currentPlayerId={playerId}
      isLocalDemo={!isSupabaseConfigured}
      onLeave={onLeave}
    />
  );

  // -------------------------------------------------------------------------
  // Render: locked
  // -------------------------------------------------------------------------
  if (lobby.status === 'locked') {
    return (
      <div className="min-h-screen bg-[#0b0d14] text-slate-100">
        {header}
        <main className="mx-auto max-w-5xl px-4 py-6">
          {currentItem ? (
            <LockedView
              item={currentItem}
              votes={votes}
              onNewRound={handleResetRound}
              onCloseLobby={handleCloseLobby}
            />
          ) : (
            <div className="rounded-3xl border border-white/10 bg-[#131622]/90 p-10 text-center shadow-2xl backdrop-blur-xl">
              <p className="text-sm text-slate-300">
                The locked game is no longer available in the catalog.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={handleResetRound}
                  disabled={busy}
                  className="rounded-xl bg-[#5865f2] px-4 py-2 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition hover:-translate-y-0.5 hover:bg-[#6b76f5] active:translate-y-0 disabled:opacity-50"
                >
                  Start New Round
                </button>
                <button
                  type="button"
                  onClick={handleCloseLobby}
                  disabled={busy}
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                >
                  Close Lobby
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: vibe check
  // -------------------------------------------------------------------------
  if (lobby.status === 'vibe_check') {
    return (
      <div className="min-h-screen bg-[#0b0d14] text-slate-100">
        {header}
        <main className="mx-auto max-w-5xl px-4 py-6">
          <VibeCheckView
            items={vibeCheckItems}
            votes={votes}
            currentPlayerId={playerId}
            onVote={handleVoteForItem}
            onFinishVibeCheck={handleFinishVibeCheck}
            onSkip={handleFinishVibeCheck}
          />
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: open / rolling
  // -------------------------------------------------------------------------
  const recencyBadge = currentItem ? getRecencyBadge(currentItem.releaseDate) : null;

  return (
    <div className="min-h-screen bg-[#0b0d14] text-slate-100">
      {header}
      <main className="mx-auto max-w-6xl px-4 py-4 sm:py-5 space-y-4">
        <FilterPanel
          filters={filters}
          availableTags={availableTags}
          matchingCount={filteredCatalog.length}
          totalCount={catalog.length}
          onChange={handleFilterChange}
        />

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {!currentItem ? (
          <div className="rounded-3xl border border-white/10 bg-[#131622]/90 p-10 text-center shadow-2xl backdrop-blur-xl">
            <SlopMascot className="mx-auto h-14 w-14 animate-slop-wobble" />
            <p className="mt-3 text-sm text-slate-300">
              No games match these filters — try clearing a filter.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => handleFilterChange(DEFAULT_FILTERS)}
                disabled={busy}
                className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
              >
                Clear Filters
              </button>
              <button
                type="button"
                onClick={handleReroll}
                disabled={busy}
                className="rounded-xl bg-[#5865f2] px-4 py-2 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition hover:-translate-y-0.5 hover:bg-[#6b76f5] active:translate-y-0 disabled:opacity-50"
              >
                Reroll
              </button>
            </div>
          </div>
        ) : (
          <div
            key={currentItem.id}
            className="animate-slop-pop rounded-3xl border border-white/10 bg-[#131622]/90 px-4 py-4 shadow-2xl backdrop-blur-xl sm:px-5 sm:py-5"
          >
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <MediaViewer
                  title={currentItem.title}
                  headerImage={currentItem.headerImage}
                  trailers={currentItem.trailers}
                  screenshots={currentItem.screenshots}
                />
              </div>

              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {recencyBadge && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${RECENCY_TONE_CLASSES[recencyBadge.tone]}`}
                    >
                      {recencyBadge.label}
                    </span>
                  )}
                  {currentItem.releaseDateLabel && (
                    <span className="text-xs text-slate-400">{currentItem.releaseDateLabel}</span>
                  )}
                  <span
                    className={
                      currentItem.isFree
                        ? 'rounded-full bg-[#a3e635]/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#a3e635] ring-1 ring-[#a3e635]/40'
                        : 'rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300 ring-1 ring-white/10'
                    }
                  >
                    {currentItem.priceDisplay}
                  </span>
                  {currentItem.rating !== null && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 ring-1 ring-amber-400/40">
                      <StarIcon className="h-3 w-3" />
                      {currentItem.rating.toFixed(1)}
                    </span>
                  )}
                </div>

                <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  {currentItem.title}
                </h2>

                {currentItem.tags.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {currentItem.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {currentItem.shortDescription && (
                  <p className="text-sm leading-relaxed text-slate-300">
                    {currentItem.shortDescription}
                  </p>
                )}

                {currentItem.storeUrl && (
                  <a
                    href={currentItem.storeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm font-semibold text-sky-300 transition hover:bg-white/10 hover:text-sky-200"
                  >
                    Open on Steam
                    <span aria-hidden="true">↗</span>
                  </a>
                )}

                <div className="border-t border-white/10 pt-3">
                  <VoteBar
                    itemId={currentItem.id}
                    votes={votes}
                    currentPlayerId={playerId}
                    onVote={(vote) => handleVoteForItem(currentItem.id, vote)}
                  />
                  <p className="mt-2 text-xs text-slate-500">
                    Votes update live — click Reroll when the squad is ready
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleReroll}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#5865f2] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/30 transition hover:-translate-y-0.5 hover:bg-[#6b76f5] active:translate-y-0 disabled:opacity-50"
                  >
                    <DicesIcon className="h-4 w-4" />
                    Reroll
                  </button>
                  <button
                    type="button"
                    onClick={handleLockIn}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#a3e635] px-4 py-2.5 text-sm font-bold text-[#0b0d14] shadow-lg shadow-[#a3e635]/25 transition hover:-translate-y-0.5 hover:bg-[#b6f04a] active:translate-y-0 disabled:opacity-50"
                  >
                    <LockIcon className="h-4 w-4" />
                    Lock In
                    <SparklesIcon className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={handleStartVibeCheck}
                    disabled={busy}
                    className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
                  >
                    Start Vibe Check
                  </button>
                  <button
                    type="button"
                    onClick={handleResetRound}
                    disabled={busy}
                    className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
                  >
                    Reset Votes / New Round
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseLobby}
                    disabled={busy}
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-sm font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    Close Lobby
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

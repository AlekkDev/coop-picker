import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Dices,
  ExternalLink,
  Flag,
  Lock,
  RotateCcw,
  SkipForward,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import {
  DEFAULT_FILTERS,
  type CatalogItem,
  type Lobby,
  type LobbyFilters,
  type LobbyVote,
  type PresencePlayer,
  type VoteOption,
} from '../lib/types';
import {
  getPlayerId,
  getSavedPlayerAvatar,
  getSavedPlayerName,
  isSupabaseConfigured,
  savePlayerAvatar,
  savePlayerName,
} from '../lib/supabase';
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
import {
  computeTopRankedGames,
  filterCatalog,
  pickNextItem,
  pickVibeCheckItems,
} from '../lib/recommender';
import LobbyHeader from '../components/LobbyHeader';
import FilterPanel from '../components/FilterPanel';
import MediaViewer from '../components/MediaViewer';
import VoteBar from '../components/VoteBar';
import VibeCheckView from '../components/VibeCheckView';
import LockedView from '../components/LockedView';
import CarouselTimer from '../components/CarouselTimer';
import RankingPanel, { QueueSummaryView } from '../components/RankingPanel';
import WaitingLobbyView from '../components/WaitingLobbyView';
import { AvatarPicker, AVATAR_OPTIONS, SlopMascot, getPlayerBadge } from '../components/SlopBrand';

interface LobbyPageProps {
  code: string;
  onLeave: () => void;
}

const CAROUSEL_SECONDS = 30;

const PRIMARY_BTN =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#F5A524] px-4 py-2.5 text-sm font-semibold text-[#111215] btn-press hover:bg-[#fbbf49] disabled:opacity-50 disabled:cursor-not-allowed';
const GHOST_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] btn-press hover:text-[#F3F4F6] hover:border-[#3A3F4B] disabled:opacity-50 disabled:cursor-not-allowed';

export default function LobbyPage({ code, onLeave }: LobbyPageProps) {
  const normalizedCode = useMemo(() => code.trim().toUpperCase(), [code]);

  const [playerId] = useState<string>(() => getPlayerId());
  const [playerName, setPlayerName] = useState<string>(() => getSavedPlayerName());
  const [playerAvatar, setPlayerAvatar] = useState<string>(
    () => getSavedPlayerAvatar() || AVATAR_OPTIONS[0].emoji,
  );
  const [nameDraft, setNameDraft] = useState('');
  const [avatarDraft, setAvatarDraft] = useState<string>(
    () => getSavedPlayerAvatar() || AVATAR_OPTIONS[0].emoji,
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [lobbyLoaded, setLobbyLoaded] = useState(false);
  const [votes, setVotes] = useState<LobbyVote[]>([]);
  const [presence, setPresence] = useState<PresencePlayer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Carousel + ranking UI state
  const [secondsLeft, setSecondsLeft] = useState(CAROUSEL_SECONDS);
  const [timerPaused, setTimerPaused] = useState(false);
  const [queueEnded, setQueueEnded] = useState(false);
  const [rightTab, setRightTab] = useState<'vote' | 'ranking'>('vote');
  const [skipVoterIds, setSkipVoterIds] = useState<string[]>([]);

  const updatePresenceRef = useRef<
    ((next: { playerName?: string; avatar?: string; ready?: boolean }) => void) | null
  >(null);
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
      })
      .catch(() => {
        if (cancelled) return;
        setCatalog([]);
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
  // (isReady intentionally excluded from deps — toggling ready syncs via
  // updatePresenceRef without reconnecting the channel.)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!normalizedCode || !hasName) return;
    const { unsubscribe, updatePresence } = subscribeToLobby({
      code: normalizedCode,
      playerId,
      playerName: playerName.trim(),
      avatar: playerAvatar,
      ready: isReady,
      onLobbyChange: (next) => setLobby(next),
      onVotesChange: (next) => setVotes(next),
      onPresenceChange: (next) => setPresence(next),
    });
    updatePresenceRef.current = updatePresence;
    return () => {
      updatePresenceRef.current = null;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedCode, playerId, playerName, playerAvatar, hasName]);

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

  const topRankedGames = useMemo(
    () => computeTopRankedGames(catalog, votes, 5),
    [catalog, votes],
  );

  const currentHistoryIndex =
    currentItem && lobby ? lobby.seenItemIds.lastIndexOf(currentItem.id) : -1;
  const canGoBack = currentHistoryIndex > 0;

  const skipThreshold = presence.length <= 1 ? 1 : Math.floor(presence.length / 2) + 1;
  const hasVotedSkip = skipVoterIds.includes(playerId);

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
      savePlayerAvatar(avatarDraft);
      setPlayerName(trimmed);
      setPlayerAvatar(avatarDraft);
      setNameError(null);
    },
    [nameDraft, avatarDraft],
  );

  const handleToggleReady = useCallback(() => {
    setIsReady((prev) => {
      const next = !prev;
      updatePresenceRef.current?.({ ready: next });
      return next;
    });
  }, []);

  const handleStartCarousel = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    if (catalog.length === 0) {
      setError('No games available to start the carousel.');
      return;
    }
    setBusy(true);
    const { item: picked } = pickNextItem(catalog, [], votes, current.filters, {
      mode: current.mode,
    });
    if (!picked) {
      setBusy(false);
      setError('No games match these filters — try clearing a filter.');
      return;
    }
    void updateLobby(normalizedCode, {
      status: 'open',
      currentItemId: picked.id,
      seenItemIds: [picked.id],
    })
      .then((updated) => {
        setLobby(updated);
        setIsReady(false);
        updatePresenceRef.current?.({ ready: false });
        setQueueEnded(false);
        setError(null);
      })
      .catch(() => setError('Failed to start carousel.'))
      .finally(() => setBusy(false));
  }, [catalog, votes, busy, normalizedCode]);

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

  const handleGoBack = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    const idx = current.currentItemId
      ? current.seenItemIds.lastIndexOf(current.currentItemId)
      : -1;
    if (idx <= 0) return;
    const prevId = current.seenItemIds[idx - 1];
    if (!prevId) return;
    setBusy(true);
    void updateLobby(normalizedCode, { currentItemId: prevId })
      .then((updated) => {
        setLobby(updated);
        setError(null);
      })
      .catch(() => setError('Failed to go back.'))
      .finally(() => setBusy(false));
  }, [busy, normalizedCode]);

  const handleVoteSkip = useCallback(() => {
    if (busy) return;
    const alreadyVoted = skipVoterIds.includes(playerId);
    const nextIds = alreadyVoted
      ? skipVoterIds.filter((id) => id !== playerId)
      : [...skipVoterIds, playerId];
    setSkipVoterIds(nextIds);

    if (!alreadyVoted && nextIds.length >= skipThreshold) {
      setSkipVoterIds([]);
      handleReroll();
    }
  }, [busy, skipVoterIds, playerId, skipThreshold, handleReroll]);

  const handleLockIn = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || !current.currentItemId || busy) return;
    setBusy(true);
    void updateLobby(normalizedCode, { status: 'locked' })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to lock in.'))
      .finally(() => setBusy(false));
  }, [busy, normalizedCode]);

  const handleLockInGame = useCallback(
    (itemId: string) => {
      if (busy) return;
      setBusy(true);
      void updateLobby(normalizedCode, { currentItemId: itemId, status: 'locked' })
        .then((updated) => {
          setLobby(updated);
          setQueueEnded(false);
          setError(null);
        })
        .catch(() => setError('Failed to lock in.'))
        .finally(() => setBusy(false));
    },
    [busy, normalizedCode],
  );

  const handleSelectRankedGame = useCallback(
    (itemId: string) => {
      if (busy) return;
      setBusy(true);
      void updateLobby(normalizedCode, { currentItemId: itemId })
        .then((updated) => {
          setLobby(updated);
          setRightTab('vote');
          setError(null);
        })
        .catch(() => setError('Failed to select game.'))
        .finally(() => setBusy(false));
    },
    [busy, normalizedCode],
  );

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
      .then((updated) => {
        setLobby(updated);
        setQueueEnded(false);
      })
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
        setQueueEnded(false);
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
  // Carousel timer: reset on item change
  // -------------------------------------------------------------------------
  const currentItemId = lobby?.currentItemId ?? null;
  useEffect(() => {
    setSecondsLeft(CAROUSEL_SECONDS);
    setSkipVoterIds([]);
  }, [currentItemId]);

  // -------------------------------------------------------------------------
  // Carousel timer: 1s tick, auto-advance at 0
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (lobby?.status !== 'open') return;
    if (timerPaused || queueEnded || !currentItem || busy) return;

    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          handleReroll();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [lobby?.status, timerPaused, queueEnded, currentItem, busy, handleReroll]);

  // -------------------------------------------------------------------------
  // Render: name gate
  // -------------------------------------------------------------------------
  if (!hasName) {
    const draftBadge = getPlayerBadge(avatarDraft || nameDraft || 'slop');
    return (
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6] flex items-center justify-center p-6">
        <form
          onSubmit={handleNameSubmit}
          className="w-full max-w-sm rounded-2xl border border-[#2A2E37] bg-[#16181D] p-6"
        >
          <div className="flex flex-col items-center text-center">
            <SlopMascot className="h-10 w-10" />
            <h1 className="mt-3 font-display text-xl font-bold tracking-tight text-[#F3F4F6]">
              Enter your display name
            </h1>
            <p className="mt-1 text-sm text-[#9CA3AF]">
              Pick a name so your friends know who&apos;s voting.
            </p>
          </div>

          <label
            htmlFor="lobby-display-name"
            className="mt-5 block text-xs font-medium text-[#9CA3AF]"
          >
            Display name
          </label>
          <div className="mt-2 flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl ring-1 ${draftBadge.bgClass}`}
              aria-hidden="true"
            >
              {draftBadge.emoji}
            </div>
            <input
              id="lobby-display-name"
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              autoFocus
              maxLength={32}
              placeholder="e.g. Alex"
              className="w-full rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2.5 text-sm text-[#F3F4F6] placeholder-[#6B7280] outline-none transition-colors duration-150 focus:border-[#F5A524] focus:ring-2 focus:ring-[#F5A524]/25"
            />
          </div>
          {nameError && <p className="mt-2 text-xs text-[#F87171]">{nameError}</p>}

          <div className="mt-4">
            <AvatarPicker selected={avatarDraft} onSelect={setAvatarDraft} />
          </div>

          <button type="submit" className={`mt-5 w-full ${PRIMARY_BTN}`}>
            Drop in
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="mt-2 w-full rounded-lg px-4 py-2 text-sm text-[#9CA3AF] transition-colors duration-150 hover:text-[#F3F4F6]"
          >
            Back to home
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
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <SlopMascot className="h-10 w-10" />
          <p className="text-sm text-[#9CA3AF]">Loading lobby…</p>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: lobby not found
  // -------------------------------------------------------------------------
  if (!lobby) {
    return (
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6] flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-2xl border border-[#2A2E37] bg-[#16181D] p-6 text-center">
          <SlopMascot className="mx-auto h-10 w-10" />
          <h1 className="mt-3 font-display text-xl font-bold tracking-tight text-[#F3F4F6]">
            Lobby not found
          </h1>
          <p className="mt-2 text-sm text-[#9CA3AF]">
            We couldn&apos;t find a lobby with code{' '}
            <span className="font-mono text-[#F3F4F6]">{normalizedCode || '—'}</span>.
          </p>
          <button type="button" onClick={onLeave} className={`mt-5 w-full ${PRIMARY_BTN}`}>
            Back to home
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
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6] flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-2xl border border-[#2A2E37] bg-[#16181D] p-6 text-center">
          <SlopMascot className="mx-auto h-10 w-10" />
          <h1 className="mt-3 font-display text-xl font-bold tracking-tight text-[#F3F4F6]">
            Lobby closed
          </h1>
          <p className="mt-2 text-sm text-[#9CA3AF]">
            This lobby has been closed by the host.
          </p>
          <button type="button" onClick={onLeave} className={`mt-5 w-full ${PRIMARY_BTN}`}>
            Back to home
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
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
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
            <div className="rounded-2xl border border-[#2A2E37] bg-[#16181D] p-10 text-center">
              <p className="text-sm text-[#9CA3AF]">
                The locked game is no longer available in the catalog.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={handleResetRound}
                  disabled={busy}
                  className={PRIMARY_BTN}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Start new round
                </button>
                <button
                  type="button"
                  onClick={handleCloseLobby}
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-4 py-2.5 text-sm font-medium text-[#9CA3AF] btn-press hover:text-[#F87171] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Close lobby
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
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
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
  // Render: waiting lobby (open, no item yet, queue not ended)
  // -------------------------------------------------------------------------
  if (lobby.status === 'open' && !lobby.currentItemId && !queueEnded) {
    return (
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
        {header}
        <main className="mx-auto max-w-5xl px-4 py-6">
          <WaitingLobbyView
            code={lobby.code}
            players={presence}
            currentPlayerId={playerId}
            isReady={isReady}
            busy={busy}
            onToggleReady={handleToggleReady}
            onStartCarousel={handleStartCarousel}
            onStartVibeCheck={handleStartVibeCheck}
            onCloseLobby={handleCloseLobby}
          />
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: open / rolling
  // -------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
      {header}
      <main className="mx-auto max-w-7xl px-4 py-5 space-y-4">
        <FilterPanel
          filters={filters}
          availableTags={availableTags}
          matchingCount={filteredCatalog.length}
          totalCount={catalog.length}
          onChange={handleFilterChange}
        />

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#F87171]/30 bg-[#F87171]/10 px-4 py-3 text-sm text-[#FCA5A5]"
          >
            <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {queueEnded ? (
          <QueueSummaryView
            rankedGames={topRankedGames}
            onLockInGame={handleLockInGame}
            onResumeQueue={() => setQueueEnded(false)}
            onNewRound={handleResetRound}
          />
        ) : !currentItem ? (
          <div className="rounded-2xl border border-[#2A2E37] bg-[#16181D] p-10 text-center">
            <SlopMascot className="mx-auto h-10 w-10" />
            <p className="mt-3 text-sm text-[#9CA3AF]">
              No games match these filters — try clearing a filter.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => handleFilterChange(DEFAULT_FILTERS)}
                disabled={busy}
                className={GHOST_BTN}
              >
                Clear filters
              </button>
              <button
                type="button"
                onClick={handleReroll}
                disabled={busy}
                className={PRIMARY_BTN}
              >
                <Dices className="h-4 w-4" aria-hidden="true" />
                Reroll
              </button>
            </div>
          </div>
        ) : (
          <>
            <CarouselTimer
              secondsLeft={secondsLeft}
              totalSeconds={CAROUSEL_SECONDS}
              paused={timerPaused}
              onTogglePause={() => setTimerPaused((p) => !p)}
            />

            <div
              key={currentItem.id}
              className="animate-stage-enter grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]"
            >
              {/* Left: unboxed media stage */}
              <div className="min-w-0">
                <MediaViewer
                  title={currentItem.title}
                  headerImage={currentItem.headerImage}
                  trailers={currentItem.trailers}
                  screenshots={currentItem.screenshots}
                />
              </div>

              {/* Right: flat decision rail */}
              <aside className="min-w-0 rounded-xl border border-[#2A2E37] bg-[#16181D] p-5 space-y-4">
                {/* Segmented tab bar */}
                <div
                  role="tablist"
                  aria-label="Decision rail view"
                  className="grid grid-cols-2 gap-1 rounded-lg border border-[#2A2E37] bg-[#0E0F12] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'vote'}
                    onClick={() => setRightTab('vote')}
                    className={`btn-press inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      rightTab === 'vote'
                        ? 'bg-[#1F2229] text-[#F3F4F6]'
                        : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    Current game
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'ranking'}
                    onClick={() => setRightTab('ranking')}
                    className={`btn-press inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      rightTab === 'ranking'
                        ? 'bg-[#1F2229] text-[#F3F4F6]'
                        : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                  >
                    <Trophy
                      className={`h-3.5 w-3.5 ${
                        topRankedGames.length > 0 ? 'text-[#F5A524]' : 'text-[#9CA3AF]'
                      }`}
                      aria-hidden="true"
                    />
                    Top 5
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono-code text-[10px] tabular-nums ${
                        topRankedGames.length > 0
                          ? 'bg-[#F5A524]/15 text-[#F5A524]'
                          : 'bg-[#1F2229] text-[#9CA3AF]'
                      }`}
                    >
                      {topRankedGames.length}
                    </span>
                  </button>
                </div>

                {rightTab === 'ranking' ? (
                  <RankingPanel
                    rankedGames={topRankedGames}
                    currentItemId={currentItem.id}
                    onSelectGame={handleSelectRankedGame}
                    onLockInGame={handleLockInGame}
                  />
                ) : (
                  <>
                    <div className="space-y-3">
                      <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F3F4F6]">
                        {currentItem.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#9CA3AF]">
                        {currentItem.releaseDateLabel && (
                          <span>{currentItem.releaseDateLabel}</span>
                        )}
                        <span className={currentItem.isFree ? 'text-[#34D399]' : 'text-[#9CA3AF]'}>
                          {currentItem.isFree ? 'Free' : currentItem.priceDisplay}
                        </span>
                        {currentItem.rating !== null && (
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Star
                              className="h-3.5 w-3.5 fill-[#F5A524] text-[#F5A524]"
                              aria-hidden="true"
                            />
                            {currentItem.rating.toFixed(1)}
                          </span>
                        )}
                        {currentItem.storeUrl && (
                          <a
                            href={currentItem.storeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#9CA3AF] underline-offset-2 transition-colors duration-150 hover:text-[#F3F4F6] hover:underline"
                          >
                            View on Steam
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      {currentItem.shortDescription && (
                        <p className="text-sm leading-relaxed text-[#D1D5DB] max-w-[65ch]">
                          {currentItem.shortDescription}
                        </p>
                      )}

                      {currentItem.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {currentItem.tags.slice(0, 5).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-[#1F2229] px-2 py-0.5 text-xs text-[#9CA3AF]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-[#2A2E37] pt-4">
                      <VoteBar
                        itemId={currentItem.id}
                        votes={votes}
                        currentPlayerId={playerId}
                        onVote={(vote) => handleVoteForItem(currentItem.id, vote)}
                      />
                      <p className="mt-2 text-xs text-[#6B7280]">
                        Votes sync live. The carousel advances automatically every 30s.
                      </p>
                    </div>

                    <div className="grid grid-cols-[auto_1fr_1fr] gap-2">
                      <button
                        type="button"
                        onClick={handleGoBack}
                        disabled={busy || !canGoBack}
                        aria-label="Go back to previous game"
                        title="Go back"
                        className="inline-flex items-center justify-center rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2.5 text-sm font-medium text-[#9CA3AF] btn-press hover:border-[#3A3F4B] hover:text-[#F3F4F6] disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={handleVoteSkip}
                        disabled={busy}
                        aria-pressed={hasVotedSkip}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold btn-press disabled:opacity-50 disabled:cursor-not-allowed ${
                          hasVotedSkip
                            ? 'bg-[#F5A524] text-[#111215] ring-2 ring-[#F5A524]/40'
                            : 'bg-[#F5A524] text-[#111215] hover:bg-[#fbbf49]'
                        }`}
                      >
                        <SkipForward className="h-4 w-4" aria-hidden="true" />
                        {presence.length > 1
                          ? `Skip (${skipVoterIds.length}/${skipThreshold})`
                          : 'Skip'}
                      </button>
                      <button
                        type="button"
                        onClick={handleLockIn}
                        disabled={busy}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#34D399]/40 bg-[#34D399]/15 px-3 py-2.5 text-sm font-semibold text-[#34D399] btn-press hover:bg-[#34D399]/25 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Lock className="h-4 w-4" aria-hidden="true" />
                        Lock in
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#2A2E37] pt-3">
                      <button
                        type="button"
                        onClick={() => setQueueEnded(true)}
                        disabled={busy}
                        className={GHOST_BTN}
                      >
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                        End queue
                      </button>
                      <button
                        type="button"
                        onClick={handleStartVibeCheck}
                        disabled={busy}
                        className={GHOST_BTN}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Vibe check
                      </button>
                      <button
                        type="button"
                        onClick={handleResetRound}
                        disabled={busy}
                        className={GHOST_BTN}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        New round
                      </button>
                      <button
                        type="button"
                        onClick={handleCloseLobby}
                        disabled={busy}
                        className={`${GHOST_BTN} hover:border-[#F87171]/40 hover:text-[#F87171]`}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Close lobby
                      </button>
                    </div>
                  </>
                )}
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

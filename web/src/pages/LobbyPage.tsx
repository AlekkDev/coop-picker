import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ExternalLink,
  Flag,
  RotateCcw,
  SkipForward,
  Star,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_FILTERS,
  type CarouselSyncState,
  type CatalogItem,
  type FilterOwner,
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
  type LobbyReaction,
} from '../lib/lobbyStore';
import {
  computeAllShownRankedGames,
  computeTopRankedGames,
  filterCatalog,
  pickNextItem,
} from '../lib/recommender';
import {
  getSfxMuted,
  setSfxMuted,
  playCountdownTick,
  playGameAdvance,
  playReactionPop,
} from '../lib/sound';
import LobbyHeader from '../components/LobbyHeader';
import PlayerSidebar from '../components/PlayerSidebar';
import FilterDrawer from '../components/FilterDrawer';
import MediaViewer from '../components/MediaViewer';
import ReviewsSection from '../components/ReviewsSection';
import VoteBar from '../components/VoteBar';
import CarouselTimer from '../components/CarouselTimer';
import RankingPanel, { QueueSummaryView } from '../components/RankingPanel';
import WaitingLobbyView from '../components/WaitingLobbyView';
import { AvatarPicker, AVATAR_OPTIONS, SlopMascot, getPlayerBadge } from '../components/SlopBrand';

interface LobbyPageProps {
  code: string;
  onLeave: () => void;
}

const CAROUSEL_SECONDS = 30;
const ROUND_SUMMARY_URL = 'https://friendslop-time-bot.alekbosanski.workers.dev/api/round-summary';
const AFK_TURN_THRESHOLD = 3;
const MAX_VISIBLE_REACTIONS = 8;
const REACTION_LIFETIME_MS = 2200;

const PRIMARY_BTN =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#F5A524] px-4 py-2.5 text-sm font-semibold text-[#111215] btn-press hover:bg-[#fbbf49] disabled:opacity-50 disabled:cursor-not-allowed';
const GHOST_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] btn-press hover:text-[#F3F4F6] hover:border-[#3A3F4B] disabled:opacity-50 disabled:cursor-not-allowed';

const freshCarouselState = (): CarouselSyncState => ({
  turnStartedAt: new Date().toISOString(),
  durationSec: CAROUSEL_SECONDS,
  paused: false,
  pausedBy: null,
  skipVoterIds: [],
  endQueueVoterIds: [],
  queueEnded: false,
});

function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(n));
}

export default function LobbyPage({ code, onLeave }: LobbyPageProps) {
  const normalizedCode = useMemo(() => code.trim().toUpperCase(), [code]);

  const [playerId] = useState<string>(() => getPlayerId());
  const [playerName, setPlayerName] = useState<string>(() => getSavedPlayerName());
  const [playerAvatar, setPlayerAvatar] = useState<string>(
    () => getSavedPlayerAvatar() || AVATAR_OPTIONS[0].emoji,
  );
  const [nameDraft, setNameDraft] = useState<string>(() => getSavedPlayerName());
  const [avatarDraft, setAvatarDraft] = useState<string>(
    () => getSavedPlayerAvatar() || AVATAR_OPTIONS[0].emoji,
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [enteredLobby, setEnteredLobby] = useState<boolean>(() => {
    if (!getSavedPlayerName().trim()) return false;
    try {
      return sessionStorage.getItem('friendslop_entered_' + normalizedCode) === '1';
    } catch {
      return false;
    }
  });

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [lobbyLoaded, setLobbyLoaded] = useState(false);
  const [votes, setVotes] = useState<LobbyVote[]>([]);
  const [presence, setPresence] = useState<PresencePlayer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Carousel + ranking UI state
  const [secondsLeft, setSecondsLeft] = useState(CAROUSEL_SECONDS);
  const [rightTab, setRightTab] = useState<'vote' | 'ranking'>('vote');
  const [filtersOpen, setFiltersOpen] = useState(false);

  // SFX + live reactions
  const [sfxMuted, setSfxMutedState] = useState<boolean>(() => getSfxMuted());
  const [reactions, setReactions] = useState<LobbyReaction[]>([]);
  const sendReactionRef = useRef<((r: LobbyReaction) => void) | null>(null);
  const reactionTimeoutsRef = useRef<Map<string, number>>(new Map());
  const lastTickSoundSecRef = useRef<number | null>(null);
  const prevGameIdForSfxRef = useRef<string | null>(null);

  // AFK / idle protection state
  const [isAfk, setIsAfk] = useState(false);
  const missedTurnsCountRef = useRef(0);
  const interactedOnCurrentRef = useRef(false);
  const lastSeenItemIdRef = useRef<string | null>(null);
  const isAfkRef = useRef(false);
  isAfkRef.current = isAfk;

  const updatePresenceRef = useRef<
    ((next: { playerName?: string; avatar?: string; ready?: boolean; afk?: boolean }) => void) | null
  >(null);
  const lobbyRef = useRef<Lobby | null>(null);
  lobbyRef.current = lobby;
  const secondsLeftRef = useRef(CAROUSEL_SECONDS);
  secondsLeftRef.current = secondsLeft;
  const advancedForItemRef = useRef<string | null>(null);
  const localTurnAnchorRef = useRef<{ key: string; startedAtMs: number } | null>(null);

  // -------------------------------------------------------------------------
  // Reactions: append (cap 8), pop SFX, auto-remove after 2200ms
  // -------------------------------------------------------------------------
  const pushReaction = useCallback((reaction: LobbyReaction) => {
    setReactions((prev) => [...prev, reaction].slice(-MAX_VISIBLE_REACTIONS));
    playReactionPop();
    const existingTimeout = reactionTimeoutsRef.current.get(reaction.id);
    if (existingTimeout !== undefined) {
      window.clearTimeout(existingTimeout);
    }
    const timeoutId = window.setTimeout(() => {
      reactionTimeoutsRef.current.delete(reaction.id);
      setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
    }, REACTION_LIFETIME_MS);
    reactionTimeoutsRef.current.set(reaction.id, timeoutId);
  }, []);

  const handleSendReaction = useCallback(
    (emoji: string) => {
      const reaction: LobbyReaction = {
        id: `${playerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        emoji,
        playerName: playerName.trim(),
        avatar: playerAvatar,
        createdAt: Date.now(),
      };
      sendReactionRef.current?.(reaction);
      pushReaction(reaction);
    },
    [playerId, playerName, playerAvatar, pushReaction],
  );

  const handleToggleSfx = useCallback(() => {
    setSfxMutedState((prev) => {
      const next = !prev;
      setSfxMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const timeouts = reactionTimeoutsRef.current;
    return () => {
      timeouts.forEach((id) => window.clearTimeout(id));
      timeouts.clear();
    };
  }, []);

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
  // Realtime subscription (only after the player has entered the lobby)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!normalizedCode || !enteredLobby) return;
    const { unsubscribe, updatePresence, sendReaction } = subscribeToLobby({
      code: normalizedCode,
      playerId,
      playerName: playerName.trim(),
      avatar: playerAvatar,
      ready: isReady,
      onLobbyChange: (next) => setLobby(next),
      onVotesChange: (next) => setVotes(next),
      onPresenceChange: (next) => setPresence(next),
      onReaction: (reaction) => pushReaction(reaction),
    });
    updatePresenceRef.current = updatePresence;
    sendReactionRef.current = sendReaction;
    return () => {
      updatePresenceRef.current = null;
      sendReactionRef.current = null;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedCode, playerId, playerName, playerAvatar, enteredLobby]);

  // -------------------------------------------------------------------------
  // Derived data
  // -------------------------------------------------------------------------
  const availableTags = useMemo(() => extractAvailableTags(catalog), [catalog]);

  const filters: LobbyFilters = lobby?.filters ?? DEFAULT_FILTERS;
  const carousel = lobby?.filters?.carousel;

  const activeFilterCount =
    (filters.freeOnly ? 1 : 0) + (filters.minRating > 0 ? 1 : 0) + filters.tags.length;

  const currentOwner: FilterOwner = {
    playerId,
    playerName: playerName.trim(),
    avatar: playerAvatar,
  };

  const filteredCatalog = useMemo(
    () => filterCatalog(catalog, filters),
    [catalog, filters],
  );

  const currentItem = useMemo<CatalogItem | null>(() => {
    if (!lobby?.currentItemId) return null;
    return catalog.find((item) => item.id === lobby.currentItemId) ?? null;
  }, [lobby, catalog]);

  const topRankedGames = useMemo(
    () => computeTopRankedGames(catalog, votes, 5),
    [catalog, votes],
  );

  const allShownRankedGames = useMemo(
    () => computeAllShownRankedGames(catalog, lobby?.seenItemIds ?? [], votes),
    [catalog, lobby?.seenItemIds, votes],
  );

  const currentHistoryIndex =
    lobby?.currentItemId ? lobby.seenItemIds.indexOf(lobby.currentItemId) : -1;
  const canGoBack = currentHistoryIndex > 0;

  const isPaused = Boolean(carousel?.paused);

  // Active (non-AFK) players drive all thresholds + leader election so an AFK
  // player can never stall or block active friends.
  const activePlayers = useMemo<PresencePlayer[]>(() => {
    const nonAfk = presence.filter((p) => !p.afk);
    return nonAfk.length > 0 ? nonAfk : presence;
  }, [presence]);

  const skipVoterIds = carousel?.skipVoterIds ?? [];
  const effectiveSkipVoters = skipVoterIds.filter((id) =>
    activePlayers.some((p) => p.playerId === id),
  );
  const skipThreshold = Math.max(1, activePlayers.length);
  const hasVotedSkip = skipVoterIds.includes(playerId);

  const endQueueVoters = carousel?.endQueueVoterIds ?? [];
  const effectiveEndQueueVoters = endQueueVoters.filter((id) =>
    activePlayers.some((p) => p.playerId === id),
  );
  const endQueueThreshold = Math.max(1, activePlayers.length);
  const hasVotedEndQueue = endQueueVoters.includes(playerId);

  const queueEnded = Boolean(lobby?.filters?.carousel?.queueEnded);

  const isWaiting =
    lobby?.status === 'open' && !lobby.currentItemId && !queueEnded;

  // Legacy rows may carry 'locked' / 'vibe_check' — treat them as open.
  const effectiveOpen =
    lobby?.status === 'open' ||
    lobby?.status === 'locked' ||
    lobby?.status === 'vibe_check';

  const isLeader =
    !isAfk &&
    (activePlayers.length <= 1 ||
      [...activePlayers].map((p) => p.playerId).sort()[0] === playerId);

  const isLeaderRef = useRef(isLeader);
  isLeaderRef.current = isLeader;

  // -------------------------------------------------------------------------
  // SFX: countdown ticks (once per second) + game advance chime
  // -------------------------------------------------------------------------
  useEffect(() => {
    const shouldTick =
      !isPaused &&
      !isAfk &&
      !isWaiting &&
      !queueEnded &&
      (secondsLeft === 10 || (secondsLeft >= 1 && secondsLeft <= 5));
    if (!shouldTick) {
      if (secondsLeft > 10 || isPaused || isAfk || isWaiting || queueEnded) {
        lastTickSoundSecRef.current = null;
      }
      return;
    }
    if (lastTickSoundSecRef.current === secondsLeft) return;
    lastTickSoundSecRef.current = secondsLeft;
    playCountdownTick(secondsLeft);
  }, [secondsLeft, isPaused, isAfk, isWaiting, queueEnded]);

  useEffect(() => {
    if (lobby?.currentItemId) {
      const prevId = prevGameIdForSfxRef.current;
      if (prevId && prevId !== lobby.currentItemId) {
        playGameAdvance();
      }
      prevGameIdForSfxRef.current = lobby.currentItemId;
    }
  }, [lobby?.currentItemId]);

  // -------------------------------------------------------------------------
  // AFK detection: count consecutive turns with no interaction
  // -------------------------------------------------------------------------
  const currentItemId = lobby?.currentItemId ?? null;

  useEffect(() => {
    if (!lobby || lobby.status !== 'open' || isWaiting || queueEnded) return;

    const nextId = lobby.currentItemId;
    const prevId = lastSeenItemIdRef.current;

    if (nextId && prevId && nextId !== prevId) {
      if (!interactedOnCurrentRef.current && !isAfkRef.current) {
        missedTurnsCountRef.current += 1;
        if (missedTurnsCountRef.current >= AFK_TURN_THRESHOLD) {
          setIsAfk(true);
          updatePresenceRef.current?.({ afk: true });
        }
      }
      interactedOnCurrentRef.current = false;
    }

    lastSeenItemIdRef.current = nextId;
  }, [lobby, isWaiting, queueEnded]);

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------
  const markInteraction = useCallback(() => {
    interactedOnCurrentRef.current = true;
    missedTurnsCountRef.current = 0;
  }, []);

  const handleReturnFromAfk = useCallback(() => {
    missedTurnsCountRef.current = 0;
    interactedOnCurrentRef.current = true;
    setIsAfk(false);
    updatePresenceRef.current?.({ afk: false });
  }, []);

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
      try {
        sessionStorage.setItem('friendslop_entered_' + normalizedCode, '1');
      } catch {
        // ignore storage failures
      }
      setPlayerName(trimmed);
      setPlayerAvatar(avatarDraft);
      setNameError(null);
      setEnteredLobby(true);
    },
    [nameDraft, avatarDraft, normalizedCode],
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
      filters: { ...current.filters, carousel: freshCarouselState() },
    })
      .then((updated) => {
        setLobby(updated);
        setIsReady(false);
        updatePresenceRef.current?.({ ready: false });
        setError(null);
      })
      .catch(() => setError('Failed to start carousel.'))
      .finally(() => setBusy(false));
  }, [catalog, votes, busy, normalizedCode]);

  const handleVoteForItem = useCallback(
    (itemId: string, vote: VoteOption) => {
      markInteraction();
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
    [votes, playerId, playerName, normalizedCode, markInteraction],
  );

  const handleFilterChange = useCallback(
    (nextFilters: LobbyFilters) => {
      const current = lobbyRef.current;
      if (!current) return;

      // Preserve synced carousel state when filters change
      const mergedFilters: LobbyFilters = {
        ...nextFilters,
        carousel: nextFilters.carousel ?? current.filters.carousel,
      };

      setLobby({ ...current, filters: mergedFilters });

      const matching = filterCatalog(catalog, mergedFilters);
      const currentStillMatches =
        !current.currentItemId || matching.some((item) => item.id === current.currentItemId);

      if (currentStillMatches || isWaiting) {
        void updateLobby(normalizedCode, { filters: mergedFilters })
          .then((updated) => setLobby(updated))
          .catch(() => setError('Failed to save filters.'));
        return;
      }

      const { item: picked } = pickNextItem(catalog, current.seenItemIds, votes, mergedFilters, {
        mode: current.mode,
        excludeId: current.currentItemId ?? undefined,
      });

      const patch = picked
        ? {
            filters: mergedFilters,
            currentItemId: picked.id,
            seenItemIds: current.seenItemIds.includes(picked.id)
              ? current.seenItemIds
              : [...current.seenItemIds, picked.id],
          }
        : { filters: mergedFilters, currentItemId: null };

      void updateLobby(normalizedCode, patch)
        .then((updated) => setLobby(updated))
        .catch(() => setError('Failed to save filters.'));
    },
    [catalog, votes, normalizedCode, isWaiting],
  );

  const handleReroll = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;

    const idx = current.currentItemId
      ? current.seenItemIds.indexOf(current.currentItemId)
      : -1;

    // Room went Back into earlier history: step cleanly FORWARD instead of
    // scrambling the history by rolling a new game.
    if (idx >= 0 && idx < current.seenItemIds.length - 1) {
      const nextId = current.seenItemIds[idx + 1];
      if (!nextId) return;
      setBusy(true);
      void updateLobby(normalizedCode, {
        currentItemId: nextId,
        filters: { ...current.filters, carousel: freshCarouselState() },
      })
        .then((updated) => {
          setLobby(updated);
          setError(null);
        })
        .catch(() => setError('Failed to advance.'))
        .finally(() => setBusy(false));
      return;
    }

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
      filters: { ...current.filters, carousel: freshCarouselState() },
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
      ? current.seenItemIds.indexOf(current.currentItemId)
      : -1;
    if (idx <= 0) return;
    const prevId = current.seenItemIds[idx - 1];
    if (!prevId) return;
    markInteraction();
    setBusy(true);
    void updateLobby(normalizedCode, {
      currentItemId: prevId,
      filters: { ...current.filters, carousel: freshCarouselState() },
    })
      .then((updated) => {
        setLobby(updated);
        setError(null);
      })
      .catch(() => setError('Failed to go back.'))
      .finally(() => setBusy(false));
  }, [busy, normalizedCode, markInteraction]);

  const handleTogglePause = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    const c = current.filters.carousel;
    if (!c) return;
    markInteraction();

    if (!c.paused) {
      const remaining = secondsLeftRef.current;
      void updateLobby(normalizedCode, {
        filters: {
          ...current.filters,
          carousel: {
            ...c,
            paused: true,
            pausedRemainingSec: remaining,
            pausedBy: currentOwner,
          },
        },
      })
        .then((updated) => setLobby(updated))
        .catch(() => setError('Failed to pause timer.'));
      return;
    }

    // Anyone can resume
    const remaining = Math.max(1, c.pausedRemainingSec ?? CAROUSEL_SECONDS);
    void updateLobby(normalizedCode, {
      filters: {
        ...current.filters,
        carousel: {
          ...c,
          paused: false,
          turnStartedAt: new Date().toISOString(),
          durationSec: remaining,
          pausedBy: null,
        },
      },
    })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to resume timer.'));
  }, [busy, normalizedCode, currentOwner, markInteraction]);

  const handleVoteSkip = useCallback(() => {
    if (busy) return;
    const current = lobbyRef.current;
    if (!current) return;
    markInteraction();

    const c = current.filters.carousel ?? freshCarouselState();
    const existing = c.skipVoterIds ?? [];
    const alreadyVoted = existing.includes(playerId);
    const nextSkipVoters = alreadyVoted
      ? existing.filter((id) => id !== playerId)
      : [...existing, playerId];

    const activeIds = new Set(activePlayers.map((p) => p.playerId));
    const threshold = Math.max(1, activePlayers.length);
    const effectiveCount = nextSkipVoters.filter((id) => activeIds.has(id)).length;

    if (!alreadyVoted && effectiveCount >= threshold) {
      handleReroll();
      return;
    }

    void updateLobby(normalizedCode, {
      filters: {
        ...current.filters,
        carousel: { ...c, skipVoterIds: nextSkipVoters },
      },
    })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to record skip vote.'));
  }, [busy, playerId, activePlayers, handleReroll, normalizedCode, markInteraction]);

  const handleVoteEndQueue = useCallback(() => {
    if (busy) return;
    const current = lobbyRef.current;
    if (!current) return;
    markInteraction();

    const c = current.filters.carousel ?? freshCarouselState();
    const existing = c.endQueueVoterIds ?? [];
    const alreadyVoted = existing.includes(playerId);
    const nextEndVoters = alreadyVoted
      ? existing.filter((id) => id !== playerId)
      : [...existing, playerId];

    const activeIds = new Set(activePlayers.map((p) => p.playerId));
    const threshold = Math.max(1, activePlayers.length);
    const effectiveCount = nextEndVoters.filter((id) => activeIds.has(id)).length;

    if (!alreadyVoted && effectiveCount >= threshold) {
      const secondsLeftNow = secondsLeftRef.current;
      const ranked = computeTopRankedGames(catalog, votes, 5);
      void updateLobby(normalizedCode, {
        filters: {
          ...current.filters,
          carousel: {
            ...c,
            queueEnded: true,
            paused: true,
            pausedRemainingSec: secondsLeftNow,
            endQueueVoterIds: [],
          },
        },
      })
        .then((updated) => {
          setLobby(updated);
          const channelId = current.filters.discordChannelId;
          if (channelId) {
            void fetch(ROUND_SUMMARY_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                lobbyCode: normalizedCode,
                roundNumber: current.roundNumber,
                topGames: ranked.map((g) => ({
                  title: g.item.title,
                  likes: g.likes,
                  played: g.played,
                  dislikes: g.dislikes,
                  likePct: g.likePct,
                  priceDisplay: g.item.isFree ? 'Free' : g.item.priceDisplay,
                  storeUrl: g.item.storeUrl,
                })),
              }),
            }).catch(() => {
              // fire-and-forget
            });
          }
        })
        .catch(() => setError('Failed to end queue.'));
      return;
    }

    void updateLobby(normalizedCode, {
      filters: {
        ...current.filters,
        carousel: { ...c, endQueueVoterIds: nextEndVoters },
      },
    })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to record end-queue vote.'));
  }, [busy, playerId, activePlayers, catalog, votes, normalizedCode, markInteraction]);

  const handleResumeQueue = useCallback(() => {
    const current = lobbyRef.current;
    if (!current || busy) return;
    markInteraction();
    const c = current.filters.carousel ?? freshCarouselState();
    void updateLobby(normalizedCode, {
      filters: {
        ...current.filters,
        carousel: {
          ...c,
          queueEnded: false,
          paused: false,
          turnStartedAt: new Date().toISOString(),
          durationSec: Math.max(1, c.pausedRemainingSec ?? CAROUSEL_SECONDS),
          pausedBy: null,
          endQueueVoterIds: [],
        },
      },
    })
      .then((updated) => setLobby(updated))
      .catch(() => setError('Failed to resume queue.'));
  }, [busy, normalizedCode, markInteraction]);

  const handleSelectRankedGame = useCallback(
    (itemId: string) => {
      const current = lobbyRef.current;
      if (busy || !current) return;
      markInteraction();
      setBusy(true);
      void updateLobby(normalizedCode, {
        currentItemId: itemId,
        filters: { ...current.filters, carousel: freshCarouselState() },
      })
        .then((updated) => {
          setLobby(updated);
          setRightTab('vote');
          setError(null);
        })
        .catch(() => setError('Failed to select game.'))
        .finally(() => setBusy(false));
    },
    [busy, normalizedCode, markInteraction],
  );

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
        setRightTab('vote');
        setIsReady(false);
        updatePresenceRef.current?.({ ready: false });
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
  // Carousel timer: 250ms tick synced from lobby.filters.carousel
  // Clock-skew safe: anchors locally when remote turnStartedAt is far off.
  // -------------------------------------------------------------------------
  useEffect(() => {
    advancedForItemRef.current = null;
  }, [currentItemId]);

  useEffect(() => {
    const compute = () => {
      const c = lobbyRef.current?.filters.carousel;
      if (!c) {
        localTurnAnchorRef.current = null;
        setSecondsLeft(CAROUSEL_SECONDS);
        return;
      }
      if (c.paused) {
        setSecondsLeft(c.pausedRemainingSec ?? c.durationSec);
        return;
      }

      const key = `${c.turnStartedAt}|${c.paused ? 'p' : 'r'}`;
      const remoteStartMs = Date.parse(c.turnStartedAt);
      let anchor = localTurnAnchorRef.current;

      if (!anchor || anchor.key !== key) {
        const rawElapsed = (Date.now() - remoteStartMs) / 1000;
        const skewed =
          !Number.isFinite(remoteStartMs) ||
          rawElapsed < -1 ||
          rawElapsed > c.durationSec + 2;
        anchor = {
          key,
          startedAtMs: skewed ? Date.now() : remoteStartMs,
        };
        localTurnAnchorRef.current = anchor;
      }

      const elapsed = (Date.now() - anchor.startedAtMs) / 1000;
      const clamped = Math.min(
        c.durationSec,
        Math.max(0, Math.ceil(c.durationSec - elapsed)),
      );
      setSecondsLeft(clamped);
    };
    compute();
    const interval = window.setInterval(compute, 250);
    return () => window.clearInterval(interval);
  }, []);

  // -------------------------------------------------------------------------
  // Leader auto-advance when synced timer reaches 0
  // -------------------------------------------------------------------------
  const activeCarousel = effectiveOpen && !isWaiting && !queueEnded;
  useEffect(() => {
    if (!activeCarousel) return;
    if (isPaused || !currentItem || busy) return;
    if (secondsLeft > 0) return;
    if (!isLeaderRef.current) return;
    if (advancedForItemRef.current === currentItem.id) return;

    advancedForItemRef.current = currentItem.id;
    handleReroll();
  }, [activeCarousel, isPaused, currentItem, busy, secondsLeft, handleReroll]);

  // -------------------------------------------------------------------------
  // Render: name + avatar gate (direct / Discord links always land here)
  // -------------------------------------------------------------------------
  if (!enteredLobby) {
    const draftBadge = getPlayerBadge(nameDraft || 'slop', avatarDraft);
    return (
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6] flex items-center justify-center p-6">
        <form
          onSubmit={handleNameSubmit}
          className="w-full max-w-sm rounded-2xl border border-[#2A2E37] bg-[#16181D] p-6"
        >
          <div className="flex flex-col items-center text-center">
            <SlopMascot className="h-10 w-10" />
            <h1 className="mt-3 font-display text-xl font-bold tracking-tight text-[#F3F4F6]">
              Join room {normalizedCode}
            </h1>
            <p className="mt-1 text-sm text-[#9CA3AF]">
              Confirm your name and avatar before dropping in.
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
            Enter lobby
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
      roundNumber={lobby.roundNumber}
      isWaiting={isWaiting}
      isLocalDemo={!isSupabaseConfigured}
      activeFilterCount={activeFilterCount}
      showFiltersButton={!isWaiting && !queueEnded && effectiveOpen}
      sfxMuted={sfxMuted}
      onToggleSfx={handleToggleSfx}
      centerSlot={
        !isWaiting && !queueEnded && lobby.status === 'open' && currentItem ? (
          <CarouselTimer
            compact
            secondsLeft={secondsLeft}
            totalSeconds={carousel?.durationSec ?? CAROUSEL_SECONDS}
            paused={isPaused}
            pausedBy={carousel?.pausedBy}
            onTogglePause={handleTogglePause}
          />
        ) : undefined
      }
      onOpenFilters={() => setFiltersOpen(true)}
      onLeave={onLeave}
    />
  );

  const errorBanner = error ? (
    <div
      role="alert"
      className="mx-auto mb-3 flex max-w-[1600px] items-start gap-2 rounded-lg border border-[#F87171]/30 bg-[#F87171]/10 px-4 py-3 text-sm text-[#FCA5A5]"
    >
      <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{error}</span>
    </div>
  ) : null;

  // -------------------------------------------------------------------------
  // Render: waiting lobby (open, no item yet, queue not ended)
  // -------------------------------------------------------------------------
  if (isWaiting) {
    return (
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
        {header}
        <main className="mx-auto max-w-[1600px] px-3 sm:px-4 py-3">
          {errorBanner}
          <WaitingLobbyView
            code={lobby.code}
            players={presence}
            currentPlayerId={playerId}
            isReady={isReady}
            busy={busy}
            onToggleReady={handleToggleReady}
            onStartCarousel={handleStartCarousel}
            onCloseLobby={handleCloseLobby}
          />
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: end queue summary
  // -------------------------------------------------------------------------
  if (queueEnded) {
    return (
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
        {header}
        <main className="mx-auto max-w-5xl px-4 py-6">
          {errorBanner}
          <QueueSummaryView
            rankedGames={allShownRankedGames}
            onResumeQueue={handleResumeQueue}
            onNewRound={handleResetRound}
            onCloseLobby={handleCloseLobby}
          />
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Render: no matching item in active carousel
  // -------------------------------------------------------------------------
  if (!currentItem) {
    return (
      <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
        {header}
        <main className="mx-auto max-w-[1600px] px-3 sm:px-4 py-3">
          {errorBanner}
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
                onClick={handleStartCarousel}
                disabled={busy}
                className={PRIMARY_BTN}
              >
                Back to lobby
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const totalReviews = currentItem.reviews?.totalReviews ?? 0;
  const popularityStat =
    totalReviews > 0
      ? { icon: 'users' as const, label: `${formatCompactCount(totalReviews)} reviews` }
      : currentItem.popularityScore > 0
        ? { icon: 'star' as const, label: `Score ${formatCompactCount(currentItem.popularityScore)}` }
        : null;

  // -------------------------------------------------------------------------
  // Render: active 30s carousel
  // -------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
      {header}

      <FilterDrawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        availableTags={availableTags}
        matchingCount={filteredCatalog.length}
        totalCount={catalog.length}
        currentOwner={currentOwner}
        onChange={handleFilterChange}
      />

      <main className="mx-auto max-w-[1600px] px-3 sm:px-4 py-3">
        {errorBanner}
        <div className="grid grid-cols-1 lg:grid-cols-[164px_minmax(0,1fr)_316px] gap-3.5 items-start">
          {/* Col 1: vertical player rail */}
          <PlayerSidebar
            players={presence}
            currentPlayerId={playerId}
            currentItemId={currentItem.id}
            votes={votes}
          />

          {/* Col 2: center theater stage — zero clutter above it */}
          <div className="min-w-0 space-y-3">
            {isAfk ? (
              <div className="rounded-xl border border-[#2A2E37] bg-[#16181D] p-8 text-center space-y-4">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#F3F4F6]">
                  Still there?
                </h2>
                <p className="mx-auto max-w-[50ch] text-sm leading-relaxed text-[#9CA3AF]">
                  You haven&apos;t voted for 3 games in a row. Video loading is paused for
                  you to save bandwidth while the rest of the squad keeps rolling.
                </p>
                <button
                  type="button"
                  onClick={handleReturnFromAfk}
                  className={PRIMARY_BTN}
                >
                  I&apos;m back — resume loading
                </button>
              </div>
            ) : (
              <>
                <div key={currentItem.id} className="animate-stage-enter min-w-0">
                  <MediaViewer
                    title={currentItem.title}
                    headerImage={currentItem.headerImage}
                    trailers={currentItem.trailers}
                    screenshots={currentItem.screenshots}
                    reactions={reactions}
                    onSendReaction={handleSendReaction}
                  />
                </div>
                <ReviewsSection
                  rating={currentItem.rating}
                  reviews={currentItem.reviews}
                  storeUrl={currentItem.storeUrl}
                />
              </>
            )}
          </div>

          {/* Col 3: right decision rail */}
          <aside className="min-w-0 rounded-xl border border-[#2A2E37] bg-[#16181D] p-3.5 space-y-3.5">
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
                    {popularityStat && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1F2229] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#9CA3AF]">
                        {popularityStat.icon === 'users' ? (
                          <Users className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Star className="h-3 w-3" aria-hidden="true" />
                        )}
                        {popularityStat.label}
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

                <div className="border-t border-[#2A2E37] pt-3.5">
                  <VoteBar
                    itemId={currentItem.id}
                    votes={votes}
                    currentPlayerId={playerId}
                    onVote={(vote) => handleVoteForItem(currentItem.id, vote)}
                  />
                </div>

                <div className="grid grid-cols-[auto_1fr] gap-2">
                  <button
                    type="button"
                    onClick={handleGoBack}
                    disabled={busy || !canGoBack}
                    aria-label="Go back to previous game"
                    title="Go back"
                    className="btn-press inline-flex items-center justify-center gap-1 rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3 py-2.5 text-sm font-medium text-[#9CA3AF] hover:border-[#3A3F4B] hover:text-[#F3F4F6] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleVoteSkip}
                    disabled={busy}
                    aria-pressed={hasVotedSkip}
                    className={`btn-press inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold bg-[#F5A524] text-[#111215] disabled:opacity-50 disabled:cursor-not-allowed ${
                      hasVotedSkip ? 'ring-2 ring-[#F5A524]/40' : 'hover:bg-[#fbbf49]'
                    }`}
                  >
                    <SkipForward className="h-4 w-4" aria-hidden="true" />
                    {activePlayers.length > 1
                      ? `Skip (${effectiveSkipVoters.length}/${skipThreshold})`
                      : 'Skip'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 border-t border-[#2A2E37] pt-2.5">
                  <button
                    type="button"
                    onClick={handleVoteEndQueue}
                    disabled={busy}
                    aria-pressed={hasVotedEndQueue}
                    className={`${GHOST_BTN} px-2 py-1.5 text-xs whitespace-nowrap justify-center ${
                      hasVotedEndQueue
                        ? 'border-[#F5A524]/60 text-[#F5A524]'
                        : ''
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {activePlayers.length > 1
                      ? `End (${effectiveEndQueueVoters.length}/${endQueueThreshold})`
                      : 'End queue'}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetRound}
                    disabled={busy}
                    className={`${GHOST_BTN} px-2 py-1.5 text-xs whitespace-nowrap justify-center`}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    New round
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseLobby}
                    disabled={busy}
                    className={`${GHOST_BTN} px-2 py-1.5 text-xs whitespace-nowrap justify-center hover:border-[#F87171]/40 hover:text-[#F87171]`}
                  >
                    <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Close lobby
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}

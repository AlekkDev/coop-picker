import { supabase, isSupabaseConfigured, generateRoomCode } from './supabase';
import {
  DEFAULT_FILTERS,
  type Lobby,
  type LobbyFilters,
  type LobbyVote,
  type PickerMode,
  type PresencePlayer,
  type VoteOption,
} from './types';

const useSupabase = isSupabaseConfigured && supabase !== null;

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

export type LobbyReaction = {
  id: string;
  emoji: string;
  playerName: string;
  avatar?: string;
  createdAt: number;
};

type LobbyRow = {
  code: string;
  mode: PickerMode;
  status: Lobby['status'];
  current_item_id: string | null;
  vibe_check_item_ids: string[] | null;
  seen_item_ids: string[] | null;
  filters: LobbyFilters | null;
  round_number: number | null;
  created_at: string;
  updated_at: string;
};

type VoteRow = {
  lobby_code: string;
  item_id: string;
  player_id: string;
  player_name: string;
  vote: VoteOption;
};

function mapLobbyRow(row: LobbyRow): Lobby {
  return {
    code: row.code,
    mode: row.mode,
    status: row.status,
    currentItemId: row.current_item_id ?? null,
    vibeCheckItemIds: row.vibe_check_item_ids ?? [],
    seenItemIds: row.seen_item_ids ?? [],
    filters: row.filters ?? DEFAULT_FILTERS,
    roundNumber: row.round_number ?? 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapVoteRow(row: VoteRow): LobbyVote {
  return {
    lobbyCode: row.lobby_code,
    itemId: row.item_id,
    playerId: row.player_id,
    playerName: row.player_name,
    vote: row.vote,
  };
}

// ---------------------------------------------------------------------------
// Local fallback storage (used when Supabase env vars are not configured)
// ---------------------------------------------------------------------------

const LOCAL_LOBBIES_KEY = 'friendslop_local_lobbies';
const LOCAL_VOTES_KEY = 'friendslop_local_votes';

function readLocalLobbies(): Record<string, Lobby> {
  try {
    const raw = localStorage.getItem(LOCAL_LOBBIES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Lobby>) : {};
  } catch {
    return {};
  }
}

function writeLocalLobbies(lobbies: Record<string, Lobby>): void {
  try {
    localStorage.setItem(LOCAL_LOBBIES_KEY, JSON.stringify(lobbies));
  } catch {
    // ignore storage failures
  }
}

function readLocalVotes(): Record<string, LobbyVote[]> {
  try {
    const raw = localStorage.getItem(LOCAL_VOTES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LobbyVote[]>) : {};
  } catch {
    return {};
  }
}

function writeLocalVotes(votes: Record<string, LobbyVote[]>): void {
  try {
    localStorage.setItem(LOCAL_VOTES_KEY, JSON.stringify(votes));
  } catch {
    // ignore storage failures
  }
}

function broadcastLocal(
  code: string,
  payload: { type: 'lobby' | 'votes' | 'reaction'; data?: unknown; payload?: LobbyReaction },
): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(`friendslop_lobby_${code}`);
    channel.postMessage(payload);
    channel.close();
  } catch {
    // ignore broadcast failures
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function createLobby(mode: PickerMode = 'game'): Promise<Lobby> {
  if (!useSupabase || !supabase) {
    const lobbies = readLocalLobbies();
    let code = generateRoomCode();
    let attempts = 0;
    while (lobbies[code] && attempts < 5) {
      code = generateRoomCode();
      attempts++;
    }
    const now = new Date().toISOString();
    const lobby: Lobby = {
      code,
      mode,
      status: 'open',
      currentItemId: null,
      vibeCheckItemIds: [],
      seenItemIds: [],
      filters: DEFAULT_FILTERS,
      roundNumber: 1,
      createdAt: now,
      updatedAt: now,
    };
    lobbies[code] = lobby;
    writeLocalLobbies(lobbies);
    return lobby;
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode();
    const { data, error } = await supabase
      .from('lobbies')
      .insert({
        code,
        mode,
        status: 'open',
        current_item_id: null,
        vibe_check_item_ids: [],
        seen_item_ids: [],
        filters: DEFAULT_FILTERS,
        round_number: 1,
      })
      .select()
      .single();

    if (!error && data) {
      return mapLobbyRow(data as LobbyRow);
    }

    lastError = error;
    const errCode = (error as { code?: string } | null)?.code;
    if (errCode !== '23505') {
      break;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Failed to create lobby');
}

export async function getLobby(code: string): Promise<Lobby | null> {
  const normalized = normalizeCode(code);
  if (!normalized) return null;

  if (!useSupabase || !supabase) {
    const lobbies = readLocalLobbies();
    return lobbies[normalized] ?? null;
  }

  const { data, error } = await supabase
    .from('lobbies')
    .select('*')
    .eq('code', normalized)
    .maybeSingle();

  if (error || !data) return null;
  return mapLobbyRow(data as LobbyRow);
}

export async function getLobbyVotes(code: string): Promise<LobbyVote[]> {
  const normalized = normalizeCode(code);
  if (!normalized) return [];

  if (!useSupabase || !supabase) {
    const votes = readLocalVotes();
    return votes[normalized] ?? [];
  }

  const { data, error } = await supabase
    .from('lobby_votes')
    .select('*')
    .eq('lobby_code', normalized);

  if (error || !data) return [];
  return (data as VoteRow[]).map(mapVoteRow);
}

export async function updateLobby(
  code: string,
  patch: Partial<
    Pick<
      Lobby,
      'status' | 'currentItemId' | 'vibeCheckItemIds' | 'seenItemIds' | 'filters' | 'roundNumber'
    >
  >,
): Promise<Lobby> {
  const normalized = normalizeCode(code);

  if (!useSupabase || !supabase) {
    const lobbies = readLocalLobbies();
    const existing = lobbies[normalized];
    if (!existing) {
      throw new Error(`Lobby ${normalized} not found`);
    }
    const updated: Lobby = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    lobbies[normalized] = updated;
    writeLocalLobbies(lobbies);
    broadcastLocal(normalized, { type: 'lobby', data: updated });
    return updated;
  }

  const dbPatch: Record<string, unknown> = {};
  if (patch.status !== undefined) dbPatch.status = patch.status;
  if (patch.currentItemId !== undefined) dbPatch.current_item_id = patch.currentItemId;
  if (patch.vibeCheckItemIds !== undefined) dbPatch.vibe_check_item_ids = patch.vibeCheckItemIds;
  if (patch.seenItemIds !== undefined) dbPatch.seen_item_ids = patch.seenItemIds;
  if (patch.filters !== undefined) dbPatch.filters = patch.filters;
  if (patch.roundNumber !== undefined) dbPatch.round_number = patch.roundNumber;

  const { data, error } = await supabase
    .from('lobbies')
    .update(dbPatch)
    .eq('code', normalized)
    .select()
    .single();

  if (error || !data) {
    throw error instanceof Error ? error : new Error('Failed to update lobby');
  }
  return mapLobbyRow(data as LobbyRow);
}

export async function toggleVote(params: {
  lobbyCode: string;
  itemId: string;
  playerId: string;
  playerName: string;
  vote: VoteOption;
  currentVote?: VoteOption | null;
}): Promise<void> {
  const { lobbyCode, itemId, playerId, playerName, vote, currentVote } = params;
  const normalized = normalizeCode(lobbyCode);

  if (!useSupabase || !supabase) {
    const votes = readLocalVotes();
    const list = votes[normalized] ?? [];
    const idx = list.findIndex((v) => v.itemId === itemId && v.playerId === playerId);

    if (currentVote === vote) {
      if (idx >= 0) list.splice(idx, 1);
    } else {
      const next: LobbyVote = {
        lobbyCode: normalized,
        itemId,
        playerId,
        playerName,
        vote,
      };
      if (idx >= 0) list[idx] = next;
      else list.push(next);
    }

    votes[normalized] = list;
    writeLocalVotes(votes);
    broadcastLocal(normalized, { type: 'votes', data: list });
    return;
  }

  if (currentVote === vote) {
    const { error } = await supabase
      .from('lobby_votes')
      .delete()
      .eq('lobby_code', normalized)
      .eq('item_id', itemId)
      .eq('player_id', playerId);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('lobby_votes').upsert(
    {
      lobby_code: normalized,
      item_id: itemId,
      player_id: playerId,
      player_name: playerName,
      vote,
    },
    { onConflict: 'lobby_code,item_id,player_id' },
  );
  if (error) throw error;
}

export async function resetRound(
  code: string,
  nextRoundNumber: number,
  firstItemId?: string | null,
): Promise<Lobby> {
  const normalized = normalizeCode(code);

  if (!useSupabase || !supabase) {
    const votes = readLocalVotes();
    votes[normalized] = [];
    writeLocalVotes(votes);
    broadcastLocal(normalized, { type: 'votes', data: [] });

    return updateLobby(normalized, {
      status: 'open',
      currentItemId: firstItemId ?? null,
      vibeCheckItemIds: [],
      seenItemIds: firstItemId ? [firstItemId] : [],
      roundNumber: nextRoundNumber,
    });
  }

  const { error: deleteError } = await supabase
    .from('lobby_votes')
    .delete()
    .eq('lobby_code', normalized);
  if (deleteError) throw deleteError;

  return updateLobby(normalized, {
    status: 'open',
    currentItemId: firstItemId ?? null,
    vibeCheckItemIds: [],
    seenItemIds: firstItemId ? [firstItemId] : [],
    roundNumber: nextRoundNumber,
  });
}

export async function closeLobby(code: string): Promise<Lobby> {
  const normalized = normalizeCode(code);

  if (!useSupabase || !supabase) {
    const votes = readLocalVotes();
    votes[normalized] = [];
    writeLocalVotes(votes);
    broadcastLocal(normalized, { type: 'votes', data: [] });

    return updateLobby(normalized, {
      status: 'closed',
      currentItemId: null,
      vibeCheckItemIds: [],
      seenItemIds: [],
    });
  }

  const { error: deleteError } = await supabase
    .from('lobby_votes')
    .delete()
    .eq('lobby_code', normalized);
  if (deleteError) throw deleteError;

  return updateLobby(normalized, {
    status: 'closed',
    currentItemId: null,
    vibeCheckItemIds: [],
    seenItemIds: [],
  });
}

export function subscribeToLobby(params: {
  code: string;
  playerId: string;
  playerName: string;
  avatar?: string;
  ready?: boolean;
  afk?: boolean;
  onLobbyChange: (lobby: Lobby) => void;
  onVotesChange: (votes: LobbyVote[]) => void;
  onPresenceChange: (players: PresencePlayer[]) => void;
  onReaction?: (reaction: LobbyReaction) => void;
}): {
  unsubscribe: () => void;
  updatePresence: (next: { playerName?: string; avatar?: string; ready?: boolean; afk?: boolean }) => void;
  sendReaction: (reaction: LobbyReaction) => void;
} {
  const { code, playerId, playerName, onLobbyChange, onVotesChange, onPresenceChange } = params;
  const normalized = normalizeCode(code);

  const currentPresence: PresencePlayer = {
    playerId,
    playerName,
    avatar: params.avatar ?? '',
    ready: Boolean(params.ready),
    afk: Boolean(params.afk),
    onlineAt: new Date().toISOString(),
  };

  if (!useSupabase || !supabase) {
    onPresenceChange([{ ...currentPresence }]);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(`friendslop_lobby_${normalized}`);
      channel.onmessage = (event: MessageEvent) => {
        const payload = event.data as
          | { type?: string; data?: unknown; payload?: LobbyReaction }
          | null;
        if (!payload) return;
        if (payload.type === 'lobby' && payload.data) {
          onLobbyChange(payload.data as Lobby);
        } else if (payload.type === 'votes' && Array.isArray(payload.data)) {
          onVotesChange(payload.data as LobbyVote[]);
        } else if (payload.type === 'reaction' && payload.payload) {
          params.onReaction?.(payload.payload);
        }
      };
    }

    return {
      unsubscribe: () => {
        if (channel) {
          channel.close();
          channel = null;
        }
      },
      updatePresence: (next) => {
        if (next.playerName !== undefined) currentPresence.playerName = next.playerName;
        if (next.avatar !== undefined) currentPresence.avatar = next.avatar;
        if (next.ready !== undefined) currentPresence.ready = Boolean(next.ready);
        if (next.afk !== undefined) currentPresence.afk = Boolean(next.afk);
        onPresenceChange([{ ...currentPresence }]);
      },
      sendReaction: (reaction) => {
        if (channel) {
          try {
            channel.postMessage({ type: 'reaction', payload: reaction });
          } catch {
            // ignore broadcast failures
          }
        } else {
          broadcastLocal(normalized, { type: 'reaction', payload: reaction });
        }
      },
    };
  }

  const channel = supabase.channel(`lobby:${normalized}`, {
    config: { presence: { key: playerId } },
  });

  let isSubscribed = false;

  const handlePresence = () => {
    const state = channel.presenceState() as Record<string, Array<Record<string, unknown>>>;
    const seen = new Map<string, PresencePlayer>();
    for (const entries of Object.values(state)) {
      for (const entry of entries) {
        const id = typeof entry.playerId === 'string' ? entry.playerId : null;
        if (!id || seen.has(id)) continue;
        seen.set(id, {
          playerId: id,
          playerName: typeof entry.playerName === 'string' ? entry.playerName : '',
          avatar: typeof entry.avatar === 'string' ? entry.avatar : '',
          ready: Boolean(entry.ready),
          afk: Boolean(entry.afk),
          onlineAt: typeof entry.onlineAt === 'string' ? entry.onlineAt : new Date().toISOString(),
        });
      }
    }
    onPresenceChange(Array.from(seen.values()));
  };

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'lobbies',
        filter: `code=eq.${normalized}`,
      },
      (payload) => {
        const row = payload.new as LobbyRow | undefined;
        if (row && row.code) {
          onLobbyChange(mapLobbyRow(row));
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'lobby_votes',
        filter: `lobby_code=eq.${normalized}`,
      },
      () => {
        void getLobbyVotes(normalized).then(onVotesChange);
      },
    )
    .on('broadcast', { event: 'reaction' }, ({ payload }) => {
      if (payload && params.onReaction) params.onReaction(payload as LobbyReaction);
    })
    .on('presence', { event: 'sync' }, handlePresence)
    .on('presence', { event: 'join' }, handlePresence)
    .on('presence', { event: 'leave' }, handlePresence)
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        isSubscribed = true;
        void channel.track(currentPresence);
      }
    });

  return {
    unsubscribe: () => {
      isSubscribed = false;
      void supabase?.removeChannel(channel);
    },
    updatePresence: (next) => {
      if (next.playerName !== undefined) currentPresence.playerName = next.playerName;
      if (next.avatar !== undefined) currentPresence.avatar = next.avatar;
      if (next.ready !== undefined) currentPresence.ready = Boolean(next.ready);
      if (next.afk !== undefined) currentPresence.afk = Boolean(next.afk);
      if (isSubscribed) {
        void channel.track(currentPresence);
      }
    },
    sendReaction: (reaction) => {
      void channel.send({ type: 'broadcast', event: 'reaction', payload: reaction });
    },
  };
}

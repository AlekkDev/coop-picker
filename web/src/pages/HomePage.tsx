import { useMemo, useState, type FormEvent } from 'react';
import { getSavedPlayerName, savePlayerName, isSupabaseConfigured } from '../lib/supabase';
import { createLobby, getLobby } from '../lib/lobbyStore';
import { GOOFY_QUIPS, SlopMascot, getPlayerBadge } from '../components/SlopBrand';

interface HomePageProps {
  onNavigateLobby: (code: string) => void;
}

const FEATURE_PILLS = ['6-Card Vibe Check', 'Live Squad Votes', 'Zero Accounts'] as const;

export default function HomePage({ onNavigateLobby }: HomePageProps) {
  const [playerName, setPlayerName] = useState<string>(() => getSavedPlayerName());
  const [joinCode, setJoinCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quip = useMemo(() => {
    const index = Math.floor(Math.random() * GOOFY_QUIPS.length);
    return GOOFY_QUIPS[index];
  }, []);

  const badge = useMemo(() => getPlayerBadge(playerName), [playerName]);

  const persistName = (value: string) => {
    const trimmed = value.trim();
    if (trimmed) savePlayerName(trimmed);
  };

  const requireName = (): boolean => {
    if (!playerName.trim()) {
      setError('Please enter a display name before creating or joining a lobby.');
      return false;
    }
    persistName(playerName);
    return true;
  };

  const handleCreate = async () => {
    setError(null);
    if (!requireName()) return;
    setCreating(true);
    try {
      const lobby = await createLobby('game');
      onNavigateLobby(lobby.code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create a lobby. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!requireName()) return;
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 4) {
      setError('Enter a 4-letter room code.');
      return;
    }
    setJoining(true);
    try {
      const lobby = await getLobby(code);
      if (!lobby) {
        setError(`No lobby found with code ${code}.`);
        return;
      }
      if (lobby.status === 'closed') {
        setError(`Lobby ${code} is closed.`);
        return;
      }
      onNavigateLobby(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join that lobby. Please try again.');
    } finally {
      setJoining(false);
    }
  };

  const handleCodeChange = (value: string) => {
    setJoinCode(value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0b0d14] text-slate-100">
      {/* Ambient neon glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-[#5865f2]/25 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -left-24 h-80 w-80 rounded-full bg-[#a3e635]/15 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-1/3 h-72 w-72 rounded-full bg-[#fb7185]/10 blur-[110px]"
      />

      <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-14">
        <div className="w-full max-w-xl">
          {/* Hero */}
          <header className="mb-9 text-center">
            <div className="mb-4 flex items-center justify-center gap-3">
              <SlopMascot className="h-14 w-14 animate-slop-wobble drop-shadow-[0_0_18px_rgba(163,230,53,0.35)]" />
              <span className="-rotate-2 rounded-full border border-[#a3e635]/40 bg-[#a3e635]/15 px-3 py-1 font-mono-code text-[10px] font-bold uppercase tracking-[0.18em] text-[#a3e635]">
                Co-op Night Decider
              </span>
            </div>
            <h1 className="font-display text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
              Friendslop Time!
            </h1>
            <p className="mx-auto mt-3 max-w-md font-mono-code text-sm text-slate-400">
              {quip}
            </p>
          </header>

          {/* Main glass card */}
          <div className="rounded-3xl border border-white/10 bg-[#131622]/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
            {/* Step 1 */}
            <section>
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#5865f2]/20 font-mono-code text-xs font-bold text-[#8b95ff]">
                  1
                </span>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
                  Your Squad Alias
                </h2>
              </div>

              <div className="flex items-center gap-3">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl ring-1 transition-colors ${badge.bgClass}`}
                  aria-hidden="true"
                >
                  {badge.emoji}
                </div>
                <input
                  id="display-name"
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  onBlur={(e) => persistName(e.target.value)}
                  placeholder="e.g. SlopMaster"
                  maxLength={24}
                  className="w-full rounded-xl border border-white/10 bg-[#0b0d14]/80 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-[#5865f2] focus:ring-2 focus:ring-[#5865f2]/40"
                />
              </div>
              <p className="mt-2 pl-15 text-xs text-slate-500">
                Your goofy avatar updates live as you type.
              </p>
            </section>

            {error && (
              <p
                className="mt-4 rounded-xl border border-[#fb7185]/30 bg-[#fb7185]/10 px-4 py-2.5 text-sm text-[#fb7185]"
                role="alert"
              >
                {error}
              </p>
            )}

            {/* Step 2 */}
            <section className="mt-7">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#a3e635]/20 font-mono-code text-xs font-bold text-[#a3e635]">
                  2
                </span>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
                  Jump In
                </h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {/* Create */}
                <div className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="mb-3 text-xs text-slate-400">
                    Start a fresh room and share the code.
                  </p>
                  <button
                    type="button"
                    onClick={handleCreate}
                    disabled={creating || joining}
                    className="mt-auto flex w-full items-center justify-center gap-2 rounded-xl bg-[#5865f2] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#5865f2]/25 transition hover:-translate-y-0.5 hover:bg-[#6b76ff] hover:shadow-[#a3e635]/20 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
                  >
                    {creating && (
                      <span
                        className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                        aria-hidden="true"
                      />
                    )}
                    {creating ? 'Creating…' : 'Create New Lobby'}
                  </button>
                </div>

                {/* Join */}
                <form
                  onSubmit={handleJoin}
                  className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <p className="mb-3 text-xs text-slate-400">Got a code? Slide right in.</p>
                  <div className="mt-auto flex gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => handleCodeChange(e.target.value)}
                      placeholder="CODE"
                      maxLength={4}
                      aria-label="Room code"
                      className="w-full rounded-xl border border-white/10 bg-[#0b0d14]/80 px-3 py-3 text-center font-mono-code text-lg font-bold uppercase tracking-[0.35em] text-white placeholder-slate-600 outline-none transition focus:border-[#a3e635] focus:ring-2 focus:ring-[#a3e635]/30"
                    />
                    <button
                      type="submit"
                      disabled={joining || creating}
                      className="flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#a3e635]/40 bg-[#a3e635]/10 px-4 py-3 text-sm font-bold text-[#a3e635] transition hover:-translate-y-0.5 hover:bg-[#a3e635]/20 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
                    >
                      {joining && (
                        <span
                          className="h-4 w-4 animate-spin rounded-full border-2 border-[#a3e635]/40 border-t-[#a3e635]"
                          aria-hidden="true"
                        />
                      )}
                      {joining ? 'Joining…' : 'Join'}
                    </button>
                  </div>
                </form>
              </div>
            </section>
          </div>

          {/* Feature strip */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {FEATURE_PILLS.map((pill) => (
              <span
                key={pill}
                className="rounded-full border border-white/10 bg-[#131622]/80 px-3.5 py-1.5 font-mono-code text-[11px] font-semibold uppercase tracking-wider text-slate-300"
              >
                {pill}
              </span>
            ))}
          </div>

          {!isSupabaseConfigured && (
            <p className="mt-6 text-center font-mono-code text-[11px] text-amber-300/70">
              Local Preview Mode — add Supabase keys for cross-device realtime
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

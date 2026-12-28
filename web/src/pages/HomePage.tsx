import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen } from 'lucide-react';
import {
  getSavedPlayerName,
  savePlayerName,
  getSavedPlayerAvatar,
  savePlayerAvatar,
  isSupabaseConfigured,
} from '../lib/supabase';
import { createLobby, getLobby } from '../lib/lobbyStore';
import { SlopMascot, getPlayerBadge, AvatarPicker, AVATAR_OPTIONS } from '../components/SlopBrand';

interface HomePageProps {
  onNavigateLobby: (code: string) => void;
}

export default function HomePage({ onNavigateLobby }: HomePageProps) {
  const [playerName, setPlayerName] = useState<string>(() => getSavedPlayerName());
  const [avatar, setAvatar] = useState<string>(
    () => getSavedPlayerAvatar() || AVATAR_OPTIONS[0].emoji,
  );
  const [joinCode, setJoinCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const badge = useMemo(() => getPlayerBadge(playerName, avatar), [playerName, avatar]);

  const persistName = (value: string) => {
    const trimmed = value.trim();
    if (trimmed) savePlayerName(trimmed);
  };

  const handleSelectAvatar = (emoji: string) => {
    setAvatar(emoji);
    savePlayerAvatar(emoji);
  };

  const requireName = (): boolean => {
    if (!playerName.trim()) {
      setError('Please enter a display name before creating or joining a lobby.');
      return false;
    }
    persistName(playerName);
    savePlayerAvatar(avatar);
    return true;
  };

  const handleCreate = async () => {
    setError(null);
    if (!requireName()) return;
    setCreating(true);
    try {
      const lobby = await createLobby('game');
      sessionStorage.setItem('friendslop_entered_' + lobby.code.toUpperCase(), '1');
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
      sessionStorage.setItem('friendslop_entered_' + code.toUpperCase(), '1');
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
    <div className="min-h-screen bg-[#0E0F12] text-[#F3F4F6]">
      <div className="flex min-h-screen flex-col items-center justify-center px-5 py-16">
        <div className="w-full max-w-md">
          {/* Header */}
          <header className="mb-8">
            <div className="flex items-center gap-3">
              <SlopMascot className="h-9 w-9 shrink-0" />
              <h1 className="font-display text-3xl font-bold tracking-tight text-[#F3F4F6]">
                Friendslop Time!
              </h1>
            </div>
            <p className="mt-3 text-sm text-[#9CA3AF]">
              Pick tonight&apos;s co-op game without scrolling Steam for an hour.
            </p>
          </header>

          {/* Surface panel */}
          <div className="rounded-2xl border border-[#2A2E37] bg-[#16181D] p-6">
            {/* Display name */}
            <div>
              <label
                htmlFor="display-name"
                className="mb-2 block text-sm font-medium text-[#D1D5DB]"
              >
                Display name
              </label>
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl ${badge.bgClass}`}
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
                  className="w-full rounded-xl border border-[#2A2E37] bg-[#0E0F12] px-4 py-3 text-sm text-[#F3F4F6] placeholder-[#6B7280] outline-none transition-colors duration-150 focus:border-[#F5A524]"
                />
              </div>
            </div>

            {/* Avatar picker */}
            <div className="mt-4">
              <p className="mb-2 text-sm font-medium text-[#D1D5DB]">Pick a profile picture</p>
              <AvatarPicker selected={avatar} onSelect={handleSelectAvatar} />
            </div>

            {error && (
              <p
                className="mt-4 rounded-xl border border-[#F87171]/40 bg-[#F87171]/10 px-4 py-2.5 text-sm text-[#F87171]"
                role="alert"
              >
                {error}
              </p>
            )}

            {/* Create */}
            <button
              type="button"
              onClick={handleCreate}
              disabled={creating || joining}
              className="btn-press mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#F5A524] px-4 py-3 text-sm font-semibold text-[#111215] hover:bg-[#fbbf49] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating && (
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-[#111215]/30 border-t-[#111215]"
                  aria-hidden="true"
                />
              )}
              {creating ? 'Creating…' : 'Create lobby'}
            </button>

            {/* Divider */}
            <div className="mt-6 border-t border-[#2A2E37] pt-5">
              <p className="mb-3 text-xs text-[#9CA3AF]">Or join an existing lobby</p>

              <form onSubmit={handleJoin} className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  placeholder="CODE"
                  maxLength={4}
                  aria-label="Room code"
                  className="w-full rounded-xl border border-[#2A2E37] bg-[#0E0F12] px-3 py-3 text-center font-mono-code text-lg font-bold uppercase tracking-[0.3em] text-[#F3F4F6] placeholder-[#4B5563] outline-none transition-colors duration-150 focus:border-[#F5A524]"
                />
                <button
                  type="submit"
                  disabled={joining || creating}
                  className="btn-press flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#2A2E37] bg-[#1F2229] px-5 py-3 text-sm font-semibold text-[#F3F4F6] hover:bg-[#2A2E37] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {joining && (
                    <span
                      className="h-4 w-4 animate-spin rounded-full border-2 border-[#F3F4F6]/30 border-t-[#F3F4F6]"
                      aria-hidden="true"
                    />
                  )}
                  {joining ? 'Joining…' : 'Join'}
                </button>
              </form>
            </div>
          </div>

          {!isSupabaseConfigured && (
            <p className="mt-5 text-center text-xs text-[#6B7280]">
              Local preview mode — configure Supabase keys for cross-device lobbies
            </p>
          )}

          <div className="mt-5 flex items-center justify-center">
            <a
              href="./how-it-works.html"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2E37] bg-[#16181D] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] hover:border-[#3F4554] hover:text-[#F3F4F6] btn-press"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              How it works
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

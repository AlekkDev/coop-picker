import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bell, BellOff, Check, Copy, Link2, LogOut, SlidersHorizontal } from 'lucide-react';
import { SlopMascot } from './SlopBrand';

interface LobbyHeaderProps {
  code: string;
  roundNumber: number;
  isWaiting: boolean;
  isLocalDemo: boolean;
  activeFilterCount: number;
  showFiltersButton: boolean;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  centerSlot?: ReactNode;
  onOpenFilters: () => void;
  onLeave: () => void;
}

export default function LobbyHeader({
  code,
  roundNumber,
  isWaiting,
  isLocalDemo,
  activeFilterCount,
  showFiltersButton,
  sfxMuted,
  onToggleSfx,
  centerSlot,
  onOpenFilters,
  onLeave,
}: LobbyHeaderProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!confirmLeaveOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmLeaveOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmLeaveOpen]);

  const flashCopied = (kind: 'code' | 'link') => {
    setCopied(kind);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(null), 1600);
  };

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      flashCopied(kind);
    } catch {
      // Clipboard unavailable (e.g. insecure context) — fail silently.
    }
  };

  const inviteLink = `${window.location.origin}${window.location.pathname}#/lobby/${code}`;
  const phaseLabel = isWaiting ? 'Lobby' : `Round ${roundNumber}`;

  return (
    <header className="sticky top-0 z-30 border-b border-[#2A2E37] bg-[#16181D]">
      <div className="flex h-14 w-full items-center justify-between gap-3 px-3 sm:px-4">
        <div className="flex min-w-0 shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setConfirmLeaveOpen(true)}
            title="Leave lobby and return home"
            className="btn-press inline-flex items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-[#1F2229]"
          >
            <SlopMascot className="h-7 w-7 shrink-0" />
            <h1 className="whitespace-nowrap font-display text-base font-bold leading-none text-[#F3F4F6]">
              Friendslop Time!
            </h1>
          </button>
          <span
            className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${
              isWaiting
                ? 'border-[#2A2E37] bg-[#1F2229] text-[#9CA3AF]'
                : 'border-[#F5A524]/40 bg-[#F5A524]/15 text-[#F5A524]'
            }`}
          >
            {phaseLabel}
          </span>
          {isLocalDemo && (
            <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#2A2E37] bg-[#1F2229] px-2 py-0.5 text-xs font-medium text-[#9CA3AF]">
              Local demo
            </span>
          )}
        </div>

        {centerSlot && (
          <div className="hidden flex-1 justify-center px-3 md:flex">{centerSlot}</div>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => copyText(code, 'code')}
            aria-label={`Copy room code ${code}`}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A2E37] bg-[#0E0F12] px-2.5 py-1.5 hover:border-[#3F4554]"
          >
            <span className="font-mono-code text-sm font-bold tracking-[0.2em] text-[#F5A524]">
              {code}
            </span>
            {copied === 'code' ? (
              <Check className="h-3.5 w-3.5 text-[#34D399]" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#9CA3AF]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => copyText(inviteLink, 'link')}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A2E37] bg-[#1F2229] px-2.5 py-1.5 text-xs font-medium text-[#F3F4F6] hover:bg-[#2A2E37]"
          >
            {copied === 'link' ? (
              <Check className="h-3.5 w-3.5 text-[#34D399]" />
            ) : (
              <Link2 className="h-3.5 w-3.5 text-[#9CA3AF]" />
            )}
            {copied === 'link' ? 'Copied' : 'Copy invite'}
          </button>

          {showFiltersButton && (
            <button
              type="button"
              onClick={onOpenFilters}
              className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#2A2E37] bg-[#1F2229] px-2.5 py-1.5 text-xs font-medium text-[#F3F4F6] hover:bg-[#2A2E37]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#9CA3AF]" />
              Filters
              {activeFilterCount > 0 && (
                <span className="inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-[#F5A524] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#0E0F12] tabular-nums">
                  {activeFilterCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSfx}
            aria-pressed={sfxMuted}
            aria-label={sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'}
            className={`btn-press inline-flex items-center justify-center rounded-lg border px-2.5 py-1.5 ${
              sfxMuted
                ? 'border-[#2A2E37] bg-[#0E0F12] text-[#9CA3AF] hover:border-[#3F4554] hover:text-[#F3F4F6]'
                : 'border-[#2A2E37] bg-[#1F2229] text-[#F3F4F6] hover:bg-[#2A2E37]'
            }`}
          >
            {sfxMuted ? (
              <BellOff className="h-3.5 w-3.5" />
            ) : (
              <Bell className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setConfirmLeaveOpen(true)}
            className="btn-press inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#9CA3AF] hover:border-[#2A2E37] hover:bg-[#1F2229] hover:text-[#F87171]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave
          </button>
        </div>
      </div>

      {centerSlot && (
        <div className="border-t border-[#2A2E37] px-3 py-1.5 md:hidden">{centerSlot}</div>
      )}

      {confirmLeaveOpen &&
        createPortal(
          <div
            className="animate-lightbox-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#0E0F12]/75 p-4"
            role="presentation"
            onClick={() => setConfirmLeaveOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="leave-lobby-title"
              className="animate-lightbox-content w-full max-w-sm rounded-2xl border border-[#2A2E37] bg-[#16181D] p-6"
              onClick={(event) => event.stopPropagation()}
            >
              <h2
                id="leave-lobby-title"
                className="font-display text-lg font-bold text-[#F3F4F6]"
              >
                Leave this lobby?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                You&apos;ll disconnect from room {code}. You can rejoin anytime using the same code.
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLeaveOpen(false)}
                  className="btn-press inline-flex items-center justify-center rounded-lg border border-[#2A2E37] bg-[#1F2229] px-3.5 py-2 text-sm font-medium text-[#F3F4F6] hover:bg-[#2A2E37]"
                >
                  Stay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmLeaveOpen(false);
                    onLeave();
                  }}
                  className="btn-press inline-flex items-center justify-center rounded-lg bg-[#F87171] px-3.5 py-2 text-sm font-semibold text-[#0E0F12] hover:bg-[#fca5a5]"
                >
                  Leave lobby
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </header>
  );
}

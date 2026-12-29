import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Hls from 'hls.js';
import { Volume2, VolumeX, X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ScreenshotItem, TrailerItem } from '../lib/types';

const QUICK_REACTIONS = ['💀', '🔥', '🐐', '🍆'] as const;
const VOLUME_STORAGE_KEY = 'friendslop_video_volume';

interface MediaViewerProps {
  title: string;
  headerImage: string;
  trailers: TrailerItem[];
  screenshots: ScreenshotItem[];
  reactions?: { id: string; emoji: string; playerName: string }[];
  onSendReaction?: (emoji: string) => void;
}

type Tab = 'trailers' | 'screenshots';

function getInitialVolume(): number {
  if (typeof window === 'undefined') return 0.5;
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return 0.5;
    const n = parseFloat(raw);
    if (Number.isFinite(n)) return Math.min(1, Math.max(0, n));
  } catch {
    // ignore
  }
  return 0.5;
}

function getYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com') && u.searchParams.get('v')) {
      return u.searchParams.get('v');
    }
    if (u.hostname === 'youtu.be') {
      return u.pathname.replace(/^\//, '') || null;
    }
    if (u.pathname.startsWith('/embed/')) {
      return u.pathname.split('/embed/')[1]?.split('/')[0] || null;
    }
  } catch {
    return null;
  }
  return null;
}

export default function MediaViewer({
  title,
  headerImage,
  trailers,
  screenshots,
  reactions,
  onSendReaction,
}: MediaViewerProps) {
  const [tab, setTab] = useState<Tab>(trailers.length > 0 ? 'trailers' : 'screenshots');
  const [trailerIndex, setTrailerIndex] = useState(0);
  const [shotIndex, setShotIndex] = useState(0);
  const [volume, setVolume] = useState<number>(() => getInitialVolume());
  const [muted, setMuted] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  // Persist volume
  useEffect(() => {
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
    } catch {
      // ignore
    }
  }, [volume]);

  // Clamp indices when data changes
  useEffect(() => {
    if (trailerIndex >= trailers.length) setTrailerIndex(0);
  }, [trailers.length, trailerIndex]);
  useEffect(() => {
    if (shotIndex >= screenshots.length) setShotIndex(0);
  }, [screenshots.length, shotIndex]);
  useEffect(() => {
    if (trailers.length === 0 && tab === 'trailers') setTab('screenshots');
    if (screenshots.length === 0 && tab === 'screenshots') setTab('trailers');
  }, [trailers.length, screenshots.length, tab]);

  const activeTrailer = trailers[trailerIndex] ?? null;
  const activeScreenshot = screenshots[shotIndex] ?? null;

  // Setup video element for HLS / native / direct sources
  useEffect(() => {
    const video = videoRef.current;
    if (!video || tab !== 'trailers' || !activeTrailer) return;

    // Cleanup previous hls
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls = activeTrailer.type === 'steam' || activeTrailer.url.includes('.m3u8');

    if (activeTrailer.type === 'youtube') {
      // YouTube handled via iframe; nothing to do
      return;
    }

    if (isHls) {
      const canNative = video.canPlayType('application/vnd.apple.mpegurl');
      if (canNative) {
        video.src = activeTrailer.url;
      } else if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true });
        hlsRef.current = hls;
        hls.loadSource(activeTrailer.url);
        hls.attachMedia(video);
      } else {
        video.src = activeTrailer.url;
      }
    } else {
      video.src = activeTrailer.url;
    }

    // Autoplay: unmuted at saved volume, fallback to muted
    const attemptPlay = async () => {
      try {
        video.muted = false;
        video.volume = volume;
        await video.play();
        setMuted(false);
      } catch {
        try {
          video.muted = true;
          video.volume = volume;
          await video.play();
          setMuted(true);
        } catch {
          // autoplay blocked entirely
        }
      }
    };

    // Wait for metadata / canplay
    const onReady = () => {
      void attemptPlay();
    };
    video.addEventListener('loadedmetadata', onReady, { once: true });

    return () => {
      video.removeEventListener('loadedmetadata', onReady);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrailer?.url, activeTrailer?.type, tab]);

  // Keep volume synced with element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (Math.abs(video.volume - volume) > 0.001) {
      video.volume = volume;
    }
    video.muted = muted;
  }, [volume, muted]);

  const handleVolumeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    setMuted(val === 0);
    const video = videoRef.current;
    if (video) {
      video.volume = val;
      video.muted = val === 0;
    }
  }, []);

  const handleVideoVolumeChange = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    // Sync UI if the element's volume changed independently
    if (Math.abs(video.volume - volume) > 0.001) {
      setVolume(video.volume);
    }
    if (video.muted !== muted) {
      setMuted(video.muted);
    }
  }, [volume, muted]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      const video = videoRef.current;
      if (video) video.muted = next;
      return next;
    });
  }, []);

  const openLightbox = useCallback(() => {
    if (screenshots.length > 0) setLightboxOpen(true);
  }, [screenshots.length]);

  const closeLightbox = useCallback(() => setLightboxOpen(false), []);

  const stepLightbox = useCallback(
    (dir: 1 | -1) => {
      setShotIndex((i) => {
        if (screenshots.length === 0) return 0;
        return (i + dir + screenshots.length) % screenshots.length;
      });
    },
    [screenshots.length],
  );

  // Lightbox keyboard nav
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, closeLightbox, stepLightbox]);

  const handleThumbnailClick = useCallback(
    (idx: number) => {
      if (tab === 'screenshots' && shotIndex === idx) {
        setLightboxOpen(true);
      } else {
        setTab('screenshots');
        setShotIndex(idx);
      }
    },
    [tab, shotIndex],
  );

  const hasScreenshots = screenshots.length > 0;

  const youtubeId = activeTrailer?.type === 'youtube' ? getYouTubeId(activeTrailer.url) : null;

  const volumePct = Math.round(volume * 100);

  const stage = (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#2A2E37] bg-black">
      {tab === 'trailers' ? (
        activeTrailer ? (
          youtubeId ? (
            <iframe
              key={activeTrailer.url}
              src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0&modestbranding=1`}
              title={activeTrailer.name || title}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <video
              key={activeTrailer.url}
              ref={videoRef}
              className="h-full w-full object-contain bg-black"
              controls
              playsInline
              poster={activeTrailer.poster || headerImage}
              onVolumeChange={handleVideoVolumeChange}
            />
          )
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-[#9CA3AF]">
            No trailer available
          </div>
        )
      ) : activeScreenshot ? (
        <button
          type="button"
          onClick={openLightbox}
          className="group h-full w-full cursor-zoom-in"
          aria-label="Open fullscreen screenshot"
        >
          <img
            src={activeScreenshot.full}
            alt={title}
            className="h-full w-full object-contain bg-black"
          />
        </button>
      ) : (
        <div className="flex h-full w-full items-center justify-center text-sm text-[#9CA3AF]">
          No screenshots available
        </div>
      )}

      {/* Floating reaction bubbles */}
      {reactions && reactions.length > 0 && (
        <div className="pointer-events-none absolute bottom-12 right-3 z-20 flex flex-col items-end gap-1.5">
          {reactions.map((r) => (
            <div
              key={r.id}
              className="animate-reaction-float inline-flex items-center gap-1.5 rounded-full border border-[#2A2E37] bg-[#0E0F12]/90 px-2.5 py-1 text-xs font-medium text-[#F3F4F6]"
            >
              <span>{r.emoji}</span>
              <span>{r.playerName}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full">
      {/* Top compact control bar */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        {/* Segmented toggle */}
        <div className="inline-flex items-center rounded-lg border border-[#2A2E37] bg-[#0E0F12] p-0.5">
          <button
            type="button"
            onClick={() => setTab('trailers')}
            disabled={trailers.length === 0}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              tab === 'trailers'
                ? 'bg-[#F5A524] text-black'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            } disabled:cursor-not-allowed disabled:opacity-40`}
          >
            Trailer{trailers.length > 0 ? ` ${trailers.length}` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('screenshots')}
            disabled={screenshots.length === 0}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              tab === 'screenshots'
                ? 'bg-[#F5A524] text-black'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            } disabled:cursor-not-allowed disabled:opacity-40`}
          >
            Screenshots{screenshots.length > 0 ? ` ${screenshots.length}` : ''}
          </button>
        </div>

        {/* Quick reactions + volume */}
        <div className="flex flex-wrap items-center gap-2">
          {onSendReaction && (
            <div className="flex items-center gap-1">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendReaction(emoji)}
                  className="btn-press rounded-full border border-[#2A2E37] bg-[#16181D] px-2 py-1 text-sm transition-colors hover:border-[#3F4554]"
                  aria-label={`Send ${emoji} reaction`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 rounded-lg border border-[#2A2E37] bg-[#16181D] px-2 py-1">
            <button
              type="button"
              onClick={toggleMute}
              className="text-[#9CA3AF] transition-colors hover:text-[#F3F4F6]"
              aria-label={muted ? 'Unmute' : 'Mute'}
            >
              {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={handleVolumeChange}
              className="h-1 w-20 cursor-pointer accent-[#F5A524]"
              aria-label="Volume"
            />
            <span className="w-9 text-right text-xs tabular-nums text-[#9CA3AF]">
              {volumePct}%
            </span>
          </div>
        </div>
      </div>

      {/* Main media area */}
      {hasScreenshots ? (
        <div className="grid grid-cols-1 items-stretch gap-2.5 md:grid-cols-[96px_minmax(0,1fr)]">
          {/* Left: vertical screenshot strip */}
          <div className="flex gap-1.5 overflow-x-auto pr-0.5 md:max-h-[460px] md:flex-col md:overflow-x-hidden md:overflow-y-auto">
            {screenshots.map((shot, idx) => {
              const active = tab === 'screenshots' && shotIndex === idx;
              return (
                <button
                  key={`${shot.thumb}-${idx}`}
                  type="button"
                  onClick={() => handleThumbnailClick(idx)}
                  className={`h-14 w-24 shrink-0 overflow-hidden rounded-lg border bg-black transition-all md:h-[54px] md:w-full ${
                    active
                      ? 'border-transparent ring-2 ring-[#F5A524]'
                      : 'border-[#2A2E37] hover:border-[#3F4554]'
                  }`}
                  aria-label={`View screenshot ${idx + 1}`}
                >
                  <img
                    src={shot.thumb}
                    alt={`${title} screenshot ${idx + 1}`}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                </button>
              );
            })}
          </div>

          {/* Right: stage */}
          <div className="min-w-0">
            {stage}

            {/* Trailer selector pills */}
            {tab === 'trailers' && trailers.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {trailers.map((tr, idx) => (
                  <button
                    key={`${tr.url}-${idx}`}
                    type="button"
                    onClick={() => setTrailerIndex(idx)}
                    className={`btn-press rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      idx === trailerIndex
                        ? 'border-[#F5A524] bg-[#F5A524] text-black'
                        : 'border-[#2A2E37] bg-[#16181D] text-[#9CA3AF] hover:border-[#3F4554] hover:text-[#F3F4F6]'
                    }`}
                  >
                    {tr.name || `Trailer ${idx + 1}`}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div>
          {stage}
          {tab === 'trailers' && trailers.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {trailers.map((tr, idx) => (
                <button
                  key={`${tr.url}-${idx}`}
                  type="button"
                  onClick={() => setTrailerIndex(idx)}
                  className={`btn-press rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    idx === trailerIndex
                      ? 'border-[#F5A524] bg-[#F5A524] text-black'
                      : 'border-[#2A2E37] bg-[#16181D] text-[#9CA3AF] hover:border-[#3F4554] hover:text-[#F3F4F6]'
                  }`}
                >
                  {tr.name || `Trailer ${idx + 1}`}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Fullscreen lightbox (portaled) */}
      {lightboxOpen &&
        activeScreenshot &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/95 p-4"
            role="dialog"
            aria-modal="true"
            onClick={closeLightbox}
          >
            <button
              type="button"
              onClick={closeLightbox}
              className="absolute right-4 top-4 rounded-full border border-[#2A2E37] bg-[#16181D]/90 p-2 text-[#F3F4F6] transition-colors hover:border-[#3F4554]"
              aria-label="Close"
            >
              <X size={20} />
            </button>

            {screenshots.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepLightbox(-1);
                  }}
                  className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full border border-[#2A2E37] bg-[#16181D]/90 p-2 text-[#F3F4F6] transition-colors hover:border-[#3F4554]"
                  aria-label="Previous screenshot"
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepLightbox(1);
                  }}
                  className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full border border-[#2A2E37] bg-[#16181D]/90 p-2 text-[#F3F4F6] transition-colors hover:border-[#3F4554]"
                  aria-label="Next screenshot"
                >
                  <ChevronRight size={22} />
                </button>
              </>
            )}

            <img
              src={activeScreenshot.full}
              alt={`${title} screenshot ${shotIndex + 1}`}
              className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain"
              onClick={(e) => e.stopPropagation()}
            />

            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-[#2A2E37] bg-[#16181D]/90 px-3 py-1 text-xs text-[#9CA3AF]">
              {shotIndex + 1} / {screenshots.length}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

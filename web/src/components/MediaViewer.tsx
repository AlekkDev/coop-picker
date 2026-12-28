import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Hls from 'hls.js';
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Film,
  Image as ImageIcon,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ScreenshotItem, TrailerItem } from '../lib/types';

interface MediaViewerProps {
  title: string;
  headerImage: string;
  trailers: TrailerItem[];
  screenshots: ScreenshotItem[];
}

type Tab = 'trailer' | 'screenshots';

const HLS_URL_PATTERN = /\.m3u8(\?|$)/i;
const VOLUME_STORAGE_KEY = 'friendslop_video_volume';
const DEFAULT_VOLUME = 0.5;

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, value));
}

function loadStoredVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_VOLUME;
    return clampVolume(parsed);
  } catch {
    return DEFAULT_VOLUME;
  }
}

function storeVolume(value: number) {
  try {
    window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clampVolume(value)));
  } catch {
    /* storage unavailable */
  }
}

function toYouTubeEmbed(url: string): string {
  const trimmed = url.trim();
  let base = trimmed;
  if (trimmed.includes('youtube-nocookie.com/embed/')) {
    base = trimmed;
  } else if (trimmed.includes('youtube.com/embed/')) {
    base = trimmed.replace('youtube.com/embed/', 'youtube-nocookie.com/embed/');
  } else {
    let videoId = '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.includes('youtu.be')) {
        videoId = parsed.pathname.slice(1).split('/')[0];
      } else if (parsed.hostname.includes('youtube.com')) {
        videoId = parsed.searchParams.get('v') ?? '';
        if (!videoId && parsed.pathname.startsWith('/shorts/')) {
          videoId = parsed.pathname.split('/')[2] ?? '';
        }
      }
    } catch {
      videoId = trimmed;
    }
    videoId = videoId.split(/[?&/]/)[0];
    base = `https://www.youtube-nocookie.com/embed/${videoId}`;
  }

  try {
    const embedUrl = new URL(base);
    if (!embedUrl.searchParams.has('autoplay')) {
      embedUrl.searchParams.set('autoplay', '1');
    }
    return embedUrl.toString();
  } catch {
    return base.includes('?') ? `${base}&autoplay=1` : `${base}?autoplay=1`;
  }
}

export default function MediaViewer({ title, headerImage, trailers, screenshots }: MediaViewerProps) {
  const hasTrailers = trailers.length > 0;
  const hasScreenshots = screenshots.length > 0;

  const [activeTab, setActiveTab] = useState<Tab>(hasTrailers ? 'trailer' : 'screenshots');
  const [trailerIndex, setTrailerIndex] = useState(0);
  const [screenshotIndex, setScreenshotIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [volume, setVolume] = useState<number>(() =>
    typeof window === 'undefined' ? DEFAULT_VOLUME : loadStoredVolume(),
  );
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const ignoreVolumeChangeRef = useRef(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveTab(trailers.length > 0 ? 'trailer' : 'screenshots');
    setTrailerIndex(0);
    setScreenshotIndex(0);
    setLightboxOpen(false);
  }, [title, trailers, screenshots]);

  const activeTrailer = trailers[trailerIndex] ?? trailers[0];
  const activeScreenshot = screenshots[screenshotIndex] ?? screenshots[0];
  const isTrailerStage = activeTab === 'trailer' && !!activeTrailer;

  // Persist + sync global volume/mute onto the video element whenever they change.
  useEffect(() => {
    storeVolume(volume);
    const video = videoRef.current;
    if (!video) return;
    ignoreVolumeChangeRef.current = true;
    video.volume = volume;
    video.muted = muted;
    // release after the element's own volumechange event fires
    window.setTimeout(() => {
      ignoreVolumeChangeRef.current = false;
    }, 0);
  }, [volume, muted]);

  useEffect(() => {
    if (activeTab !== 'trailer' || !activeTrailer || activeTrailer.type !== 'steam') return;
    const video = videoRef.current;
    if (!video) return;

    const url = activeTrailer.url;
    let hls: Hls | null = null;
    let cancelled = false;

    const desiredVolume = volumeRef.current;

    const applyVolume = () => {
      ignoreVolumeChangeRef.current = true;
      video.volume = desiredVolume;
      video.muted = mutedRef.current;
      window.setTimeout(() => {
        ignoreVolumeChangeRef.current = false;
      }, 0);
    };

    const tryAutoplay = () => {
      if (cancelled) return;
      applyVolume();
      video.muted = false;
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') {
        attempt.catch(() => {
          if (cancelled) return;
          video.muted = true;
          const mutedAttempt = video.play();
          if (mutedAttempt && typeof mutedAttempt.catch === 'function') {
            mutedAttempt.catch(() => {
              /* autoplay blocked entirely; user can press play */
            });
          }
        });
      }
    };

    if (HLS_URL_PATTERN.test(url)) {
      if (Hls.isSupported()) {
        hls = new Hls();
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, tryAutoplay);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
        video.addEventListener('loadedmetadata', tryAutoplay, { once: true });
      }
    } else {
      video.src = url;
      video.addEventListener('loadedmetadata', tryAutoplay, { once: true });
    }

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', tryAutoplay);
      if (hls) {
        hls.destroy();
      } else {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [activeTab, activeTrailer]);

  const handleVideoLoaded = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    ignoreVolumeChangeRef.current = true;
    video.volume = volumeRef.current;
    video.muted = mutedRef.current;
    window.setTimeout(() => {
      ignoreVolumeChangeRef.current = false;
    }, 0);
  }, []);

  const handleVideoVolumeChange = useCallback(() => {
    if (ignoreVolumeChangeRef.current) return;
    const video = videoRef.current;
    if (!video) return;
    const nextVolume = clampVolume(video.volume);
    const nextMuted = video.muted || nextVolume === 0;
    setVolume(nextVolume);
    setMuted(nextMuted);
    storeVolume(nextVolume);
  }, []);

  const handleVolumeSlider = (value: number) => {
    const next = clampVolume(value);
    setVolume(next);
    if (next > 0) setMuted(false);
    else setMuted(true);
    storeVolume(next);
  };

  const toggleMute = () => {
    setMuted((m) => !m);
  };

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;

    const onWheel = (e: WheelEvent) => {
      const el = strip;
      const canScroll = el.scrollWidth > el.clientWidth + 1;
      if (!canScroll) return;
      const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
      if (delta === 0) return;
      const atStart = el.scrollLeft <= 0 && delta < 0;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && delta > 0;
      if (atStart || atEnd) return;
      el.scrollLeft += delta;
      e.preventDefault();
    };

    strip.addEventListener('wheel', onWheel, { passive: false });
    return () => strip.removeEventListener('wheel', onWheel);
  }, [hasScreenshots, screenshots.length]);

  const lightboxImages = useMemo(
    () => (hasScreenshots ? screenshots.map((s) => s.full) : [headerImage]),
    [hasScreenshots, screenshots, headerImage],
  );

  const closeLightbox = useCallback(() => setLightboxOpen(false), []);

  const showPrev = useCallback(() => {
    setScreenshotIndex((i) => (i - 1 + lightboxImages.length) % lightboxImages.length);
  }, [lightboxImages.length]);

  const showNext = useCallback(() => {
    setScreenshotIndex((i) => (i + 1) % lightboxImages.length);
  }, [lightboxImages.length]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowRight') showNext();
      else if (e.key === 'ArrowLeft') showPrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, closeLightbox, showNext, showPrev]);

  const openLightbox = () => {
    if (!hasScreenshots) return;
    setLightboxOpen(true);
  };

  const handleThumbClick = (i: number) => {
    if (activeTab === 'screenshots' && screenshotIndex === i) {
      openLightbox();
      return;
    }
    setScreenshotIndex(i);
    setActiveTab('screenshots');
  };

  const effectiveVolume = muted ? 0 : volume;
  const VolumeIcon = muted || effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;

  const tabBase =
    'btn-press inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors duration-150';
  const tabActive = 'bg-[#F5A524] text-[#111215] font-semibold';
  const tabInactive = 'text-[#9CA3AF] hover:text-[#F3F4F6]';

  return (
    <div className="w-full">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#2A2E37] bg-[#16181D] p-1">
          {hasTrailers && (
            <button
              type="button"
              onClick={() => setActiveTab('trailer')}
              aria-pressed={activeTab === 'trailer'}
              className={`${tabBase} ${activeTab === 'trailer' ? tabActive : tabInactive}`}
            >
              <Film className="h-4 w-4" />
              Trailer
              <span className="tabular-nums text-xs opacity-70">{trailers.length}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('screenshots')}
            aria-pressed={activeTab === 'screenshots'}
            className={`${tabBase} ${activeTab === 'screenshots' ? tabActive : tabInactive}`}
          >
            <ImageIcon className="h-4 w-4" />
            Screenshots
            <span className="tabular-nums text-xs opacity-70">{screenshots.length}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isTrailerStage && activeTrailer!.type === 'steam' && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#2A2E37] bg-[#16181D] px-2 py-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={muted}
                aria-label={muted ? 'Unmute video' : 'Mute video'}
                className="btn-press rounded-md p-1 text-[#9CA3AF] transition-colors duration-150 hover:text-[#F3F4F6]"
              >
                <VolumeIcon className="h-4 w-4" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={effectiveVolume}
                onChange={(e) => handleVolumeSlider(Number(e.target.value))}
                aria-label="Video volume"
                className="w-20 accent-[#F5A524] cursor-pointer"
              />
              <span className="tabular-nums text-xs text-[#9CA3AF]">
                {Math.round(effectiveVolume * 100)}%
              </span>
            </div>
          )}

          {activeTab === 'screenshots' && hasScreenshots && (
            <button
              type="button"
              onClick={openLightbox}
              className="btn-press inline-flex items-center gap-1.5 rounded-md border border-[#2A2E37] bg-[#16181D] px-3 py-1.5 text-xs font-medium text-[#9CA3AF] transition-colors duration-150 hover:text-[#F3F4F6]"
            >
              <Expand className="h-3.5 w-3.5" />
              Expand
            </button>
          )}
        </div>
      </div>

      <div className="aspect-video w-full overflow-hidden rounded-xl border border-[#2A2E37] bg-black">
        {isTrailerStage ? (
          activeTrailer!.type === 'steam' ? (
            <video
              key={activeTrailer!.url}
              ref={videoRef}
              controls
              playsInline
              preload="metadata"
              poster={activeTrailer!.poster || headerImage}
              onLoadedMetadata={handleVideoLoaded}
              onVolumeChange={handleVideoVolumeChange}
              className="h-full w-full object-contain"
            />
          ) : (
            <iframe
              key={activeTrailer!.url}
              src={toYouTubeEmbed(activeTrailer!.url)}
              title={activeTrailer!.name || `${title} trailer`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="h-full w-full"
            />
          )
        ) : (
          <button
            type="button"
            onClick={openLightbox}
            disabled={!hasScreenshots}
            className="media-zoom group relative block h-full w-full overflow-hidden bg-black disabled:cursor-default"
          >
            <img
              src={activeScreenshot?.full || headerImage}
              alt={`${title} screenshot ${screenshotIndex + 1}`}
              className="h-full w-full object-cover"
            />
            {hasScreenshots && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#0E0F12]/80 px-2 py-1 text-xs font-medium text-[#F3F4F6] opacity-80 transition-opacity duration-150 group-hover:opacity-100">
                <Expand className="h-3.5 w-3.5" />
                Expand
              </span>
            )}
          </button>
        )}
      </div>

      {isTrailerStage && trailers.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {trailers.map((trailer, i) => (
            <button
              key={`${trailer.url}-${i}`}
              type="button"
              onClick={() => setTrailerIndex(i)}
              aria-pressed={i === trailerIndex}
              className={`btn-press rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-150 ${
                i === trailerIndex
                  ? 'border-[#F5A524] bg-[#F5A524]/15 text-[#F5A524]'
                  : 'border-[#2A2E37] bg-[#16181D] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              {trailer.name || `Trailer ${i + 1}`}
            </button>
          ))}
        </div>
      )}

      {hasScreenshots && (
        <div ref={stripRef} className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {screenshots.map((shot, i) => (
            <button
              key={`${shot.thumb}-${i}`}
              type="button"
              onClick={() => handleThumbClick(i)}
              aria-pressed={activeTab === 'screenshots' && i === screenshotIndex}
              className={`h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-[#2A2E37] bg-black transition-[opacity,box-shadow] duration-150 ease-out ${
                activeTab === 'screenshots' && i === screenshotIndex
                  ? 'opacity-100 ring-2 ring-[#F5A524]'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <img
                src={shot.thumb}
                alt={`${title} thumbnail ${i + 1}`}
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {lightboxOpen &&
        createPortal(
          <div
            className="animate-lightbox-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#0E0F12]/95 p-4 backdrop-blur-sm"
            onClick={closeLightbox}
            role="dialog"
            aria-modal="true"
            aria-label={`${title} screenshot viewer`}
          >
            <button
              type="button"
              onClick={closeLightbox}
              className="btn-press absolute right-4 top-4 rounded-full border border-[#2A2E37] bg-[#1F2229] p-2 text-[#F3F4F6] transition-colors duration-150 hover:bg-[#2A2E37]"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>

            <span className="absolute left-1/2 top-4 -translate-x-1/2 rounded-md border border-[#2A2E37] bg-[#16181D] px-3 py-1 text-sm font-medium tabular-nums text-[#F3F4F6]">
              {screenshotIndex + 1} / {lightboxImages.length}
            </span>

            {lightboxImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    showPrev();
                  }}
                  className="btn-press absolute left-4 rounded-full border border-[#2A2E37] bg-[#1F2229] p-3 text-[#F3F4F6] transition-colors duration-150 hover:bg-[#2A2E37]"
                  aria-label="Previous screenshot"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    showNext();
                  }}
                  className="btn-press absolute right-4 rounded-full border border-[#2A2E37] bg-[#1F2229] p-3 text-[#F3F4F6] transition-colors duration-150 hover:bg-[#2A2E37]"
                  aria-label="Next screenshot"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}

            <div
              className="animate-lightbox-content flex max-h-[90vh] max-w-[90vw] items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={lightboxImages[screenshotIndex]}
                alt={`${title} screenshot ${screenshotIndex + 1}`}
                className="max-h-[90vh] max-w-[90vw] rounded-lg border border-[#2A2E37] object-contain transition-none"
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

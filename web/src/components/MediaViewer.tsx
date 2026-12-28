import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Hls from 'hls.js';
import { ChevronLeft, ChevronRight, Expand, Film, Image as ImageIcon, X } from 'lucide-react';
import type { ScreenshotItem, TrailerItem } from '../lib/types';

interface MediaViewerProps {
  title: string;
  headerImage: string;
  trailers: TrailerItem[];
  screenshots: ScreenshotItem[];
}

type Tab = 'trailer' | 'screenshots';

const HLS_URL_PATTERN = /\.m3u8(\?|$)/i;

function toYouTubeEmbed(url: string): string {
  const trimmed = url.trim();
  if (trimmed.includes('youtube-nocookie.com/embed/')) return trimmed;
  if (trimmed.includes('youtube.com/embed/')) {
    return trimmed.replace('youtube.com/embed/', 'youtube-nocookie.com/embed/');
  }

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
  return `https://www.youtube-nocookie.com/embed/${videoId}`;
}

export default function MediaViewer({ title, headerImage, trailers, screenshots }: MediaViewerProps) {
  const hasTrailers = trailers.length > 0;
  const hasScreenshots = screenshots.length > 0;

  const [activeTab, setActiveTab] = useState<Tab>(hasTrailers ? 'trailer' : 'screenshots');
  const [trailerIndex, setTrailerIndex] = useState(0);
  const [screenshotIndex, setScreenshotIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setActiveTab(trailers.length > 0 ? 'trailer' : 'screenshots');
    setTrailerIndex(0);
    setScreenshotIndex(0);
    setLightboxOpen(false);
  }, [title, trailers, screenshots]);

  const activeTrailer = trailers[trailerIndex] ?? trailers[0];
  const activeScreenshot = screenshots[screenshotIndex] ?? screenshots[0];

  useEffect(() => {
    if (activeTab !== 'trailer' || !activeTrailer || activeTrailer.type !== 'steam') return;
    const video = videoRef.current;
    if (!video) return;

    const url = activeTrailer.url;
    let hls: Hls | null = null;

    if (HLS_URL_PATTERN.test(url)) {
      if (Hls.isSupported()) {
        hls = new Hls();
        hls.loadSource(url);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
      }
    } else {
      video.src = url;
    }

    return () => {
      if (hls) {
        hls.destroy();
      } else {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [activeTab, activeTrailer]);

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

  return (
    <div className="w-full">
      <div className="mb-3 flex items-center gap-2">
        {hasTrailers && (
          <button
            type="button"
            onClick={() => setActiveTab('trailer')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              activeTab === 'trailer'
                ? 'bg-[#5865f2] text-white'
                : 'bg-[#2b2d31] text-zinc-300 hover:bg-[#3a3d45] hover:text-white'
            }`}
          >
            <Film className="h-4 w-4" />
            Trailer
            <span className="text-xs opacity-70">({trailers.length})</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('screenshots')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
            activeTab === 'screenshots'
              ? 'bg-[#5865f2] text-white'
              : 'bg-[#2b2d31] text-zinc-300 hover:bg-[#3a3d45] hover:text-white'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          Screenshots
          <span className="text-xs opacity-70">({screenshots.length})</span>
        </button>
      </div>

      {activeTab === 'trailer' && activeTrailer && (
        <div>
          <div className="aspect-video overflow-hidden rounded-xl bg-black">
            {activeTrailer.type === 'steam' ? (
              <video
                key={activeTrailer.url}
                ref={videoRef}
                controls
                playsInline
                preload="metadata"
                poster={activeTrailer.poster || headerImage}
                className="h-full w-full object-contain"
              />
            ) : (
              <iframe
                key={activeTrailer.url}
                src={toYouTubeEmbed(activeTrailer.url)}
                title={activeTrailer.name || `${title} trailer`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="h-full w-full"
              />
            )}
          </div>

          {trailers.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {trailers.map((trailer, i) => (
                <button
                  key={`${trailer.url}-${i}`}
                  type="button"
                  onClick={() => setTrailerIndex(i)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    i === trailerIndex
                      ? 'bg-[#5865f2] text-white'
                      : 'bg-[#2b2d31] text-zinc-300 hover:bg-[#3a3d45] hover:text-white'
                  }`}
                >
                  {trailer.name || `Trailer ${i + 1}`}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'screenshots' && (
        <div>
          <button
            type="button"
            onClick={openLightbox}
            disabled={!hasScreenshots}
            className="group relative block aspect-video w-full overflow-hidden rounded-xl bg-black disabled:cursor-default"
          >
            <img
              src={activeScreenshot?.full || headerImage}
              alt={`${title} screenshot ${screenshotIndex + 1}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />
            {hasScreenshots && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-1 text-xs font-medium text-white opacity-80 transition-opacity group-hover:opacity-100">
                <Expand className="h-3.5 w-3.5" />
                Expand
              </span>
            )}
          </button>

          {hasScreenshots && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {screenshots.map((shot, i) => (
                <button
                  key={`${shot.thumb}-${i}`}
                  type="button"
                  onClick={() => setScreenshotIndex(i)}
                  className={`h-16 w-28 shrink-0 overflow-hidden rounded-lg bg-black transition-all ${
                    i === screenshotIndex
                      ? 'ring-2 ring-[#5865f2]'
                      : 'opacity-60 hover:opacity-100'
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
        </div>
      )}

      {lightboxOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4"
            onClick={closeLightbox}
            role="dialog"
            aria-modal="true"
            aria-label={`${title} screenshot viewer`}
          >
            <button
              type="button"
              onClick={closeLightbox}
              className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white transition-colors hover:bg-white/20"
              aria-label="Close"
            >
              <X className="h-6 w-6" />
            </button>

            <span className="absolute left-1/2 top-4 -translate-x-1/2 rounded-md bg-white/10 px-3 py-1 text-sm font-medium text-white">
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
                  className="absolute left-4 rounded-full bg-white/10 p-3 text-white transition-colors hover:bg-white/20"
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
                  className="absolute right-4 rounded-full bg-white/10 p-3 text-white transition-colors hover:bg-white/20"
                  aria-label="Next screenshot"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}

            <img
              src={lightboxImages[screenshotIndex]}
              alt={`${title} screenshot ${screenshotIndex + 1}`}
              className="max-h-[90vh] max-w-[90vw] object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}

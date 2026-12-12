import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, Play, Plus, Check, Film } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { MovieItem } from '../types/ott.ts';

interface HeroSliderProps {
  movies: MovieItem[];
  watchlist: string[];
  onPlay: (movie: MovieItem) => void;
  onTrailer: (movie: MovieItem) => void;
  onDetails: (movie: MovieItem) => void;
  onToggleWatchlist: (movieId: string) => void;
}

export const HeroSlider: React.FC<HeroSliderProps> = ({
  movies,
  watchlist,
  onPlay,
  onTrailer,
  onDetails,
  onToggleWatchlist,
}) => {
  const [index, setIndex] = useState(0);

  const featured = movies.filter((m) => m.featured);
  const slides = featured.length > 0 ? featured : movies.slice(0, 4);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 7500);
    return () => clearInterval(timer);
  }, [slides.length]);

  if (slides.length === 0) return null;

  const active = slides[index % slides.length];
  const inWatchlist = watchlist.includes(active.id);
  const hasPlayableStream = Boolean(active.videoUrl && active.videoUrl.trim().length > 0);
  const hasTrailer = Boolean(active.trailerUrl && active.trailerUrl.trim().length > 0);
  const isPosterAsBackdrop = !active.backdropUrl || active.backdropUrl === active.posterUrl;

  return (
    <section className="relative w-full h-[76vh] min-h-[520px] max-h-[820px] overflow-hidden bg-[#06060a]">
      <AnimatePresence mode="wait">
        <motion.div
          key={active.id}
          initial={{ opacity: 0, scale: 1.03 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0"
        >
          <img
            src={active.backdropUrl || active.posterUrl}
            alt={active.title}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const img = e.currentTarget;
              if (active.posterUrl && img.src !== active.posterUrl) {
                img.src = active.posterUrl;
              }
            }}
            className={`w-full h-full object-cover ${
              isPosterAsBackdrop ? 'object-top blur-2xl scale-110 opacity-45' : 'object-center'
            }`}
          />
          {/* Cinematic multi-stop contrast scrims */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#06060a] via-[#06060a]/55 to-black/45" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#06060a]/95 via-[#06060a]/65 to-transparent" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(124,58,237,0.18),transparent_55%)]" />
        </motion.div>
      </AnimatePresence>

      {/* Main Content */}
      <div className="relative z-10 h-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 flex flex-col justify-end pb-12 sm:pb-16">
        <div className="flex items-end justify-between gap-8">
          <div className="max-w-2xl space-y-4">
            {/* Clean unboxed metadata line */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-medium text-zinc-200/90">
              <span className="text-rose-400 font-semibold">
                {active.franchise ? `${active.franchise} Collection` : 'Featured Spotlight'}
              </span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span className="font-mono-nums">{active.releaseYear}</span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span>{active.genres.slice(0, 3).join(' / ')}</span>
              {active.seasonsCount && active.seasonsCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-zinc-500">·</span>
                  <span>{active.seasonsCount} Seasons</span>
                </>
              )}
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span className="text-purple-300">{active.languages.slice(0, 2).join(', ')}</span>
              {!hasPlayableStream && (
                <>
                  <span aria-hidden="true" className="text-zinc-500">·</span>
                  <span className="text-amber-300">Stream Link Pending</span>
                </>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.06] [text-wrap:balance]">
              {active.title}
            </h1>

            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed line-clamp-3 max-w-xl">
              {active.description}
            </p>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {hasPlayableStream ? (
                <button
                  type="button"
                  onClick={() => onPlay(active)}
                  className="inline-flex items-center gap-3 px-8 py-4 rounded-xl bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white font-bold text-base shadow-xl shadow-rose-950/50 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-white" />
                  Watch Now
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onDetails(active)}
                  className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white font-semibold text-sm shadow-lg shadow-rose-950/40 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                  {active.type === 'series' ? 'Explore Seasons & Details' : 'View Movie Details'}
                </button>
              )}

              {hasTrailer && (
                <button
                  type="button"
                  onClick={() => onTrailer(active)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Film className="w-4 h-4 text-rose-400" />
                  Trailer
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleWatchlist(active.id)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-label={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
              >
                {inWatchlist ? <Check className="w-4 h-4 text-purple-400" /> : <Plus className="w-4 h-4" />}
                {inWatchlist ? 'In Watchlist' : 'Watchlist'}
              </button>

              {hasPlayableStream && (
                <button
                  type="button"
                  onClick={() => onDetails(active)}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-black/40 hover:bg-black/60 border border-white/10 backdrop-blur-md text-zinc-200 font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                  Details
                </button>
              )}
            </div>
          </div>

          {/* Sharp Framed Poster on Desktop when featured title uses portrait artwork */}
          {isPosterAsBackdrop && active.posterUrl && (
            <button
              type="button"
              onClick={() => onDetails(active)}
              className="hidden lg:block w-56 aspect-[3/4] rounded-2xl overflow-hidden border border-white/20 shadow-2xl shrink-0 bg-zinc-950 hover:border-rose-500/60 transition cursor-pointer"
            >
              <img
                src={active.posterUrl}
                alt={active.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          )}
        </div>

        {/* Bottom Slider Controls */}
        {slides.length > 1 && (
          <div className="flex items-center justify-between mt-8 pt-2">
            <div className="flex items-center gap-2">
              {slides.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show featured title ${s.title}`}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    i === index % slides.length
                      ? 'w-9 bg-gradient-to-r from-rose-500 to-purple-500'
                      : 'w-2.5 bg-white/25 hover:bg-white/45'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIndex((prev) => (prev - 1 + slides.length) % slides.length)}
                aria-label="Previous featured movie"
                className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIndex((prev) => (prev + 1) % slides.length)}
                aria-label="Next featured movie"
                className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

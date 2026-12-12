import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Info, Play, Plus, Check, Star } from 'lucide-react';
import type { MovieItem, WatchHistoryEntry } from '../types/ott.ts';
import { PosterVisual } from './PosterVisual.tsx';

interface MovieRowProps {
  title: string;
  subtitle?: string;
  movies: MovieItem[];
  watchlist: string[];
  historyMap?: Map<string, WatchHistoryEntry>;
  onSelectMovie: (movie: MovieItem) => void;
  onPlayMovie: (movie: MovieItem) => void;
  onToggleWatchlist: (movieId: string) => void;
  onSeeAll?: () => void;
}

export const MovieRow: React.FC<MovieRowProps> = ({
  title,
  subtitle,
  movies,
  watchlist,
  historyMap,
  onSelectMovie,
  onPlayMovie,
  onToggleWatchlist,
  onSeeAll,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);

  if (movies.length === 0) return null;

  const scrollByAmount = (dir: -1 | 1) => {
    if (!scrollerRef.current) return;
    const width = scrollerRef.current.clientWidth;
    scrollerRef.current.scrollBy({ left: dir * width * 0.78, behavior: 'smooth' });
  };

  return (
    <section className="relative py-4 sm:py-5">
      <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12">
        <div className="flex items-end justify-between gap-4 mb-3.5">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-white">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSeeAll && (
              <button
                type="button"
                onClick={onSeeAll}
                className="text-xs font-medium text-zinc-300 hover:text-rose-400 transition-colors mr-1 whitespace-nowrap cursor-pointer"
              >
                Explore all
              </button>
            )}
            <button
              type="button"
              onClick={() => scrollByAmount(-1)}
              aria-label={`Scroll ${title} left`}
              className="hidden sm:inline-flex p-1.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-zinc-200 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount(1)}
              aria-label={`Scroll ${title} right`}
              className="hidden sm:inline-flex p-1.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-zinc-200 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={scrollerRef}
          className="flex gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth pb-2"
        >
          {movies.map((movie) => {
            const inWatchlist = watchlist.includes(movie.id);
            const history = historyMap?.get(movie.id);
            const hasStream = Boolean(movie.videoUrl && movie.videoUrl.trim().length > 0);
            const progressPct =
              history && history.durationSeconds > 0
                ? Math.min(100, Math.max(4, Math.round((history.progressSeconds / history.durationSeconds) * 100)))
                : 0;

            return (
              <article
                key={movie.id}
                className="group relative flex-none w-[156px] sm:w-[186px] md:w-[202px] flex flex-col"
              >
                <div
                  onClick={() => onSelectMovie(movie)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMovie(movie);
                    }
                  }}
                  className="relative aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.08] group-hover:border-rose-500/45 transition-all duration-200 cursor-pointer"
                >
                  <div className="w-full h-full transition-transform duration-300 group-hover:scale-[1.04]">
                    <PosterVisual
                      src={movie.posterUrl}
                      title={movie.title}
                      year={movie.releaseYear}
                      genre={movie.genres[0]}
                    />
                  </div>

                  {/* Subtle hover scrim + quick actions */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent opacity-80 group-hover:opacity-100 transition-opacity" />

                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(movie.id);
                      }}
                      aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      className="p-2 rounded-lg bg-black/75 hover:bg-purple-600 border border-white/15 text-white transition-colors cursor-pointer"
                    >
                      {inWatchlist ? <Check className="w-3.5 h-3.5 text-rose-400" /> : <Plus className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono-nums font-medium text-zinc-100">
                      <Star className="w-3 h-3 text-rose-400 fill-rose-400" />
                      {movie.imdbScore.toFixed(1)}
                    </span>

                    {hasStream ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayMovie(movie);
                        }}
                        aria-label={`Play ${movie.title}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-r from-rose-600 to-purple-600 text-white shadow-md opacity-95 group-hover:scale-110 transition-transform cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMovie(movie);
                        }}
                        aria-label={`Details for ${movie.title}`}
                        title="Official catalog entry — click for details"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/70 border border-white/20 text-zinc-200 shadow-md opacity-90 group-hover:border-rose-400 transition-colors cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {progressPct > 0 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                      <div
                        className="h-full bg-gradient-to-r from-rose-500 to-purple-500"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="mt-2 px-0.5">
                  <button
                    type="button"
                    onClick={() => onSelectMovie(movie)}
                    className="text-left w-full text-sm font-semibold text-zinc-100 hover:text-rose-400 transition-colors truncate cursor-pointer"
                  >
                    {movie.title}
                  </button>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {movie.franchiseOrder ? (
                      <>
                        <span className="text-rose-400/90 font-medium">Part {movie.franchiseOrder}</span>
                        <span aria-hidden="true"> · </span>
                      </>
                    ) : movie.type === 'series' && movie.seasonsCount ? (
                      <>
                        <span className="text-purple-300 font-medium">
                          {movie.seasonsCount} {movie.seasonsCount === 1 ? 'Season' : 'Seasons'}
                        </span>
                        <span aria-hidden="true"> · </span>
                      </>
                    ) : null}
                    <span className="font-mono-nums">{movie.releaseYear}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{movie.languages[0]}</span>
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};

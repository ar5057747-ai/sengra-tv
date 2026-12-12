import React, { useEffect, useMemo, useState } from 'react';
import { Check, Film, Link2, Lock, Play, Plus, ShieldCheck, Star, X } from 'lucide-react';
import type { Episode, MovieItem, WatchHistoryEntry } from '../types/ott.ts';
import { PosterVisual } from './PosterVisual.tsx';

interface MovieDetailsModalProps {
  movie: MovieItem;
  allMovies: MovieItem[];
  watchlist: string[];
  history?: WatchHistoryEntry;
  onClose: () => void;
  onPlay: (movie: MovieItem, episode?: Episode) => void;
  onTrailer: (movie: MovieItem) => void;
  onToggleWatchlist: (movieId: string) => void;
  onSelectRelated: (movie: MovieItem) => void;
  onOpenAdminEdit?: (movie: MovieItem) => void;
}

export const MovieDetailsModal: React.FC<MovieDetailsModalProps> = ({
  movie,
  allMovies,
  watchlist,
  history,
  onClose,
  onPlay,
  onTrailer,
  onToggleWatchlist,
  onSelectRelated,
  onOpenAdminEdit,
}) => {
  const inWatchlist = watchlist.includes(movie.id);
  const hasPlayableStream = Boolean(movie.videoUrl && movie.videoUrl.trim().length > 0);
  const hasTrailer = Boolean(movie.trailerUrl && movie.trailerUrl.trim().length > 0);
  const isPosterAsBackdrop = !movie.backdropUrl || movie.backdropUrl === movie.posterUrl;

  const canResume =
    hasPlayableStream &&
    history &&
    history.progressSeconds > 5 &&
    history.progressSeconds < history.durationSeconds - 10;

  const seasons = useMemo(() => {
    if (!movie.episodes || movie.episodes.length === 0) return [];
    return Array.from(new Set(movie.episodes.map((e) => e.season))).sort((a, b) => a - b);
  }, [movie.episodes]);

  const [selectedSeason, setSelectedSeason] = useState<number>(seasons[0] || 1);

  useEffect(() => {
    setSelectedSeason(seasons[0] || 1);
  }, [movie.id, seasons]);

  const seasonEpisodes = useMemo(() => {
    if (!movie.episodes) return [];
    return movie.episodes
      .filter((e) => e.season === selectedSeason)
      .sort((a, b) => a.episodeNumber - b.episodeNumber);
  }, [movie.episodes, selectedSeason]);

  const related = useMemo(() => {
    if (movie.franchise) {
      const sameFranchise = allMovies
        .filter((m) => m.id !== movie.id && m.franchise === movie.franchise)
        .sort((a, b) => (a.franchiseOrder || 0) - (b.franchiseOrder || 0));
      if (sameFranchise.length > 0) return sameFranchise.slice(0, 6);
    }
    return allMovies
      .filter(
        (m) =>
          m.id !== movie.id &&
          m.type === movie.type &&
          (m.genres.some((g) => movie.genres.includes(g)) ||
            m.categories.some((c) => movie.categories.includes(c)))
      )
      .slice(0, 6);
  }, [allMovies, movie]);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 backdrop-blur-md overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl my-6 rounded-2xl bg-[#0c0c14] border border-white/10 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close movie details"
          className="absolute top-4 right-4 z-20 p-2.5 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Backdrop Banner */}
        <div className="relative h-60 sm:h-72 w-full bg-zinc-950 overflow-hidden">
          <img
            src={movie.backdropUrl || movie.posterUrl}
            alt={movie.title}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const img = e.currentTarget;
              if (movie.posterUrl && img.src !== movie.posterUrl) {
                img.src = movie.posterUrl;
              }
            }}
            className={`w-full h-full object-cover ${
              isPosterAsBackdrop ? 'object-top blur-xl scale-110 opacity-45' : 'object-center'
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0c0c14] via-[#0c0c14]/60 to-black/35" />
        </div>

        {/* Main Details Content */}
        <div className="relative z-10 px-5 sm:px-8 pb-8 -mt-28 sm:-mt-32">
          <div className="flex flex-col sm:flex-row gap-6 items-start">
            {/* Poster Thumbnail */}
            <div className="w-36 sm:w-44 aspect-[3/4] rounded-xl overflow-hidden border border-white/15 shadow-xl shrink-0 bg-zinc-900">
              <PosterVisual
                src={movie.posterUrl}
                title={movie.title}
                year={movie.releaseYear}
                genre={movie.genres[0]}
              />
            </div>

            {/* Title & Actions */}
            <div className="flex-1 space-y-3 pt-2">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1 font-mono-nums font-semibold text-rose-400">
                  <Star className="w-3.5 h-3.5 fill-rose-400" />
                  {movie.imdbScore.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-nums">{movie.releaseDate || movie.releaseYear}</span>
                <span aria-hidden="true">·</span>
                {movie.type === 'series' && seasons.length > 0 ? (
                  <span>
                    {seasons.length} {seasons.length === 1 ? 'Season' : 'Seasons'} · {movie.episodes?.length || 0} Episodes
                  </span>
                ) : (
                  <span className="font-mono-nums">{movie.durationMinutes}m</span>
                )}
                <span aria-hidden="true">·</span>
                <span>{movie.rating}</span>
                <span aria-hidden="true">·</span>
                <span className="text-purple-300 font-mono-nums">{movie.qualities.join(' / ')}</span>
              </div>

              <h2 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
                {movie.title}
              </h2>

              {movie.tagline && (
                <p className="text-sm text-zinc-400 italic">{movie.tagline}</p>
              )}

              <p className="text-sm text-zinc-200 leading-relaxed pt-1">{movie.description}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-xs text-zinc-400">
                <div>
                  <span className="text-zinc-500">Genres: </span>
                  <span className="text-zinc-200">{movie.genres.join(', ')}</span>
                </div>
                <div>
                  <span className="text-zinc-500">Available Languages: </span>
                  <span className="text-zinc-200">{movie.languages.join(', ')}</span>
                </div>
                <div className="sm:col-span-2 flex items-center gap-1.5 text-zinc-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span>Metadata / License: {movie.licenseSource}</span>
                </div>
              </div>

              {!hasPlayableStream && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    No licensed video stream URL is attached to this title yet. SENGRATV never uses unauthorized links — an admin can attach an authorized stream URL or upload a licensed video file anytime in Admin Studio.
                  </span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {hasPlayableStream ? (
                  <button
                    type="button"
                    onClick={() => {
                      const firstPlayableEp = movie.episodes?.find((ep) => ep.videoUrl && ep.videoUrl.trim());
                      onPlay(movie, firstPlayableEp);
                    }}
                    className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white font-bold text-base shadow-lg shadow-rose-950/40 transition cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-5 h-5 fill-white" />
                    {canResume ? 'Resume Watching' : 'Watch Now'}
                  </button>
                ) : onOpenAdminEdit ? (
                  <button
                    type="button"
                    onClick={() => onOpenAdminEdit(movie)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white font-semibold text-sm transition cursor-pointer whitespace-nowrap"
                  >
                    <Link2 className="w-4 h-4" />
                    Add Licensed Stream (Admin)
                  </button>
                ) : null}

                {hasTrailer && (
                  <button
                    type="button"
                    onClick={() => onTrailer(movie)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-medium text-sm transition cursor-pointer whitespace-nowrap"
                  >
                    <Film className="w-4 h-4 text-rose-400" />
                    Watch Trailer
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleWatchlist(movie.id)}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-medium text-sm transition cursor-pointer whitespace-nowrap"
                >
                  {inWatchlist ? <Check className="w-4 h-4 text-purple-400" /> : <Plus className="w-4 h-4" />}
                  {inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
                </button>
              </div>
            </div>
          </div>

          {/* Series Seasons & Episodes List */}
          {movie.type === 'series' && movie.episodes && movie.episodes.length > 0 && (
            <div className="mt-8 pt-6 border-t border-white/10 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="font-display text-lg font-bold text-white">
                  Seasons & Episodes ({movie.episodes.length})
                </h3>

                {seasons.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {seasons.map((seasonNum) => (
                      <button
                        key={seasonNum}
                        type="button"
                        onClick={() => setSelectedSeason(seasonNum)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                          selectedSeason === seasonNum
                            ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                            : 'bg-white/[0.05] text-zinc-300 hover:text-white'
                        }`}
                      >
                        Season {seasonNum}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {seasonEpisodes.map((ep) => {
                  const epPlayable = Boolean(
                    (ep.videoUrl && ep.videoUrl.trim().length > 0) || hasPlayableStream
                  );
                  return (
                    <div
                      key={ep.id}
                      onClick={() => {
                        if (epPlayable) onPlay(movie, ep);
                      }}
                      className={`w-full text-left flex items-center gap-4 p-3 rounded-xl bg-white/[0.03] border border-white/[0.07] transition-colors ${
                        epPlayable ? 'hover:bg-white/[0.08] cursor-pointer group' : 'opacity-90'
                      }`}
                    >
                      <div className="relative w-28 sm:w-36 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                        <img
                          src={ep.thumbnailUrl || movie.backdropUrl || movie.posterUrl}
                          alt={ep.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {epPlayable ? (
                          <div className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-80 group-hover:opacity-100">
                            <Play className="w-5 h-5 text-white fill-white" />
                          </div>
                        ) : (
                          <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                            <Lock className="w-4 h-4 text-zinc-300" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-white truncate">
                            S{ep.season} E{ep.episodeNumber} · {ep.title}
                          </p>
                          <div className="flex items-center gap-2 shrink-0">
                            {!epPlayable && (
                              <span className="text-[11px] text-amber-300 font-medium">Stream Pending</span>
                            )}
                            <span className="text-xs font-mono-nums text-zinc-400">
                              {ep.durationMinutes} min
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-zinc-400 line-clamp-2 mt-1">{ep.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Related Titles / Franchise Order */}
          {related.length > 0 && (
            <div className="mt-8 pt-6 border-t border-white/10">
              <h3 className="font-display text-lg font-bold text-white mb-4">
                {movie.franchise ? `More in ${movie.franchise} Franchise` : 'Related Titles'}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                {related.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectRelated(item)}
                    className="text-left group cursor-pointer"
                  >
                    <div className="aspect-[3/4] rounded-lg overflow-hidden border border-white/10 group-hover:border-rose-500/50 transition-colors bg-zinc-900">
                      <PosterVisual
                        src={item.posterUrl}
                        title={item.title}
                        year={item.releaseYear}
                        genre={item.genres[0]}
                      />
                    </div>
                    <p className="mt-1.5 text-xs font-medium text-zinc-200 group-hover:text-rose-400 truncate">
                      {item.franchiseOrder ? `#${item.franchiseOrder} ` : ''}
                      {item.title}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

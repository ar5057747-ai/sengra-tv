import React, { useState } from 'react';
import { Clock, LogOut, Play, Trash2, UserCheck, Bookmark } from 'lucide-react';
import type { MovieItem, UserProfile, WatchHistoryEntry } from '../types/ott.ts';
import { PosterVisual } from './PosterVisual.tsx';

interface ProfileViewProps {
  user: UserProfile | null;
  authToken: string | null;
  movies: MovieItem[];
  watchlist: string[];
  watchHistory: WatchHistoryEntry[];
  onOpenAuth: () => void;
  onUpdateUser: (user: UserProfile) => void;
  onLogout: () => void;
  onSelectMovie: (movie: MovieItem) => void;
  onPlayMovie: (movie: MovieItem) => void;
  onToggleWatchlist: (movieId: string) => void;
  onRemoveHistory: (movieId: string) => void;
}

const AVATAR_COLORS = ['#E11D48', '#7C3AED', '#9333EA', '#DC2626', '#2563EB'];

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  authToken,
  movies,
  watchlist,
  watchHistory,
  onOpenAuth,
  onUpdateUser,
  onLogout,
  onSelectMovie,
  onPlayMovie,
  onToggleWatchlist,
  onRemoveHistory,
}) => {
  const [nameInput, setNameInput] = useState(user?.name || '');
  const [colorInput, setColorInput] = useState(user?.avatarColor || '#E11D48');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const movieMap = new Map(movies.map((m) => [m.id, m]));
  const watchlistMovies = watchlist.map((id) => movieMap.get(id)).filter((m): m is MovieItem => Boolean(m));
  const historyItems = watchHistory
    .map((entry) => ({ entry, movie: movieMap.get(entry.movieId) }))
    .filter((item): item is { entry: WatchHistoryEntry; movie: MovieItem } => Boolean(item.movie));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !user) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ name: nameInput, avatarColor: colorInput }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onUpdateUser(data.user);
        setSavedMsg('Profile updated.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 pt-24 pb-16 space-y-10">
      {/* Profile Header Card */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        {user ? (
          <>
            <div className="flex items-center gap-4">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-display font-bold text-white shadow-lg shrink-0"
                style={{ backgroundColor: colorInput }}
              >
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-white">{user.name}</h1>
                <p className="text-sm text-zinc-400">{user.email}</p>
                <p className="text-xs text-purple-300 mt-1">
                  SENGRATV Member · {watchlistMovies.length} in Watchlist · {historyItems.length} Watched
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Display Name</label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Badge Color</label>
                <div className="flex items-center gap-1.5 py-1.5">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setColorInput(hex)}
                      className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                        colorInput === hex ? 'scale-110 ring-2 ring-white' : 'opacity-70 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Select color ${hex}`}
                    />
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/30 text-xs font-semibold text-rose-200 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
              {savedMsg && <span className="text-xs text-purple-300">{savedMsg}</span>}
            </form>
          </>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-rose-600 to-purple-600 flex items-center justify-center text-white">
                <UserCheck className="w-6 h-6" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-white">Guest Viewing Mode</h1>
                <p className="text-sm text-zinc-400">
                  Your watchlist and watch history are saved locally on this device. Sign in to persist your profile on the server.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              Sign In / Create Account
            </button>
          </div>
        )}
      </div>

      {/* Personal Watchlist */}
      <section className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Bookmark className="w-5 h-5 text-rose-400" />
          <h2 className="font-display text-xl font-bold text-white">Personal Watchlist</h2>
        </div>

        {watchlistMovies.length === 0 ? (
          <div className="rounded-xl bg-white/[0.02] border border-white/10 p-8 text-center text-sm text-zinc-400">
            Your watchlist is empty. Click Watchlist on any movie or series to save it here.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
            {watchlistMovies.map((movie) => (
              <div key={movie.id} className="group space-y-2">
                <div
                  onClick={() => onSelectMovie(movie)}
                  className="relative aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 border border-white/10 group-hover:border-rose-500/50 cursor-pointer"
                >
                  <PosterVisual src={movie.posterUrl} title={movie.title} year={movie.releaseYear} genre={movie.genres[0]} />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(movie.id);
                    }}
                    aria-label={`Remove ${movie.title} from watchlist`}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 hover:bg-rose-600 text-white cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs font-semibold text-zinc-100 truncate">{movie.title}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Watch History */}
      <section className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Clock className="w-5 h-5 text-purple-400" />
          <h2 className="font-display text-xl font-bold text-white">Watch History</h2>
        </div>

        {historyItems.length === 0 ? (
          <div className="rounded-xl bg-white/[0.02] border border-white/10 p-8 text-center text-sm text-zinc-400">
            No watch history recorded yet. Start streaming any title to track your progress.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {historyItems.map(({ entry, movie }) => {
              const pct = Math.min(100, Math.round((entry.progressSeconds / Math.max(1, entry.durationSeconds)) * 100));
              return (
                <div
                  key={movie.id}
                  className="flex items-center gap-4 p-3 rounded-xl bg-white/[0.03] border border-white/10 hover:border-white/20 transition-colors"
                >
                  <div
                    onClick={() => onPlayMovie(movie)}
                    className="relative w-24 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0 cursor-pointer group"
                  >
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
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                      <Play className="w-4 h-4 text-white fill-white" />
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMovie(movie)}
                      className="text-sm font-semibold text-white hover:text-rose-400 truncate block w-full text-left cursor-pointer"
                    >
                      {movie.title}
                    </button>
                    <p className="text-xs text-zinc-400 font-mono-nums mt-0.5">
                      {pct}% watched · {Math.floor(entry.progressSeconds / 60)}m / {Math.floor(entry.durationSeconds / 60)}m
                    </p>
                    <div className="h-1 w-full rounded-full bg-white/10 mt-2 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-rose-500 to-purple-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveHistory(movie.id)}
                    aria-label={`Remove ${movie.title} from history`}
                    className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

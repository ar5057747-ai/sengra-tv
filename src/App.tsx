import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Info,
  Menu,
  Play,
  Search,
  Shield,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { BrandLogo } from './components/BrandLogo.tsx';
import { HeroSlider } from './components/HeroSlider.tsx';
import { MovieDetailsModal } from './components/MovieDetailsModal.tsx';
import { MovieRow } from './components/MovieRow.tsx';
import { PosterVisual } from './components/PosterVisual.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { VideoPlayerModal } from './components/VideoPlayerModal.tsx';
import type {
  CategoryItem,
  CategorySlug,
  Episode,
  MovieItem,
  NotificationItem,
  UserProfile,
  WatchHistoryEntry,
} from './types/ott.ts';

type ActivePage = 'home' | 'catalog' | 'tv-shows' | 'anime' | 'watchlist' | 'profile' | 'admin';
type MediaFilter = 'all' | 'movie' | 'tv-shows' | 'anime';

const GUEST_WATCHLIST_KEY = 'sengratv_guest_watchlist';
const GUEST_HISTORY_KEY = 'sengratv_guest_history';

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [movies, setMovies] = useState<MovieItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<ActivePage>('home');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [exploreCategory, setExploreCategory] = useState<string>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Auth & User State (Bearer token kept strictly in React memory)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [watchlist, setWatchlist] = useState<string[]>(() =>
    readLocalJson<string[]>(GUEST_WATCHLIST_KEY, ['crimson-horizon-2026', 'kaala-kottai-2026'])
  );
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>(() =>
    readLocalJson<WatchHistoryEntry[]>(GUEST_HISTORY_KEY, [])
  );

  // Modal & Player States
  const [selectedMovie, setSelectedMovie] = useState<MovieItem | null>(null);
  const [pendingAdminEditMovie, setPendingAdminEditMovie] = useState<MovieItem | null>(null);
  const [selectedFranchise, setSelectedFranchise] = useState<string>('All');
  const [tmdbSearchResults, setTmdbSearchResults] = useState<MovieItem[]>([]);
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [playerState, setPlayerState] = useState<{
    movie: MovieItem;
    episode?: Episode;
    isTrailer?: boolean;
  } | null>(null);

  const fetchCatalog = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/catalog');
      if (!res.ok) throw new Error('Unable to load SENGRATV catalog.');
      const data = await res.json();
      setMovies(data.movies || []);
      setCategories(data.categories || []);
      setNotifications(data.notifications || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Network error loading catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // Live TMDB Metadata Search Proxy (safe server-side lookup when query is typed)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setTmdbSearchResults([]);
      setTmdbSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setTmdbSearching(true);
      try {
        const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        const existingTmdbKeys = new Set(
          movies
            .filter((m) => m.tmdbId && m.tmdbMediaType)
            .map((m) => `${m.tmdbMediaType}:${m.tmdbId}`)
        );
        const existingTitles = new Set(movies.map((m) => m.title.toLowerCase()));
        const filtered = ((data.results || []) as MovieItem[]).filter((item) => {
          const key = item.tmdbId && item.tmdbMediaType ? `${item.tmdbMediaType}:${item.tmdbId}` : '';
          return (!key || !existingTmdbKeys.has(key)) && !existingTitles.has(item.title.toLowerCase());
        });
        setTmdbSearchResults(filtered);
      } catch {
        // Ignore aborts / network blips
      } finally {
        setTmdbSearching(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, movies]);

  // Persist guest preferences locally when not signed in
  useEffect(() => {
    if (!authToken) {
      localStorage.setItem(GUEST_WATCHLIST_KEY, JSON.stringify(watchlist));
    }
  }, [watchlist, authToken]);

  useEffect(() => {
    if (!authToken) {
      localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(watchHistory));
    }
  }, [watchHistory, authToken]);

  const historyMap = useMemo(() => {
    const map = new Map<string, WatchHistoryEntry>();
    for (const entry of watchHistory) {
      map.set(entry.movieId, entry);
    }
    return map;
  }, [watchHistory]);

  const handleToggleWatchlist = async (movieId: string) => {
    if (authToken) {
      try {
        const res = await fetch('/api/user/watchlist/toggle', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ movieId }),
        });
        if (res.ok) {
          const data = await res.json();
          setWatchlist(data.watchlist || []);
          return;
        }
      } catch {
        // Fallback to optimistic state update
      }
    }
    setWatchlist((prev) =>
      prev.includes(movieId) ? prev.filter((id) => id !== movieId) : [movieId, ...prev]
    );
  };

  const handleProgressUpdate = useCallback(
    async (movieId: string, progressSeconds: number, durationSeconds: number, episodeId?: string) => {
      const entry: WatchHistoryEntry = {
        movieId,
        episodeId,
        progressSeconds,
        durationSeconds,
        lastWatchedAt: new Date().toISOString(),
      };

      setWatchHistory((prev) => [entry, ...prev.filter((h) => h.movieId !== movieId)].slice(0, 40));

      if (authToken) {
        try {
          await fetch('/api/user/history', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify(entry),
          });
        } catch {
          // Non-blocking progress sync
        }
      }
    },
    [authToken]
  );

  const handleRemoveHistory = async (movieId: string) => {
    setWatchHistory((prev) => prev.filter((h) => h.movieId !== movieId));
    if (authToken) {
      await fetch(`/api/user/history/${movieId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
  };

  const handlePlayMovie = (movie: MovieItem, episode?: Episode) => {
    const streamToPlay = (episode?.videoUrl && episode.videoUrl.trim()) || movie.videoUrl;
    if (!streamToPlay || !streamToPlay.trim()) {
      setSelectedMovie(movie);
      return;
    }
    const saved = historyMap.get(movie.id);
    const chosenEpisode =
      episode ||
      (movie.type === 'series' && movie.episodes?.length
        ? movie.episodes.find((ep) => ep.id === saved?.episodeId && (ep.videoUrl.trim() || movie.videoUrl.trim())) ||
          movie.episodes.find((ep) => ep.videoUrl.trim()) ||
          movie.episodes[0]
        : undefined);
    setSelectedMovie(null);
    setPlayerState({ movie, episode: chosenEpisode, isTrailer: false });
  };

  const handlePlayTrailer = (movie: MovieItem) => {
    if (!movie.trailerUrl || !movie.trailerUrl.trim()) {
      setSelectedMovie(movie);
      return;
    }
    setSelectedMovie(null);
    setPlayerState({ movie, isTrailer: true });
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setWatchlist(readLocalJson<string[]>(GUEST_WATCHLIST_KEY, []));
    setWatchHistory(readLocalJson<WatchHistoryEntry[]>(GUEST_HISTORY_KEY, []));
  };

  // Derived Home Sections
  const byCategory = useCallback(
    (slug: string) => movies.filter((m) => m.categories.includes(slug as CategorySlug)),
    [movies]
  );

  const continueWatchingMovies = useMemo(() => {
    const movieById = new Map(movies.map((m) => [m.id, m]));
    return watchHistory
      .filter((h) => h.progressSeconds > 3)
      .map((h) => movieById.get(h.movieId))
      .filter((m): m is MovieItem => Boolean(m));
  }, [movies, watchHistory]);

  const recommendedMovies = useMemo(() => {
    const preferredGenres = new Set<string>();
    for (const id of [...watchlist, ...watchHistory.map((h) => h.movieId)]) {
      const found = movies.find((m) => m.id === id);
      found?.genres.forEach((g) => preferredGenres.add(g));
    }
    if (preferredGenres.size === 0) {
      return [...movies].sort((a, b) => b.imdbScore - a.imdbScore).slice(0, 10);
    }
    return [...movies]
      .sort((a, b) => {
        const aScore = a.genres.filter((g) => preferredGenres.has(g)).length * 2 + a.imdbScore * 0.2;
        const bScore = b.genres.filter((g) => preferredGenres.has(g)).length * 2 + b.imdbScore * 0.2;
        return bScore - aScore;
      })
      .slice(0, 10);
  }, [movies, watchlist, watchHistory]);

  const unreadNotifCount = notifications.filter((n) => !readNotifIds.includes(n.id)).length;

  const hollywoodFranchiseList = useMemo(() => {
    const set = new Set<string>();
    for (const m of movies) {
      if (m.franchise) set.add(m.franchise);
    }
    return Array.from(set);
  }, [movies]);

  const hollywoodFranchiseMovies = useMemo(() => {
    return movies
      .filter(
        (m) =>
          m.categories.includes('hollywood-franchises') &&
          (selectedFranchise === 'All' || m.franchise === selectedFranchise)
      )
      .sort((a, b) => {
        if ((a.franchise || '') !== (b.franchise || '')) {
          return 0;
        }
        return (a.franchiseOrder || 999) - (b.franchiseOrder || 999);
      });
  }, [movies, selectedFranchise]);

  // Filtered Search & Page Catalog (combines Movies, TV Shows & Anime)
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = movies.filter((m) => {
      if (activePage === 'tv-shows' && m.type !== 'series' && !m.categories.includes('tv-shows')) {
        return false;
      }
      if (activePage === 'anime' && !m.categories.includes('anime-hindi') && !m.genres.includes('Anime')) {
        return false;
      }
      if (activePage === 'watchlist' && !watchlist.includes(m.id)) return false;

      if (activePage === 'catalog') {
        if (mediaFilter === 'movie' && m.type !== 'movie') return false;
        if (mediaFilter === 'tv-shows' && m.type !== 'series' && !m.categories.includes('tv-shows')) return false;
        if (mediaFilter === 'anime' && !m.categories.includes('anime-hindi') && !m.genres.includes('Anime')) return false;
      }

      if (exploreCategory !== 'all' && !m.categories.includes(exploreCategory as CategorySlug)) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        (m.franchise || '').toLowerCase().includes(q) ||
        m.genres.some((g) => g.toLowerCase().includes(q)) ||
        m.languages.some((l) => l.toLowerCase().includes(q)) ||
        String(m.releaseYear).includes(q)
      );
    });

    if (exploreCategory === 'hollywood-franchises') {
      return [...list].sort((a, b) => {
        if ((a.franchise || '') !== (b.franchise || '')) return 0;
        return (a.franchiseOrder || 999) - (b.franchiseOrder || 999);
      });
    }
    return list;
  }, [movies, searchQuery, activePage, mediaFilter, exploreCategory, watchlist]);

  const navigateTo = (page: ActivePage, categoryFilter = 'all', nextMediaFilter: MediaFilter = 'all') => {
    setActivePage(page);
    setExploreCategory(categoryFilter);
    setMediaFilter(nextMediaFilter);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#06060a] text-zinc-100 flex flex-col">
      {/* Sticky Top Navigation Bar (Strict 3-zone layout) */}
      <header className="fixed top-0 inset-x-0 z-30 h-16 bg-[#06060a]/80 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="cursor-pointer focus:outline-none"
            aria-label="SENGRATV Home"
          >
            <BrandLogo />
          </button>

          {/* Zone 2: Primary Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {[
              { id: 'home', label: 'Home' },
              { id: 'catalog', label: 'Movies & All' },
              { id: 'tv-shows', label: 'TV Shows' },
              { id: 'anime', label: 'Anime' },
              { id: 'watchlist', label: 'Watchlist' },
            ].map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id as ActivePage)}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-white border-rose-500'
                      : 'text-zinc-400 border-transparent hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Actions & Account */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search catalog"
              className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setReadNotifIds(notifications.map((n) => n.id));
                }}
                aria-label="New release notifications"
                className="relative p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[#0c0c14]/95 backdrop-blur-xl border border-white/15 p-3 shadow-2xl z-40">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
                    <span className="text-xs font-semibold text-white">New Release Alerts</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-4 text-center">No new notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            const found = movies.find((m) => m.id === n.movieId);
                            if (found) setSelectedMovie(found);
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-white">{n.title}</p>
                          <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigateTo('admin')}
              aria-label="Admin Dashboard"
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'admin'
                  ? 'bg-purple-600/30 border-purple-500 text-white'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-zinc-200'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-purple-400" />
              Admin
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[96px] truncate">{user.name}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserIcon className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg text-zinc-200 hover:bg-white/10 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Expandable Search Drawer */}
        {searchOpen && (
          <div className="bg-[#090910]/95 backdrop-blur-xl border-b border-white/10 px-4 sm:px-8 lg:px-12 py-3">
            <div className="max-w-[1440px] mx-auto flex items-center gap-3">
              <Search className="w-4 h-4 text-rose-400 shrink-0" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activePage === 'home' && e.target.value.trim()) {
                    setActivePage('catalog');
                  }
                }}
                placeholder="Search movies, series, Hindi dubbed, South Indian, anime, genres..."
                className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="p-1.5 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-[#0a0a12]/98 backdrop-blur-xl border-b border-white/10 px-5 py-4 space-y-2">
            {[
              { id: 'home', label: 'Home' },
              { id: 'catalog', label: 'Movies, Shows & Anime' },
              { id: 'tv-shows', label: 'TV Shows & Web Series' },
              { id: 'anime', label: 'Anime Hindi Dubbed' },
              { id: 'watchlist', label: 'My Watchlist' },
              { id: 'profile', label: 'Profile & History' },
              { id: 'admin', label: 'Admin Studio' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id as ActivePage)}
                className={`block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                  activePage === item.id
                    ? 'bg-gradient-to-r from-rose-600/30 to-purple-600/30 text-white'
                    : 'text-zinc-300 hover:bg-white/5'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1">
        {loading ? (
          <div className="pt-24 max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 space-y-8">
            <div className="w-full h-[55vh] rounded-2xl bg-white/[0.04] animate-pulse" />
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] rounded-xl bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div className="pt-32 max-w-md mx-auto px-5 text-center space-y-4">
            <p className="text-sm text-rose-300">{loadError}</p>
            <button
              type="button"
              onClick={fetchCatalog}
              className="px-5 py-2.5 rounded-lg bg-rose-600 text-white text-sm font-semibold cursor-pointer"
            >
              Retry Loading
            </button>
          </div>
        ) : activePage === 'admin' ? (
          <AdminDashboard
            adminToken={adminToken}
            onSetAdminToken={setAdminToken}
            onCatalogUpdated={fetchCatalog}
            initialEditMovie={pendingAdminEditMovie}
            onClearInitialEdit={() => setPendingAdminEditMovie(null)}
          />
        ) : activePage === 'profile' ? (
          <ProfileView
            user={user}
            authToken={authToken}
            movies={movies}
            watchlist={watchlist}
            watchHistory={watchHistory}
            onOpenAuth={() => setShowAuthModal(true)}
            onUpdateUser={setUser}
            onLogout={handleLogout}
            onSelectMovie={setSelectedMovie}
            onPlayMovie={(m) => handlePlayMovie(m)}
            onToggleWatchlist={handleToggleWatchlist}
            onRemoveHistory={handleRemoveHistory}
          />
        ) : activePage === 'home' && !searchQuery.trim() ? (
          <div className="pb-14">
            <HeroSlider
              movies={movies}
              watchlist={watchlist}
              onPlay={(m) => handlePlayMovie(m)}
              onTrailer={handlePlayTrailer}
              onDetails={setSelectedMovie}
              onToggleWatchlist={handleToggleWatchlist}
            />

            <div className="-mt-6 relative z-10 space-y-2">
              {continueWatchingMovies.length > 0 && (
                <MovieRow
                  title="Continue Watching"
                  subtitle="Pick up right where you paused"
                  movies={continueWatchingMovies}
                  watchlist={watchlist}
                  historyMap={historyMap}
                  onSelectMovie={setSelectedMovie}
                  onPlayMovie={(m) => handlePlayMovie(m)}
                  onToggleWatchlist={handleToggleWatchlist}
                />
              )}

              {hollywoodFranchiseList.length > 0 && (
                <div className="pt-2">
                  <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12">
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                      <button
                        type="button"
                        onClick={() => setSelectedFranchise('All')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
                          selectedFranchise === 'All'
                            ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                            : 'bg-white/[0.05] text-zinc-300 hover:text-white'
                        }`}
                      >
                        All Franchises
                      </button>
                      {hollywoodFranchiseList.map((fr) => (
                        <button
                          key={fr}
                          type="button"
                          onClick={() => setSelectedFranchise(fr)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
                            selectedFranchise === fr
                              ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                              : 'bg-white/[0.05] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {fr}
                        </button>
                      ))}
                    </div>
                  </div>
                  <MovieRow
                    title={
                      selectedFranchise === 'All'
                        ? 'Popular Hollywood Movies'
                        : `${selectedFranchise} Collection (In Order)`
                    }
                    subtitle="Franchise sagas organized chronologically · Official Hindi dubbed availability noted"
                    movies={hollywoodFranchiseMovies}
                    watchlist={watchlist}
                    historyMap={historyMap}
                    onSelectMovie={setSelectedMovie}
                    onPlayMovie={(m) => handlePlayMovie(m)}
                    onToggleWatchlist={handleToggleWatchlist}
                    onSeeAll={() => navigateTo('catalog', 'hollywood-franchises', 'movie')}
                  />
                </div>
              )}

              <MovieRow
                title="Avengers & Marvel Movies"
                subtitle="Earth’s Mightiest Heroes & Marvel Cinematic Universe releases"
                movies={byCategory('marvel-avengers')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'marvel-avengers', 'movie')}
              />

              <MovieRow
                title="Hollywood Movies"
                subtitle="Popular global releases, blockbusters & official ratings"
                movies={byCategory('hollywood-movies')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'hollywood-movies', 'movie')}
              />

              <MovieRow
                title="Popular Web Series"
                subtitle="Global hits with complete multi-season episode guides"
                movies={byCategory('popular-web-series')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('tv-shows', 'popular-web-series')}
              />

              <MovieRow
                title="Indian Web Series"
                subtitle="Mirzapur, Panchayat, The Family Man, Asur, Farzi, Special OPS, Scam 1992 & Sacred Games"
                movies={byCategory('indian-web-series')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('tv-shows', 'indian-web-series')}
              />

              <MovieRow
                title="Latest Movies"
                movies={byCategory('latest')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'latest')}
              />

              <MovieRow
                title="Recently Added Movies"
                subtitle="Newly approved releases on SENGRATV"
                movies={byCategory('recently-added')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'recently-added')}
              />

              <MovieRow
                title="Trending Movies"
                movies={byCategory('trending')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'trending')}
              />

              <MovieRow
                title="TV Shows"
                subtitle="Bingeable drama, crime, sci-fi & comedy series"
                movies={byCategory('tv-shows')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('tv-shows', 'tv-shows')}
              />

              <MovieRow
                title="Anime Hindi Dubbed"
                subtitle="Anime series & theatrical films dubbed in Hindi & Japanese"
                movies={byCategory('anime-hindi')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('anime', 'anime-hindi')}
              />

              <MovieRow
                title="Hindi Dubbed Movies"
                movies={byCategory('hindi-dubbed')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'hindi-dubbed')}
              />

              <MovieRow
                title="South Indian Hindi Dubbed Movies"
                movies={byCategory('south-indian-hindi')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'south-indian-hindi')}
              />

              <MovieRow
                title="Hollywood Hindi Dubbed Movies"
                movies={byCategory('hollywood-hindi')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'hollywood-hindi')}
              />

              <MovieRow
                title="Bollywood Movies"
                movies={byCategory('bollywood')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('catalog', 'bollywood')}
              />

              <MovieRow
                title="Web Series"
                subtitle="Multi-episode originals with next-episode streaming"
                movies={byCategory('web-series')}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
                onSeeAll={() => navigateTo('tv-shows', 'web-series')}
              />

              {categories
                .filter(
                  (c) =>
                    ![
                      'marvel-avengers',
                      'hollywood-movies',
                      'hollywood-franchises',
                      'popular-web-series',
                      'indian-web-series',
                      'latest',
                      'recently-added',
                      'trending',
                      'tv-shows',
                      'anime-hindi',
                      'hindi-dubbed',
                      'south-indian-hindi',
                      'hollywood-hindi',
                      'bollywood',
                      'web-series',
                    ].includes(c.slug)
                )
                .map((customCat) => (
                  <MovieRow
                    key={customCat.id}
                    title={customCat.name}
                    subtitle={customCat.description}
                    movies={byCategory(customCat.slug)}
                    watchlist={watchlist}
                    historyMap={historyMap}
                    onSelectMovie={setSelectedMovie}
                    onPlayMovie={(m) => handlePlayMovie(m)}
                    onToggleWatchlist={handleToggleWatchlist}
                    onSeeAll={() => navigateTo('catalog', customCat.slug)}
                  />
                ))}

              <MovieRow
                title="Recommended For You"
                subtitle="Tailored from your watchlist and viewing preferences"
                movies={recommendedMovies}
                watchlist={watchlist}
                historyMap={historyMap}
                onSelectMovie={setSelectedMovie}
                onPlayMovie={(m) => handlePlayMovie(m)}
                onToggleWatchlist={handleToggleWatchlist}
              />
            </div>
          </div>
        ) : (
          /* Filtered Catalog Grid (Movies, TV Shows, Anime, Watchlist, Search) */
          <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 pt-24 pb-16 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {searchQuery.trim()
                    ? `Results for "${searchQuery}"`
                    : activePage === 'catalog'
                    ? 'Movies, TV Shows & Anime'
                    : activePage === 'tv-shows'
                    ? 'TV Shows & Web Series'
                    : activePage === 'anime'
                    ? 'Anime Hindi Dubbed'
                    : 'My Watchlist'}
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  {searchResults.length} {searchResults.length === 1 ? 'title' : 'titles'} available in HD & 4K
                </p>
              </div>

              {activePage === 'catalog' && (
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10 w-fit">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'movie', label: 'Movies' },
                    { id: 'tv-shows', label: 'TV Shows' },
                    { id: 'anime', label: 'Anime' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMediaFilter(tab.id as MediaFilter)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                        mediaFilter === tab.id
                          ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Category Filter Tabs */}
            {activePage !== 'watchlist' && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setExploreCategory('all')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
                    exploreCategory === 'all'
                      ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                      : 'bg-white/[0.05] text-zinc-300 hover:text-white'
                  }`}
                >
                  All Releases
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setExploreCategory(cat.slug)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
                      exploreCategory === cat.slug
                        ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                        : 'bg-white/[0.05] text-zinc-300 hover:text-white'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            {searchResults.length === 0 ? (
              <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-12 text-center space-y-3">
                <p className="text-sm text-zinc-300">No titles matched your selection.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setExploreCategory('all');
                    if (activePage === 'watchlist') navigateTo('home');
                  }}
                  className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
                {searchResults.map((movie) => {
                  const hasStream = Boolean(movie.videoUrl && movie.videoUrl.trim().length > 0);
                  return (
                    <article key={movie.id} className="group flex flex-col">
                      <div
                        onClick={() => setSelectedMovie(movie)}
                        className="relative aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 border border-white/10 group-hover:border-rose-500/50 transition-all cursor-pointer"
                      >
                        <PosterVisual
                          src={movie.posterUrl}
                          title={movie.title}
                          year={movie.releaseYear}
                          genre={movie.genres[0]}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                        {hasStream ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayMovie(movie);
                            }}
                            aria-label={`Play ${movie.title}`}
                            className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-gradient-to-r from-rose-600 to-purple-600 text-white flex items-center justify-center shadow-lg opacity-95 group-hover:scale-110 transition-transform cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMovie(movie);
                            }}
                            aria-label={`View details for ${movie.title}`}
                            className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/75 border border-white/20 text-zinc-200 flex items-center justify-center shadow-lg opacity-90 group-hover:border-rose-400 transition-colors cursor-pointer"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedMovie(movie)}
                        className="mt-2 text-left text-sm font-semibold text-white hover:text-rose-400 truncate cursor-pointer"
                      >
                        {movie.title}
                      </button>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {movie.franchiseOrder ? (
                          <>
                            <span className="text-rose-400/90 font-medium">Part {movie.franchiseOrder}</span>
                            <span aria-hidden="true"> · </span>
                          </>
                        ) : movie.type === 'series' && movie.seasonsCount ? (
                          <>
                            <span className="text-purple-300 font-medium">{movie.seasonsCount} Seasons</span>
                            <span aria-hidden="true"> · </span>
                          </>
                        ) : null}
                        <span className="font-mono-nums">{movie.releaseYear}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{movie.languages[0]}</span>
                      </p>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Live TMDB Metadata Search Results */}
            {searchQuery.trim().length >= 2 && (tmdbSearching || tmdbSearchResults.length > 0) && (
              <div className="pt-8 border-t border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                      Discover via TMDB Official Registry
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Official posters, release dates, ratings & descriptions · Licensed stream URLs must be added separately
                    </p>
                  </div>
                  {tmdbSearching && <span className="text-xs text-purple-300">Searching TMDB...</span>}
                </div>

                {tmdbSearchResults.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
                    {tmdbSearchResults.map((item) => (
                      <article key={item.id} className="group flex flex-col">
                        <div
                          onClick={() => setSelectedMovie(item)}
                          className="relative aspect-[3/4] rounded-xl overflow-hidden bg-zinc-900 border border-white/10 group-hover:border-purple-500/50 transition-all cursor-pointer"
                        >
                          <PosterVisual
                            src={item.posterUrl}
                            title={item.title}
                            year={item.releaseYear}
                            genre={item.genres[0]}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-mono-nums text-amber-300">
                            ★ {item.imdbScore.toFixed(1)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedMovie(item)}
                          className="mt-2 text-left text-sm font-semibold text-white hover:text-purple-300 truncate cursor-pointer"
                        >
                          {item.title}
                        </button>
                        <p className="text-[11px] text-zinc-400 truncate">
                          <span className="font-mono-nums">{item.releaseDate || item.releaseYear}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{item.languages[0]}</span>
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-white/[0.08] bg-[#050508] py-10 px-5 sm:px-8 lg:px-12">
        <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <BrandLogo />
            <p className="text-xs text-zinc-400">Entertainment Without Limits. Licensed HTML5 & HLS Cinema Streaming.</p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-zinc-400">
            <button type="button" onClick={() => navigateTo('home')} className="hover:text-white cursor-pointer">
              Home
            </button>
            <button type="button" onClick={() => navigateTo('catalog')} className="hover:text-white cursor-pointer">
              Movies & All
            </button>
            <button type="button" onClick={() => navigateTo('tv-shows')} className="hover:text-white cursor-pointer">
              TV Shows
            </button>
            <button type="button" onClick={() => navigateTo('anime')} className="hover:text-white cursor-pointer">
              Anime
            </button>
            <button type="button" onClick={() => navigateTo('profile')} className="hover:text-white cursor-pointer">
              Profile & History
            </button>
            <button type="button" onClick={() => navigateTo('admin')} className="hover:text-white cursor-pointer">
              Admin Studio
            </button>
          </div>

          <p className="text-xs text-zinc-500">
            © {new Date().getFullYear()} SENGRATV. All authorized media rights respected.
          </p>
        </div>
      </footer>

      {/* Movie Details Modal */}
      {selectedMovie && (
        <MovieDetailsModal
          movie={selectedMovie}
          allMovies={movies}
          watchlist={watchlist}
          history={historyMap.get(selectedMovie.id)}
          onClose={() => setSelectedMovie(null)}
          onPlay={handlePlayMovie}
          onTrailer={handlePlayTrailer}
          onToggleWatchlist={handleToggleWatchlist}
          onSelectRelated={(m) => setSelectedMovie(m)}
          onOpenAdminEdit={(m) => {
            setSelectedMovie(null);
            setPendingAdminEditMovie(m);
            navigateTo('admin');
          }}
        />
      )}

      {/* Advanced Video Player Modal */}
      {playerState && (
        <VideoPlayerModal
          movie={playerState.movie}
          initialEpisode={playerState.episode}
          initialHistory={historyMap.get(playerState.movie.id)}
          isTrailer={playerState.isTrailer}
          onClose={() => setPlayerState(null)}
          onSelectEpisode={(ep) =>
            setPlayerState((prev) => (prev ? { ...prev, episode: ep } : null))
          }
          onProgressUpdate={handleProgressUpdate}
        />
      )}

      {/* Auth Modal */}
      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={({ token, user: signedInUser, watchlist: wl, watchHistory: wh }) => {
            setAuthToken(token);
            setUser(signedInUser);
            setWatchlist(wl);
            setWatchHistory(wh);
          }}
        />
      )}
    </div>
  );
}

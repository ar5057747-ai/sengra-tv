import crypto from 'node:crypto';
import type { CategorySlug, Episode, MovieItem } from '../src/types/ott.ts';

const TMDB_API_BASE = 'https://api.themoviedb.org/3';
export const TMDB_POSTER_BASE = 'https://image.tmdb.org/t/p/w500';
export const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280';

export type TmdbSyncScope =
  | 'all'
  | 'popular'
  | 'latest'
  | 'marvel'
  | 'series'
  | 'bollywood'
  | 'hollywood';

const MOVIE_GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

const TV_GENRE_MAP: Record<number, string> = {
  10759: 'Action & Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  10762: 'Kids',
  9648: 'Mystery',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics',
  37: 'Western',
};

const LANGUAGE_NAME_MAP: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ta: 'Tamil',
  te: 'Telugu',
  ml: 'Malayalam',
  kn: 'Kannada',
  bn: 'Bengali',
  mr: 'Marathi',
  pa: 'Punjabi',
  ja: 'Japanese',
  ko: 'Korean',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  zh: 'Chinese',
  ru: 'Russian',
  pt: 'Portuguese',
  th: 'Thai',
  tr: 'Turkish',
};

function getTmdbKey(): string {
  return (process.env.TMDB_API_KEY || '').trim();
}

export function isTmdbConfigured(): boolean {
  return getTmdbKey().length > 0;
}

function mapLanguageCode(code?: string): string {
  if (!code) return 'English';
  const normalized = code.toLowerCase();
  return LANGUAGE_NAME_MAP[normalized] || normalized.toUpperCase();
}

function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
}

async function tmdbFetch<T>(endpoint: string, params: Record<string, string> = {}): Promise<T> {
  const apiKey = getTmdbKey();
  if (!apiKey) {
    throw new Error('TMDB_API_KEY is not configured on the server.');
  }

  const url = new URL(`${TMDB_API_BASE}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, v);
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  // Support both TMDB v4 Read Access Token (JWT) and v3 API Key transparently
  if (apiKey.startsWith('eyJ') || apiKey.length > 48) {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    url.searchParams.set('api_key', apiKey);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url.toString(), { headers, signal: controller.signal });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('TMDB authentication failed. Verify TMDB_API_KEY in server Secrets.');
      }
      throw new Error(`TMDB request failed with status ${res.status}.`);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('TMDB API request timed out.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

interface TmdbListEntry {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
  original_language?: string;
  media_type?: 'movie' | 'tv' | 'person';
  adult?: boolean;
}

interface TmdbMovieDetail {
  id: number;
  title?: string;
  tagline?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  runtime?: number;
  vote_average?: number;
  original_language?: string;
  spoken_languages?: Array<{ iso_639_1: string; english_name?: string; name?: string }>;
  genres?: Array<{ id: number; name: string }>;
  belongs_to_collection?: { id: number; name: string } | null;
  translations?: {
    translations?: Array<{ iso_639_1: string; english_name?: string }>;
  };
  release_dates?: {
    results?: Array<{
      iso_3166_1: string;
      release_dates?: Array<{ certification?: string }>;
    }>;
  };
}

interface TmdbTvDetail {
  id: number;
  name?: string;
  tagline?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  first_air_date?: string;
  episode_run_time?: number[];
  vote_average?: number;
  original_language?: string;
  number_of_seasons?: number;
  spoken_languages?: Array<{ iso_639_1: string; english_name?: string; name?: string }>;
  languages?: string[];
  genres?: Array<{ id: number; name: string }>;
  translations?: {
    translations?: Array<{ iso_639_1: string; english_name?: string }>;
  };
  content_ratings?: {
    results?: Array<{ iso_3166_1: string; rating?: string }>;
  };
}

interface TmdbSeasonResponse {
  episodes?: Array<{
    id: number;
    episode_number: number;
    season_number: number;
    name?: string;
    overview?: string;
    runtime?: number;
    still_path?: string | null;
  }>;
}

function extractMovieCertification(detail?: TmdbMovieDetail): string {
  const results = detail?.release_dates?.results || [];
  const inEntry = results.find((r) => r.iso_3166_1 === 'IN');
  const usEntry = results.find((r) => r.iso_3166_1 === 'US');
  const cert =
    inEntry?.release_dates?.find((d) => d.certification)?.certification ||
    usEntry?.release_dates?.find((d) => d.certification)?.certification;
  if (cert) {
    if (cert === 'UA' || cert === 'U/A') return 'UA 13+';
    return cert;
  }
  return 'UA 13+';
}

function extractTvCertification(detail?: TmdbTvDetail): string {
  const results = detail?.content_ratings?.results || [];
  const inEntry = results.find((r) => r.iso_3166_1 === 'IN');
  const usEntry = results.find((r) => r.iso_3166_1 === 'US');
  const rating = inEntry?.rating || usEntry?.rating;
  return rating || 'UA 16+';
}

function buildLanguageList(
  originalLangCode: string | undefined,
  spoken?: Array<{ iso_639_1: string; english_name?: string }>,
  translations?: Array<{ iso_639_1: string; english_name?: string }>
): string[] {
  const langs: string[] = [];
  const addLang = (label: string) => {
    if (label && !langs.includes(label)) langs.push(label);
  };

  const orig = mapLanguageCode(originalLangCode);
  addLang(orig);

  if (spoken) {
    for (const s of spoken) {
      addLang(s.english_name || mapLanguageCode(s.iso_639_1));
    }
  }

  // Highlight Hindi / English metadata availability from TMDB translations
  if (translations) {
    const hasHindi = translations.some((t) => t.iso_639_1 === 'hi');
    const hasEnglish = translations.some((t) => t.iso_639_1 === 'en');
    if (hasHindi && orig !== 'Hindi') {
      addLang('Hindi');
    }
    if (hasEnglish && orig !== 'English') {
      addLang('English');
    }
  }

  return langs.length > 0 ? langs.slice(0, 5) : ['English'];
}

export function mapTmdbBasicToMovieItem(
  entry: TmdbListEntry,
  mediaType: 'movie' | 'tv',
  extraCategories: CategorySlug[],
  franchiseName?: string,
  franchiseOrder?: number
): MovieItem | null {
  const title = ((mediaType === 'tv' ? entry.name : entry.title || entry.name) || '').trim();
  if (!title || !entry.poster_path) return null;

  const rawDate = (mediaType === 'tv' ? entry.first_air_date : entry.release_date) || '';
  const yearMatch = /^(\d{4})/.exec(rawDate);
  const releaseYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();

  const genreMap = mediaType === 'tv' ? TV_GENRE_MAP : MOVIE_GENRE_MAP;
  const genres =
    entry.genre_ids && entry.genre_ids.length > 0
      ? entry.genre_ids.map((id) => genreMap[id]).filter(Boolean)
      : [mediaType === 'tv' ? 'Drama' : 'Cinema'];

  const origLangCode = (entry.original_language || 'en').toLowerCase();
  const origLang = mapLanguageCode(origLangCode);
  const cats = new Set<CategorySlug>(extraCategories);

  if (origLangCode === 'hi') {
    cats.add(mediaType === 'tv' ? 'indian-web-series' : 'bollywood');
  } else if (origLangCode === 'en') {
    if (mediaType === 'movie') cats.add('hollywood-movies');
  } else if (origLangCode === 'ja' && genres.includes('Animation')) {
    cats.add('anime-hindi');
  }

  if (mediaType === 'tv') {
    cats.add('popular-web-series');
    cats.add('web-series');
    cats.add('tv-shows');
  }

  const posterUrl = `${TMDB_POSTER_BASE}${entry.poster_path}`;
  const backdropUrl = entry.backdrop_path
    ? `${TMDB_BACKDROP_BASE}${entry.backdrop_path}`
    : posterUrl;

  const score =
    typeof entry.vote_average === 'number' && entry.vote_average > 0
      ? Math.round(entry.vote_average * 10) / 10
      : 7.5;

  const now = new Date().toISOString();
  const id = `tmdb-${mediaType}-${entry.id}`;

  return {
    id,
    title,
    tagline: franchiseName ? `${franchiseName} · Official TMDB Metadata` : 'Official TMDB Catalog Entry',
    type: mediaType === 'tv' ? 'series' : 'movie',
    releaseYear,
    releaseDate: rawDate || undefined,
    durationMinutes: mediaType === 'tv' ? 45 : 120,
    genres: genres.length > 0 ? genres : ['Drama'],
    categories: Array.from(cats),
    languages: origLang === 'Hindi' ? ['Hindi'] : [origLang, 'English'].filter((v, i, a) => a.indexOf(v) === i),
    qualities: ['1080p', '4K'],
    rating: entry.adult ? 'A (18+)' : 'UA 13+',
    imdbScore: score,
    description:
      (entry.overview || '').trim() ||
      `${title} (${releaseYear}) official metadata retrieved from The Movie Database (TMDB).`,
    posterUrl,
    backdropUrl,
    trailerUrl: '',
    videoUrl: '',
    videoType: 'mp4',
    qualitySources: [],
    audioTracks: [
      {
        id: `aud-${origLangCode}`,
        language: origLang,
        label: `${origLang} (Original)`,
        isHindiDub: origLangCode === 'hi',
      },
    ],
    subtitleTracks: [
      { id: 'sub-en', language: 'English', srclang: 'en', label: 'English', url: `/api/subtitles/${id}/en.vtt` },
      { id: 'sub-hi', language: 'Hindi', srclang: 'hi', label: 'Hindi (हिन्दी)', url: `/api/subtitles/${id}/hi.vtt` },
    ],
    franchise: franchiseName,
    franchiseOrder,
    tmdbId: entry.id,
    tmdbMediaType: mediaType,
    metadataSource: 'tmdb',
    featured: false,
    status: 'published',
    licenseSource: 'TMDB Official Metadata · Licensed Stream Pending',
    createdAt: now,
    updatedAt: now,
  };
}

export async function fetchTmdbDetailedItem(
  tmdbId: number,
  mediaType: 'movie' | 'tv',
  extraCategories: CategorySlug[] = ['latest', 'recently-added'],
  franchiseName?: string,
  franchiseOrder?: number
): Promise<MovieItem | null> {
  const now = new Date().toISOString();
  const id = `tmdb-${mediaType}-${tmdbId}`;

  if (mediaType === 'movie') {
    const detail = await tmdbFetch<TmdbMovieDetail>(`/movie/${tmdbId}`, {
      language: 'en-US',
      append_to_response: 'translations,release_dates',
    });
    if (!detail.title || !detail.poster_path) return null;

    const rawDate = detail.release_date || '';
    const yearMatch = /^(\d{4})/.exec(rawDate);
    const releaseYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
    const origLangCode = (detail.original_language || 'en').toLowerCase();
    const languages = buildLanguageList(
      origLangCode,
      detail.spoken_languages,
      detail.translations?.translations
    );
    const genres = detail.genres?.map((g) => g.name).filter(Boolean) || ['Drama'];

    const cats = new Set<CategorySlug>(extraCategories);
    if (origLangCode === 'hi') cats.add('bollywood');
    if (origLangCode === 'en') cats.add('hollywood-movies');
    if (languages.some((l) => l.toLowerCase().includes('hindi')) && origLangCode !== 'hi') {
      cats.add(origLangCode === 'en' ? 'hollywood-hindi' : 'hindi-dubbed');
    }
    if (genres.includes('Animation') && origLangCode === 'ja') {
      cats.add('anime-hindi');
    }

    const detectedFranchise =
      franchiseName ||
      (detail.belongs_to_collection?.name
        ? detail.belongs_to_collection.name.replace(/\s+Collection$/i, '')
        : undefined);
    if (
      detectedFranchise &&
      /avengers|marvel|iron man|thor|captain america|spider-man|guardians|doctor strange/i.test(
        `${detectedFranchise} ${detail.title}`
      )
    ) {
      cats.add('marvel-avengers');
      cats.add('hollywood-franchises');
    }

    const posterUrl = `${TMDB_POSTER_BASE}${detail.poster_path}`;
    const backdropUrl = detail.backdrop_path
      ? `${TMDB_BACKDROP_BASE}${detail.backdrop_path}`
      : posterUrl;

    return {
      id,
      title: detail.title.trim(),
      tagline: detail.tagline?.trim() || `${releaseYear} Feature Release`,
      type: 'movie',
      releaseYear,
      releaseDate: rawDate || undefined,
      durationMinutes: detail.runtime && detail.runtime > 0 ? detail.runtime : 120,
      genres,
      categories: Array.from(cats),
      languages,
      qualities: ['1080p', '4K'],
      rating: extractMovieCertification(detail),
      imdbScore:
        typeof detail.vote_average === 'number' && detail.vote_average > 0
          ? Math.round(detail.vote_average * 10) / 10
          : 7.6,
      description:
        (detail.overview || '').trim() ||
        `${detail.title} (${releaseYear}) official metadata from TMDB.`,
      posterUrl,
      backdropUrl,
      trailerUrl: '',
      videoUrl: '',
      videoType: 'mp4',
      qualitySources: [],
      audioTracks: languages.map((lang, idx) => ({
        id: `aud-${idx}-${slugifyId(lang)}`,
        language: lang,
        label: lang === mapLanguageCode(origLangCode) ? `${lang} (Original)` : `${lang} (Catalog Info)`,
        isHindiDub: lang.toLowerCase().includes('hindi') && origLangCode !== 'hi',
      })),
      subtitleTracks: [
        { id: 'sub-en', language: 'English', srclang: 'en', label: 'English', url: `/api/subtitles/${id}/en.vtt` },
        { id: 'sub-hi', language: 'Hindi', srclang: 'hi', label: 'Hindi (हिन्दी)', url: `/api/subtitles/${id}/hi.vtt` },
      ],
      franchise: detectedFranchise,
      franchiseOrder,
      tmdbId,
      tmdbMediaType: 'movie',
      metadataSource: 'tmdb',
      featured: false,
      status: 'published',
      licenseSource: 'TMDB Official Metadata · Licensed Stream Pending',
      createdAt: now,
      updatedAt: now,
    };
  }

  // TV Series
  const detail = await tmdbFetch<TmdbTvDetail>(`/tv/${tmdbId}`, {
    language: 'en-US',
    append_to_response: 'translations,content_ratings',
  });
  if (!detail.name || !detail.poster_path) return null;

  const rawDate = detail.first_air_date || '';
  const yearMatch = /^(\d{4})/.exec(rawDate);
  const releaseYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const origLangCode = (detail.original_language || 'en').toLowerCase();
  const languages = buildLanguageList(
    origLangCode,
    detail.spoken_languages,
    detail.translations?.translations
  );
  const genres = detail.genres?.map((g) => g.name).filter(Boolean) || ['Drama'];

  const cats = new Set<CategorySlug>([
    ...extraCategories,
    'popular-web-series',
    'web-series',
    'tv-shows',
  ]);
  if (origLangCode === 'hi') cats.add('indian-web-series');
  if (genres.includes('Animation') && origLangCode === 'ja') cats.add('anime-hindi');

  const posterUrl = `${TMDB_POSTER_BASE}${detail.poster_path}`;
  const backdropUrl = detail.backdrop_path
    ? `${TMDB_BACKDROP_BASE}${detail.backdrop_path}`
    : posterUrl;

  let episodes: Episode[] = [];
  try {
    const season1 = await tmdbFetch<TmdbSeasonResponse>(`/tv/${tmdbId}/season/1`, {
      language: 'en-US',
    });
    if (Array.isArray(season1.episodes)) {
      episodes = season1.episodes.slice(0, 24).map((ep) => ({
        id: `tmdb-tv-${tmdbId}-s${ep.season_number || 1}-e${ep.episode_number}`,
        season: ep.season_number || 1,
        episodeNumber: ep.episode_number,
        title: (ep.name || `Episode ${ep.episode_number}`).trim(),
        durationMinutes: ep.runtime && ep.runtime > 0 ? ep.runtime : detail.episode_run_time?.[0] || 45,
        description: (ep.overview || '').trim() || `Episode ${ep.episode_number} of ${detail.name}.`,
        thumbnailUrl: ep.still_path ? `${TMDB_POSTER_BASE}${ep.still_path}` : backdropUrl,
        videoUrl: '',
        videoType: 'mp4',
      }));
    }
  } catch {
    // Season details optional
  }

  return {
    id,
    title: detail.name.trim(),
    tagline: detail.tagline?.trim() || `${detail.number_of_seasons || 1} Seasons · Official Series Guide`,
    type: 'series',
    releaseYear,
    releaseDate: rawDate || undefined,
    durationMinutes: detail.episode_run_time?.[0] || 45,
    genres,
    categories: Array.from(cats),
    languages,
    qualities: ['1080p', '4K'],
    rating: extractTvCertification(detail),
    imdbScore:
      typeof detail.vote_average === 'number' && detail.vote_average > 0
        ? Math.round(detail.vote_average * 10) / 10
        : 8.0,
    description:
      (detail.overview || '').trim() ||
      `${detail.name} (${releaseYear}) official series metadata from TMDB.`,
    posterUrl,
    backdropUrl,
    trailerUrl: '',
    videoUrl: '',
    videoType: 'mp4',
    qualitySources: [],
    audioTracks: languages.map((lang, idx) => ({
      id: `aud-${idx}-${slugifyId(lang)}`,
      language: lang,
      label: lang === mapLanguageCode(origLangCode) ? `${lang} (Original)` : `${lang} (Catalog Info)`,
      isHindiDub: lang.toLowerCase().includes('hindi') && origLangCode !== 'hi',
    })),
    subtitleTracks: [
      { id: 'sub-en', language: 'English', srclang: 'en', label: 'English', url: `/api/subtitles/${id}/en.vtt` },
      { id: 'sub-hi', language: 'Hindi', srclang: 'hi', label: 'Hindi (हिन्दी)', url: `/api/subtitles/${id}/hi.vtt` },
    ],
    seasonsCount: detail.number_of_seasons || 1,
    episodes: episodes.length > 0 ? episodes : undefined,
    tmdbId,
    tmdbMediaType: 'tv',
    metadataSource: 'tmdb',
    featured: false,
    status: 'published',
    licenseSource: 'TMDB Official Metadata · Licensed Stream Pending',
    createdAt: now,
    updatedAt: now,
  };
}

export async function searchTmdbMulti(query: string): Promise<MovieItem[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await tmdbFetch<{ results?: TmdbListEntry[] }>('/search/multi', {
    query: q,
    language: 'en-US',
    include_adult: 'false',
    page: '1',
  });

  const items: MovieItem[] = [];
  for (const entry of res.results || []) {
    if (entry.media_type !== 'movie' && entry.media_type !== 'tv') continue;
    const mapped = mapTmdbBasicToMovieItem(entry, entry.media_type, ['recently-added']);
    if (mapped) items.push(mapped);
    if (items.length >= 18) break;
  }
  return items;
}

export async function fetchTmdbCollectionByScope(scope: TmdbSyncScope): Promise<MovieItem[]> {
  const scopesToRun: Array<Exclude<TmdbSyncScope, 'all'>> =
    scope === 'all'
      ? ['popular', 'latest', 'marvel', 'series', 'bollywood', 'hollywood']
      : [scope];

  const collected = new Map<string, MovieItem>();

  const upsertCollected = (item: MovieItem | null) => {
    if (!item) return;
    const existing = collected.get(item.id);
    if (!existing) {
      collected.set(item.id, item);
      return;
    }
    const mergedCats = Array.from(new Set([...existing.categories, ...item.categories]));
    collected.set(item.id, {
      ...existing,
      categories: mergedCats,
      franchise: existing.franchise || item.franchise,
      franchiseOrder: existing.franchiseOrder ?? item.franchiseOrder,
    });
  };

  for (const s of scopesToRun) {
    if (s === 'popular') {
      const data = await tmdbFetch<{ results?: TmdbListEntry[] }>('/movie/popular', {
        language: 'en-US',
        page: '1',
      });
      for (const entry of (data.results || []).slice(0, 12)) {
        upsertCollected(mapTmdbBasicToMovieItem(entry, 'movie', ['trending', 'recently-added']));
      }
    } else if (s === 'latest') {
      const data = await tmdbFetch<{ results?: TmdbListEntry[] }>('/movie/now_playing', {
        language: 'en-US',
        page: '1',
      });
      for (const entry of (data.results || []).slice(0, 12)) {
        upsertCollected(mapTmdbBasicToMovieItem(entry, 'movie', ['latest', 'recently-added']));
      }
    } else if (s === 'marvel') {
      // Marvel Studios (company 420) + Avengers collection
      const [marvelDiscover, avengersSearch] = await Promise.all([
        tmdbFetch<{ results?: TmdbListEntry[] }>('/discover/movie', {
          with_companies: '420',
          sort_by: 'popularity.desc',
          language: 'en-US',
          page: '1',
        }),
        tmdbFetch<{ results?: TmdbListEntry[] }>('/search/movie', {
          query: 'Avengers',
          language: 'en-US',
          page: '1',
        }),
      ]);
      const combined = [...(avengersSearch.results || []).slice(0, 6), ...(marvelDiscover.results || []).slice(0, 14)];
      const sorted = combined.sort((a, b) => (a.release_date || '').localeCompare(b.release_date || ''));
      let orderIdx = 1;
      for (const entry of sorted) {
        const franchise = /avengers/i.test(entry.title || '') ? 'Avengers' : 'Marvel Cinematic Universe';
        upsertCollected(
          mapTmdbBasicToMovieItem(
            entry,
            'movie',
            ['marvel-avengers', 'hollywood-franchises', 'hollywood-movies', 'hollywood-hindi', 'hindi-dubbed'],
            franchise,
            orderIdx++
          )
        );
      }
    } else if (s === 'series') {
      const [popTv, hindiTv] = await Promise.all([
        tmdbFetch<{ results?: TmdbListEntry[] }>('/tv/popular', {
          language: 'en-US',
          page: '1',
        }),
        tmdbFetch<{ results?: TmdbListEntry[] }>('/discover/tv', {
          with_original_language: 'hi',
          sort_by: 'popularity.desc',
          language: 'en-US',
          page: '1',
        }),
      ]);
      for (const entry of (popTv.results || []).slice(0, 12)) {
        upsertCollected(
          mapTmdbBasicToMovieItem(entry, 'tv', ['popular-web-series', 'web-series', 'tv-shows'])
        );
      }
      for (const entry of (hindiTv.results || []).slice(0, 8)) {
        upsertCollected(
          mapTmdbBasicToMovieItem(entry, 'tv', ['indian-web-series', 'popular-web-series', 'web-series', 'tv-shows'])
        );
      }
    } else if (s === 'bollywood') {
      const data = await tmdbFetch<{ results?: TmdbListEntry[] }>('/discover/movie', {
        with_original_language: 'hi',
        region: 'IN',
        sort_by: 'popularity.desc',
        language: 'en-US',
        page: '1',
      });
      for (const entry of (data.results || []).slice(0, 14)) {
        upsertCollected(mapTmdbBasicToMovieItem(entry, 'movie', ['bollywood', 'latest']));
      }
    } else if (s === 'hollywood') {
      const data = await tmdbFetch<{ results?: TmdbListEntry[] }>('/discover/movie', {
        with_original_language: 'en',
        sort_by: 'popularity.desc',
        language: 'en-US',
        page: '1',
      });
      for (const entry of (data.results || []).slice(0, 14)) {
        upsertCollected(
          mapTmdbBasicToMovieItem(entry, 'movie', ['hollywood-movies', 'hollywood-hindi', 'trending'])
        );
      }
    }
  }

  // Enrich up to 16 newly fetched items with detailed TMDB metadata (certification, spoken languages, runtime, seasons)
  const items = Array.from(collected.values());
  const enrichLimit = Math.min(items.length, 16);
  const enriched: MovieItem[] = [];
  for (let i = 0; i < items.length; i += 4) {
    const batch = items.slice(i, i + 4);
    const settled = await Promise.all(
      batch.map(async (item, idx) => {
        if (i + idx >= enrichLimit || !item.tmdbId || !item.tmdbMediaType) {
          return item;
        }
        try {
          const full = await fetchTmdbDetailedItem(
            item.tmdbId,
            item.tmdbMediaType,
            item.categories,
            item.franchise,
            item.franchiseOrder
          );
          if (!full) return item;
          return {
            ...full,
            categories: Array.from(new Set([...item.categories, ...full.categories])),
          };
        } catch {
          return item;
        }
      })
    );
    enriched.push(...settled);
  }

  return enriched;
}

export function mergeTmdbMovieIntoStore(
  movies: MovieItem[],
  incoming: MovieItem,
  options: { autoPublish?: boolean; deletedIds?: Set<string> } = {}
): { action: 'added' | 'updated' | 'skipped'; movie: MovieItem } {
  const { autoPublish = true, deletedIds } = options;

  if (deletedIds?.has(incoming.id)) {
    return { action: 'skipped', movie: incoming };
  }

  const normalizedIncoming = incoming.title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const existingIdx = movies.findIndex(
    (m) =>
      (m.tmdbId && incoming.tmdbId && m.tmdbId === incoming.tmdbId && m.tmdbMediaType === incoming.tmdbMediaType) ||
      m.id === incoming.id ||
      (m.title.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedIncoming &&
        Math.abs(m.releaseYear - incoming.releaseYear) <= 1 &&
        m.type === incoming.type)
  );

  if (existingIdx < 0) {
    const finalMovie: MovieItem = {
      ...incoming,
      status: autoPublish ? 'published' : 'pending_review',
    };
    movies.unshift(finalMovie);
    return { action: 'added', movie: finalMovie };
  }

  const existing = movies[existingIdx];
  // Never overwrite admin-attached licensed streams, trailers, subtitles, or manual custom posters
  const mergedCats = Array.from(new Set([...existing.categories, ...incoming.categories]));
  const mergedLangs = Array.from(new Set([...existing.languages, ...incoming.languages])).slice(0, 6);
  const keepCustomPoster = existing.posterUrl.startsWith('/uploads/') || existing.posterUrl.startsWith('/src/assets/');
  const keepCustomBackdrop =
    existing.backdropUrl.startsWith('/uploads/') || existing.backdropUrl.startsWith('/src/assets/');

  const updated: MovieItem = {
    ...existing,
    tmdbId: existing.tmdbId ?? incoming.tmdbId,
    tmdbMediaType: existing.tmdbMediaType ?? incoming.tmdbMediaType,
    releaseDate: existing.releaseDate ?? incoming.releaseDate,
    imdbScore: incoming.imdbScore || existing.imdbScore,
    description: existing.description.length > 40 ? existing.description : incoming.description,
    posterUrl: keepCustomPoster ? existing.posterUrl : incoming.posterUrl,
    backdropUrl: keepCustomBackdrop ? existing.backdropUrl : incoming.backdropUrl,
    categories: mergedCats,
    languages: mergedLangs,
    franchise: existing.franchise || incoming.franchise,
    franchiseOrder: existing.franchiseOrder ?? incoming.franchiseOrder,
    seasonsCount: existing.seasonsCount || incoming.seasonsCount,
    episodes:
      existing.episodes && existing.episodes.length > 0
        ? existing.episodes
        : incoming.episodes,
    metadataSource: existing.metadataSource || 'tmdb',
    updatedAt: new Date().toISOString(),
  };

  movies[existingIdx] = updated;
  return { action: 'updated', movie: updated };
}

export function makeUniqueId(title: string): string {
  return `tmdb-${slugifyId(title) || 'title'}-${crypto.randomBytes(2).toString('hex')}`;
}

export type MediaType = 'movie' | 'series';

export type CategorySlug =
  | 'latest'
  | 'recently-added'
  | 'trending'
  | 'marvel-avengers'
  | 'hollywood-movies'
  | 'hollywood-franchises'
  | 'popular-web-series'
  | 'indian-web-series'
  | 'hindi-dubbed'
  | 'south-indian-hindi'
  | 'hollywood-hindi'
  | 'bollywood'
  | 'web-series'
  | 'tv-shows'
  | 'anime-hindi';

export type VideoQuality = '480p' | '720p' | '1080p' | '4K';

export interface QualitySource {
  quality: VideoQuality;
  url: string;
  type: 'mp4' | 'hls';
}

export interface AudioTrack {
  id: string;
  language: string;
  label: string;
  isHindiDub?: boolean;
  streamUrl?: string;
}

export interface SubtitleTrack {
  id: string;
  language: string;
  srclang: string;
  label: string;
  url: string;
}

export interface Episode {
  id: string;
  season: number;
  episodeNumber: number;
  title: string;
  durationMinutes: number;
  description: string;
  thumbnailUrl: string;
  videoUrl: string;
  videoType: 'mp4' | 'hls';
  qualitySources?: QualitySource[];
  audioTracks?: AudioTrack[];
  subtitleTracks?: SubtitleTrack[];
}

export interface MovieItem {
  id: string;
  title: string;
  tagline?: string;
  type: MediaType;
  releaseYear: number;
  releaseDate?: string;
  durationMinutes: number;
  genres: string[];
  categories: CategorySlug[];
  languages: string[];
  qualities: VideoQuality[];
  rating: string;
  imdbScore: number;
  description: string;
  posterUrl: string;
  backdropUrl: string;
  trailerUrl: string;
  videoUrl: string;
  videoType: 'mp4' | 'hls';
  qualitySources: QualitySource[];
  audioTracks: AudioTrack[];
  subtitleTracks: SubtitleTrack[];
  episodes?: Episode[];
  franchise?: string;
  franchiseOrder?: number;
  seasonsCount?: number;
  tmdbId?: number;
  tmdbMediaType?: 'movie' | 'tv';
  metadataSource?: 'tmdb' | 'curated' | 'admin';
  featured: boolean;
  status: 'published' | 'pending_review' | 'rejected';
  licenseSource: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  order: number;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatarColor: string;
  createdAt: string;
}

export interface WatchHistoryEntry {
  movieId: string;
  episodeId?: string;
  progressSeconds: number;
  durationSeconds: number;
  lastWatchedAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  movieId?: string;
  createdAt: string;
}

export interface AdminStatus {
  hasEnvPasscode: boolean;
  isClaimed: boolean;
  tmdbConfigured?: boolean;
}

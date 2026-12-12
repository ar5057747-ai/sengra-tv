import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Edit3,
  Film,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminStatus,
  CategoryItem,
  CategorySlug,
  Episode,
  MovieItem,
  VideoQuality,
} from '../types/ott.ts';
import { PosterVisual } from './PosterVisual.tsx';

interface AdminDashboardProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onCatalogUpdated: () => Promise<void>;
  initialEditMovie?: MovieItem | null;
  onClearInitialEdit?: () => void;
}

type AudioMode = 'hindi-dubbed' | 'original' | 'both';
type StreamFilter = 'all' | 'playable' | 'pending';

const BUILTIN_CATEGORY_OPTIONS: Array<{ slug: CategorySlug; label: string }> = [
  { slug: 'marvel-avengers', label: 'Avengers & Marvel Movies' },
  { slug: 'hollywood-movies', label: 'Hollywood Movies' },
  { slug: 'hollywood-franchises', label: 'Popular Hollywood Franchises' },
  { slug: 'popular-web-series', label: 'Popular Web Series' },
  { slug: 'indian-web-series', label: 'Indian Web Series' },
  { slug: 'latest', label: 'Latest Releases' },
  { slug: 'recently-added', label: 'Recently Added' },
  { slug: 'trending', label: 'Trending & Popular' },
  { slug: 'tv-shows', label: 'TV Shows' },
  { slug: 'web-series', label: 'Web Series' },
  { slug: 'anime-hindi', label: 'Anime Hindi Dubbed' },
  { slug: 'hindi-dubbed', label: 'Hindi Dubbed' },
  { slug: 'south-indian-hindi', label: 'South Indian Hindi' },
  { slug: 'hollywood-hindi', label: 'Hollywood Hindi' },
  { slug: 'bollywood', label: 'Bollywood' },
];

const QUALITY_OPTIONS: VideoQuality[] = ['480p', '720p', '1080p', '4K'];
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

function validateImageFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const validExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  const validMime = !file.type || ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase());
  if (!validExt || !validMime) {
    return 'Unsupported file format. Please upload a JPG, JPEG, PNG, or WEBP image.';
  }
  if (file.size === 0) {
    return 'Selected image file is empty.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Image size must be 8 MB or smaller.';
  }
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file from device.'));
    reader.readAsDataURL(file);
  });
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminToken,
  onSetAdminToken,
  onCatalogUpdated,
  initialEditMovie,
  onClearInitialEdit,
}) => {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<'catalog' | 'sync' | 'categories'>('catalog');
  const [movies, setMovies] = useState<MovieItem[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [tmdbConfigured, setTmdbConfigured] = useState(false);
  const [lastTmdbSyncAt, setLastTmdbSyncAt] = useState<string | null>(null);
  const [tmdbAutoSyncEnabled, setTmdbAutoSyncEnabled] = useState(true);
  const [tmdbSyncingScope, setTmdbSyncingScope] = useState<string | null>(null);
  const [tmdbSearchQuery, setTmdbSearchQuery] = useState('');
  const [tmdbSearchLoading, setTmdbSearchLoading] = useState(false);
  const [tmdbResults, setTmdbResults] = useState<MovieItem[]>([]);
  const [tmdbImportingId, setTmdbImportingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [streamFilter, setStreamFilter] = useState<StreamFilter>('all');
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Add / Edit Movie Form State
  const [editingMovie, setEditingMovie] = useState<MovieItem | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [type, setType] = useState<'movie' | 'series'>('movie');
  const [releaseYear, setReleaseYear] = useState(new Date().getFullYear());
  const [durationMinutes, setDurationMinutes] = useState(125);
  const [genresText, setGenresText] = useState('Action, Thriller');
  const [selectedCategories, setSelectedCategories] = useState<CategorySlug[]>(['latest', 'recently-added']);
  const [languagesText, setLanguagesText] = useState('Hindi, English');
  const [audioMode, setAudioMode] = useState<AudioMode>('hindi-dubbed');
  const [qualities, setQualities] = useState<VideoQuality[]>(['720p', '1080p', '4K']);
  const [description, setDescription] = useState('');

  const [posterUrl, setPosterUrl] = useState('');
  const [posterPreviewError, setPosterPreviewError] = useState(false);
  const [uploadingPoster, setUploadingPoster] = useState(false);

  const [backdropUrl, setBackdropUrl] = useState('');
  const [bannerPreviewError, setBannerPreviewError] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const [videoUrl, setVideoUrl] = useState('');
  const [backupVideoUrl, setBackupVideoUrl] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoUploadPct, setVideoUploadPct] = useState(0);

  const [trailerUrl, setTrailerUrl] = useState('');
  const [uploadingTrailer, setUploadingTrailer] = useState(false);
  const [trailerUploadPct, setTrailerUploadPct] = useState(0);

  const [rating, setRating] = useState('UA 16+');
  const [hindiAudioUrl, setHindiAudioUrl] = useState('');
  const [subtitleUrl, setSubtitleUrl] = useState('');
  const [licenseSource, setLicenseSource] = useState('Official Catalog Metadata · Licensed Stream Pending');
  const [franchise, setFranchise] = useState('');
  const [franchiseOrder, setFranchiseOrder] = useState<string>('');
  const [featured, setFeatured] = useState(false);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [editTmdbMeta, setEditTmdbMeta] = useState<{
    tmdbId?: number;
    tmdbMediaType?: 'movie' | 'tv';
    releaseDate?: string;
    metadataSource?: 'tmdb' | 'curated' | 'admin';
  }>({});
  const [savingMovie, setSavingMovie] = useState(false);

  // Category Form State
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  useEffect(() => {
    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((d: AdminStatus) => setStatus(d))
      .catch(() => {});
  }, []);

  const loadAdminCatalog = async (token: string) => {
    const res = await fetch('/api/admin/catalog', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 || res.status === 403) {
      onSetAdminToken(null);
      return;
    }
    const data = await res.json();
    setMovies(data.movies || []);
    setCategories(data.categories || []);
    setLastSyncedAt(data.lastSyncedAt || null);
    setLastTmdbSyncAt(data.lastTmdbSyncAt || null);
    setTmdbConfigured(Boolean(data.tmdbConfigured));
    if (typeof data.tmdbAutoSyncEnabled === 'boolean') {
      setTmdbAutoSyncEnabled(data.tmdbAutoSyncEnabled);
    }
    setCatalogLoaded(true);
  };

  useEffect(() => {
    if (adminToken) {
      setCatalogLoaded(false);
      loadAdminCatalog(adminToken);
    } else {
      setCatalogLoaded(false);
    }
  }, [adminToken]);

  useEffect(() => {
    if (adminToken && catalogLoaded && initialEditMovie) {
      openEditForm(initialEditMovie);
      onClearInitialEdit?.();
    }
  }, [adminToken, catalogLoaded, initialEditMovie]);

  useEffect(() => {
    setPosterPreviewError(false);
  }, [posterUrl]);

  useEffect(() => {
    setBannerPreviewError(false);
  }, [backdropUrl]);

  const categoryOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of BUILTIN_CATEGORY_OPTIONS) {
      map.set(opt.slug, opt.label);
    }
    for (const cat of categories) {
      if (!map.has(cat.slug)) {
        map.set(cat.slug, cat.name);
      }
    }
    return Array.from(map.entries()).map(([slug, label]) => ({
      slug: slug as CategorySlug,
      label,
    }));
  }, [categories]);

  const handleClaimOrUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const needsClaim = status && !status.hasEnvPasscode && !status.isClaimed;
      const endpoint = needsClaim ? '/api/admin/claim' : '/api/admin/unlock';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Admin verification failed.');
      onSetAdminToken(data.adminToken);
      setPasscode('');
      if (needsClaim) {
        setStatus({ hasEnvPasscode: false, isClaimed: true });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to verify passcode.');
    } finally {
      setAuthLoading(false);
    }
  };

  const openCreateForm = () => {
    setEditingMovie(null);
    setFormError(null);
    setTitle('');
    setTagline('');
    setType('movie');
    setReleaseYear(new Date().getFullYear());
    setDurationMinutes(125);
    setGenresText('Action, Thriller');
    setSelectedCategories(['latest', 'recently-added']);
    setLanguagesText('Hindi (Dubbed), English');
    setAudioMode('hindi-dubbed');
    setQualities(['720p', '1080p', '4K']);
    setDescription('');
    setPosterUrl('');
    setPosterPreviewError(false);
    setBackdropUrl('');
    setBannerPreviewError(false);
    setVideoUrl('');
    setBackupVideoUrl('');
    setUploadingVideo(false);
    setVideoUploadPct(0);
    setTrailerUrl('');
    setUploadingTrailer(false);
    setTrailerUploadPct(0);
    setRating('UA 16+');
    setHindiAudioUrl('');
    setSubtitleUrl('');
    setLicenseSource('Official Catalog Metadata · Licensed Stream Pending');
    setFranchise('');
    setFranchiseOrder('');
    setFeatured(false);
    setEpisodes([]);
    setEditTmdbMeta({});
    setShowEditor(true);
  };

  const openEditForm = (m: MovieItem) => {
    const existsInDb = movies.some((existing) => existing.id === m.id);
    setEditingMovie(existsInDb ? m : null);
    setEditTmdbMeta({
      tmdbId: m.tmdbId,
      tmdbMediaType: m.tmdbMediaType,
      releaseDate: m.releaseDate,
      metadataSource: m.metadataSource,
    });
    setFormError(null);
    setTitle(m.title);
    setTagline(m.tagline || '');
    setType(m.type);
    setReleaseYear(m.releaseYear);
    setDurationMinutes(m.durationMinutes);
    setGenresText(m.genres.join(', '));
    setSelectedCategories(m.categories);
    setLanguagesText(m.languages.join(', '));

    const hasHindi = m.audioTracks.some((a) => a.isHindiDub) || m.categories.includes('hindi-dubbed');
    const hasOriginal = m.audioTracks.some((a) => !a.isHindiDub);
    setAudioMode(hasHindi && hasOriginal ? 'both' : hasHindi ? 'hindi-dubbed' : 'original');

    setQualities(m.qualities.length > 0 ? m.qualities : ['1080p']);
    setDescription(m.description);
    setPosterUrl(m.posterUrl);
    setPosterPreviewError(false);
    setBackdropUrl(m.backdropUrl || '');
    setBannerPreviewError(false);
    setVideoUrl(m.videoUrl || '');
    const backup = m.qualitySources.find((q) => q.url && q.url !== m.videoUrl)?.url || '';
    setBackupVideoUrl(backup);
    setUploadingVideo(false);
    setVideoUploadPct(0);
    setTrailerUrl(m.trailerUrl || '');
    setUploadingTrailer(false);
    setTrailerUploadPct(0);
    setRating(m.rating || 'UA 16+');
    setHindiAudioUrl(m.audioTracks.find((a) => a.isHindiDub)?.streamUrl || '');
    setSubtitleUrl(m.subtitleTracks[0]?.url || '');
    setLicenseSource(m.licenseSource);
    setFranchise(m.franchise || '');
    setFranchiseOrder(m.franchiseOrder ? String(m.franchiseOrder) : '');
    setFeatured(m.featured);
    setEpisodes(m.episodes || []);
    setShowEditor(true);
  };

  const handleImageFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'poster' | 'banner'
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !adminToken) return;

    setFormError(null);
    const validationError = validateImageFile(file);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    if (kind === 'poster') {
      setUploadingPoster(true);
    } else {
      setUploadingBanner(true);
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const endpoint = kind === 'poster' ? '/api/admin/upload-poster' : '/api/admin/upload-banner';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error || `Failed to upload ${kind} image.`);
      }

      if (kind === 'poster') {
        setPosterUrl(data.url);
        setPosterPreviewError(false);
      } else {
        setBackdropUrl(data.url);
        setBannerPreviewError(false);
      }
      setFeedback({
        type: 'success',
        message: `${kind === 'poster' ? 'Movie poster' : 'Background banner'} uploaded (${file.name}).`,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : `Unable to upload ${kind}.`);
    } finally {
      if (kind === 'poster') {
        setUploadingPoster(false);
      } else {
        setUploadingBanner(false);
      }
    }
  };

  const handleVideoFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'video' | 'trailer'
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !adminToken) return;

    setFormError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['mp4', 'm4v', 'webm', 'mov'].includes(ext)) {
      setFormError('Unsupported video file. Please upload an MP4, WebM, M4V, or MOV file.');
      return;
    }
    if (file.size === 0) {
      setFormError('Selected video file is empty.');
      return;
    }
    if (file.size > 250 * 1024 * 1024) {
      setFormError('Video upload is limited to 250 MB. For larger files, paste an authorized streaming URL.');
      return;
    }

    const setUploading = kind === 'video' ? setUploadingVideo : setUploadingTrailer;
    const setPct = kind === 'video' ? setVideoUploadPct : setTrailerUploadPct;
    const endpoint = kind === 'video' ? '/api/admin/upload-video' : '/api/admin/upload-trailer';

    setUploading(true);
    setPct(0);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${adminToken}`);
    xhr.setRequestHeader('X-Filename', file.name);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        setPct(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      setUploading(false);
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.url) {
          setPct(100);
          if (kind === 'video') {
            setVideoUrl(data.url);
          } else {
            setTrailerUrl(data.url);
          }
          setFeedback({
            type: 'success',
            message: `${kind === 'video' ? 'Licensed video' : 'Trailer video'} uploaded (${file.name}).`,
          });
        } else {
          setFormError(data.error || `Failed to upload ${kind} file.`);
        }
      } catch {
        setFormError(`Invalid server response while uploading ${kind}.`);
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setFormError(`Network error while uploading ${kind}.`);
    };

    xhr.send(file);
  };

  const toggleQuality = (q: VideoQuality) => {
    setQualities((prev) => {
      if (prev.includes(q)) {
        return prev.length > 1 ? prev.filter((item) => item !== q) : prev;
      }
      return [...prev, q];
    });
  };

  const handleAudioModeChange = (mode: AudioMode) => {
    setAudioMode(mode);
    if (mode === 'hindi-dubbed' || mode === 'both') {
      if (!selectedCategories.includes('hindi-dubbed')) {
        setSelectedCategories((prev) => [...prev, 'hindi-dubbed']);
      }
      if (!languagesText.toLowerCase().includes('hindi')) {
        setLanguagesText((prev) => (prev.trim() ? `Hindi (Dubbed), ${prev.trim()}` : 'Hindi (Dubbed)'));
      }
    } else {
      setSelectedCategories((prev) => prev.filter((c) => c !== 'hindi-dubbed'));
    }
  };

  const handleSaveMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setFormError(null);

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const trimmedVideo = videoUrl.trim();
    const trimmedPoster = posterUrl.trim();
    const trimmedBanner = backdropUrl.trim();

    if (trimmedTitle.length < 2) {
      setFormError('Movie Name must be at least 2 characters.');
      return;
    }
    if (trimmedDesc.length < 5) {
      setFormError('Please enter a movie description (at least 5 characters).');
      return;
    }
    if (!trimmedPoster) {
      setFormError('Please upload a real movie poster image or paste a Poster Image URL.');
      return;
    }
    if (posterPreviewError && !trimmedPoster.startsWith('poster:')) {
      setFormError('The Poster Image URL could not be loaded. Upload a valid file or check the URL.');
      return;
    }
    if (trimmedBanner && bannerPreviewError && !trimmedBanner.startsWith('poster:')) {
      setFormError('The Background Banner URL could not be loaded. Upload a valid file, fix the URL, or leave it blank.');
      return;
    }
    if (qualities.length === 0) {
      setFormError('Select at least one Movie Quality (480p, 720p, 1080p, or 4K).');
      return;
    }

    setSavingMovie(true);

    const parsedLanguages = languagesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const effectiveLanguages =
      audioMode === 'hindi-dubbed'
        ? parsedLanguages.length > 0
          ? parsedLanguages
          : ['Hindi (Dubbed)']
        : audioMode === 'both'
        ? Array.from(new Set(['Hindi (Dubbed)', ...(parsedLanguages.length > 0 ? parsedLanguages : ['English'])]))
        : parsedLanguages.length > 0
        ? parsedLanguages
        : ['Original'];

    const audioTracks =
      audioMode === 'original'
        ? [
            {
              id: 'aud-orig',
              language: effectiveLanguages[0] || 'Original',
              label: `${effectiveLanguages[0] || 'Original'} (Original)`,
              isHindiDub: false,
              streamUrl: trimmedVideo,
            },
          ]
        : audioMode === 'hindi-dubbed'
        ? [
            {
              id: 'aud-hi',
              language: 'Hindi',
              label: 'Hindi (Dubbed)',
              isHindiDub: true,
              streamUrl: hindiAudioUrl.trim() || trimmedVideo,
            },
          ]
        : [
            {
              id: 'aud-hi',
              language: 'Hindi',
              label: 'Hindi (Dubbed)',
              isHindiDub: true,
              streamUrl: hindiAudioUrl.trim() || trimmedVideo,
            },
            {
              id: 'aud-orig',
              language: effectiveLanguages.find((l) => !l.toLowerCase().includes('hindi')) || 'Original',
              label: `${effectiveLanguages.find((l) => !l.toLowerCase().includes('hindi')) || 'Original'} (Original)`,
              isHindiDub: false,
              streamUrl: trimmedVideo,
            },
          ];

    const finalCategories: CategorySlug[] =
      selectedCategories.length > 0 ? selectedCategories : ['latest', 'recently-added'];

    const trimmedBackup = backupVideoUrl.trim();
    const primaryType: 'mp4' | 'hls' = trimmedVideo.endsWith('.m3u8') ? 'hls' : 'mp4';
    const builtQualitySources = !trimmedVideo
      ? []
      : [
          ...qualities.map((q) => ({ quality: q, url: trimmedVideo, type: primaryType })),
          ...(trimmedBackup && trimmedBackup !== trimmedVideo
            ? [
                {
                  quality: '720p' as VideoQuality,
                  url: trimmedBackup,
                  type: (trimmedBackup.endsWith('.m3u8') ? 'hls' : 'mp4') as 'mp4' | 'hls',
                },
              ]
            : []),
        ];

    const payload = {
      title: trimmedTitle,
      tagline: tagline.trim() || 'Streaming on SENGRATV.',
      type,
      releaseYear: Number(releaseYear) || new Date().getFullYear(),
      durationMinutes: Math.max(1, Number(durationMinutes) || 120),
      rating: rating.trim() || 'UA 16+',
      genres: genresText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      categories: finalCategories,
      languages: effectiveLanguages,
      qualities,
      description: trimmedDesc,
      posterUrl: trimmedPoster,
      backdropUrl: trimmedBanner || trimmedPoster,
      videoUrl: trimmedVideo,
      qualitySources: builtQualitySources,
      trailerUrl: trailerUrl.trim(),
      licenseSource:
        licenseSource.trim() ||
        (trimmedVideo ? 'Admin Licensed Source' : 'Official Catalog Metadata · Licensed Stream Pending'),
      franchise: franchise.trim() || undefined,
      franchiseOrder: franchiseOrder.trim() ? Number(franchiseOrder) : undefined,
      featured,
      audioTracks,
      subtitleTracks: subtitleUrl.trim()
        ? [{ id: 'sub-custom', language: 'English', srclang: 'en', label: 'Custom VTT', url: subtitleUrl.trim() }]
        : undefined,
      episodes: type === 'series' ? episodes : undefined,
      ...editTmdbMeta,
    };

    try {
      const url = editingMovie ? `/api/admin/movies/${editingMovie.id}` : '/api/admin/movies';
      const method = editingMovie ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save movie.');

      setShowEditor(false);
      await loadAdminCatalog(adminToken);
      await onCatalogUpdated();
      setFeedback({
        type: 'success',
        message: editingMovie
          ? `Updated "${data.movie.title}" in the SENGRATV catalog.`
          : `Saved "${data.movie.title}". It is now live on the homepage and selected categories.`,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save movie.');
    } finally {
      setSavingMovie(false);
    }
  };

  const handleToggleFeatured = async (m: MovieItem) => {
    if (!adminToken) return;
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/movies/${m.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ featured: !m.featured }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update featured status.');
      await loadAdminCatalog(adminToken);
      await onCatalogUpdated();
      setFeedback({
        type: 'success',
        message: !m.featured
          ? `"${m.title}" is now featured in the Home Hero Slider.`
          : `Removed "${m.title}" from the Home Hero Slider.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to toggle featured state.',
      });
    }
  };

  const handleDeleteMovie = async (m: MovieItem) => {
    if (!adminToken) return;
    setDeletingId(m.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/movies/${m.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete movie.');
      setConfirmDeleteId(null);
      await loadAdminCatalog(adminToken);
      await onCatalogUpdated();
      setFeedback({ type: 'success', message: `Deleted "${m.title}" permanently from SENGRATV.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleSyncReleases = async () => {
    if (!adminToken) return;
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed.');
      await loadAdminCatalog(adminToken);
      setFeedback({
        type: 'success',
        message:
          data.syncedCount > 0
            ? `Synced ${data.syncedCount} authorized open-license releases into the Pending Approval queue.`
            : 'All current open-cinema feed titles are already queued or published.',
      });
      setTab('sync');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to sync catalog.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleTmdbSync = async (
    scope: 'all' | 'popular' | 'latest' | 'marvel' | 'series' | 'bollywood' | 'hollywood'
  ) => {
    if (!adminToken) return;
    setTmdbSyncingScope(scope);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/tmdb/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ scope, autoPublish: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'TMDB sync failed.');
      await loadAdminCatalog(adminToken);
      await onCatalogUpdated();
      setFeedback({
        type: 'success',
        message: `TMDB ${scope.toUpperCase()} sync complete: ${data.addedCount} new titles saved to database and ${data.updatedCount} existing titles refreshed.`,
      });
      setTab('sync');
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to sync from TMDB.',
      });
    } finally {
      setTmdbSyncingScope(null);
    }
  };

  const handleToggleTmdbAutoSync = async () => {
    if (!adminToken) return;
    const nextVal = !tmdbAutoSyncEnabled;
    try {
      const res = await fetch('/api/admin/tmdb/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ autoSyncEnabled: nextVal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update auto-sync setting.');
      setTmdbAutoSyncEnabled(Boolean(data.tmdbAutoSyncEnabled));
      setFeedback({
        type: 'success',
        message: nextVal
          ? 'Automatic 6-hour TMDB catalog updates enabled.'
          : 'Automatic TMDB catalog updates paused.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update TMDB settings.',
      });
    }
  };

  const handleTmdbSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = tmdbSearchQuery.trim();
    if (!q) return;
    setTmdbSearchLoading(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'TMDB search failed.');
      setTmdbResults(data.results || []);
      if (!data.configured) {
        setFeedback({
          type: 'error',
          message: 'TMDB_API_KEY is not configured in server Secrets.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to search TMDB.',
      });
    } finally {
      setTmdbSearchLoading(false);
    }
  };

  const handleTmdbImport = async (item: MovieItem) => {
    if (!adminToken || !item.tmdbId) return;
    setTmdbImportingId(item.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/tmdb/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          tmdbId: item.tmdbId,
          mediaType: item.tmdbMediaType || (item.type === 'series' ? 'tv' : 'movie'),
          categories: item.categories,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      await loadAdminCatalog(adminToken);
      await onCatalogUpdated();
      setFeedback({
        type: 'success',
        message: `Imported "${data.movie.title}" from TMDB into SENGRATV database. Attach an authorized video URL anytime to enable streaming.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to import from TMDB.',
      });
    } finally {
      setTmdbImportingId(null);
    }
  };

  const handleApproval = async (movieId: string, action: 'approve' | 'reject') => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/approve/${movieId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Approval action failed.');
      await loadAdminCatalog(adminToken);
      await onCatalogUpdated();
      setFeedback({
        type: 'success',
        message:
          action === 'approve'
            ? 'Movie approved, published to Home, and user notifications sent.'
            : 'Release rejected.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update approval status.',
      });
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !catName.trim()) return;
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ name: catName, description: catDesc }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to save category.');
      setCatName('');
      setCatDesc('');
      await loadAdminCatalog(adminToken);
      await onCatalogUpdated();
      setFeedback({ type: 'success', message: 'Category saved.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save category.',
      });
    }
  };

  if (!adminToken) {
    const needsClaim = status && !status.hasEnvPasscode && !status.isClaimed;
    return (
      <div className="max-w-md mx-auto px-5 pt-32 pb-20">
        <div className="rounded-2xl bg-white/[0.03] border border-white/12 p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-rose-600 to-purple-600 flex items-center justify-center text-white">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-white">
                {needsClaim ? 'Claim SENGRATV Admin Access' : 'Admin Studio Unlock'}
              </h1>
              <p className="text-xs text-zinc-400">
                {needsClaim
                  ? 'Set your owner admin passcode to manage movies, posters, and sync controls.'
                  : 'Enter your server-verified admin passcode.'}
              </p>
            </div>
          </div>

          {authError && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <form onSubmit={handleClaimOrUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                {needsClaim ? 'Create Admin Passcode (min 6 chars)' : 'Admin Passcode'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter passcode"
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 text-white text-sm font-semibold cursor-pointer"
            >
              {authLoading ? 'Verifying...' : needsClaim ? 'Set Passcode & Open Admin' : 'Unlock Admin Studio'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeCatalogMovies = movies.filter((m) => m.status !== 'rejected');
  const publishedCount = movies.filter((m) => m.status === 'published').length;
  const playableCount = activeCatalogMovies.filter((m) => Boolean(m.videoUrl && m.videoUrl.trim())).length;
  const pendingMovies = movies.filter((m) => m.status === 'pending_review');

  const filteredMovies = activeCatalogMovies.filter((m) => {
    const hasStream = Boolean(m.videoUrl && m.videoUrl.trim());
    if (streamFilter === 'playable' && !hasStream) return false;
    if (streamFilter === 'pending' && hasStream) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      m.title.toLowerCase().includes(q) ||
      (m.franchise || '').toLowerCase().includes(q) ||
      m.genres.some((g) => g.toLowerCase().includes(q)) ||
      m.languages.some((l) => l.toLowerCase().includes(q)) ||
      String(m.releaseYear).includes(q)
    );
  });

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 pt-24 pb-16 space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-purple-300">
            <ShieldCheck className="w-4 h-4" />
            <span>SENGRATV Owner Console</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Movie Management & Catalog Studio
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleTmdbSync('all')}
            disabled={Boolean(tmdbSyncingScope) || !tmdbConfigured}
            title={tmdbConfigured ? 'Sync Popular, Latest, Marvel, Series, Bollywood & Hollywood from TMDB' : 'Set TMDB_API_KEY in server Secrets'}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <Database className={`w-4 h-4 text-rose-400 ${tmdbSyncingScope ? 'animate-pulse' : ''}`} />
            {tmdbSyncingScope ? `Syncing TMDB (${tmdbSyncingScope})...` : 'Sync TMDB Catalog'}
          </button>

          <button
            type="button"
            onClick={handleSyncReleases}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-purple-400 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing Feed...' : 'Sync Open Cinema'}
          </button>

          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-xs font-semibold text-white shadow-lg shadow-rose-950/30 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Movie
          </button>

          <button
            type="button"
            onClick={() => onSetAdminToken(null)}
            className="px-3.5 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 cursor-pointer whitespace-nowrap"
          >
            Lock Console
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
          <p className="text-xs text-zinc-400">Total Movies Count</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-white mt-1">
            {activeCatalogMovies.length}
          </p>
        </div>
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
          <p className="text-xs text-zinc-400">Published on Home</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-emerald-400 mt-1">
            {publishedCount}
          </p>
        </div>
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
          <p className="text-xs text-zinc-400">Playable Licensed Streams</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-rose-400 mt-1">
            {playableCount}
          </p>
        </div>
        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
          <p className="text-xs text-zinc-400">Pending Approvals</p>
          <p className="text-2xl font-display font-bold font-mono-nums text-purple-400 mt-1">
            {pendingMovies.length}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-3 text-xs flex items-center justify-between border ${
            feedback.type === 'error'
              ? 'bg-rose-500/15 border-rose-500/35 text-rose-200'
              : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-zinc-300 hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-3 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setTab('catalog')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
            tab === 'catalog'
              ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
              : 'bg-white/[0.04] text-zinc-300 hover:text-white'
          }`}
        >
          Movie Management ({activeCatalogMovies.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('sync')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
            tab === 'sync'
              ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
              : 'bg-white/[0.04] text-zinc-300 hover:text-white'
          }`}
        >
          TMDB & Auto-Sync ({pendingMovies.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
            tab === 'categories'
              ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
              : 'bg-white/[0.04] text-zinc-300 hover:text-white'
          }`}
        >
          Categories ({categories.length})
        </button>
      </div>

      {/* Movie Management Tab */}
      {tab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search movies by title, genre, language, or year..."
                className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white/[0.04] border border-white/12 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/10">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'playable', label: 'Playable' },
                  { id: 'pending', label: 'Needs Stream Link' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStreamFilter(opt.id as StreamFilter)}
                    className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap transition ${
                      streamFilter === opt.id
                        ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-zinc-400 font-mono-nums">
                {filteredMovies.length} / {activeCatalogMovies.length}
              </span>
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-rose-400" />
                Add Movie
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-zinc-400">
                  <th className="py-3 px-4 font-medium">Movie / Poster</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Year</th>
                  <th className="py-3 px-4 font-medium">Quality & Audio</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filteredMovies.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-xs text-zinc-400">
                      No movies match "{searchTerm}". Try clearing the search filter or click Add Movie.
                    </td>
                  </tr>
                ) : (
                  filteredMovies.map((m) => (
                    <tr key={m.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-15 rounded overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                            <PosterVisual src={m.posterUrl} title={m.title} year={m.releaseYear} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate max-w-[260px]">{m.title}</p>
                            <p className="text-xs text-zinc-400 truncate max-w-[260px]">
                              {m.genres.join(' · ')}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-300 capitalize">{m.type}</td>
                      <td className="py-3 px-4 text-xs font-mono-nums text-zinc-300">{m.releaseYear}</td>
                      <td className="py-3 px-4 text-xs text-zinc-300">
                        <div>{m.qualities.join(', ')}</div>
                        <div className="text-[11px] text-zinc-400 truncate max-w-[190px]">
                          {m.languages.slice(0, 2).join(', ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="space-y-0.5">
                          <span className={m.status === 'published' ? 'text-emerald-400 block' : 'text-amber-400 block'}>
                            {m.status === 'published' ? 'Published' : 'Pending Review'}
                          </span>
                          <span className={m.videoUrl ? 'text-[11px] text-zinc-400' : 'text-[11px] text-amber-300'}>
                            {m.videoUrl ? 'Stream Active' : 'Stream Pending'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!m.videoUrl && (
                            <button
                              type="button"
                              onClick={() => openEditForm(m)}
                              title="Attach Authorized Streaming Link"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-medium text-amber-200 cursor-pointer whitespace-nowrap"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              Attach Stream
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleFeatured(m)}
                            title={m.featured ? 'Remove from Featured Slider' : 'Feature on Home Screen'}
                            className={`p-2 rounded-lg border cursor-pointer transition ${
                              m.featured
                                ? 'bg-rose-600/25 border-rose-500/40 text-rose-300'
                                : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${m.featured ? 'fill-rose-400' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(m)}
                            title="Edit Movie"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-zinc-200 cursor-pointer whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {confirmDeleteId === m.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === m.id}
                                onClick={() => handleDeleteMovie(m)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                              >
                                {deletingId === m.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-zinc-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(m.id)}
                              title="Delete Movie"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-rose-600/30 border border-white/10 text-xs text-zinc-300 hover:text-rose-200 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TMDB Catalog Sync & Auto-Sync Approvals Tab */}
      {tab === 'sync' && (
        <div className="space-y-6">
          {/* TMDB API Integration Panel */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/12 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Globe className="w-4 h-4 text-rose-400" />
                    TMDB Metadata Sync & Automatic Catalog Updates
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      tmdbConfigured
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                    }`}
                  >
                    {tmdbConfigured ? 'TMDB API Key Active (Server)' : 'TMDB_API_KEY Not Set'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1.5 max-w-3xl">
                  Securely connects via backend environment variables to fetch real movie & web series posters, backdrops, release dates, ratings, descriptions, and available languages. TMDB entries are stored as metadata only — playback requires attaching an authorized streaming URL or uploading a licensed video file.
                </p>
                {lastTmdbSyncAt && (
                  <p className="text-[11px] text-zinc-400 mt-1 font-mono-nums">
                    Last TMDB sync: {new Date(lastTmdbSyncAt).toLocaleString()}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-xs text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={tmdbAutoSyncEnabled}
                    onChange={handleToggleTmdbAutoSync}
                    className="accent-rose-600 w-3.5 h-3.5"
                  />
                  <span>Auto-Update Every 6h</span>
                </label>

                <button
                  type="button"
                  onClick={() => handleTmdbSync('all')}
                  disabled={Boolean(tmdbSyncingScope) || !tmdbConfigured}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                >
                  {tmdbSyncingScope === 'all' ? 'Syncing All TMDB...' : 'Sync All TMDB Collections'}
                </button>
              </div>
            </div>

            {!tmdbConfigured && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs text-amber-200">
                To enable live TMDB fetching, add <span className="font-mono-nums font-semibold">TMDB_API_KEY</span> in AI Studio Settings → Secrets (or your server environment) and restart the app. Your API key stays strictly on the backend and is never exposed to browsers.
              </div>
            )}

            {/* Quick Collection Sync Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {(
                [
                  { scope: 'popular', label: 'Popular Movies' },
                  { scope: 'latest', label: 'Latest Releases' },
                  { scope: 'marvel', label: 'Avengers & Marvel' },
                  { scope: 'series', label: 'Popular Web Series' },
                  { scope: 'bollywood', label: 'Bollywood Movies' },
                  { scope: 'hollywood', label: 'Hollywood Movies' },
                ] as const
              ).map((col) => (
                <button
                  key={col.scope}
                  type="button"
                  disabled={!tmdbConfigured || Boolean(tmdbSyncingScope)}
                  onClick={() => handleTmdbSync(col.scope)}
                  className="px-3 py-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] disabled:opacity-45 border border-white/10 text-xs font-medium text-zinc-200 transition cursor-pointer text-center"
                >
                  {tmdbSyncingScope === col.scope ? 'Syncing...' : `Sync ${col.label}`}
                </button>
              ))}
            </div>

            {/* Live TMDB Search & Import */}
            <div className="pt-4 border-t border-white/10 space-y-4">
              <form onSubmit={handleTmdbSearch} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={tmdbSearchQuery}
                    onChange={(e) => setTmdbSearchQuery(e.target.value)}
                    placeholder="Search TMDB by title (e.g. Avengers: Endgame, Mirzapur, Dangal, Inception)..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!tmdbConfigured || tmdbSearchLoading || !tmdbSearchQuery.trim()}
                  className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-45 border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  {tmdbSearchLoading ? 'Searching TMDB...' : 'Search TMDB'}
                </button>
              </form>

              {tmdbResults.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {tmdbResults.map((item) => {
                    const alreadySaved = movies.some(
                      (m) =>
                        (m.tmdbId && m.tmdbId === item.tmdbId && m.tmdbMediaType === item.tmdbMediaType) ||
                        m.title.toLowerCase() === item.title.toLowerCase()
                    );
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl bg-black/40 border border-white/10 p-3 flex gap-3"
                      >
                        <div className="w-16 aspect-[3/4] rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                          <PosterVisual src={item.posterUrl} title={item.title} year={item.releaseYear} />
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <p className="text-sm font-semibold text-white truncate">{item.title}</p>
                            <p className="text-[11px] text-zinc-400 font-mono-nums">
                              {item.releaseDate || item.releaseYear} · ★ {item.imdbScore.toFixed(1)} ·{' '}
                              {item.type === 'series' ? 'Series' : 'Movie'}
                            </p>
                            <p className="text-[11px] text-zinc-400 line-clamp-2 mt-1">{item.description}</p>
                          </div>
                          <div className="pt-2">
                            {alreadySaved ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Saved in Catalog
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={tmdbImportingId === item.id}
                                onClick={() => handleTmdbImport(item)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                {tmdbImportingId === item.id ? 'Importing...' : 'Save to Database'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Open Cinema Approval Queue */}
          <div className="rounded-xl bg-white/[0.03] border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400" />
                Authorized Open-Cinema Queue
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Synchronizes playable public-domain releases from open cinema feeds. New items remain hidden until you approve them.
                {lastSyncedAt && ` Last synced: ${new Date(lastSyncedAt).toLocaleString()}`}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncReleases}
              disabled={syncing}
              className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
            >
              {syncing ? 'Checking Registry...' : 'Run Open-Cinema Sync'}
            </button>
          </div>

          {pendingMovies.length === 0 ? (
            <div className="rounded-xl bg-white/[0.02] border border-white/10 p-10 text-center text-sm text-zinc-400">
              No pending releases awaiting approval.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingMovies.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl bg-white/[0.03] border border-white/12 p-4 flex gap-4"
                >
                  <div className="w-24 aspect-[3/4] rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                    <PosterVisual src={m.posterUrl} title={m.title} year={m.releaseYear} />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <p className="font-display font-bold text-white truncate">{m.title}</p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {m.releaseYear} · {m.genres.join(', ')}
                      </p>
                      <p className="text-xs text-purple-300 mt-1 truncate">{m.licenseSource}</p>
                      <p className="text-xs text-zinc-300 line-clamp-2 mt-2">{m.description}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <button
                        type="button"
                        onClick={() => handleApproval(m.id, 'approve')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/35 text-xs font-semibold text-emerald-200 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve & Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(m)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit & Attach Dubs
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApproval(m.id, 'reject')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 text-xs text-rose-200 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Categories Tab */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleAddCategory}
            className="rounded-xl bg-white/[0.03] border border-white/10 p-5 space-y-4 h-fit"
          >
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-rose-400" />
              Add / Update Category
            </h2>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Category Name</label>
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. 4K Sci-Fi Classics"
                className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Description</label>
              <input
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Curated section tagline"
                className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 text-xs font-semibold text-white cursor-pointer"
            >
              Save Category
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {categories.map((cat) => (
              <div key={cat.id} className="rounded-xl bg-white/[0.03] border border-white/10 p-4">
                <p className="font-semibold text-white text-sm">{cat.name}</p>
                <p className="text-xs text-zinc-400 mt-1">{cat.description}</p>
                <p className="text-[11px] font-mono-nums text-purple-300 mt-2">/{cat.slug}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit Movie Modal */}
      {showEditor && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
          onClick={() => setShowEditor(false)}
        >
          <form
            onSubmit={handleSaveMovie}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl my-4 rounded-2xl bg-[#0c0c14] border border-white/12 p-5 sm:p-8 space-y-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Film className="w-5 h-5 text-rose-400" />
                {editingMovie ? `Edit Movie: ${editingMovie.title}` : 'Add New Movie'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                aria-label="Close movie form"
                className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Core Movie Information */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Movie Name *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter movie or series name"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Content Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'movie' | 'series')}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="movie">Movie</option>
                  <option value="series">TV Show / Web Series</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Release Year *
                </label>
                <input
                  type="number"
                  min={1900}
                  max={2035}
                  required
                  value={releaseYear}
                  onChange={(e) => setReleaseYear(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm font-mono-nums text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Genre *
                </label>
                <input
                  type="text"
                  required
                  value={genresText}
                  onChange={(e) => setGenresText(e.target.value)}
                  placeholder="Action, Thriller, Drama"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Duration (minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm font-mono-nums text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Language *
                </label>
                <input
                  type="text"
                  required
                  value={languagesText}
                  onChange={(e) => setLanguagesText(e.target.value)}
                  placeholder="Hindi (Dubbed), English, Tamil"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Hindi Dubbed / Original *
                </label>
                <select
                  value={audioMode}
                  onChange={(e) => handleAudioModeChange(e.target.value as AudioMode)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="hindi-dubbed">Hindi Dubbed</option>
                  <option value="original">Original Audio</option>
                  <option value="both">Hindi Dubbed + Original</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Content Rating *
                </label>
                <select
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="U">U (All Ages)</option>
                  <option value="UA 13+">UA 13+</option>
                  <option value="UA 16+">UA 16+</option>
                  <option value="A (18+)">A (18+)</option>
                  <option value="PG">PG</option>
                  <option value="PG-13">PG-13</option>
                  <option value="R">R</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Description *
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Write a clear plot synopsis for viewers..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* Movie Quality & Featured Toggle */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/10">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-2">
                  Movie Quality *
                </label>
                <div className="flex flex-wrap gap-2">
                  {QUALITY_OPTIONS.map((q) => {
                    const active = qualities.includes(q);
                    return (
                      <button
                        key={q}
                        type="button"
                        onClick={() => toggleQuality(q)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono-nums font-semibold border cursor-pointer transition ${
                          active
                            ? 'bg-rose-600/30 border-rose-500 text-white'
                            : 'bg-black/40 border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {q}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between md:justify-end">
                <label className="inline-flex items-center gap-3 text-xs font-medium text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                    className="accent-rose-600 w-4 h-4 rounded"
                  />
                  <span>Featured Movie (Show in Home Hero Slider)</span>
                </label>
              </div>
            </div>

            {/* Poster Upload + URL + Live Preview (Exact Uploaded Image) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Movie Poster */}
              <div className="rounded-xl bg-white/[0.02] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Movie Poster Upload & URL *</span>
                  <span className="text-[11px] text-zinc-400">JPG, JPEG, PNG, WEBP</span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={posterUrl}
                    onChange={(e) => setPosterUrl(e.target.value)}
                    placeholder="Paste direct poster image URL or upload file"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-xs font-semibold text-white cursor-pointer shrink-0 whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingPoster ? 'Uploading...' : 'Upload Poster'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      disabled={uploadingPoster}
                      onChange={(e) => handleImageFileUpload(e, 'poster')}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Live Poster Preview */}
                <div className="flex items-start gap-3.5 pt-1">
                  <div className="w-28 aspect-[3/4] rounded-lg overflow-hidden bg-black/60 border border-white/15 shrink-0 flex items-center justify-center">
                    {posterUrl.trim() ? (
                      posterUrl.trim().startsWith('poster:') ? (
                        <PosterVisual src={posterUrl} title={title || 'Preview'} year={releaseYear} />
                      ) : posterPreviewError ? (
                        <div className="p-2 text-center text-[11px] text-rose-300">
                          Image failed to load
                        </div>
                      ) : (
                        <img
                          src={posterUrl.trim()}
                          alt={title || 'Movie poster preview'}
                          referrerPolicy="no-referrer"
                          onLoad={() => setPosterPreviewError(false)}
                          onError={() => setPosterPreviewError(true)}
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 p-2 text-center text-zinc-500">
                        <ImageIcon className="w-5 h-5" />
                        <span className="text-[10px]">Poster Preview</span>
                      </div>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-400 space-y-1.5 min-w-0">
                    <p className="text-zinc-200 font-medium">Live Poster Preview</p>
                    <p>
                      Uploaded posters are saved directly on the server and displayed exactly as uploaded without modification.
                    </p>
                    {posterUrl && (
                      <p className="font-mono-nums text-purple-300 truncate">{posterUrl}</p>
                    )}
                    {posterPreviewError && (
                      <p className="text-rose-400">Unable to load this poster URL. Check the link or upload an image file.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Background Banner */}
              <div className="rounded-xl bg-white/[0.02] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Background Banner Upload & URL</span>
                  <span className="text-[11px] text-zinc-400">Optional (16:9)</span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={backdropUrl}
                    onChange={(e) => setBackdropUrl(e.target.value)}
                    placeholder="Paste banner image URL or leave blank to use poster"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer shrink-0 whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingBanner ? 'Uploading...' : 'Upload Banner'}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      disabled={uploadingBanner}
                      onChange={(e) => handleImageFileUpload(e, 'banner')}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Live Banner Preview */}
                <div className="space-y-2 pt-1">
                  <div className="w-full aspect-video rounded-lg overflow-hidden bg-black/60 border border-white/15 flex items-center justify-center">
                    {backdropUrl.trim() ? (
                      bannerPreviewError ? (
                        <div className="p-2 text-center text-[11px] text-rose-300">
                          Banner image failed to load
                        </div>
                      ) : (
                        <img
                          src={backdropUrl.trim()}
                          alt={title ? `${title} banner preview` : 'Background banner preview'}
                          referrerPolicy="no-referrer"
                          onLoad={() => setBannerPreviewError(false)}
                          onError={() => setBannerPreviewError(true)}
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-zinc-500">
                        <ImageIcon className="w-5 h-5" />
                        <span className="text-[11px]">Banner Preview (defaults to poster if blank)</span>
                      </div>
                    )}
                  </div>
                  {bannerPreviewError && (
                    <p className="text-[11px] text-rose-400">
                      Unable to load this banner URL. Check the link, upload a banner image, or clear it.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Categories Checkboxes */}
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Home Screen Categories (Appears automatically in selected sections)
              </label>
              <div className="flex flex-wrap gap-2">
                {categoryOptions.map((opt) => {
                  const active = selectedCategories.includes(opt.slug);
                  return (
                    <button
                      key={opt.slug}
                      type="button"
                      onClick={() =>
                        setSelectedCategories((prev) =>
                          active ? prev.filter((s) => s !== opt.slug) : [...prev, opt.slug]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition ${
                        active
                          ? 'bg-purple-600/35 border-purple-500 text-white'
                          : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Streaming & Metadata URLs + Legal Video/Trailer Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Licensed Video File or Authorized URL (MP4 / .m3u8)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="Upload MP4/WebM or paste authorized URL"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-xs font-semibold text-white cursor-pointer shrink-0 whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingVideo ? `${videoUploadPct}%` : 'Upload Video'}
                    <input
                      type="file"
                      accept=".mp4,.m4v,.webm,.mov,video/mp4,video/webm,video/quicktime"
                      disabled={uploadingVideo}
                      onChange={(e) => handleVideoFileUpload(e, 'video')}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Trailer Video File or URL (optional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={trailerUrl}
                    onChange={(e) => setTrailerUrl(e.target.value)}
                    placeholder="Upload trailer or paste trailer URL"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer shrink-0 whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingTrailer ? `${trailerUploadPct}%` : 'Upload Trailer'}
                    <input
                      type="file"
                      accept=".mp4,.m4v,.webm,.mov,video/mp4,video/webm,video/quicktime"
                      disabled={uploadingTrailer}
                      onChange={(e) => handleVideoFileUpload(e, 'trailer')}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Secondary Authorized Source URL (optional)
                </label>
                <input
                  type="text"
                  value={backupVideoUrl}
                  onChange={(e) => setBackupVideoUrl(e.target.value)}
                  placeholder="Optional backup stream URL (720p / mirror)"
                  className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Franchise Name (optional, for movie order)
                </label>
                <input
                  type="text"
                  value={franchise}
                  onChange={(e) => setFranchise(e.target.value)}
                  placeholder="e.g. Avengers, John Wick, Harry Potter"
                  className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Franchise Part # (optional)
                </label>
                <input
                  type="number"
                  min={1}
                  value={franchiseOrder}
                  onChange={(e) => setFranchiseOrder(e.target.value)}
                  placeholder="1, 2, 3..."
                  className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs font-mono-nums text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Hindi Dubbed Audio Stream URL (optional)
                </label>
                <input
                  type="text"
                  value={hindiAudioUrl}
                  onChange={(e) => setHindiAudioUrl(e.target.value)}
                  placeholder="https://... or /uploads/..."
                  className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Subtitle WebVTT URL (optional)
                </label>
                <input
                  type="text"
                  value={subtitleUrl}
                  onChange={(e) => setSubtitleUrl(e.target.value)}
                  placeholder="/api/subtitles/.../hi.vtt"
                  className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  License / Authorization Source
                </label>
                <input
                  type="text"
                  value={licenseSource}
                  onChange={(e) => setLicenseSource(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {/* Web Series Episodes Builder */}
            {type === 'series' && (
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    Episodes ({episodes.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {episodes.length > 0 && videoUrl.trim() && (
                      <button
                        type="button"
                        onClick={() =>
                          setEpisodes((prev) =>
                            prev.map((ep) => ({
                              ...ep,
                              videoUrl: videoUrl.trim(),
                              videoType: videoUrl.trim().endsWith('.m3u8') ? 'hls' : 'mp4',
                            }))
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/35 text-xs font-medium text-purple-200 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        Apply Main Stream to All Episodes
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setEpisodes((prev) => [
                          ...prev,
                          {
                            id: `ep-${Date.now()}`,
                            season: 1,
                            episodeNumber: prev.length + 1,
                            title: `Episode ${prev.length + 1}`,
                            durationMinutes: 45,
                            description: 'New episode streaming on SENGRATV.',
                            thumbnailUrl: backdropUrl || posterUrl,
                            videoUrl,
                            videoType: videoUrl.endsWith('.m3u8') ? 'hls' : 'mp4',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Episode
                    </button>
                  </div>
                </div>

                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                  {episodes.map((ep, idx) => (
                    <div
                      key={ep.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-lg bg-white/[0.03] border border-white/10 items-center"
                    >
                      <span className="sm:col-span-2 text-xs font-mono-nums text-purple-300">
                        S{ep.season} E{ep.episodeNumber}
                      </span>
                      <input
                        type="text"
                        value={ep.title}
                        onChange={(e) => {
                          const copy = [...episodes];
                          copy[idx] = { ...ep, title: e.target.value };
                          setEpisodes(copy);
                        }}
                        placeholder="Episode title"
                        className="sm:col-span-4 px-2.5 py-1.5 rounded bg-black/50 border border-white/10 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={ep.videoUrl}
                        onChange={(e) => {
                          const copy = [...episodes];
                          const val = e.target.value;
                          copy[idx] = {
                            ...ep,
                            videoUrl: val,
                            videoType: val.endsWith('.m3u8') ? 'hls' : 'mp4',
                          };
                          setEpisodes(copy);
                        }}
                        placeholder="Authorized episode stream URL or /uploads/..."
                        className="sm:col-span-4 px-2.5 py-1.5 rounded bg-black/50 border border-white/10 text-xs text-white"
                      />
                      <div className="sm:col-span-2 flex gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => setEpisodes((prev) => prev.filter((_, i) => i !== idx))}
                          className="px-2.5 py-1.5 rounded bg-rose-600/20 text-rose-300 text-xs cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMovie || uploadingPoster || uploadingBanner || uploadingVideo || uploadingTrailer}
                className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                {savingMovie ? 'Saving Movie...' : editingMovie ? 'Save Changes' : 'Save Movie'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

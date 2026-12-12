import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Captions,
  ChevronRight,
  FastForward,
  Languages,
  Maximize,
  Minimize,
  Pause,
  Play,
  Rewind,
  Settings,
  Volume2,
  VolumeX,
  ListVideo,
} from 'lucide-react';
import type { Episode, MovieItem, VideoQuality, WatchHistoryEntry } from '../types/ott.ts';

interface VideoPlayerModalProps {
  movie: MovieItem;
  initialEpisode?: Episode;
  initialHistory?: WatchHistoryEntry;
  isTrailer?: boolean;
  onClose: () => void;
  onSelectEpisode: (episode: Episode) => void;
  onProgressUpdate: (movieId: string, progressSeconds: number, durationSeconds: number, episodeId?: string) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  movie,
  initialEpisode,
  initialHistory,
  isTrailer = false,
  onClose,
  onSelectEpisode,
  onProgressUpdate,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const activeEpisode = initialEpisode;
  const activeUrl = isTrailer
    ? movie.trailerUrl || movie.videoUrl
    : (activeEpisode?.videoUrl && activeEpisode.videoUrl.trim()) || movie.videoUrl;
  const activeQualities = activeEpisode?.qualitySources || movie.qualitySources || [];
  const activeAudioTracks = activeEpisode?.audioTracks || movie.audioTracks || [];
  const activeSubtitles = activeEpisode?.subtitleTracks || movie.subtitleTracks || [];

  const [sourceUrl, setSourceUrl] = useState<string>(activeUrl);
  const [selectedQuality, setSelectedQuality] = useState<VideoQuality | 'Auto'>(
    movie.qualities[movie.qualities.length - 1] || 'Auto'
  );
  const [selectedAudioId, setSelectedAudioId] = useState<string>(activeAudioTracks[0]?.id || 'default');
  const [selectedSubtitleId, setSelectedSubtitleId] = useState<string>(
    activeSubtitles[0]?.id || 'off'
  );
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isBuffering, setIsBuffering] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [openMenu, setOpenMenu] = useState<'none' | 'quality' | 'audio' | 'subtitles' | 'speed' | 'episodes'>('none');
  const [hlsLevels, setHlsLevels] = useState<Array<{ index: number; height: number }>>([]);
  const [hlsAudioTracks, setHlsAudioTracks] = useState<Array<{ id: number; name: string; lang?: string }>>([]);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [resumedFromSec, setResumedFromSec] = useState<number | null>(null);
  const pendingSeekRef = useRef<number | null>(
    !isTrailer &&
      initialHistory &&
      (!activeEpisode || initialHistory.episodeId === activeEpisode.id) &&
      initialHistory.progressSeconds > 5 &&
      initialHistory.progressSeconds < initialHistory.durationSeconds - 10
      ? initialHistory.progressSeconds
      : null
  );

  // Sync URL when switching episodes
  useEffect(() => {
    setSourceUrl(
      isTrailer
        ? movie.trailerUrl || movie.videoUrl
        : (activeEpisode?.videoUrl && activeEpisode.videoUrl.trim()) || movie.videoUrl
    );
    setPlayerError(null);
  }, [movie.id, activeEpisode?.id, activeEpisode?.videoUrl, isTrailer, movie.trailerUrl, movie.videoUrl]);

  useEffect(() => {
    if (resumedFromSec === null) return;
    const t = window.setTimeout(() => setResumedFromSec(null), 5000);
    return () => window.clearTimeout(t);
  }, [resumedFromSec]);

  // Attach HLS or native MP4 stream
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!sourceUrl || !sourceUrl.trim()) {
      setIsBuffering(false);
      setPlayerError('No authorized video stream URL is available for this title.');
      return;
    }

    setIsBuffering(true);
    setPlayerError(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls = sourceUrl.includes('.m3u8');

    const applyInitialPlayback = () => {
      if (pendingSeekRef.current !== null && Number.isFinite(pendingSeekRef.current)) {
        const resumeAt = pendingSeekRef.current;
        video.currentTime = resumeAt;
        setResumedFromSec(resumeAt);
        pendingSeekRef.current = null;
      }
      video.playbackRate = playbackSpeed;
      video.play().catch(() => {
        setIsPlaying(false);
        setIsBuffering(false);
      });
    };

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hlsRef.current = hls;
      hls.loadSource(sourceUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        setHlsLevels(
          data.levels.map((lvl, idx) => ({ index: idx, height: lvl.height || 720 }))
        );
        if (hls.audioTracks && hls.audioTracks.length > 0) {
          setHlsAudioTracks(
            hls.audioTracks.map((t, idx) => ({ id: idx, name: t.name || t.lang || `Track ${idx + 1}`, lang: t.lang }))
          );
        } else {
          setHlsAudioTracks([]);
        }
        applyInitialPlayback();
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          setIsBuffering(false);
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setPlayerError('Stream network interrupted. Retrying or select an alternate source.');
            hls.startLoad();
          } else {
            setPlayerError('Unable to play this HLS stream. Try another quality or authorized source.');
          }
        }
      });

      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    }

    setHlsLevels([]);
    setHlsAudioTracks([]);
    video.src = sourceUrl;
    video.load();
    const onLoaded = () => {
      applyInitialPlayback();
    };
    video.addEventListener('loadedmetadata', onLoaded, { once: true });

    return () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [sourceUrl]);

  // Sync subtitle textTrack modes
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      const match = activeSubtitles.find((s) => s.label === track.label || s.srclang === track.language);
      if (selectedSubtitleId !== 'off' && match && match.id === selectedSubtitleId) {
        track.mode = 'showing';
      } else {
        track.mode = 'disabled';
      }
    }
  }, [selectedSubtitleId, activeSubtitles, sourceUrl]);

  // Save watch progress periodically
  useEffect(() => {
    if (isTrailer) return;
    const interval = window.setInterval(() => {
      const video = videoRef.current;
      if (video && video.duration > 0 && video.currentTime > 1) {
        onProgressUpdate(movie.id, video.currentTime, video.duration, activeEpisode?.id);
      }
    }, 4500);
    return () => window.clearInterval(interval);
  }, [movie.id, activeEpisode?.id, isTrailer, onProgressUpdate]);

  const handleClose = () => {
    const video = videoRef.current;
    if (!isTrailer && video && video.duration > 0 && video.currentTime > 1) {
      onProgressUpdate(movie.id, video.currentTime, video.duration, activeEpisode?.id);
    }
    onClose();
  };

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !document.fullscreenElement) {
      handleClose();
    } else if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight') {
      seekRelative(10);
    } else if (e.key === 'ArrowLeft') {
      seekRelative(-10);
    } else if (e.key.toLowerCase() === 'f') {
      toggleFullscreen();
    } else if (e.key.toLowerCase() === 'm') {
      toggleMute();
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resetHideTimer = () => {
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (isPlaying && openMenu === 'none') {
        setShowControls(false);
      }
    }, 3200);
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
      if (!isTrailer && video.duration > 0) {
        onProgressUpdate(movie.id, video.currentTime, video.duration, activeEpisode?.id);
      }
    }
    resetHideTimer();
  };

  const seekRelative = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
    resetHideTimer();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !isMuted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleVolumeChange = (val: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = val;
    video.muted = val === 0;
    setVolume(val);
    setIsMuted(val === 0);
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted frames
    }
  };

  const handleQualityChange = (q: VideoQuality | 'Auto') => {
    setSelectedQuality(q);
    setOpenMenu('none');

    if (hlsRef.current && hlsLevels.length > 0) {
      if (q === 'Auto') {
        hlsRef.current.currentLevel = -1;
        return;
      }
      const targetHeight = q === '4K' ? 2160 : q === '1080p' ? 1080 : q === '720p' ? 720 : 480;
      let bestIdx = 0;
      let minDiff = Infinity;
      for (const lvl of hlsLevels) {
        const diff = Math.abs(lvl.height - targetHeight);
        if (diff < minDiff) {
          minDiff = diff;
          bestIdx = lvl.index;
        }
      }
      hlsRef.current.currentLevel = bestIdx;
      return;
    }

    const match = activeQualities.find((src) => src.quality === q);
    if (match && match.url !== sourceUrl) {
      pendingSeekRef.current = videoRef.current?.currentTime || 0;
      setSourceUrl(match.url);
    }
  };

  const handleAudioSelect = (trackId: string, hlsIdx?: number) => {
    setSelectedAudioId(trackId);
    setOpenMenu('none');

    if (hlsRef.current && typeof hlsIdx === 'number') {
      hlsRef.current.audioTrack = hlsIdx;
      return;
    }

    const found = activeAudioTracks.find((a) => a.id === trackId);
    if (found?.streamUrl && found.streamUrl !== sourceUrl) {
      pendingSeekRef.current = videoRef.current?.currentTime || 0;
      setSourceUrl(found.streamUrl);
    }
  };

  const handleSpeedChange = (rate: number) => {
    setPlaybackSpeed(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    setOpenMenu('none');
  };

  // Series Next Episode calculation
  const episodes = movie.episodes || [];
  const currentEpIndex = activeEpisode ? episodes.findIndex((e) => e.id === activeEpisode.id) : -1;
  const nextEpisode =
    movie.type === 'series' && currentEpIndex >= 0 && currentEpIndex + 1 < episodes.length
      ? episodes[currentEpIndex + 1]
      : null;

  return (
    <div
      ref={containerRef}
      onMouseMove={resetHideTimer}
      onTouchStart={resetHideTimer}
      className="fixed inset-0 z-50 bg-black flex flex-col justify-center select-none"
    >
      {/* Video Element */}
      <video
        ref={videoRef}
        playsInline
        preload="metadata"
        onClick={() => {
          if (openMenu !== 'none') {
            setOpenMenu('none');
          } else {
            togglePlay();
          }
        }}
        onLoadStart={() => setIsBuffering(true)}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => setIsBuffering(false)}
        onLoadedData={() => setIsBuffering(false)}
        onPlaying={() => {
          setIsBuffering(false);
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
        onError={() => {
          if (!sourceUrl || !sourceUrl.trim()) return;
          setIsBuffering(false);
          setPlayerError('This video stream could not be loaded or decoded. Please retry or switch to an alternate source.');
        }}
        className="w-full h-full object-contain bg-black"
      >
        {activeSubtitles.map((sub) => (
          <track
            key={sub.id}
            kind="subtitles"
            src={sub.url}
            srcLang={sub.srclang}
            label={sub.label}
          />
        ))}
      </video>

      {/* Buffering / Loading Indicator */}
      {isBuffering && !playerError && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/35">
          <div className="w-12 h-12 rounded-full border-2 border-white/15 border-t-rose-500 animate-spin" />
          <p className="text-xs font-medium text-zinc-200 tracking-wide">
            Loading video stream...
          </p>
        </div>
      )}

      {/* Resume Playback Toast */}
      {resumedFromSec !== null && !playerError && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-xl bg-black/85 border border-white/15 backdrop-blur-md text-xs text-white shadow-xl">
          <span>Resumed from {formatTime(resumedFromSec)}</span>
          <button
            type="button"
            onClick={() => {
              if (videoRef.current) {
                videoRef.current.currentTime = 0;
              }
              setCurrentTime(0);
              setResumedFromSec(null);
            }}
            className="text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
          >
            Start Over
          </button>
        </div>
      )}

      {/* Error Banner */}
      {playerError && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-6 z-30">
          <div className="max-w-md rounded-2xl bg-[#0c0c14] border border-white/15 p-6 text-center space-y-4 shadow-2xl">
            <p className="text-sm font-medium text-zinc-100">{playerError}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setPlayerError(null);
                  setIsBuffering(true);
                  const retryUrl = activeUrl;
                  setSourceUrl('');
                  window.setTimeout(() => setSourceUrl(retryUrl), 40);
                }}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 text-white text-sm font-semibold cursor-pointer"
              >
                Retry Stream
              </button>
              {activeQualities.find((q) => q.url && q.url !== sourceUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    const alt = activeQualities.find((q) => q.url && q.url !== sourceUrl);
                    if (alt) {
                      setPlayerError(null);
                      setSelectedQuality(alt.quality);
                      setSourceUrl(alt.url);
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium cursor-pointer"
                >
                  Switch Source
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 text-sm cursor-pointer"
              >
                Close Player
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Overlay Bar */}
      <div
        className={`absolute top-0 inset-x-0 px-4 sm:px-8 py-4 bg-gradient-to-b from-black/90 via-black/45 to-transparent transition-opacity duration-200 flex items-center justify-between gap-4 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
            aria-label="Exit player"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <p className="font-display text-base sm:text-lg font-bold text-white truncate">
              {movie.title} {isTrailer ? '— Official Trailer' : ''}
            </p>
            <p className="text-xs text-zinc-300 truncate">
              {activeEpisode
                ? `S${activeEpisode.season} · E${activeEpisode.episodeNumber}: ${activeEpisode.title}`
                : `${movie.releaseYear} · ${selectedQuality} · ${
                    activeAudioTracks.find((a) => a.id === selectedAudioId)?.language || movie.languages[0]
                  }`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {nextEpisode && !isTrailer && (
            <button
              type="button"
              onClick={() => {
                pendingSeekRef.current = 0;
                onSelectEpisode(nextEpisode);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-rose-600 to-purple-600 text-white text-xs font-semibold hover:brightness-110 transition cursor-pointer whitespace-nowrap"
            >
              Next Episode
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
          {episodes.length > 0 && !isTrailer && (
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'episodes' ? 'none' : 'episodes')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <ListVideo className="w-4 h-4" />
              <span className="hidden sm:inline">Episodes</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Controls Overlay */}
      <div
        className={`absolute bottom-0 inset-x-0 px-4 sm:px-8 pb-5 pt-16 bg-gradient-to-t from-black/95 via-black/65 to-transparent transition-opacity duration-200 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Seek Scrubber */}
        <div className="mb-3 flex items-center gap-3">
          <span className="text-xs font-mono-nums text-zinc-200 w-12 text-right shrink-0">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.5}
            value={currentTime}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (videoRef.current) videoRef.current.currentTime = val;
              setCurrentTime(val);
            }}
            aria-label="Seek timeline"
            className="w-full h-1.5 accent-rose-500 bg-white/25 rounded-lg cursor-pointer"
          />
          <span className="text-xs font-mono-nums text-zinc-300 w-12 shrink-0">
            {formatTime(duration)}
          </span>
        </div>

        {/* Control Buttons Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left Group: Playback + Volume */}
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="p-2.5 rounded-lg bg-white/10 hover:bg-rose-600 text-white transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-white" />}
            </button>

            <button
              type="button"
              onClick={() => seekRelative(-10)}
              aria-label="Rewind 10 seconds"
              className="p-2 rounded-lg hover:bg-white/10 text-zinc-200 transition-colors cursor-pointer"
            >
              <Rewind className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => seekRelative(10)}
              aria-label="Forward 10 seconds"
              className="p-2 rounded-lg hover:bg-white/10 text-zinc-200 transition-colors cursor-pointer"
            >
              <FastForward className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 ml-1">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="p-2 rounded-lg hover:bg-white/10 text-zinc-200 cursor-pointer"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="hidden sm:block w-20 h-1 accent-purple-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Right Group: Audio, Subtitles, Speed, Quality, Fullscreen */}
          <div className="relative flex items-center gap-1 sm:gap-2">
            {/* Audio Tracks */}
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'audio' ? 'none' : 'audio')}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              <Languages className="w-4 h-4 text-purple-400" />
              <span className="hidden md:inline">Audio</span>
            </button>

            {/* Subtitles */}
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'subtitles' ? 'none' : 'subtitles')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-medium cursor-pointer whitespace-nowrap ${
                selectedSubtitleId !== 'off' ? 'text-rose-400' : 'text-zinc-200'
              }`}
            >
              <Captions className="w-4 h-4" />
              <span className="hidden md:inline">Subtitles</span>
            </button>

            {/* Playback Speed */}
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'speed' ? 'none' : 'speed')}
              className="px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-mono-nums font-medium text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              {playbackSpeed}x
            </button>

            {/* Quality Selector */}
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'quality' ? 'none' : 'quality')}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg hover:bg-white/10 text-xs font-mono-nums font-medium text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-4 h-4 text-rose-400" />
              <span>{selectedQuality}</span>
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="p-2 rounded-lg hover:bg-white/10 text-white cursor-pointer"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>

            {/* Popover Menus */}
            {openMenu !== 'none' && (
              <div className="absolute bottom-12 right-0 w-64 rounded-xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 p-2 shadow-2xl z-30">
                {openMenu === 'quality' && (
                  <div className="space-y-1">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                      Video Quality
                    </p>
                    {(['Auto', ...movie.qualities] as Array<VideoQuality | 'Auto'>).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleQualityChange(q)}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between cursor-pointer ${
                          selectedQuality === q
                            ? 'bg-gradient-to-r from-rose-600/30 to-purple-600/30 text-white'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <span>{q}</span>
                        {q === '4K' && <span className="text-[10px] text-rose-400 font-mono-nums">UHD HDR</span>}
                      </button>
                    ))}
                  </div>
                )}

                {openMenu === 'audio' && (
                  <div className="space-y-1">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                      Audio Language Track
                    </p>
                    {hlsAudioTracks.length > 0
                      ? hlsAudioTracks.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleAudioSelect(`hls-${t.id}`, t.id)}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer ${
                              selectedAudioId === `hls-${t.id}`
                                ? 'bg-purple-600/30 text-white font-semibold'
                                : 'text-zinc-300 hover:bg-white/10'
                            }`}
                          >
                            {t.name}
                          </button>
                        ))
                      : activeAudioTracks.map((track) => (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() => handleAudioSelect(track.id)}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer ${
                              selectedAudioId === track.id
                                ? 'bg-purple-600/30 text-white font-semibold'
                                : 'text-zinc-300 hover:bg-white/10'
                            }`}
                          >
                            {track.label}
                          </button>
                        ))}
                  </div>
                )}

                {openMenu === 'subtitles' && (
                  <div className="space-y-1">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                      Subtitles / CC
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSubtitleId('off');
                        setOpenMenu('none');
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer ${
                        selectedSubtitleId === 'off'
                          ? 'bg-rose-600/30 text-white font-semibold'
                          : 'text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      Off
                    </button>
                    {activeSubtitles.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          setSelectedSubtitleId(sub.id);
                          setOpenMenu('none');
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer ${
                          selectedSubtitleId === sub.id
                            ? 'bg-rose-600/30 text-white font-semibold'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                )}

                {openMenu === 'speed' && (
                  <div className="space-y-1">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                      Playback Speed
                    </p>
                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => handleSpeedChange(rate)}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono-nums cursor-pointer ${
                          playbackSpeed === rate
                            ? 'bg-rose-600/30 text-white font-semibold'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {rate === 1 ? '1.0x (Normal)' : `${rate}x`}
                      </button>
                    ))}
                  </div>
                )}

                {openMenu === 'episodes' && episodes.length > 0 && (
                  <div className="space-y-1 max-h-64 overflow-y-auto">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                      Episodes
                    </p>
                    {episodes.map((ep) => (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => {
                          pendingSeekRef.current = 0;
                          setOpenMenu('none');
                          onSelectEpisode(ep);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer ${
                          activeEpisode?.id === ep.id
                            ? 'bg-gradient-to-r from-rose-600/35 to-purple-600/35 text-white font-semibold'
                            : 'text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        <div className="truncate">
                          S{ep.season}·E{ep.episodeNumber} {ep.title}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-mono-nums">{ep.durationMinutes} min</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

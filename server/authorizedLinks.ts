import type { MovieItem } from '../src/types/ott.ts';

const LEGACY_URL_REPAIRS: Record<string, string> = {
  'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8':
    'https://test-streams.mux.dev/tos_ismc/main.m3u8',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4':
    'https://archive.org/download/Sintel/sintel-2048-surround_512kb.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4':
    'https://download.blender.org/durian/trailer/sintel_trailer-720p.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4':
    'https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4':
    'https://archive.org/download/ElephantsDream/ed_hd_512kb.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4':
    'https://media.w3.org/2010/05/sintel/trailer.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4':
    'https://media.w3.org/2010/05/bunny/movie.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4':
    'https://media.w3.org/2010/05/bunny/trailer.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoy.mp4':
    'https://media.w3.org/2010/05/video/movie_300.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4':
    'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WeAreGoingOnBullrun.mp4':
    'https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4':
    'https://archive.org/download/ElephantsDream/ed_hd_512kb.mp4',
};

export function repairLegacyStreamUrl(url: string | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (LEGACY_URL_REPAIRS[trimmed]) {
    return LEGACY_URL_REPAIRS[trimmed];
  }
  if (trimmed.includes('commondatastorage.googleapis.com/gtv-videos-bucket/sample/')) {
    return 'https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4';
  }
  if (trimmed.includes('bitdash-a.akamaihd.net/content/sintel/hls/')) {
    return 'https://test-streams.mux.dev/tos_ismc/main.m3u8';
  }
  return trimmed;
}

export function repairMovieStreams(movie: MovieItem): boolean {
  let changed = false;

  const nextVideo = repairLegacyStreamUrl(movie.videoUrl);
  if (nextVideo !== (movie.videoUrl || '')) {
    movie.videoUrl = nextVideo;
    movie.videoType = nextVideo.includes('.m3u8') ? 'hls' : 'mp4';
    changed = true;
  }

  const nextTrailer = repairLegacyStreamUrl(movie.trailerUrl);
  if (nextTrailer !== (movie.trailerUrl || '')) {
    movie.trailerUrl = nextTrailer;
    changed = true;
  }

  if (Array.isArray(movie.qualitySources)) {
    for (const qs of movie.qualitySources) {
      const nextUrl = repairLegacyStreamUrl(qs.url);
      if (nextUrl !== qs.url) {
        qs.url = nextUrl;
        qs.type = nextUrl.includes('.m3u8') ? 'hls' : 'mp4';
        changed = true;
      }
    }
  }

  if (Array.isArray(movie.audioTracks)) {
    for (const track of movie.audioTracks) {
      if (track.streamUrl) {
        const nextUrl = repairLegacyStreamUrl(track.streamUrl);
        if (nextUrl !== track.streamUrl) {
          track.streamUrl = nextUrl;
          changed = true;
        }
      }
    }
  }

  if (Array.isArray(movie.episodes)) {
    for (const ep of movie.episodes) {
      const nextUrl = repairLegacyStreamUrl(ep.videoUrl);
      if (nextUrl !== (ep.videoUrl || '')) {
        ep.videoUrl = nextUrl;
        ep.videoType = nextUrl.includes('.m3u8') ? 'hls' : 'mp4';
        changed = true;
      }
    }
  }

  return changed;
}

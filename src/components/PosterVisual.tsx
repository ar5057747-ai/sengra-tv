import React, { useEffect, useState } from 'react';
import { Film } from 'lucide-react';

interface PosterVisualProps {
  src: string;
  title: string;
  year?: number;
  genre?: string;
  aspect?: 'poster' | 'backdrop';
  className?: string;
}

const PALETTES: Record<string, { bg: string; accent: string; orb: string }> = {
  'crimson-noir': {
    bg: 'from-[#1a050b] via-[#0c0814] to-[#07070c]',
    accent: '#f43f5e',
    orb: 'rgba(225, 29, 72, 0.36)',
  },
  'violet-thriller': {
    bg: 'from-[#130926] via-[#0b0917] to-[#06060b]',
    accent: '#a855f7',
    orb: 'rgba(124, 58, 237, 0.38)',
  },
  'amber-ember': {
    bg: 'from-[#220c06] via-[#130812] to-[#06060a]',
    accent: '#fb923c',
    orb: 'rgba(244, 63, 94, 0.30)',
  },
  'steel-slate': {
    bg: 'from-[#0b1324] via-[#0c0c18] to-[#06060a]',
    accent: '#818cf8',
    orb: 'rgba(139, 92, 246, 0.32)',
  },
  'indigo-anime': {
    bg: 'from-[#190a2c] via-[#15081a] to-[#06060b]',
    accent: '#e879f9',
    orb: 'rgba(168, 85, 247, 0.4)',
  },
  'emerald-noir': {
    bg: 'from-[#09181c] via-[#0d0a19] to-[#06060a]',
    accent: '#38bdf8',
    orb: 'rgba(124, 58, 237, 0.32)',
  },
  'rose-gold': {
    bg: 'from-[#250915] via-[#140a1d] to-[#06060a]',
    accent: '#fb7185',
    orb: 'rgba(244, 63, 94, 0.34)',
  },
};

export const PosterVisual: React.FC<PosterVisualProps> = ({
  src,
  title,
  year,
  genre,
  aspect = 'poster',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const isCustomPoster = src.startsWith('poster:');

  if (!isCustomPoster && src && !imgError) {
    return (
      <img
        src={src}
        alt={title}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setImgError(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  const parts = isCustomPoster ? src.split(':') : [];
  const paletteKey = parts[1] || 'crimson-noir';
  const displayTitle = parts[2] || title;
  const displayYear = parts[3] || (year ? String(year) : '2026');
  const displaySub = parts[4] || genre || 'SENGRATV Original';
  const palette = PALETTES[paletteKey] || PALETTES['crimson-noir'];

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br ${palette.bg} flex flex-col justify-between p-4 select-none ${className}`}
    >
      <div
        className="absolute -top-10 -right-10 w-44 h-44 rounded-full blur-3xl pointer-events-none"
        style={{ background: palette.orb }}
      />
      <div
        className="absolute -bottom-12 -left-10 w-40 h-40 rounded-full blur-3xl pointer-events-none"
        style={{ background: 'rgba(124, 58, 237, 0.22)' }}
      />
      {/* Subtle geometric cinema framing */}
      <svg
        viewBox="0 0 200 260"
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <circle cx="100" cy="108" r="64" stroke={palette.accent} strokeWidth="0.8" fill="none" />
        <circle cx="100" cy="108" r="42" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="0.5" fill="none" />
        <line x1="20" y1="108" x2="180" y2="108" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="0.6" />
        <line x1="100" y1="24" x2="100" y2="192" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="0.6" />
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[10px] tracking-[0.18em] text-zinc-300/80 uppercase font-medium">
        <span>SENGRATV</span>
        <span className="font-mono-nums">{displayYear}</span>
      </div>

      <div className="relative z-10 flex items-center justify-center my-auto opacity-80">
        <div className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/15 flex items-center justify-center backdrop-blur-sm">
          <Film className="w-5 h-5 text-white/80" />
        </div>
      </div>

      <div className="relative z-10 space-y-1">
        <div
          className="h-0.5 w-8 rounded-full"
          style={{ background: `linear-gradient(90deg, ${palette.accent}, #7c3aed)` }}
        />
        <p
          className={`font-display font-bold tracking-tight text-white leading-tight ${
            aspect === 'backdrop' ? 'text-xl' : 'text-sm line-clamp-2'
          }`}
        >
          {displayTitle}
        </p>
        <p className="text-[11px] text-zinc-300/75 truncate">{displaySub}</p>
      </div>
    </div>
  );
};

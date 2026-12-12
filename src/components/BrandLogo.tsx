import React from 'react';

interface BrandLogoProps {
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none ${className}`}>
      <svg
        width="30"
        height="30"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="sengratv-grad" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F43F5E" />
            <stop offset="55%" stopColor="#E11D48" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="32" height="32" rx="8" fill="url(#sengratv-grad)" />
        <path
          d="M14 11.5L25.5 18L14 24.5V11.5Z"
          fill="#FFFFFF"
        />
        <rect x="10" y="11.5" width="2.2" height="13" rx="1.1" fill="#FFFFFF" fillOpacity="0.85" />
      </svg>
      <span className="font-display text-xl font-extrabold tracking-tight text-white">
        SENGRA<span className="bg-gradient-to-r from-rose-500 to-purple-400 bg-clip-text text-transparent">TV</span>
      </span>
    </span>
  );
};

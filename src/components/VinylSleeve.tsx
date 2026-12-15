import React, { useState } from 'react';
import type { ArtworkSpec } from '../types/breakdown';

interface ArtworkCoverProps {
  artwork: ArtworkSpec;
  imageUrl?: string;
  alt?: string;
  className?: string;
}

export const ArtworkCover: React.FC<ArtworkCoverProps> = ({
  artwork,
  imageUrl,
  alt = 'Album cover',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedUrl = imageUrl || artwork.imageUrl;
  const [c0, c1, c2, c3] = artwork.palette;

  return (
    <div
      className={`relative overflow-hidden select-none shadow-[0_8px_24px_rgba(20,19,18,0.18)] ${className}`}
      style={{ backgroundColor: c0 }}
    >
      {resolvedUrl && !imgFailed ? (
        <img
          src={resolvedUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover block"
        />
      ) : (
        <svg viewBox="0 0 240 240" className="w-full h-full block" aria-hidden="true">
          <rect width="240" height="240" fill={c0} />
          <circle cx="152" cy="96" r="76" fill={c1} opacity="0.82" />
          <rect x="20" y="132" width="132" height="82" fill={c2} opacity="0.88" />
          <circle cx="88" cy="132" r="36" fill={c3} />
          <text
            x="88"
            y="142"
            textAnchor="middle"
            fill={c0}
            fontSize="24"
            fontWeight="800"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            {artwork.monogram}
          </text>
          <text
            x="20"
            y="36"
            fill={c3}
            fontSize="10"
            fontWeight="600"
            letterSpacing="1.6"
            fontFamily="IBM Plex Mono, monospace"
          >
            {artwork.topLabel || 'RECORDING'}
          </text>
        </svg>
      )}
      {/* Subtle physical sleeve edge sheen */}
      <div
        className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-black/10"
        aria-hidden="true"
      />
    </div>
  );
};

interface VinylSleeveProps {
  artwork: ArtworkSpec;
  imageUrl?: string;
  alt?: string;
  isPlaying: boolean;
  size?: 'md' | 'lg';
}

export const VinylSleeve: React.FC<VinylSleeveProps> = ({
  artwork,
  imageUrl,
  alt = 'Album cover',
  isPlaying,
  size = 'lg',
}) => {
  const [labelFailed, setLabelFailed] = useState(false);
  const resolvedUrl = imageUrl || artwork.imageUrl;
  const sleeveDim = size === 'lg' ? 'w-44 h-44 sm:w-52 sm:h-52' : 'w-36 h-36 sm:w-44 sm:h-44';
  const discDim = size === 'lg' ? 'w-40 h-40 sm:w-48 sm:h-48' : 'w-32 h-32 sm:w-40 sm:h-40';

  return (
    <div className="relative inline-flex items-center justify-center py-2 pr-14 sm:pr-20">
      {/* Grooved Vinyl Record sliding out to the right */}
      <div
        className={`absolute right-0 top-1/2 -translate-y-1/2 ${discDim} rounded-full shadow-[0_8px_22px_rgba(0,0,0,0.3)]`}
      >
        <div
          className={`relative w-full h-full rounded-full overflow-hidden ${
            isPlaying ? 'animate-vinyl-spin' : ''
          }`}
          style={{
            background:
              'radial-gradient(circle at center, #141414 0%, #141414 31%, #0B0B0B 32%, #1D1D1D 38%, #0E0E0E 46%, #1B1B1B 55%, #0D0D0D 66%, #1C1C1C 78%, #0B0B0B 90%, #161616 100%)',
          }}
        >
          <svg viewBox="0 0 200 200" className="w-full h-full" aria-hidden="true">
            {[42, 50, 58, 66, 74, 82, 90].map((r) => (
              <circle
                key={r}
                cx="100"
                cy="100"
                r={r}
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.08"
                strokeWidth="0.7"
              />
            ))}
            <path
              d="M30,40 A92,92 0 0,1 160,30 L118,86 A28,28 0 0,0 82,86 Z"
              fill="#FFFFFF"
              opacity="0.07"
            />
          </svg>

          {/* Center label with real album cover art */}
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[32%] h-[32%] rounded-full overflow-hidden border border-black/40 flex items-center justify-center"
            style={{ backgroundColor: artwork.palette[1] }}
          >
            {resolvedUrl && !labelFailed ? (
              <img
                src={resolvedUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setLabelFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-mono text-[9px] font-bold text-[#FAF8F2]">
                {artwork.monogram}
              </span>
            )}
            {/* Spindle hole */}
            <span className="absolute w-2.5 h-2.5 rounded-full bg-[#FAF8F2] ring-1 ring-black/40" />
          </div>
        </div>
      </div>

      {/* Real Album Jacket Sleeve */}
      <ArtworkCover
        artwork={artwork}
        imageUrl={resolvedUrl}
        alt={alt}
        className={`relative z-10 rounded-[2px] ${sleeveDim}`}
      />
    </div>
  );
};

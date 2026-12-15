import React, { useMemo } from 'react';
import { CUT_COLORS, type CutId, type WaveSegment } from '../types/breakdown';
import { generateWaveformPeaks } from '../utils/waveform';

interface WaveformViewProps {
  seed: number;
  barCount?: number;
  height?: number;
  progress: number; // 0..1
  segments?: WaveSegment[];
  singleCut?: CutId | 'neutral';
  bracketStartPct?: number;
  bracketEndPct?: number;
  bracketCut?: CutId;
  customPeaks?: number[];
  style?: 'full' | 'vocal' | 'stab' | 'hats' | 'snare' | 'bass';
  showPlayhead?: boolean;
  dimmed?: boolean;
  onSeek?: (progress01: number) => void;
  className?: string;
}

export const WaveformView: React.FC<WaveformViewProps> = ({
  seed,
  barCount = 112,
  height = 84,
  progress,
  segments,
  singleCut = 'neutral',
  bracketStartPct,
  bracketEndPct,
  bracketCut,
  customPeaks,
  style = 'full',
  showPlayhead = true,
  dimmed = false,
  onSeek,
  className = '',
}) => {
  const peaks = useMemo(() => {
    if (customPeaks && customPeaks.length > 0) return customPeaks;
    return generateWaveformPeaks(seed, barCount, style);
  }, [customPeaks, seed, barCount, style]);

  const width = 600;
  const padTop = showPlayhead ? 10 : 4;
  const padBottom = 4;
  const usableH = height - padTop - padBottom;
  const midY = padTop + usableH / 2;
  const step = width / peaks.length;
  const barW = Math.max(1.8, step * 0.68);
  const clampedProg = Math.max(0, Math.min(1, progress));
  const playheadX = clampedProg * width;

  const handlePointer = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(pct);
  };

  const getBarColor = (barPct: number, isPlayed: boolean): string => {
    // Bracketed sample mode: inside bracket = bracketCut, outside = neutral
    if (
      typeof bracketStartPct === 'number' &&
      typeof bracketEndPct === 'number' &&
      bracketCut
    ) {
      const inside = barPct >= bracketStartPct && barPct <= bracketEndPct;
      const spec = inside ? CUT_COLORS[bracketCut] : CUT_COLORS.neutral;
      return isPlayed ? spec.main : spec.soft;
    }

    if (segments && segments.length > 0) {
      const seg =
        segments.find((s) => barPct >= s.startPct && barPct <= s.endPct) ??
        segments[segments.length - 1];
      const spec = CUT_COLORS[seg.cutId];
      return isPlayed ? spec.main : spec.soft;
    }

    const spec = CUT_COLORS[singleCut];
    return isPlayed ? spec.main : spec.soft;
  };

  const bStartX =
    typeof bracketStartPct === 'number' ? (bracketStartPct / 100) * width : null;
  const bEndX =
    typeof bracketEndPct === 'number' ? (bracketEndPct / 100) * width : null;
  const bracketColor = bracketCut ? CUT_COLORS[bracketCut].main : '#141312';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      onClick={handlePointer}
      className={`w-full block select-none ${onSeek ? 'cursor-pointer' : ''} ${
        dimmed ? 'opacity-28' : 'opacity-100'
      } transition-opacity duration-150 ${className}`}
      style={{ height }}
      role={onSeek ? 'slider' : 'img'}
      aria-label="Audio waveform"
      aria-valuenow={Math.round(clampedProg * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Subtle center axis hairline */}
      <line
        x1={0}
        y1={midY}
        x2={width}
        y2={midY}
        stroke="#E4DFD3"
        strokeWidth="0.8"
      />

      {/* Waveform vertical bars */}
      {peaks.map((amp, i) => {
        const x = i * step + (step - barW) / 2;
        const barPct = (i / Math.max(1, peaks.length - 1)) * 100;
        const isPlayed = x + barW / 2 <= playheadX;
        const halfH = Math.max(1.5, (amp * usableH) / 2);
        const fill = getBarColor(barPct, isPlayed);

        return (
          <rect
            key={i}
            x={x}
            y={midY - halfH}
            width={barW}
            height={halfH * 2}
            rx={0.6}
            fill={fill}
          />
        );
      })}

      {/* Sample cut brackets [ ... ] */}
      {bStartX !== null && bEndX !== null && (
        <g stroke={bracketColor} strokeWidth="1.6" fill="none">
          {/* Left bracket */}
          <path
            d={`M ${bStartX + 7} ${padTop} L ${bStartX} ${padTop} L ${bStartX} ${height - padBottom} L ${bStartX + 7} ${height - padBottom}`}
          />
          {/* Right bracket */}
          <path
            d={`M ${bEndX - 7} ${padTop} L ${bEndX} ${padTop} L ${bEndX} ${height - padBottom} L ${bEndX - 7} ${height - padBottom}`}
          />
        </g>
      )}

      {/* Vertical black playhead needle + top triangle marker */}
      {showPlayhead && (
        <g>
          <polygon
            points={`${playheadX - 4.5},1 ${playheadX + 4.5},1 ${playheadX},7`}
            fill="#141312"
          />
          <line
            x1={playheadX}
            y1={6}
            x2={playheadX}
            y2={height - 1}
            stroke="#141312"
            strokeWidth="1.75"
          />
        </g>
      )}
    </svg>
  );
};

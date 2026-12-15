import React from 'react';
import type { LoadedSongMedia } from '../audio/songEngine';
import {
  CUT_COLORS,
  type BreakdownSlide,
  type ChopBlock,
  type CutId,
  type StemKey,
} from '../types/breakdown';
import { formatSemitones, formatTimecode } from '../utils/waveform';
import { ArtworkCover, VinylSleeve } from './VinylSleeve';
import { WaveformView } from './WaveformView';

export interface SlideInteractiveState {
  pitchCompareMode: 'original' | 'processed';
  pitchOverride: number;
  reverseOverride: boolean;
  twoWaysMode: 'hook' | 'verse';
  customBlocks: ChopBlock[];
  activeStems: Record<StemKey, boolean>;
  crossfadeMix: number;
  curveEndOverride: number;
}

interface SlideCardProps {
  slide: BreakdownSlide;
  slideIndex: number;
  totalSlides: number;
  isPlaying: boolean;
  progress: number;
  liveBassHz?: number;
  liveSemitones?: number;
  media: LoadedSongMedia | null;
  interactive: SlideInteractiveState;
  customWaveformPeaks?: Partial<Record<CutId, number[]>>;
  onSeek: (progress01: number) => void;
  onSelectPitchCompare: (mode: 'original' | 'processed') => void;
  onChangePitchOverride: (semitones: number) => void;
  onToggleReverseOverride: () => void;
  onSelectTwoWays: (mode: 'hook' | 'verse') => void;
  onToggleReconstructionCell: (cutId: CutId, barIndex: number) => void;
  onResetReconstruction: () => void;
  onAuditionCut: (cutId: CutId, semitones: number, reverse?: boolean) => void;
  onToggleStem: (stem: StemKey) => void;
  onSoloStem: (stem: StemKey) => void;
  onChangeCrossfade: (mix01: number) => void;
  onSweepCrossfade: () => void;
  onChangeCurveEnd: (semitones: number) => void;
}

const BarcodeMark: React.FC = () => (
  <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true" className="shrink-0">
    {[
      [0, 3, 8],
      [3.2, 1, 12],
      [6.4, 4, 6],
      [9.6, 0, 14],
      [12.8, 2, 10],
      [16, 4, 6],
      [19.2, 1, 12],
      [22.4, 3, 8],
    ].map(([x, y, h], i) => (
      <rect key={i} x={x} y={y} width="1.8" height={h} rx="0.5" fill="#141312" />
    ))}
  </svg>
);

export const SlideCard: React.FC<SlideCardProps> = ({
  slide,
  slideIndex,
  totalSlides,
  isPlaying,
  progress,
  liveBassHz,
  liveSemitones,
  media,
  interactive,
  customWaveformPeaks,
  onSeek,
  onSelectPitchCompare,
  onChangePitchOverride,
  onToggleReverseOverride,
  onSelectTwoWays,
  onToggleReconstructionCell,
  onResetReconstruction,
  onAuditionCut,
  onToggleStem,
  onSoloStem,
  onChangeCrossfade,
  onSweepCrossfade,
  onChangeCurveEnd,
}) => {
  const chapterPct = ((slideIndex + 1) / Math.max(1, totalSlides)) * 100;
  const realRecordPeaks = media?.recordPeaks;
  const getRealSamplePeaks = (sampleIdx = 0, cutId?: CutId) =>
    (cutId ? customWaveformPeaks?.[cutId] : undefined) ??
    media?.samplePeaks[sampleIdx] ??
    media?.samplePeaks[0];

  return (
    <article className="bg-[#FAF8F2] border border-[#E2DDD2] rounded-[4px] overflow-hidden flex flex-col justify-between min-h-[580px] sm:min-h-[630px]">
      {/* Signature Editorial Top Header + Crimson Chapter Progress Rule */}
      <div>
        <div className="px-6 sm:px-9 pt-6 pb-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BarcodeMark />
            <span className="font-mono text-[11px] font-semibold tracking-[0.14em] text-[#141312] uppercase truncate">
              {slide.kicker}
            </span>
          </div>
          <span className="font-mono text-xs text-[#6C675E] tabular-nums whitespace-nowrap shrink-0">
            {slide.rightMeta}
          </span>
        </div>

        <div className="px-6 sm:px-9">
          <div className="relative h-[2px] w-full bg-[#E4DFD3]">
            <div
              className="absolute left-0 top-0 h-full bg-[#D92B4B] transition-all duration-300"
              style={{ width: `${chapterPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Slide Stage */}
      <div className="px-6 sm:px-9 py-6 flex-1 flex flex-col justify-between">
        {/* 1. ORIGINAL RECORDING SLIDE */}
        {slide.type === 'recording' && (() => {
          const curPct = progress * 100;
          const activeSeg =
            slide.segments.find((s) => curPct >= s.startPct && curPct <= s.endPct) ??
            slide.segments[0];
          const curTime =
            slide.timeStartSec + (slide.timeEndSec - slide.timeStartSec) * progress;

          return (
            <div className="flex-1 flex flex-col justify-between gap-6">
              <div>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                  {slide.trackTitle}
                </h2>
                <div className="mt-1.5 flex items-baseline justify-between gap-4">
                  <p className="text-lg sm:text-xl font-semibold text-[#141312]/90">
                    {slide.artist}
                  </p>
                  <span className="text-sm text-[#6C675E] whitespace-nowrap">
                    {slide.album}
                  </span>
                </div>
              </div>

              <div className="flex justify-center py-2">
                <VinylSleeve
                  artwork={slide.artwork}
                  imageUrl={media?.recordArtworkUrl}
                  alt={`${slide.trackTitle} by ${slide.artist}`}
                  isPlaying={isPlaying}
                  size="lg"
                />
              </div>

              <div className="space-y-4">
                <p className="text-[15px] sm:text-base text-[#4A463F] min-h-[1.5rem] transition-opacity duration-150">
                  {activeSeg?.caption || 'Listen for how the chopped sample drives the groove.'}
                </p>

                <WaveformView
                  seed={slide.waveSeed}
                  height={92}
                  progress={progress}
                  segments={slide.segments}
                  customPeaks={realRecordPeaks}
                  onSeek={onSeek}
                />

                <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-medium text-[#141312]">{slide.footerLeft}</span>
                  <span className="font-mono text-[#6C675E] tabular-nums">
                    {formatTimecode(curTime)}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 2. ORIGINAL SAMPLE SLIDE */}
        {slide.type === 'sample' && (() => {
          const cutColor = CUT_COLORS[slide.cutId];
          const sIdx = slide.sampleIndex ?? 0;
          const curTime = slide.startSec + (slide.endSec - slide.startSec) * progress;

          return (
            <div className="flex-1 flex flex-col justify-between gap-6">
              <div>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                  {slide.sampleTitle}
                </h2>
                <div className="mt-1.5 flex items-baseline justify-between gap-4">
                  <p className="text-lg sm:text-xl font-semibold text-[#141312]/90">
                    {slide.sampleArtist}
                  </p>
                  <span className="text-sm text-[#6C675E] whitespace-nowrap">
                    {slide.sampleAlbum}
                  </span>
                </div>
              </div>

              <div className="flex justify-center py-2">
                <VinylSleeve
                  artwork={slide.artwork}
                  imageUrl={media?.sampleArtworkUrls[sIdx] ?? media?.sampleArtworkUrls[0]}
                  alt={`${slide.sampleTitle} by ${slide.sampleArtist}`}
                  isPlaying={isPlaying}
                  size="lg"
                />
              </div>

              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-sm sm:text-base font-semibold">
                    <span style={{ color: cutColor.main }}>{slide.cutId}</span>
                    <span className="text-[#B5AFA2] font-normal">/</span>
                    <span style={{ color: cutColor.main }}>{slide.cutName}</span>
                  </div>
                  <span className="font-mono text-xs sm:text-sm text-[#6C675E] tabular-nums">
                    {slide.timestampRange}
                  </span>
                </div>

                <WaveformView
                  seed={slide.waveSeed}
                  height={90}
                  progress={progress}
                  bracketStartPct={slide.bracketStartPct}
                  bracketEndPct={slide.bracketEndPct}
                  bracketCut={slide.cutId}
                  customPeaks={getRealSamplePeaks(sIdx, slide.cutId)}
                  style={slide.cutId === 'B' ? 'stab' : 'vocal'}
                  onSeek={onSeek}
                />

                <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-[#6C675E]">{slide.footerLeft}</span>
                  <span
                    className="font-mono font-medium tabular-nums"
                    style={{ color: cutColor.main }}
                  >
                    {formatTimecode(curTime)}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 3. PITCH AND TIMING SLIDE */}
        {slide.type === 'pitch-timing' && (() => {
          const cutColor = CUT_COLORS[slide.cutId];
          const sIdx = slide.sampleIndex ?? 0;
          const isOrigActive = interactive.pitchCompareMode === 'original';
          const liveRate = Math.pow(2, interactive.pitchOverride / 12);
          const computedDur = (slide.originalDurationSec / liveRate).toFixed(2);
          const rawPeaks = getRealSamplePeaks(sIdx, slide.cutId);
          const processedPeaks =
            rawPeaks && interactive.reverseOverride ? [...rawPeaks].reverse() : rawPeaks;
          const isModified =
            Math.abs(interactive.pitchOverride - slide.pitchSemitones) > 0.05 ||
            interactive.reverseOverride !== Boolean(slide.reverseSample);

          return (
            <div className="flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-3">
                  <span
                    className="inline-flex items-center justify-center w-8 h-8 rounded-[3px] font-display text-base font-bold text-white shrink-0"
                    style={{ backgroundColor: cutColor.main }}
                  >
                    {slide.cutId}
                  </span>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                    {slide.headline}
                  </h2>
                </div>
                <p className="mt-2.5 text-[15px] sm:text-base text-[#5C5850]">
                  {slide.subtitle}
                </p>
              </div>

              {/* A/B Clickable Real Audio Comparison Waveforms */}
              <div className="space-y-4">
                {/* Original Row */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectPitchCompare('original')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectPitchCompare('original');
                    }
                  }}
                  className={`p-3.5 rounded-[4px] border transition-colors cursor-pointer ${
                    isOrigActive
                      ? 'bg-white/85 border-[#D5CFC2]'
                      : 'bg-transparent border-transparent hover:bg-white/45'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className="text-sm font-semibold"
                      style={{ color: isOrigActive ? cutColor.main : '#141312' }}
                    >
                      {slide.topLabel}
                    </span>
                    <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                      <span className="text-[#6C675E]">1.00× · 0.0 st</span>
                      <span
                        className="font-medium"
                        style={{ color: isOrigActive ? cutColor.main : '#6C675E' }}
                      >
                        {slide.originalDurationSec.toFixed(2)} s
                      </span>
                    </div>
                  </div>
                  <div className="w-[92%]">
                    <WaveformView
                      seed={slide.waveSeed}
                      height={72}
                      progress={isOrigActive ? progress : 0}
                      singleCut={slide.cutId}
                      customPeaks={rawPeaks}
                      showPlayhead={isOrigActive}
                      onSeek={(p) => {
                        onSelectPitchCompare('original');
                        onSeek(p);
                      }}
                    />
                  </div>
                </div>

                {/* Processed / Pitched / Reversed Row */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectPitchCompare('processed')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectPitchCompare('processed');
                    }
                  }}
                  className={`p-3.5 rounded-[4px] border transition-colors cursor-pointer ${
                    !isOrigActive
                      ? 'bg-white/85 border-[#D5CFC2]'
                      : 'bg-transparent border-transparent hover:bg-white/45'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className="text-sm font-semibold"
                      style={{ color: !isOrigActive ? cutColor.main : '#141312' }}
                    >
                      {slide.bottomLabel}
                      {interactive.reverseOverride ? ' · Reversed' : ''}
                    </span>
                    <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                      <span
                        className="font-semibold"
                        style={{ color: cutColor.main }}
                      >
                        {liveRate.toFixed(2)}× · {formatSemitones(interactive.pitchOverride)} st
                      </span>
                      <span
                        className="font-medium"
                        style={{ color: !isOrigActive ? cutColor.main : '#6C675E' }}
                      >
                        {computedDur} s
                      </span>
                    </div>
                  </div>
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(60, 92 / liveRate))}%`,
                    }}
                    className="transition-all duration-150"
                  >
                    <WaveformView
                      seed={slide.waveSeed + 7}
                      height={72}
                      progress={!isOrigActive ? progress : 0}
                      singleCut={slide.cutId}
                      customPeaks={processedPeaks}
                      showPlayhead={!isOrigActive}
                      onSeek={(p) => {
                        onSelectPitchCompare('processed');
                        onSeek(p);
                      }}
                    />
                  </div>
                </div>

                {/* Live Real-Time Pitch & Reverse Controls */}
                <div className="pt-3 border-t border-[#E4DFD3] flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <label htmlFor="pitch-exp" className="text-[#5C5850] font-medium">
                        Real-time tape speed &amp; pitch
                      </label>
                      <span className="font-mono tabular-nums text-[#141312] font-medium">
                        {formatSemitones(interactive.pitchOverride)} semitones
                      </span>
                    </div>
                    <input
                      id="pitch-exp"
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={interactive.pitchOverride}
                      onChange={(e) => onChangePitchOverride(Number(e.target.value))}
                      className="w-full cut-slider"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={onToggleReverseOverride}
                    className={`px-3.5 py-2 text-xs font-mono rounded-[3px] border transition-colors whitespace-nowrap shrink-0 ${
                      interactive.reverseOverride
                        ? 'bg-[#141312] text-[#FAF8F2] border-[#141312]'
                        : 'bg-white text-[#141312] border-[#D8D2C5] hover:border-[#141312]'
                    }`}
                  >
                    {interactive.reverseOverride ? 'Reverse: ON' : 'Reverse tape'}
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
                <span className="font-semibold" style={{ color: cutColor.main }}>
                  {slide.cutName}
                </span>
                <div className="flex items-center gap-3 font-mono text-xs text-[#6C675E]">
                  {isModified && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangePitchOverride(slide.pitchSemitones);
                        if (interactive.reverseOverride !== Boolean(slide.reverseSample)) {
                          onToggleReverseOverride();
                        }
                      }}
                      className="underline text-[#141312] hover:text-[#D92B4B] whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                  <span className="tabular-nums">
                    {slide.sampleTimestamp} / {slide.sampleTitle}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 4. RECONSTRUCTION GRID SLIDE */}
        {slide.type === 'reconstruction' && (() => {
          const blocks = interactive.customBlocks;
          const activeBar = Math.min(slide.bars - 1, Math.floor(progress * slide.bars));
          const activeBlock = blocks.find(
            (b) => activeBar >= b.startBar && activeBar < b.startBar + b.spanBars
          );
          const activeCutId = activeBlock?.cutId ?? slide.rows[0];
          const activeCutColor = CUT_COLORS[activeCutId];

          const waveSegments = blocks.map((b) => ({
            cutId: b.cutId,
            startPct: (b.startBar / slide.bars) * 100,
            endPct: ((b.startBar + b.spanBars) / slide.bars) * 100,
          }));

          return (
            <div className="flex-1 flex flex-col justify-between gap-6">
              <div>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                  {slide.headline}
                </h2>
                <p className="mt-2 text-[15px] sm:text-base text-[#5C5850]">
                  {slide.subtitle}
                </p>
              </div>

              <WaveformView
                seed={slide.waveSeed}
                height={80}
                progress={progress}
                customPeaks={getRealSamplePeaks(0)}
                segments={
                  waveSegments.length > 0
                    ? waveSegments
                    : [{ cutId: slide.rows[0], startPct: 0, endPct: 100 }]
                }
                onSeek={onSeek}
              />

              {/* 4-Bar Interactive Chop Sequencer Grid */}
              <div className="relative">
                <div className="grid grid-cols-[44px_1fr] items-center mb-2">
                  <div />
                  <div className="grid grid-cols-4 text-center font-mono text-[11px] tracking-[0.1em] text-[#6C675E]">
                    {Array.from({ length: slide.bars }, (_, bIdx) => (
                      <span
                        key={bIdx}
                        className={activeBar === bIdx && isPlaying ? 'text-[#141312] font-semibold' : ''}
                      >
                        BAR {bIdx + 1}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <div className="space-y-3">
                    {slide.rows.map((rowCut) => {
                      const rowColor = CUT_COLORS[rowCut];
                      return (
                        <div
                          key={rowCut}
                          className="grid grid-cols-[44px_1fr] items-center"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onAuditionCut(rowCut, slide.pitchSemitones, slide.reverseSample)
                            }
                            title={`Audition real audio Cut ${rowCut}`}
                            className="font-display text-lg font-bold text-left hover:opacity-75 transition-opacity"
                            style={{ color: rowColor.main }}
                          >
                            {rowCut}
                          </button>

                          <div className="grid grid-cols-4 gap-1.5 bg-[#F3EFE6]/70 border border-[#E4DFD3] p-1.5 rounded-[3px]">
                            {Array.from({ length: slide.bars }, (_, barIdx) => {
                              const occupying = blocks.find(
                                (b) =>
                                  b.cutId === rowCut &&
                                  barIdx >= b.startBar &&
                                  barIdx < b.startBar + b.spanBars
                              );
                              if (occupying && barIdx > occupying.startBar) {
                                return null;
                              }

                              const span = occupying ? occupying.spanBars : 1;
                              const isCurrent =
                                occupying &&
                                activeBar >= occupying.startBar &&
                                activeBar < occupying.startBar + occupying.spanBars;

                              return (
                                <button
                                  key={barIdx}
                                  type="button"
                                  onClick={() => onToggleReconstructionCell(rowCut, barIdx)}
                                  style={{
                                    gridColumn: `span ${span} / span ${span}`,
                                    backgroundColor: occupying
                                      ? isCurrent
                                        ? rowColor.main
                                        : rowColor.soft
                                      : 'transparent',
                                    color: occupying
                                      ? isCurrent
                                        ? '#FAF8F2'
                                        : rowColor.text
                                      : '#B5AFA2',
                                  }}
                                  className={`h-14 rounded-[2px] font-display font-bold text-base transition-all duration-150 flex items-center justify-center border ${
                                    occupying
                                      ? 'border-transparent shadow-[inset_0_0_0_1px_rgba(20,19,18,0.06)]'
                                      : 'border-dashed border-[#DDD7C9] hover:border-[#ABA497]'
                                  }`}
                                >
                                  {occupying ? rowCut : '+'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div
                    className="pointer-events-none absolute top-0 bottom-0 left-[44px] right-0"
                    aria-hidden="true"
                  >
                    <div
                      className="absolute top-0 bottom-0 w-[1.75px] bg-[#141312]"
                      style={{ left: `${progress * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
                <div className="flex items-center gap-2 font-semibold">
                  <span style={{ color: activeCutColor.main }}>{activeCutId}</span>
                  <span style={{ color: activeCutColor.main }}>
                    {slide.cutDescriptions[activeCutId] || `Cut ${activeCutId}`}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={onResetReconstruction}
                    className="font-mono text-xs text-[#6C675E] hover:text-[#141312] underline whitespace-nowrap"
                  >
                    Reset grid
                  </button>
                  <span className="font-mono text-xs text-[#6C675E] tabular-nums">
                    {activeBlock ? `${activeBlock.spanBars} ${activeBlock.spanBars > 1 ? 'BARS' : 'BAR'}` : '4 BARS'}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 5. TWO WAYS TO CUT IT SLIDE */}
        {slide.type === 'two-ways' && (() => {
          const cutColor = CUT_COLORS[slide.cutId];
          const isHook = interactive.twoWaysMode === 'hook';
          const realPeaks = getRealSamplePeaks(slide.sampleIndex ?? 0, slide.cutId);
          const versePeaks = realPeaks
            ? [...realPeaks.slice(0, Math.floor(realPeaks.length / 4)), ...realPeaks.slice(0, Math.floor(realPeaks.length / 4))]
            : undefined;

          return (
            <div className="flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center gap-3">
                  <span
                    className="inline-flex items-center justify-center w-8 h-8 rounded-[3px] font-display text-base font-bold text-white shrink-0"
                    style={{ backgroundColor: cutColor.main }}
                  >
                    {slide.cutId}
                  </span>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                    {isHook ? slide.hookHeadline : slide.verseHeadline}
                  </h2>
                </div>
                <p className="mt-2.5 text-[15px] sm:text-base text-[#5C5850]">
                  {isHook ? slide.hookSubtitle : slide.verseSubtitle}
                </p>
              </div>

              <div className="space-y-5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectTwoWays('hook')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTwoWays('hook');
                    }
                  }}
                  className={`p-3.5 rounded-[4px] border transition-colors cursor-pointer ${
                    isHook
                      ? 'bg-white/85 border-[#D5CFC2]'
                      : 'bg-transparent border-transparent hover:bg-white/45'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className="text-sm font-semibold"
                      style={{ color: isHook ? cutColor.main : '#141312' }}
                    >
                      Hook
                    </span>
                    <span className="font-mono text-xs text-[#6C675E] tabular-nums">4 BARS</span>
                  </div>
                  <WaveformView
                    seed={slide.waveSeed}
                    height={76}
                    progress={isHook ? progress : 0}
                    singleCut={slide.cutId}
                    customPeaks={realPeaks}
                    bracketStartPct={!isHook ? 0 : undefined}
                    bracketEndPct={!isHook ? 25 : undefined}
                    bracketCut={!isHook ? slide.cutId : undefined}
                    showPlayhead={isHook}
                    style="vocal"
                    onSeek={(p) => {
                      onSelectTwoWays('hook');
                      onSeek(p);
                    }}
                  />
                  <div className="grid grid-cols-4 mt-1 font-mono text-[11px] text-[#6C675E] text-center">
                    <span>1</span>
                    <span>2</span>
                    <span>3</span>
                    <span>4</span>
                  </div>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectTwoWays('verse')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTwoWays('verse');
                    }
                  }}
                  className={`p-3.5 rounded-[4px] border transition-colors cursor-pointer ${
                    !isHook
                      ? 'bg-white/85 border-[#D5CFC2]'
                      : 'bg-transparent border-transparent hover:bg-white/45'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className="text-sm font-semibold"
                      style={{ color: !isHook ? cutColor.main : '#141312' }}
                    >
                      Verse
                    </span>
                    <span className="font-mono text-xs text-[#6C675E] tabular-nums">
                      1 BAR × 2
                    </span>
                  </div>
                  <div className="grid grid-cols-12 items-center gap-3">
                    <div className="col-span-7">
                      <WaveformView
                        seed={slide.waveSeed + 33}
                        barCount={64}
                        height={76}
                        progress={!isHook ? progress : 0}
                        singleCut={slide.cutId}
                        customPeaks={versePeaks}
                        showPlayhead={!isHook}
                        style="vocal"
                        onSeek={(p) => {
                          onSelectTwoWays('verse');
                          onSeek(p);
                        }}
                      />
                      <div className="grid grid-cols-2 mt-1 font-mono text-[11px] text-[#6C675E] text-center">
                        <span>1</span>
                        <span>1</span>
                      </div>
                    </div>
                    <div className="col-span-5 text-xs sm:text-sm text-[#6C675E] font-medium pl-2">
                      {slide.verseNote}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
                <span className="font-semibold" style={{ color: cutColor.main }}>
                  {slide.cutId} {slide.cutName}
                </span>
                <span className="font-mono text-xs text-[#6C675E] tabular-nums">
                  {slide.sampleTimestamp} / {slide.sampleTitle}
                </span>
              </div>
            </div>
          );
        })()}

        {/* 6. RHYTHM SECTION / REAL 4-BAND CROSSOVER STEM ISOLATOR */}
        {slide.type === 'rhythm-section' && (() => {
          const stems: {
            key: StemKey;
            label: string;
            band: string;
            color: string;
            style: 'full' | 'bass' | 'snare' | 'hats';
            seedOffset: number;
          }[] = [
            { key: 'chops', label: 'Mids', band: '175 Hz–2.1 kHz', color: CUT_COLORS.B.main, style: 'full', seedOffset: 11 },
            { key: 'bass', label: 'Sub / 808', band: '< 170 Hz', color: CUT_COLORS.C.main, style: 'bass', seedOffset: 22 },
            { key: 'snare', label: 'Snare', band: '2.1–5.4 kHz', color: CUT_COLORS.A.main, style: 'snare', seedOffset: 33 },
            { key: 'hats', label: 'Hats / Air', band: '> 5.4 kHz', color: CUT_COLORS.D.main, style: 'hats', seedOffset: 44 },
          ];

          const chopSegments = slide.chopBlocks.map((b) => ({
            cutId: b.cutId,
            startPct: (b.startBar / 4) * 100,
            endPct: ((b.startBar + b.spanBars) / 4) * 100,
          }));

          const displayHz = liveBassHz ?? (progress < 0.5 ? slide.bassFreqLowHz : slide.bassFreqHighHz);

          return (
            <div className="flex-1 flex flex-col justify-between gap-5">
              <div>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                  {slide.headline}
                </h2>
                <p className="mt-2 text-[15px] sm:text-base text-[#5C5850]">
                  {slide.subtitle}
                </p>
              </div>

              <WaveformView
                seed={slide.waveSeed}
                height={70}
                progress={progress}
                singleCut="neutral"
                customPeaks={realRecordPeaks}
                onSeek={onSeek}
              />

              <div>
                <div className="grid grid-cols-[118px_1fr] items-center mb-1.5">
                  <span className="font-mono text-[10px] text-[#9A9488] uppercase tracking-wider">
                    Mute / Solo
                  </span>
                  <div className="grid grid-cols-16 font-mono text-[10px] text-[#6C675E] text-center tabular-nums">
                    {Array.from({ length: 16 }, (_, idx) => (
                      <span key={idx}>{(idx % 4) + 1}</span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 relative">
                  {stems.map((st) => {
                    const active = interactive.activeStems[st.key];
                    return (
                      <div
                        key={st.key}
                        className="grid grid-cols-[118px_1fr] items-center gap-2"
                      >
                        <div className="flex items-center justify-between pr-1">
                          <button
                            type="button"
                            onClick={() => onToggleStem(st.key)}
                            className="text-left transition-opacity hover:opacity-75 min-w-0"
                          >
                            <span
                              className="block text-xs sm:text-sm font-semibold leading-tight truncate"
                              style={{ color: active ? st.color : '#A39E93' }}
                            >
                              {st.label}
                            </span>
                            <span className="block font-mono text-[9px] text-[#9A9488]">
                              {st.band}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSoloStem(st.key)}
                            title={`Solo ${st.label}`}
                            className="font-mono text-[10px] px-1.5 py-0.5 rounded-[2px] border border-[#DDD7C9] text-[#6C675E] hover:text-[#141312] hover:border-[#141312] transition-colors shrink-0"
                          >
                            S
                          </button>
                        </div>

                        <div
                          className="rounded-[2px] overflow-hidden cursor-pointer"
                          onClick={() => onToggleStem(st.key)}
                        >
                          <WaveformView
                            seed={slide.waveSeed + st.seedOffset}
                            barCount={96}
                            height={42}
                            progress={progress}
                            customPeaks={st.key === 'chops' ? realRecordPeaks : undefined}
                            segments={st.key === 'chops' ? chopSegments : undefined}
                            singleCut={
                              st.key === 'bass'
                                ? 'C'
                                : st.key === 'snare'
                                  ? 'A'
                                  : st.key === 'hats'
                                    ? 'D'
                                    : 'B'
                            }
                            style={st.style}
                            dimmed={!active}
                            showPlayhead={false}
                          />
                        </div>
                      </div>
                    );
                  })}

                  <div
                    className="pointer-events-none absolute top-0 bottom-0 left-[126px] right-0"
                    aria-hidden="true"
                  >
                    <div
                      className="absolute top-0 bottom-0 w-[1.75px] bg-[#141312]"
                      style={{ left: `${progress * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
                <span className="font-semibold text-[#0F7A65]">{slide.footerLeft}</span>
                <div className="flex items-center gap-4 font-mono text-xs text-[#6C675E] tabular-nums">
                  {interactive.activeStems.bass && (
                    <span className="text-[#141312] font-medium">SUB · ~{displayHz} Hz</span>
                  )}
                  <span>{slide.footerRight}</span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 7. BACK TO THE RECORD CROSSFADE SLIDE */}
        {slide.type === 'crossfade' && (
          <div className="flex-1 flex flex-col justify-between gap-6">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                {slide.headline}
              </h2>
              <p className="mt-2 text-[15px] sm:text-base text-[#5C5850]">
                {slide.subtitle}
              </p>
            </div>

            <WaveformView
              seed={slide.waveSeed}
              height={96}
              progress={progress}
              customPeaks={
                interactive.crossfadeMix < 0.5
                  ? getRealSamplePeaks(slide.sampleIndex ?? 0)
                  : realRecordPeaks
              }
              segments={slide.segments}
              onSeek={onSeek}
            />

            <div className="py-4">
              <div className="grid grid-cols-[88px_1fr_88px] sm:grid-cols-[112px_1fr_112px] items-center gap-4 sm:gap-7">
                <button
                  type="button"
                  onClick={() => onChangeCrossfade(0)}
                  className="text-center group"
                >
                  <ArtworkCover
                    artwork={slide.rebuildArtwork}
                    imageUrl={
                      media?.sampleArtworkUrls[slide.sampleIndex ?? 0] ??
                      media?.sampleArtworkUrls[0]
                    }
                    alt={slide.rebuildLabel}
                    className={`w-22 h-22 sm:w-28 sm:h-28 rounded-[2px] mx-auto transition-opacity ${
                      interactive.crossfadeMix < 0.5
                        ? 'opacity-100 ring-2 ring-[#141312]/15'
                        : 'opacity-70 group-hover:opacity-100'
                    }`}
                  />
                  <span className="mt-2.5 block text-xs sm:text-sm font-semibold text-[#141312] truncate">
                    {slide.rebuildLabel}
                  </span>
                </button>

                <div className="space-y-3">
                  <div className="relative flex items-center">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={interactive.crossfadeMix}
                      onChange={(e) => onChangeCrossfade(Number(e.target.value))}
                      aria-label="Crossfade between flipped sample and finished recording"
                      className="w-full cut-slider"
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#6C675E] tabular-nums">
                    <span>{Math.round((1 - interactive.crossfadeMix) * 100)}%</span>
                    <span className="tracking-[0.14em] uppercase text-[#141312] font-semibold">
                      MIX
                    </span>
                    <span>{Math.round(interactive.crossfadeMix * 100)}%</span>
                  </div>
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={onSweepCrossfade}
                      className="px-3 py-1 text-xs font-mono border border-[#D8D2C5] rounded-[3px] text-[#141312] hover:bg-[#F3EFE6] transition-colors whitespace-nowrap"
                    >
                      Auto-sweep mix
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onChangeCrossfade(1)}
                  className="text-center group"
                >
                  <ArtworkCover
                    artwork={slide.recordArtwork}
                    imageUrl={media?.recordArtworkUrl}
                    alt={slide.recordLabel}
                    className={`w-22 h-22 sm:w-28 sm:h-28 rounded-[2px] mx-auto transition-opacity ${
                      interactive.crossfadeMix >= 0.5
                        ? 'opacity-100 ring-2 ring-[#141312]/15'
                        : 'opacity-70 group-hover:opacity-100'
                    }`}
                  />
                  <span className="mt-2.5 block text-xs sm:text-sm font-semibold text-[#141312] truncate">
                    {slide.recordLabel}
                  </span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
              <span className="font-semibold text-[#141312]">Crossfade</span>
              <span className="font-mono text-xs text-[#6C675E] tabular-nums">
                {slide.timeRange}
              </span>
            </div>
          </div>
        )}

        {/* 8. PITCH AUTOMATION CURVE SLIDE */}
        {slide.type === 'pitch-curve' && (() => {
          const startSt = slide.startSemitones;
          const endSt = interactive.curveEndOverride;
          const minTick = Math.min(...slide.yTicks, startSt, endSt);
          const maxTick = Math.max(...slide.yTicks, startSt, endSt);
          const tickSpan = Math.max(1, maxTick - minTick);

          const pPct = progress * 100;
          let curSt = liveSemitones ?? startSt;
          if (liveSemitones === undefined) {
            if (pPct >= slide.bendEndPct) curSt = endSt;
            else if (pPct > slide.bendStartPct) {
              const t = (pPct - slide.bendStartPct) / Math.max(1, slide.bendEndPct - slide.bendStartPct);
              curSt = startSt + (endSt - startSt) * (t * t * (3 - 2 * t));
            }
          }

          const chartW = 540;
          const chartH = 175;
          const padL = 42;
          const padR = 16;
          const padT = 16;
          const padB = 26;
          const plotW = chartW - padL - padR;
          const plotH = chartH - padT - padB;

          const valToY = (v: number) => padT + ((maxTick - v) / tickSpan) * plotH;
          const pctToX = (pct: number) => padL + (pct / 100) * plotW;

          const x0 = pctToX(0);
          const xBend1 = pctToX(slide.bendStartPct);
          const xBend2 = pctToX(slide.bendEndPct);
          const xEnd = pctToX(100);
          const yStart = valToY(startSt);
          const yEnd = valToY(endSt);

          const cp1x = xBend1 + (xBend2 - xBend1) * 0.45;
          const cp2x = xBend1 + (xBend2 - xBend1) * 0.55;
          const fullPath = `M ${x0} ${yStart} L ${xBend1} ${yStart} C ${cp1x} ${yStart}, ${cp2x} ${yEnd}, ${xBend2} ${yEnd} L ${xEnd} ${yEnd}`;

          const dotX = pctToX(pPct);
          const dotY = valToY(curSt);
          const activeSeg =
            slide.segments.find((s) => pPct >= s.startPct && pPct <= s.endPct) ??
            slide.segments[0];
          const activeColor = CUT_COLORS[activeSeg.cutId].main;

          return (
            <div className="flex-1 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center gap-3">
                  {slide.cutBadge && (
                    <span
                      className="inline-flex items-center justify-center w-8 h-8 rounded-[3px] font-display text-base font-bold text-white shrink-0"
                      style={{ backgroundColor: CUT_COLORS[slide.cutBadge].main }}
                    >
                      {slide.cutBadge}
                    </span>
                  )}
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
                    {slide.headline}
                  </h2>
                </div>
                <p className="mt-2 text-[15px] sm:text-base text-[#5C5850]">
                  {slide.subtitle}
                </p>
              </div>

              <WaveformView
                seed={slide.waveSeed}
                height={74}
                progress={progress}
                customPeaks={getRealSamplePeaks(slide.sampleIndex ?? 0)}
                segments={slide.segments}
                onSeek={onSeek}
              />

              <div>
                <div className="flex items-baseline justify-between mb-2">
                  <span className="text-sm text-[#5C5850]">{slide.relativeLabel}</span>
                  <span
                    className="font-mono text-xl font-semibold tabular-nums"
                    style={{ color: activeColor }}
                  >
                    {formatSemitones(curSt)}
                  </span>
                </div>

                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-44 block select-none cursor-pointer"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rel = (e.clientX - rect.left) / rect.width;
                    const plotRel = (rel * chartW - padL) / plotW;
                    onSeek(Math.max(0, Math.min(1, plotRel)));
                  }}
                >
                  <defs>
                    <clipPath id={`played-clip-${slide.id}`}>
                      <rect x={padL} y={0} width={Math.max(0, dotX - padL)} height={chartH} />
                    </clipPath>
                  </defs>

                  {slide.yTicks.map((tick) => {
                    const y = valToY(tick);
                    return (
                      <g key={tick}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={chartW - padR}
                          y2={y}
                          stroke="#E6E1D5"
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 10}
                          y={y + 4}
                          textAnchor="end"
                          fill="#6C675E"
                          fontSize="11"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          {tick > 0 ? `+${tick}` : tick}
                        </text>
                      </g>
                    );
                  })}

                  {[25, 50, 75].map((pct) => (
                    <line
                      key={pct}
                      x1={pctToX(pct)}
                      y1={padT}
                      x2={pctToX(pct)}
                      y2={chartH - padB}
                      stroke="#EDE8DD"
                      strokeWidth="1"
                    />
                  ))}

                  <path
                    d={fullPath}
                    fill="none"
                    stroke="#C7C1B5"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />

                  <path
                    d={fullPath}
                    fill="none"
                    stroke={activeColor}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    clipPath={`url(#played-clip-${slide.id})`}
                  />

                  <line
                    x1={dotX}
                    y1={padT - 4}
                    x2={dotX}
                    y2={chartH - padB}
                    stroke="#141312"
                    strokeWidth="1.5"
                  />
                  <polygon
                    points={`${dotX - 4},${padT - 6} ${dotX + 4},${padT - 6} ${dotX},${padT}`}
                    fill="#141312"
                  />

                  <circle cx={dotX} cy={dotY} r="5.5" fill={activeColor} stroke="#FAF8F2" strokeWidth="2" />

                  {slide.xLabels.map((lbl, idx) => {
                    const cx = padL + ((idx + 0.5) / slide.xLabels.length) * plotW;
                    const segColor = CUT_COLORS[(lbl as CutId) in CUT_COLORS ? (lbl as CutId) : 'B'].main;
                    return (
                      <text
                        key={idx}
                        x={cx}
                        y={chartH - 6}
                        textAnchor="middle"
                        fill={segColor}
                        fontSize="11"
                        fontWeight="600"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {lbl}
                      </text>
                    );
                  })}
                </svg>

                <div className="mt-2 flex items-center gap-4">
                  <label htmlFor="curve-target" className="text-xs text-[#6C675E] whitespace-nowrap">
                    Target bend
                  </label>
                  <input
                    id="curve-target"
                    type="range"
                    min={Math.max(-12, slide.startSemitones - 5)}
                    max={Math.min(12, slide.startSemitones + 7)}
                    step={0.5}
                    value={interactive.curveEndOverride}
                    onChange={(e) => onChangeCurveEnd(Number(e.target.value))}
                    className="flex-1 cut-slider"
                  />
                  <span className="font-mono text-xs tabular-nums text-[#141312] w-14 text-right">
                    {formatSemitones(interactive.curveEndOverride)} st
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E4DFD3] flex items-center justify-between text-xs sm:text-sm">
                <span className="font-semibold text-[#141312]">Real-time pitch automation</span>
                <span className="font-mono text-xs text-[#6C675E] tracking-wider">
                  SEMITONES
                </span>
              </div>
            </div>
          );
        })()}
      </div>
    </article>
  );
};

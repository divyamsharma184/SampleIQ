import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Loader2, Play, Square, Upload, Volume2 } from 'lucide-react';
import { audioEngine, type UserAudioMap } from '../audio/songEngine';
import {
  CUT_COLORS,
  type CutId,
  type SongBreakdown,
} from '../types/breakdown';
import {
  extractPeaksFromAudioBuffer,
  formatSemitones,
  formatTimecode,
} from '../utils/waveform';

interface SampleLabPanelProps {
  onPublishDeck: (breakdown: SongBreakdown) => void;
}

interface CutSliceConfig {
  label: string;
  startPct: number;
  endPct: number;
}

const DEFAULT_SLICES: Record<'A' | 'B' | 'C', CutSliceConfig> = {
  A: { label: 'Opening vocal / motif', startPct: 6, endPct: 32 },
  B: { label: 'Chord stab', startPct: 38, endPct: 58 },
  C: { label: 'Turnaround phrase', startPct: 64, endPct: 92 },
};

export const SampleLabPanel: React.FC<SampleLabPanelProps> = ({ onPublishDeck }) => {
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [loadingPreset, setLoadingPreset] = useState<boolean>(false);
  const [sourceName, setSourceName] = useState('I Do Love You');
  const [sourceArtist, setSourceArtist] = useState('Barbara Mason (1968)');
  const [sourceArtUrl, setSourceArtUrl] = useState<string | undefined>(undefined);
  const [trackTitle, setTrackTitle] = useState('My Custom Flip');
  const [selectedCut, setSelectedCut] = useState<'A' | 'B' | 'C'>('A');
  const [slices, setSlices] = useState<Record<'A' | 'B' | 'C', CutSliceConfig>>(DEFAULT_SLICES);
  const [pitchSemitones, setPitchSemitones] = useState<number>(2);
  const [reverseTape, setReverseTape] = useState<boolean>(false);
  const [targetBpm, setTargetBpm] = useState<number>(150);
  const [barPattern, setBarPattern] = useState<('A' | 'B' | 'C')[]>(['A', 'A', 'B', 'B']);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPreset = async (preset: 'soul' | 'funk' | 'jazz') => {
    audioEngine.stop();
    setIsPreviewPlaying(false);
    setUploadError(null);
    setLoadingPreset(true);
    try {
      const loaded = await audioEngine.loadLabSamplePreset(preset);
      if (!loaded) {
        setUploadError('Could not load studio sample preview. Try uploading a local MP3 or WAV file.');
        return;
      }
      setBuffer(loaded.buffer);
      setSourceName(loaded.name);
      setSourceArtist(loaded.artist);
      setSourceArtUrl(loaded.artworkUrl);
      if (preset === 'soul') {
        setTrackTitle('Barbara Mason Flip (+2 st)');
        setPitchSemitones(2);
        setTargetBpm(158);
        setReverseTape(false);
      } else if (preset === 'funk') {
        setTrackTitle('Edwin Birdsong Funk Flip (+1 st)');
        setPitchSemitones(1);
        setTargetBpm(123);
        setReverseTape(false);
      } else {
        setTrackTitle('Herbie Hancock Dark Flip (-7 st)');
        setPitchSemitones(-7);
        setTargetBpm(94);
        setReverseTape(false);
      }
    } catch {
      setUploadError('Failed to decode audio preview.');
    } finally {
      setLoadingPreset(false);
    }
  };

  useEffect(() => {
    void loadPreset('soul');
    return () => {
      audioEngine.stop();
    };
  }, []);

  const peaks = useMemo(() => {
    if (!buffer) return [];
    return extractPeaksFromAudioBuffer(buffer, 128);
  }, [buffer]);

  const duration = buffer?.duration ?? 30;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    audioEngine.stop();
    setIsPreviewPlaying(false);
    try {
      const decoded = await audioEngine.decodeAudioFile(file);
      setBuffer(decoded);
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      setSourceName(cleanName);
      setSourceArtist('Uploaded Audio');
      setSourceArtUrl(undefined);
      setTrackTitle(`${cleanName} (Flip)`);
    } catch {
      setUploadError(
        'Could not decode this audio file. Please upload a valid MP3, WAV, M4A, or OGG file.'
      );
    }
  };

  const buildUserAudioMap = (): UserAudioMap => {
    if (!buffer) return {};
    const map: UserAudioMap = {};
    (['A', 'B', 'C'] as const).forEach((id) => {
      const cfg = slices[id];
      const startSec = (cfg.startPct / 100) * duration;
      const endSec = Math.max(startSec + 0.35, (cfg.endPct / 100) * duration);
      map[id] = { buffer, startSec, endSec };
    });
    return map;
  };

  const buildTempSong = (id: string): SongBreakdown => {
    const aStart = (slices.A.startPct / 100) * duration;
    const aEnd = (slices.A.endPct / 100) * duration;
    const bStart = (slices.B.startPct / 100) * duration;
    const bEnd = (slices.B.endPct / 100) * duration;
    const cStart = (slices.C.startPct / 100) * duration;
    const cEnd = (slices.C.endPct / 100) * duration;
    const aDur = Math.max(0.5, aEnd - aStart);
    const rate = Math.pow(2, pitchSemitones / 12);

    const mergedBlocks: { id: string; cutId: CutId; startBar: number; spanBars: number }[] = [];
    for (let i = 0; i < 4; i++) {
      const cid = barPattern[i];
      const prev = mergedBlocks[mergedBlocks.length - 1];
      if (prev && prev.cutId === cid && prev.startBar + prev.spanBars === i && prev.spanBars < 2) {
        prev.spanBars += 1;
      } else {
        mergedBlocks.push({ id: `lab-blk-${i}`, cutId: cid, startBar: i, spanBars: 1 });
      }
    }

    const sampleArt = {
      style: 'vintage-soul' as const,
      palette: ['#2B1810', '#0F7A65', '#E5B469', '#FAF4E8'] as [string, string, string, string],
      monogram: sourceName.slice(0, 2).toUpperCase() || 'SP',
      topLabel: sourceArtist.toUpperCase().slice(0, 16),
      bottomLabel: sourceName.toUpperCase().slice(0, 16),
      imageUrl: sourceArtUrl,
    };

    const recordArt = {
      style: 'abstract-press' as const,
      palette: ['#141312', '#D92B4B', '#F59E0B', '#FAF8F2'] as [string, string, string, string],
      monogram: trackTitle.slice(0, 2).toUpperCase() || 'FL',
      topLabel: 'SAMPLE LAB',
      bottomLabel: `${targetBpm} BPM`,
      imageUrl: sourceArtUrl,
    };

    return {
      id,
      title: trackTitle.trim() || 'Custom Sample Flip',
      artist: 'Sample Lab Session',
      album: 'Custom SampleIQ Deck',
      year: new Date().getFullYear().toString(),
      producer: 'You',
      bpm: targetBpm,
      key: reverseTape ? 'Reversed Audio' : 'Custom Audio',
      genre: 'Sample Flip',
      summary: `Chopped live in the Sample Lab from "${sourceName}" (${sourceArtist}) across three real audio cuts, transposed ${formatSemitones(pitchSemitones)} semitones${reverseTape ? ' in reverse' : ''} at ${targetBpm} BPM.`,
      artwork: recordArt,
      samples: [
        {
          title: sourceName,
          artist: sourceArtist,
          album: 'Source Recording',
          year: 'SRC',
          howUsed: `Cut A (${slices.A.label}), Cut B (${slices.B.label}), Cut C (${slices.C.label})`,
          pitchShiftLabel: `${reverseTape ? 'Rev · ' : ''}${formatSemitones(pitchSemitones)} st`,
          artwork: sampleArt,
          artworkUrl: sourceArtUrl,
        },
      ],
      audioConfig: {
        recordSearchQuery: '',
        recordWindowStartSec: aStart,
        recordWindowDurationSec: Math.min(12, Math.max(4, duration - aStart)),
        reverseSample: reverseTape,
        cutSlices: {
          A: { startSec: aStart, durationSec: aDur, sampleIndex: 0 },
          B: { startSec: bStart, durationSec: Math.max(0.5, bEnd - bStart), sampleIndex: 0 },
          C: { startSec: cStart, durationSec: Math.max(0.5, cEnd - cStart), sampleIndex: 0 },
          D: { startSec: aStart, durationSec: aDur, sampleIndex: 0 },
          E: { startSec: bStart, durationSec: Math.max(0.5, bEnd - bStart), sampleIndex: 0 },
        },
      },
      isUserLab: true,
      slides: [
        {
          id: `${id}-1`,
          type: 'sample',
          kicker: 'ORIGINAL SAMPLE',
          rightMeta: 'SOURCE AUDIO',
          cutId: 'A',
          cutName: slices.A.label,
          sampleIndex: 0,
          sampleTitle: sourceName,
          sampleArtist: sourceArtist,
          sampleAlbum: 'Source Recording',
          sampleYear: 'SRC',
          timestampRange: `${formatTimecode(aStart)} - ${formatTimecode(aEnd)}`,
          startSec: aStart,
          endSec: aEnd,
          bracketStartPct: slices.A.startPct,
          bracketEndPct: slices.A.endPct,
          footerLeft: 'Original recording speed',
          artwork: sampleArt,
          waveSeed: 702,
          bpm: targetBpm,
        },
        {
          id: `${id}-2`,
          type: 'pitch-timing',
          kicker: 'PITCH AND TIMING',
          rightMeta: 'CUT A',
          cutId: 'A',
          cutName: slices.A.label,
          sampleIndex: 0,
          sampleTitle: sourceName.toUpperCase(),
          sampleTimestamp: formatTimecode(aStart),
          headline: reverseTape
            ? `Reversed & ${formatSemitones(pitchSemitones)} semitones`
            : pitchSemitones > 0
              ? `Pitched up ${formatSemitones(pitchSemitones)} semitones`
              : pitchSemitones < 0
                ? `Dropped ${formatSemitones(pitchSemitones)} semitones`
                : 'Original pitch, chopped tight',
          subtitle: 'Compare the raw original recording against your real transposed audio cut.',
          topLabel: 'Original recording',
          bottomLabel: reverseTape ? 'Reversed & pitched' : 'Flipped cut',
          originalDurationSec: Number(aDur.toFixed(2)),
          processedDurationSec: Number((aDur / rate).toFixed(2)),
          pitchSemitones,
          stretchRatio: Number((1 / rate).toFixed(2)),
          reverseSample: reverseTape,
          waveSeed: 703,
          bpm: targetBpm,
        },
        {
          id: `${id}-3`,
          type: 'reconstruction',
          kicker: 'RECONSTRUCTION',
          rightMeta: `${targetBpm} BPM`,
          headline: 'Your four-bar chop sequence',
          subtitle: 'Click any bar cell to re-sequence your live real audio slices.',
          bpm: targetBpm,
          bars: 4,
          rows: ['A', 'B', 'C'],
          blocks: mergedBlocks,
          pitchSemitones,
          reverseSample: reverseTape,
          cutDescriptions: {
            A: slices.A.label,
            B: slices.B.label,
            C: slices.C.label,
          },
          waveSeed: 705,
        },
        {
          id: `${id}-4`,
          type: 'pitch-curve',
          kicker: 'PITCH AUTOMATION',
          rightMeta: `${targetBpm} BPM`,
          headline: 'Bend your sample live',
          subtitle: 'Hear your real audio slice glide smoothly across semitones.',
          bpm: targetBpm,
          sampleIndex: 0,
          relativeLabel: `Pitch relative to ${sourceName}`,
          startSemitones: pitchSemitones,
          endSemitones: Math.min(12, pitchSemitones + 3),
          bendStartPct: 26,
          bendEndPct: 60,
          yTicks: [
            Math.floor(pitchSemitones),
            Math.floor(pitchSemitones + 1.5),
            Math.ceil(pitchSemitones + 3),
          ],
          xLabels: barPattern,
          segments: mergedBlocks.map((b) => ({
            cutId: b.cutId,
            startPct: (b.startBar / 4) * 100,
            endPct: ((b.startBar + b.spanBars) / 4) * 100,
          })),
          waveSeed: 708,
        },
      ],
    };
  };

  const handleAuditionSlice = (cutId: 'A' | 'B' | 'C', pitched: boolean) => {
    if (!buffer) return;
    const map = buildUserAudioMap();
    const song = buildTempSong('lab-audition');
    audioEngine.auditionCut(
      song,
      null,
      cutId,
      pitched ? pitchSemitones : 0,
      pitched ? reverseTape : false,
      map
    );
  };

  const handleTogglePreview = () => {
    if (isPreviewPlaying) {
      audioEngine.stop();
      setIsPreviewPlaying(false);
      return;
    }
    if (!buffer) return;
    const userAudio = buildUserAudioMap();
    const song = buildTempSong('lab-preview');
    const reconSlide = song.slides[2];

    setIsPreviewPlaying(true);
    audioEngine.playSlide({
      song,
      slide: reconSlide,
      media: null,
      userAudio,
      reverseOverride: reverseTape,
      loop: true,
      onProgress: (p) => setPreviewProgress(p),
    });
  };

  const handlePublish = () => {
    if (!buffer) return;
    audioEngine.stop();
    setIsPreviewPlaying(false);
    const songId = `lab-${Date.now()}`;
    audioEngine.registerUserAudio(songId, buildUserAudioMap());
    onPublishDeck(buildTempSong(songId));
  };

  const activeSlice = slices[selectedCut];
  const activeColor = CUT_COLORS[selectedCut];

  return (
    <section className="max-w-[1120px] mx-auto py-8 px-4 sm:px-6">
      <div className="border-b border-[#E2DDD2] pb-6 mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.14em] uppercase text-[#6C675E]">
            Real Audio Chopper · Web Audio DSP
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
            Sample Lab
          </h1>
          <p className="mt-2 text-[15px] text-[#5C5850] max-w-2xl">
            Upload your own MP3 or WAV—or load a real classic soul, funk, or jazz recording—carve
            Cuts A, B, and C right off the real waveform, pitch or reverse the tape, and publish an
            interactive SampleIQ deck.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#D8D2C5] text-sm font-medium text-[#141312] rounded-[3px] hover:border-[#141312] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Upload MP3 / WAV</span>
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="mb-6 p-3.5 border border-[#D92B4B]/40 bg-[#FCEEF1] rounded-[3px] text-sm text-[#991B33]">
          {uploadError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Source Selector & Real Audio Waveform */}
          <div className="bg-[#FAF8F2] border border-[#E2DDD2] rounded-[4px] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E4DFD3]">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141312]">{sourceName}</h2>
                <p className="font-mono text-xs text-[#6C675E] tabular-nums">
                  {sourceArtist} · {buffer ? `${duration.toFixed(2)} s real audio` : 'Loading...'}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] rounded-[3px]">
                {(
                  [
                    ['soul', 'Barbara Mason (1968)'],
                    ['funk', 'Edwin Birdsong (1979)'],
                    ['jazz', 'Herbie Hancock (1969)'],
                  ] as const
                ).map(([key, lbl]) => (
                  <button
                    key={key}
                    type="button"
                    disabled={loadingPreset}
                    onClick={() => void loadPreset(key)}
                    className="px-2.5 py-1 text-xs font-medium text-[#5C5850] hover:text-[#141312] hover:bg-white rounded-[2px] transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 relative">
              {loadingPreset && (
                <div className="absolute inset-0 z-10 bg-[#FAF8F2]/80 flex items-center justify-center gap-2 text-xs font-mono text-[#141312]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading real studio recording...</span>
                </div>
              )}

              <svg
                viewBox="0 0 640 124"
                preserveAspectRatio="none"
                className="w-full h-32 block select-none bg-[#F5F2EA] rounded-[2px] border border-[#E4DFD3]"
              >
                {(['A', 'B', 'C'] as const).map((cid) => {
                  const cfg = slices[cid];
                  const x = (cfg.startPct / 100) * 640;
                  const w = Math.max(4, ((cfg.endPct - cfg.startPct) / 100) * 640);
                  const isSel = selectedCut === cid;
                  return (
                    <g key={cid}>
                      <rect
                        x={x}
                        y={0}
                        width={w}
                        height={124}
                        fill={CUT_COLORS[cid].main}
                        opacity={isSel ? 0.14 : 0.06}
                      />
                      <line
                        x1={x}
                        y1={0}
                        x2={x}
                        y2={124}
                        stroke={CUT_COLORS[cid].main}
                        strokeWidth={isSel ? 2 : 1}
                      />
                      <line
                        x1={x + w}
                        y1={0}
                        x2={x + w}
                        y2={124}
                        stroke={CUT_COLORS[cid].main}
                        strokeWidth={isSel ? 2 : 1}
                      />
                      <text
                        x={x + 6}
                        y={16}
                        fill={CUT_COLORS[cid].main}
                        fontSize="11"
                        fontWeight="700"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {cid}
                      </text>
                    </g>
                  );
                })}

                {peaks.map((amp, i) => {
                  const step = 640 / Math.max(1, peaks.length);
                  const x = i * step;
                  const pct = (i / Math.max(1, peaks.length - 1)) * 100;
                  let fill = '#5C646B';
                  for (const cid of ['A', 'B', 'C'] as const) {
                    if (pct >= slices[cid].startPct && pct <= slices[cid].endPct) {
                      fill = CUT_COLORS[cid].main;
                      break;
                    }
                  }
                  const halfH = Math.max(2, amp * 46);
                  return (
                    <rect
                      key={i}
                      x={x}
                      y={62 - halfH}
                      width={Math.max(2, step * 0.68)}
                      height={halfH * 2}
                      rx={0.5}
                      fill={fill}
                    />
                  );
                })}
              </svg>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              <div className="sm:col-span-5 flex items-center gap-2">
                {(['A', 'B', 'C'] as const).map((cid) => {
                  const isSel = selectedCut === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => setSelectedCut(cid)}
                      style={{
                        borderColor: isSel ? CUT_COLORS[cid].main : '#D8D2C5',
                        backgroundColor: isSel ? CUT_COLORS[cid].surface : '#FFFFFF',
                        color: isSel ? CUT_COLORS[cid].text : '#5C5850',
                      }}
                      className="flex-1 py-2 px-3 rounded-[3px] border font-mono text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Cut {cid}
                    </button>
                  );
                })}
              </div>

              <div className="sm:col-span-7 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={!buffer}
                  onClick={() => handleAuditionSlice(selectedCut, false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#D8D2C5] bg-white rounded-[3px] text-[#141312] hover:border-[#141312] disabled:opacity-40 whitespace-nowrap"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Original</span>
                </button>
                <button
                  type="button"
                  disabled={!buffer}
                  onClick={() => handleAuditionSlice(selectedCut, true)}
                  style={{ backgroundColor: activeColor.main }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-[3px] text-white hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>
                    {reverseTape ? 'Rev · ' : ''}
                    {formatSemitones(pitchSemitones)} st
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-[#E4DFD3] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-medium text-[#5C5850]">
                    Cut {selectedCut} start
                  </span>
                  <span className="font-mono tabular-nums text-[#141312]">
                    {formatTimecode((activeSlice.startPct / 100) * duration)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, activeSlice.endPct - 5)}
                  step={1}
                  value={activeSlice.startPct}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSlices((prev) => ({
                      ...prev,
                      [selectedCut]: { ...prev[selectedCut], startPct: val },
                    }));
                  }}
                  className="w-full cut-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-medium text-[#5C5850]">
                    Cut {selectedCut} end
                  </span>
                  <span className="font-mono tabular-nums text-[#141312]">
                    {formatTimecode((activeSlice.endPct / 100) * duration)}
                  </span>
                </div>
                <input
                  type="range"
                  min={Math.min(100, activeSlice.startPct + 5)}
                  max={100}
                  step={1}
                  value={activeSlice.endPct}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSlices((prev) => ({
                      ...prev,
                      [selectedCut]: { ...prev[selectedCut], endPct: val },
                    }));
                  }}
                  className="w-full cut-slider"
                />
              </div>
            </div>
          </div>

          {/* 4-Bar Flip Sequencer */}
          <div className="bg-[#FAF8F2] border border-[#E2DDD2] rounded-[4px] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141312]">
                  Four-bar chop sequence
                </h2>
                <p className="text-xs text-[#6C675E]">
                  Assign Cut A, B, or C to each bar and preview your real sliced audio.
                </p>
              </div>
              <button
                type="button"
                disabled={!buffer}
                onClick={handleTogglePreview}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#141312] text-[#FAF8F2] text-xs font-medium rounded-[3px] hover:bg-[#2B2927] disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {isPreviewPlaying ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Preview sequence</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-3">
              {barPattern.map((cid, barIdx) => {
                const isActive =
                  isPreviewPlaying && Math.floor(previewProgress * 4) === barIdx;
                return (
                  <div
                    key={barIdx}
                    className="border border-[#E4DFD3] bg-white rounded-[3px] p-3"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-[11px] text-[#6C675E]">
                        BAR {barIdx + 1}
                      </span>
                      <span
                        className="font-mono text-xs font-bold"
                        style={{ color: CUT_COLORS[cid].main }}
                      >
                        {cid}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['A', 'B', 'C'] as const).map((opt) => {
                        const selected = cid === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setBarPattern((prev) =>
                                prev.map((v, i) => (i === barIdx ? opt : v))
                              );
                            }}
                            style={{
                              backgroundColor: selected
                                ? isActive
                                  ? CUT_COLORS[opt].main
                                  : CUT_COLORS[opt].soft
                                : '#F5F2EA',
                              color: selected
                                ? isActive
                                  ? '#FFFFFF'
                                  : CUT_COLORS[opt].text
                                : '#6C675E',
                            }}
                            className="py-2 rounded-[2px] font-display text-xs font-bold transition-colors"
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 4 columns: Pitch, Reverse, BPM & Publish */}
        <div className="lg:col-span-4 bg-[#FAF8F2] border border-[#E2DDD2] rounded-[4px] p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#141312]">
              Flip settings
            </h2>
            <p className="text-xs text-[#6C675E] mt-0.5">
              Adjust real tape speed, pitch, and direction before publishing.
            </p>
          </div>

          <div>
            <label
              htmlFor="lab-track-title"
              className="block text-xs font-semibold text-[#141312] mb-1.5"
            >
              Flip title
            </label>
            <input
              id="lab-track-title"
              type="text"
              value={trackTitle}
              onChange={(e) => setTrackTitle(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#D8D2C5] rounded-[3px] text-sm text-[#141312] focus:outline-none focus:border-[#141312]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="lab-pitch" className="font-semibold text-[#141312]">
                Pitch / tape speed
              </label>
              <span className="font-mono tabular-nums text-[#D92B4B] font-semibold">
                {formatSemitones(pitchSemitones)} st
              </span>
            </div>
            <input
              id="lab-pitch"
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={pitchSemitones}
              onChange={(e) => setPitchSemitones(Number(e.target.value))}
              className="w-full cut-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="lab-bpm" className="font-semibold text-[#141312]">
                Sequence tempo
              </label>
              <span className="font-mono tabular-nums text-[#141312] font-semibold">
                {targetBpm} BPM
              </span>
            </div>
            <input
              id="lab-bpm"
              type="range"
              min={72}
              max={174}
              step={1}
              value={targetBpm}
              onChange={(e) => setTargetBpm(Number(e.target.value))}
              className="w-full cut-slider"
            />
          </div>

          <div className="flex items-center justify-between py-2 border-y border-[#E4DFD3]">
            <span className="text-xs font-semibold text-[#141312]">Reverse sample tape</span>
            <button
              type="button"
              onClick={() => setReverseTape((v) => !v)}
              className={`px-3 py-1.5 text-xs font-mono rounded-[3px] border transition-colors ${
                reverseTape
                  ? 'bg-[#141312] text-[#FAF8F2] border-[#141312]'
                  : 'bg-white text-[#5C5850] border-[#D8D2C5]'
              }`}
            >
              {reverseTape ? 'ON' : 'OFF'}
            </button>
          </div>

          <button
            type="button"
            disabled={!buffer}
            onClick={handlePublish}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#D92B4B] text-white text-sm font-semibold rounded-[3px] hover:bg-[#BE223F] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <span>Publish to SampleIQ Deck</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};

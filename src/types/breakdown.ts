export type CutId = 'A' | 'B' | 'C' | 'D' | 'E';

export interface CutColorSpec {
  main: string;
  soft: string;
  surface: string;
  text: string;
}

export const CUT_COLORS: Record<CutId | 'neutral', CutColorSpec> = {
  A: {
    main: '#D92B4B',
    soft: '#F1C1CA',
    surface: '#FCEEF1',
    text: '#B71E3B',
  },
  B: {
    main: '#1B5CD6',
    soft: '#B8CEEE',
    surface: '#EDF3FC',
    text: '#1449B0',
  },
  C: {
    main: '#0F7A65',
    soft: '#B5DDD4',
    surface: '#EAF6F3',
    text: '#0B6351',
  },
  D: {
    main: '#C85A17',
    soft: '#E8C1A6',
    surface: '#FBF1EA',
    text: '#A8480E',
  },
  E: {
    main: '#7C3AED',
    soft: '#D6C4F7',
    surface: '#F3EEFE',
    text: '#6426CE',
  },
  neutral: {
    main: '#24333F',
    soft: '#C9D0D5',
    surface: '#F0F2F3',
    text: '#24333F',
  },
};

export interface ArtworkSpec {
  style:
    | 'pop-collage'
    | 'vintage-soul'
    | 'noir-tape'
    | 'french-disco'
    | 'dusty-jazz'
    | 'gold-soul'
    | 'abstract-press';
  palette: [string, string, string, string];
  monogram: string;
  topLabel?: string;
  bottomLabel?: string;
  imageUrl?: string;
}

export interface RealAudioSliceSpec {
  /** Start offset inside the 30s sample preview (seconds) */
  startSec: number;
  /** Duration of the slice (seconds) */
  durationSec: number;
  /** Which sample index (0 = first sample) */
  sampleIndex?: number;
}

export interface RealAudioConfig {
  /** Search query used to resolve real iTunes preview & artwork for the finished track */
  recordSearchQuery: string;
  recordArtistMatch?: string;
  /** Pre-resolved proxy URLs (populated by server or cached resolver) */
  recordPreviewUrl?: string;
  recordArtworkUrl?: string;
  /** Window within the 30s recording preview to play on Recording / Rhythm / Crossfade slides */
  recordWindowStartSec: number;
  recordWindowDurationSec: number;
  /** Per-cut real slice timestamps inside the 30s sample preview */
  cutSlices: Record<CutId, RealAudioSliceSpec>;
  /** Whether the sample is reversed in the finished song (e.g. Kendrick - Money Trees / Beach House) */
  reverseSample?: boolean;
}

export interface WaveSegment {
  cutId: CutId | 'neutral';
  startPct: number;
  endPct: number;
  caption?: string;
}

export interface ChopBlock {
  id: string;
  cutId: CutId;
  startBar: number; // 0-indexed (0..3)
  spanBars: number; // 1 or 2
  label?: string;
}

export interface RecordingSlide {
  id: string;
  type: 'recording';
  kicker: string;
  rightMeta: string;
  trackTitle: string;
  artist: string;
  album: string;
  producer: string;
  bpm: number;
  timeStartSec: number;
  timeEndSec: number;
  artwork: ArtworkSpec;
  segments: WaveSegment[];
  footerLeft: string;
  waveSeed: number;
  pitchSemitones?: number;
}

export interface SampleSlide {
  id: string;
  type: 'sample';
  kicker: string;
  rightMeta: string;
  cutId: CutId;
  cutName: string;
  sampleIndex?: number;
  sampleTitle: string;
  sampleArtist: string;
  sampleAlbum: string;
  sampleYear: string;
  timestampRange: string;
  startSec: number;
  endSec: number;
  bracketStartPct: number;
  bracketEndPct: number;
  footerLeft: string;
  artwork: ArtworkSpec;
  waveSeed: number;
  bpm: number;
}

export interface PitchTimingSlide {
  id: string;
  type: 'pitch-timing';
  kicker: string;
  rightMeta: string;
  cutId: CutId;
  cutName: string;
  sampleIndex?: number;
  sampleTitle: string;
  sampleTimestamp: string;
  headline: string;
  subtitle: string;
  topLabel: string;
  bottomLabel: string;
  originalDurationSec: number;
  processedDurationSec: number;
  pitchSemitones: number;
  stretchRatio: number;
  reverseSample?: boolean;
  waveSeed: number;
  bpm: number;
}

export interface ReconstructionSlide {
  id: string;
  type: 'reconstruction';
  kicker: string;
  rightMeta: string;
  headline: string;
  subtitle: string;
  bpm: number;
  bars: number;
  rows: CutId[];
  blocks: ChopBlock[];
  pitchSemitones: number;
  reverseSample?: boolean;
  cutDescriptions: Partial<Record<CutId, string>>;
  waveSeed: number;
}

export interface TwoWaysSlide {
  id: string;
  type: 'two-ways';
  kicker: string;
  rightMeta: string;
  cutId: CutId;
  cutName: string;
  sampleIndex?: number;
  sampleTitle: string;
  sampleTimestamp: string;
  bpm: number;
  hookHeadline: string;
  hookSubtitle: string;
  verseHeadline: string;
  verseSubtitle: string;
  verseNote: string;
  pitchSemitones: number;
  reverseSample?: boolean;
  waveSeed: number;
}

export type StemKey = 'chops' | 'bass' | 'snare' | 'hats';

export interface RhythmSectionSlide {
  id: string;
  type: 'rhythm-section';
  kicker: string;
  rightMeta: string;
  headline: string;
  subtitle: string;
  bpm: number;
  initialStems: StemKey[];
  chopBlocks: { cutId: CutId; startBar: number; spanBars: number }[];
  bassFreqLowHz: number;
  bassFreqHighHz: number;
  pitchSemitones: number;
  footerLeft: string;
  footerRight: string;
  waveSeed: number;
}

export interface CrossfadeSlide {
  id: string;
  type: 'crossfade';
  kicker: string;
  rightMeta: string;
  headline: string;
  subtitle: string;
  bpm: number;
  timeRange: string;
  rebuildLabel: string;
  recordLabel: string;
  rebuildArtwork: ArtworkSpec;
  recordArtwork: ArtworkSpec;
  segments: WaveSegment[];
  pitchSemitones: number;
  reverseSample?: boolean;
  sampleIndex?: number;
  waveSeed: number;
}

export interface PitchCurveSlide {
  id: string;
  type: 'pitch-curve';
  kicker: string;
  rightMeta: string;
  cutBadge?: CutId;
  sampleIndex?: number;
  headline: string;
  subtitle: string;
  bpm: number;
  relativeLabel: string;
  startSemitones: number;
  endSemitones: number;
  bendStartPct: number;
  bendEndPct: number;
  yTicks: number[];
  xLabels: string[];
  segments: WaveSegment[];
  waveSeed: number;
}

export type BreakdownSlide =
  | RecordingSlide
  | SampleSlide
  | PitchTimingSlide
  | ReconstructionSlide
  | TwoWaysSlide
  | RhythmSectionSlide
  | CrossfadeSlide
  | PitchCurveSlide;

export interface SampleCredit {
  title: string;
  artist: string;
  album: string;
  year: string;
  howUsed: string;
  pitchShiftLabel: string;
  artwork: ArtworkSpec;
  searchQuery?: string;
  previewUrl?: string;
  artworkUrl?: string;
}

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface SongBreakdown {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  producer: string;
  bpm: number;
  secondaryBpm?: number;
  key: string;
  genre: string;
  summary: string;
  artwork: ArtworkSpec;
  samples: SampleCredit[];
  audioConfig: RealAudioConfig;
  slides: BreakdownSlide[];
  sources?: SourceCitation[];
  isGenerated?: boolean;
  isUserLab?: boolean;
}

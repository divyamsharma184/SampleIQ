import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Disc3,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { SongBreakdown } from '../types/breakdown';

interface SongBreakerPanelProps {
  onBreakdownCreated: (breakdown: SongBreakdown) => void;
}

interface CatalogTrack {
  trackName: string;
  artistName: string;
  albumName: string;
  releaseYear: string;
  previewUrl: string;
  artworkUrl: string;
  rawPreviewUrl: string;
  rawArtworkUrl: string;
}

interface QuickFlipPair {
  label: string;
  songQuery: string;
  sampleQuery: string;
  producer: string;
  bpm: number;
  pitchSemitones: number;
  reverseSample: boolean;
  notes: string;
}

const QUICK_FLIP_PAIRS: QuickFlipPair[] = [
  {
    label: 'Kanye West – Gold Digger',
    songQuery: 'Kanye West Gold Digger',
    sampleQuery: 'Ray Charles I Got a Woman',
    producer: 'Kanye West, Jon Brion',
    bpm: 93,
    pitchSemitones: 1,
    reverseSample: false,
    notes: 'Chops Ray Charles’ 1954 R&B classic "I Got a Woman" into punchy vocal stabs locked over a swinging 93 BPM bounce.',
  },
  {
    label: "J Dilla – Don't Cry",
    songQuery: "J Dilla Don't Cry",
    sampleQuery: "The Escorts I Can't Stand To See You Cry",
    producer: 'J Dilla',
    bpm: 84,
    pitchSemitones: 2,
    reverseSample: false,
    notes: 'Rapid micro-chops of The Escorts’ 1974 soul ballad rearranged on the MPC into a stuttering melodic refrain.',
  },
  {
    label: 'Drake – Pound Cake',
    songQuery: 'Drake Pound Cake Paris Morton Music 2',
    sampleQuery: 'Ellie Goulding Dont Say a Word',
    producer: 'Boi-1da, Jordan Evans',
    bpm: 83,
    pitchSemitones: -2,
    reverseSample: false,
    notes: 'Pitches down and chops Ellie Goulding’s vocal swell into a cavernous, moody hip-hop loop.',
  },
  {
    label: 'Nujabes – Feather',
    songQuery: 'Nujabes Feather',
    sampleQuery: 'Yusef Lateef Love Theme From Spartacus',
    producer: 'Nujabes',
    bpm: 90,
    pitchSemitones: 0,
    reverseSample: false,
    notes: 'Lifts the warm piano motif from Yusef Lateef’s jazz arrangement and pairs it with crisp jazzy percussion.',
  },
  {
    label: 'Nas – N.Y. State of Mind',
    songQuery: 'Nas N.Y. State of Mind',
    sampleQuery: 'Joe Chambers Mind Rain',
    producer: 'DJ Premier',
    bpm: 84,
    pitchSemitones: 0,
    reverseSample: false,
    notes: 'DJ Premier slices Joe Chambers’ eerie jazz piano chords into a stark, tension-filled two-bar boom-bap loop.',
  },
  {
    label: 'OutKast – Ms. Jackson',
    songQuery: 'Outkast Ms. Jackson',
    sampleQuery: 'The Brothers Johnson Strawberry Letter 23',
    producer: 'Earthtone III',
    bpm: 95,
    pitchSemitones: 0,
    reverseSample: true,
    notes: 'Flips The Brothers Johnson’s funk guitar break in reverse to build the swirling, unmistakable hook bed.',
  },
];

const SUGGESTED_AI_SONGS = [
  'Kendrick Lamar - DUCKWORTH.',
  "J Dilla - Don't Cry",
  'MF DOOM - Rapp Snitch Knishes',
  'Kanye West - Bound 2',
  'Drake - Pound Cake / Paris Morton Music 2',
  'Nujabes - Feather',
];

interface TrackPickerProps {
  id: string;
  stepNumber: string;
  label: string;
  placeholder: string;
  accentColor: string;
  selected: CatalogTrack | null;
  onSelect: (track: CatalogTrack | null) => void;
  playingUrl: string | null;
  onTogglePreview: (url: string) => void;
  disabled?: boolean;
}

const TrackPicker: React.FC<TrackPickerProps> = ({
  id,
  stepNumber,
  label,
  placeholder,
  accentColor,
  selected,
  onSelect,
  playingUrl,
  onTogglePreview,
  disabled,
}) => {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<CatalogTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    const cleaned = term.trim();
    if (cleaned.length < 2 || selected) {
      setResults([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/track/search?term=${encodeURIComponent(cleaned)}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!controller.signal.aborted) {
          setResults(Array.isArray(data?.tracks) ? data.tracks : []);
          setHasSearched(true);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setResults([]);
          setHasSearched(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [term, selected]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="flex items-center gap-2 text-sm font-semibold text-[#141312]">
          <span
            className="font-mono text-[11px] font-semibold tracking-wider px-1.5 py-0.5 rounded-[2px] text-[#FAF8F2]"
            style={{ backgroundColor: accentColor }}
          >
            {stepNumber}
          </span>
          <span>{label}</span>
        </label>
        {selected && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onSelect(null);
              setTerm('');
              setResults([]);
            }}
            className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[#6C675E] hover:text-[#141312] transition-colors whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Change</span>
          </button>
        )}
      </div>

      {selected ? (
        <div className="flex items-center gap-3.5 p-3 bg-white border border-[#141312] rounded-[3px]">
          <div className="w-12 h-12 rounded-[2px] overflow-hidden bg-[#EFECE3] border border-[#E2DDD2] shrink-0">
            {selected.artworkUrl ? (
              <img
                src={selected.artworkUrl}
                alt={`${selected.trackName} cover`}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#9A9488]">
                <Disc3 className="w-5 h-5" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#0F7A65] shrink-0" />
              <p className="text-sm font-semibold text-[#141312] truncate">{selected.trackName}</p>
            </div>
            <p className="text-xs text-[#5C5850] truncate">
              {selected.artistName}
              {selected.releaseYear ? ` · ${selected.releaseYear}` : ''}
            </p>
          </div>
          {selected.previewUrl && (
            <button
              type="button"
              onClick={() => onTogglePreview(selected.previewUrl)}
              aria-label={playingUrl === selected.previewUrl ? 'Stop preview' : 'Preview audio'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#D8D2C5] rounded-[3px] text-xs font-mono text-[#141312] hover:border-[#141312] transition-colors whitespace-nowrap shrink-0"
            >
              {playingUrl === selected.previewUrl ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </>
              )}
            </button>
          )}
        </div>
      ) : (
        <div className="relative">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#6C675E] absolute left-3.5 pointer-events-none" />
            <input
              id={id}
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={placeholder}
              disabled={disabled}
              className="w-full pl-10 pr-9 py-2.5 bg-white border border-[#D8D2C5] rounded-[3px] text-sm text-[#141312] placeholder:text-[#9A9488] focus:outline-none focus:border-[#141312] transition-colors"
            />
            {searching && (
              <Loader2 className="w-4 h-4 text-[#6C675E] animate-spin absolute right-3" />
            )}
          </div>

          {results.length > 0 && (
            <div className="mt-1.5 bg-white border border-[#D8D2C5] rounded-[3px] divide-y divide-[#EFECE3] max-h-64 overflow-y-auto">
              {results.map((track) => {
                const isPlaying = playingUrl === track.previewUrl;
                return (
                  <div
                    key={`${track.trackName}-${track.artistName}-${track.rawPreviewUrl}`}
                    className="flex items-center gap-3 p-2.5 hover:bg-[#FAF8F2] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onTogglePreview(track.previewUrl)}
                      aria-label={isPlaying ? 'Stop preview' : 'Preview track'}
                      className="w-9 h-9 rounded-[2px] overflow-hidden relative bg-[#EFECE3] border border-[#E2DDD2] shrink-0 group"
                    >
                      {track.artworkUrl && (
                        <img
                          src={track.artworkUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      )}
                      <span
                        className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                          isPlaying
                            ? 'bg-black/55 opacity-100'
                            : 'bg-black/45 opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-white" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-white" />
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSelect(track);
                        setResults([]);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-sm font-medium text-[#141312] truncate">
                        {track.trackName}
                      </p>
                      <p className="text-xs text-[#6C675E] truncate">
                        {track.artistName}
                        {track.albumName ? ` · ${track.albumName}` : ''}
                        {track.releaseYear ? ` (${track.releaseYear})` : ''}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSelect(track);
                        setResults([]);
                      }}
                      className="px-2.5 py-1 border border-[#D8D2C5] rounded-[3px] font-mono text-[11px] uppercase tracking-wider text-[#141312] hover:bg-[#141312] hover:text-[#FAF8F2] hover:border-[#141312] transition-colors whitespace-nowrap shrink-0"
                    >
                      Select
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {hasSearched && !searching && results.length === 0 && term.trim().length >= 2 && (
            <p className="mt-1.5 text-xs font-mono text-[#6C675E]">
              No studio previews matched &ldquo;{term.trim()}&rdquo;. Try the artist name + title.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export const SongBreakerPanel: React.FC<SongBreakerPanelProps> = ({
  onBreakdownCreated,
}) => {
  const [mode, setMode] = useState<'direct' | 'ai'>('direct');

  // Direct Builder state (zero AI quota)
  const [selectedSong, setSelectedSong] = useState<CatalogTrack | null>(null);
  const [selectedSample, setSelectedSample] = useState<CatalogTrack | null>(null);
  const [bpm, setBpm] = useState<number>(96);
  const [pitchSemitones, setPitchSemitones] = useState<number>(0);
  const [reverseSample, setReverseSample] = useState<boolean>(false);
  const [producer, setProducer] = useState<string>('');
  const [directNotes, setDirectNotes] = useState<string>('');
  const [directLoading, setDirectLoading] = useState<boolean>(false);
  const [quickLoadingLabel, setQuickLoadingLabel] = useState<string | null>(null);
  const [directError, setDirectError] = useState<string | null>(null);

  // Audio preview ref for TrackPicker auditioning
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingPreviewUrl, setPlayingPreviewUrl] = useState<string | null>(null);

  // AI Auto-Research state
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiErrorCode, setAiErrorCode] = useState<string | null>(null);

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
      previewAudioRef.current = null;
    }
    setPlayingPreviewUrl(null);
  };

  useEffect(() => {
    return () => {
      stopPreviewAudio();
    };
  }, []);

  const handleTogglePreview = (url: string) => {
    if (playingPreviewUrl === url) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const audio = new Audio(url);
    audio.volume = 0.8;
    audio.onended = () => setPlayingPreviewUrl(null);
    audio.onerror = () => setPlayingPreviewUrl(null);
    previewAudioRef.current = audio;
    setPlayingPreviewUrl(url);
    void audio.play().catch(() => setPlayingPreviewUrl(null));
  };

  const handleDirectBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSong || !selectedSample || directLoading) return;

    stopPreviewAudio();
    setDirectError(null);
    setDirectLoading(true);
    try {
      const res = await fetch('/api/breakdown/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          song: selectedSong,
          sample: selectedSample,
          bpm,
          pitchSemitones,
          reverseSample,
          producer: producer.trim(),
          notes: directNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not build SampleIQ deck.');
      }
      if (!data?.breakdown) {
        throw new Error('Server returned an incomplete breakdown.');
      }
      onBreakdownCreated(data.breakdown as SongBreakdown);
    } catch (err: unknown) {
      setDirectError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setDirectLoading(false);
    }
  };

  const handleQuickPairBuild = async (pair: QuickFlipPair) => {
    if (directLoading || quickLoadingLabel) return;
    stopPreviewAudio();
    setDirectError(null);
    setQuickLoadingLabel(pair.label);
    try {
      const [songRes, sampleRes] = await Promise.all([
        fetch(`/api/track/search?term=${encodeURIComponent(pair.songQuery)}`).then((r) => r.json()),
        fetch(`/api/track/search?term=${encodeURIComponent(pair.sampleQuery)}`).then((r) => r.json()),
      ]);
      const songTrack = Array.isArray(songRes?.tracks) ? songRes.tracks[0] : null;
      const sampleTrack = Array.isArray(sampleRes?.tracks) ? sampleRes.tracks[0] : null;

      if (!songTrack || !sampleTrack) {
        throw new Error('Could not resolve both studio previews right now. Search them manually above.');
      }

      setSelectedSong(songTrack);
      setSelectedSample(sampleTrack);
      setBpm(pair.bpm);
      setPitchSemitones(pair.pitchSemitones);
      setReverseSample(pair.reverseSample);
      setProducer(pair.producer);
      setDirectNotes(pair.notes);

      const res = await fetch('/api/breakdown/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          song: songTrack,
          sample: sampleTrack,
          bpm: pair.bpm,
          pitchSemitones: pair.pitchSemitones,
          reverseSample: pair.reverseSample,
          producer: pair.producer,
          notes: pair.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.breakdown) {
        throw new Error(data?.error || 'Could not build SampleIQ deck.');
      }
      onBreakdownCreated(data.breakdown as SongBreakdown);
    } catch (err: unknown) {
      setDirectError(err instanceof Error ? err.message : 'Could not load quick pair.');
    } finally {
      setQuickLoadingLabel(null);
    }
  };

  const handleAiSubmit = async (e: React.FormEvent, overrideQuery?: string) => {
    e.preventDefault();
    const targetQuery = (overrideQuery ?? query).trim();
    if (!targetQuery || aiLoading) return;

    setAiError(null);
    setAiErrorCode(null);
    setAiLoading(true);
    try {
      const res = await fetch('/api/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: targetQuery, notes: notes.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiErrorCode(typeof data?.code === 'string' ? data.code : null);
        throw new Error(data?.error || 'Could not generate breakdown.');
      }
      if (!data?.breakdown) {
        throw new Error('Server returned an incomplete breakdown.');
      }
      onBreakdownCreated(data.breakdown as SongBreakdown);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <section className="max-w-[920px] mx-auto py-8 px-4 sm:px-6">
      <div className="border-b border-[#E2DDD2] pb-6 mb-7">
        <p className="font-mono text-xs tracking-[0.14em] uppercase text-[#6C675E]">
          Studio Audio Catalog · Real Sample Deconstruction
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
          Break down any song
        </h1>
        <p className="mt-2.5 text-base text-[#5C5850] max-w-2xl leading-relaxed">
          Pair any released song with its original sample directly from the studio catalog—no API
          quota required—or use AI Auto-Research to look up sample credits automatically.
        </p>

        {/* Clean hairline segmented switcher */}
        <div
          role="tablist"
          aria-label="Breakdown builder mode"
          className="mt-6 inline-flex border border-[#D8D2C5] rounded-[3px] bg-[#EFECE3] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'direct'}
            onClick={() => {
              setMode('direct');
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 ${
              mode === 'direct'
                ? 'bg-[#141312] text-[#FAF8F2]'
                : 'text-[#5C5850] hover:text-[#141312]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Direct Builder</span>
            <span
              className={`font-mono text-[10px] uppercase tracking-wider ${
                mode === 'direct' ? 'text-[#A7F3D0]' : 'text-[#0F7A65]'
              }`}
            >
              Unlimited
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ai'}
            onClick={() => {
              stopPreviewAudio();
              setMode('ai');
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 ${
              mode === 'ai'
                ? 'bg-[#141312] text-[#FAF8F2]'
                : 'text-[#5C5850] hover:text-[#141312]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Auto-Research</span>
          </button>
        </div>
      </div>

      {mode === 'direct' ? (
        <>
          <form
            onSubmit={(e) => void handleDirectBuild(e)}
            className="bg-[#FAF8F2] border border-[#E2DDD2] rounded-[4px] p-6 sm:p-8 space-y-6"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <TrackPicker
                id="direct-song-search"
                stepNumber="01"
                label="Released song"
                placeholder="Search e.g. Kanye West Bound 2"
                accentColor="#D92B4B"
                selected={selectedSong}
                onSelect={setSelectedSong}
                playingUrl={playingPreviewUrl}
                onTogglePreview={handleTogglePreview}
                disabled={directLoading || Boolean(quickLoadingLabel)}
              />

              <TrackPicker
                id="direct-sample-search"
                stepNumber="02"
                label="Original sample"
                placeholder="Search e.g. Ponderosa Twins Bound"
                accentColor="#1B5CD6"
                selected={selectedSample}
                onSelect={setSelectedSample}
                playingUrl={playingPreviewUrl}
                onTogglePreview={handleTogglePreview}
                disabled={directLoading || Boolean(quickLoadingLabel)}
              />
            </div>

            {/* Flip settings strip */}
            <div className="pt-4 border-t border-[#E2DDD2] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label
                  htmlFor="direct-bpm"
                  className="block font-mono text-[11px] uppercase tracking-wider text-[#6C675E] mb-1.5"
                >
                  Target BPM
                </label>
                <input
                  id="direct-bpm"
                  type="number"
                  min={60}
                  max={190}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value) || 96)}
                  className="w-full px-3 py-2 bg-white border border-[#D8D2C5] rounded-[3px] font-mono text-sm tabular-nums text-[#141312] focus:outline-none focus:border-[#141312]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="direct-pitch"
                    className="font-mono text-[11px] uppercase tracking-wider text-[#6C675E]"
                  >
                    Pitch shift
                  </label>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#141312]">
                    {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} st
                  </span>
                </div>
                <input
                  id="direct-pitch"
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={pitchSemitones}
                  onChange={(e) => setPitchSemitones(Number(e.target.value))}
                  className="w-full accent-[#141312] mt-1.5"
                />
              </div>

              <div>
                <span className="block font-mono text-[11px] uppercase tracking-wider text-[#6C675E] mb-1.5">
                  Tape direction
                </span>
                <button
                  type="button"
                  onClick={() => setReverseSample((prev) => !prev)}
                  className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 border rounded-[3px] text-xs font-mono uppercase tracking-wider transition-colors whitespace-nowrap ${
                    reverseSample
                      ? 'bg-[#141312] text-[#FAF8F2] border-[#141312]'
                      : 'bg-white text-[#141312] border-[#D8D2C5] hover:border-[#141312]'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{reverseSample ? 'Reversed' : 'Forward'}</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="direct-producer"
                  className="block font-mono text-[11px] uppercase tracking-wider text-[#6C675E] mb-1.5"
                >
                  Producer <span className="normal-case">(optional)</span>
                </label>
                <input
                  id="direct-producer"
                  type="text"
                  value={producer}
                  onChange={(e) => setProducer(e.target.value)}
                  placeholder="e.g. J Dilla, Havoc"
                  className="w-full px-3 py-2 bg-white border border-[#D8D2C5] rounded-[3px] text-sm text-[#141312] placeholder:text-[#9A9488] focus:outline-none focus:border-[#141312]"
                />
              </div>
            </div>

            {directError && (
              <div
                role="alert"
                className="p-3.5 border border-[#D92B4B]/40 bg-[#FCEEF1] rounded-[3px] text-sm text-[#991B33]"
              >
                {directError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <p className="text-xs font-mono text-[#6C675E]">
                Builds all 8 interactive DSP slides with real studio audio · Zero API limits
              </p>
              <button
                type="submit"
                disabled={!selectedSong || !selectedSample || directLoading || Boolean(quickLoadingLabel)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#141312] text-[#FAF8F2] text-sm font-medium rounded-[3px] hover:bg-[#2B2927] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                {directLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Building deck...</span>
                  </>
                ) : (
                  <>
                    <Disc3 className="w-4 h-4" />
                    <span>Build SampleIQ Deck</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* 1-click verified famous sample flips (no Gemini quota needed) */}
          <div className="mt-8">
            <h2 className="font-mono text-xs tracking-[0.12em] uppercase text-[#6C675E] mb-3">
              Instant verified flips · 1-click real audio decks
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 border-t border-[#E2DDD2]">
              {QUICK_FLIP_PAIRS.map((pair, idx) => {
                const isBusy = quickLoadingLabel === pair.label;
                return (
                  <button
                    key={pair.label}
                    type="button"
                    disabled={directLoading || Boolean(quickLoadingLabel)}
                    onClick={() => void handleQuickPairBuild(pair)}
                    className="py-3 border-b border-[#E2DDD2] flex items-center justify-between gap-3 text-left group hover:text-[#D92B4B] transition-colors disabled:opacity-50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#141312] group-hover:text-[#D92B4B] truncate">
                        <span className="font-mono text-xs text-[#9A9488] mr-3 tabular-nums">
                          0{idx + 1}
                        </span>
                        {pair.label}
                      </p>
                      <p className="text-xs text-[#6C675E] truncate pl-7">
                        Samples {pair.sampleQuery} · {pair.bpm} BPM
                        {pair.pitchSemitones !== 0
                          ? ` · ${pair.pitchSemitones > 0 ? '+' : ''}${pair.pitchSemitones} st`
                          : ''}
                      </p>
                    </div>
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 text-[#141312] animate-spin shrink-0" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5 text-[#9A9488] group-hover:text-[#D92B4B] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          <form
            onSubmit={(e) => void handleAiSubmit(e)}
            className="bg-[#FAF8F2] border border-[#E2DDD2] rounded-[4px] p-6 sm:p-8 space-y-6"
          >
            <div>
              <label
                htmlFor="song-query"
                className="block text-sm font-semibold text-[#141312] mb-2"
              >
                Song title and artist
              </label>
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#6C675E] absolute left-3.5 pointer-events-none" />
                <input
                  id="song-query"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Kendrick Lamar - DUCKWORTH. or J Dilla - Don't Cry"
                  disabled={aiLoading}
                  className="w-full pl-10 pr-4 py-3 bg-white border border-[#D8D2C5] rounded-[3px] text-[15px] text-[#141312] placeholder:text-[#9A9488] focus:outline-none focus:border-[#141312] transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="song-notes"
                className="block text-sm font-semibold text-[#141312] mb-2"
              >
                Focus notes <span className="font-normal text-[#6C675E]">(optional)</span>
              </label>
              <input
                id="song-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Focus on the beat switch, vocal chops, or bassline"
                disabled={aiLoading}
                className="w-full px-3.5 py-2.5 bg-white border border-[#D8D2C5] rounded-[3px] text-sm text-[#141312] placeholder:text-[#9A9488] focus:outline-none focus:border-[#141312] transition-colors"
              />
            </div>

            {aiError && (
              <div
                role="alert"
                className="p-4 border border-[#D92B4B]/40 bg-[#FCEEF1] rounded-[3px] text-sm text-[#991B33] space-y-3"
              >
                <p>{aiError}</p>
                {(aiErrorCode === 'QUOTA_EXHAUSTED' || aiErrorCode === 'MISSING_API_KEY') && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setMode('direct')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#141312] text-[#FAF8F2] text-xs font-medium rounded-[3px] hover:bg-[#2B2927] transition-colors whitespace-nowrap shrink-0"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Switch to Direct Builder (No Limit)</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <p className="text-xs font-mono text-[#6C675E]">
                Uses Gemini + Google Search (requires available API quota in Settings &gt; Secrets)
              </p>
              <button
                type="submit"
                disabled={aiLoading || query.trim().length < 2}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#141312] text-[#FAF8F2] text-sm font-medium rounded-[3px] hover:bg-[#2B2927] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Researching samples...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate with AI</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Quick-pick editorial index */}
          <div className="mt-8">
            <h2 className="font-mono text-xs tracking-[0.12em] uppercase text-[#6C675E] mb-3">
              Notable sample flips to research
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 border-t border-[#E2DDD2]">
              {SUGGESTED_AI_SONGS.map((item, idx) => (
                <button
                  key={item}
                  type="button"
                  disabled={aiLoading}
                  onClick={(e) => {
                    setQuery(item);
                    void handleAiSubmit(e, item);
                  }}
                  className="py-3 border-b border-[#E2DDD2] flex items-center justify-between gap-3 text-left group hover:text-[#D92B4B] transition-colors disabled:opacity-50"
                >
                  <span className="text-sm font-medium text-[#141312] group-hover:text-[#D92B4B] truncate">
                    <span className="font-mono text-xs text-[#9A9488] mr-3 tabular-nums">
                      0{idx + 1}
                    </span>
                    {item}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#9A9488] group-hover:text-[#D92B4B] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
};

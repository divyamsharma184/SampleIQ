import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  Repeat,
  Trash2,
} from 'lucide-react';
import { audioEngine, type LoadedSongMedia } from './audio/songEngine';
import { SampleLabPanel } from './components/SampleLabPanel';
import { SlideCard, type SlideInteractiveState } from './components/SlideCard';
import { SongBreakerPanel } from './components/SongBreakerPanel';
import { CURATED_BREAKDOWNS } from './data/curatedBreakdowns';
import {
  CUT_COLORS,
  type BreakdownSlide,
  type ChopBlock,
  type CutId,
  type SongBreakdown,
  type StemKey,
} from './types/breakdown';
import { extractPeaksFromAudioBuffer } from './utils/waveform';

type ViewMode = 'archive' | 'breaker' | 'lab';

const STORAGE_KEY = 'cutsheet_saved_breakdowns_v2';

function loadSavedBreakdowns(): SongBreakdown[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as SongBreakdown[]).filter((b) => Boolean(b && b.audioConfig))
      : [];
  } catch {
    return [];
  }
}

function getDefaultInteractiveState(slide: BreakdownSlide): SlideInteractiveState {
  if (slide.type === 'pitch-timing') {
    return {
      pitchCompareMode: 'processed',
      pitchOverride: slide.pitchSemitones,
      reverseOverride: Boolean(slide.reverseSample),
      twoWaysMode: 'hook',
      customBlocks: [],
      activeStems: { chops: true, bass: true, snare: true, hats: true },
      crossfadeMix: 0.5,
      curveEndOverride: 0,
    };
  }
  if (slide.type === 'reconstruction') {
    return {
      pitchCompareMode: 'processed',
      pitchOverride: slide.pitchSemitones,
      reverseOverride: Boolean(slide.reverseSample),
      twoWaysMode: 'hook',
      customBlocks: slide.blocks.map((b) => ({ ...b })),
      activeStems: { chops: true, bass: true, snare: true, hats: true },
      crossfadeMix: 0.5,
      curveEndOverride: 0,
    };
  }
  if (slide.type === 'rhythm-section') {
    return {
      pitchCompareMode: 'processed',
      pitchOverride: slide.pitchSemitones,
      reverseOverride: false,
      twoWaysMode: 'hook',
      customBlocks: [],
      activeStems: {
        chops: slide.initialStems.includes('chops'),
        bass: slide.initialStems.includes('bass'),
        snare: slide.initialStems.includes('snare'),
        hats: slide.initialStems.includes('hats'),
      },
      crossfadeMix: 0.5,
      curveEndOverride: 0,
    };
  }
  if (slide.type === 'crossfade') {
    return {
      pitchCompareMode: 'processed',
      pitchOverride: slide.pitchSemitones,
      reverseOverride: Boolean(slide.reverseSample),
      twoWaysMode: 'hook',
      customBlocks: [],
      activeStems: { chops: true, bass: true, snare: true, hats: true },
      crossfadeMix: 0.1,
      curveEndOverride: 0,
    };
  }
  if (slide.type === 'pitch-curve') {
    return {
      pitchCompareMode: 'processed',
      pitchOverride: slide.startSemitones,
      reverseOverride: false,
      twoWaysMode: 'hook',
      customBlocks: [],
      activeStems: { chops: true, bass: true, snare: true, hats: true },
      crossfadeMix: 0.5,
      curveEndOverride: slide.endSemitones,
    };
  }
  return {
    pitchCompareMode: 'original',
    pitchOverride: 0,
    reverseOverride: false,
    twoWaysMode: 'hook',
    customBlocks: [],
    activeStems: { chops: true, bass: true, snare: true, hats: true },
    crossfadeMix: 0.5,
    curveEndOverride: 0,
  };
}

function getSlideChapterTitle(slide: BreakdownSlide): { label: string; cutBadge?: CutId } {
  switch (slide.type) {
    case 'recording':
      return { label: `${slide.trackTitle} — Recording` };
    case 'sample':
      return { label: `${slide.sampleTitle} (${slide.cutName})`, cutBadge: slide.cutId };
    case 'pitch-timing':
      return { label: slide.headline, cutBadge: slide.cutId };
    case 'reconstruction':
      return { label: slide.headline };
    case 'two-ways':
      return { label: `Two ways: ${slide.cutName}`, cutBadge: slide.cutId };
    case 'rhythm-section':
      return { label: slide.headline };
    case 'crossfade':
      return { label: `Crossfade: ${slide.headline}` };
    case 'pitch-curve':
      return { label: slide.headline, cutBadge: slide.cutBadge };
  }
}

export default function App() {
  const [view, setView] = useState<ViewMode>('archive');
  const [savedBreakdowns, setSavedBreakdowns] = useState<SongBreakdown[]>(() =>
    loadSavedBreakdowns()
  );
  const [sessionLabDecks, setSessionLabDecks] = useState<SongBreakdown[]>([]);

  const allBreakdowns = useMemo(
    () => [...sessionLabDecks, ...savedBreakdowns, ...CURATED_BREAKDOWNS],
    [sessionLabDecks, savedBreakdowns]
  );

  const [activeSongId, setActiveSongId] = useState<string>(CURATED_BREAKDOWNS[0].id);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [storyMode, setStoryMode] = useState<boolean>(true);
  const [progress, setProgress] = useState<number>(0);
  const [liveBassHz, setLiveBassHz] = useState<number | undefined>(undefined);
  const [liveSemitones, setLiveSemitones] = useState<number | undefined>(undefined);

  // Real studio audio & artwork loading state for activeSong
  const [loadedMedia, setLoadedMedia] = useState<LoadedSongMedia | null>(null);
  const [isLoadingMedia, setIsLoadingMedia] = useState<boolean>(false);

  const activeSong = useMemo(
    () => allBreakdowns.find((s) => s.id === activeSongId) ?? CURATED_BREAKDOWNS[0],
    [allBreakdowns, activeSongId]
  );

  const activeSlide = activeSong.slides[Math.min(slideIndex, activeSong.slides.length - 1)];

  const [interactive, setInteractive] = useState<SlideInteractiveState>(() =>
    getDefaultInteractiveState(CURATED_BREAKDOWNS[0].slides[0])
  );

  const sweepTimerRef = useRef<number | null>(null);
  const interactiveRef = useRef(interactive);
  interactiveRef.current = interactive;
  const loadedMediaRef = useRef(loadedMedia);
  loadedMediaRef.current = loadedMedia;

  const stopSweep = useCallback(() => {
    if (sweepTimerRef.current !== null) {
      window.clearInterval(sweepTimerRef.current);
      sweepTimerRef.current = null;
    }
  }, []);

  // Load real studio previews + real album covers whenever activeSong changes
  useEffect(() => {
    let cancelled = false;
    setIsLoadingMedia(true);
    audioEngine
      .loadSongMedia(activeSong)
      .then((media) => {
        if (!cancelled) {
          setLoadedMedia(media);
          setIsLoadingMedia(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedMedia(null);
          setIsLoadingMedia(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeSong]);

  // Extract custom waveform peaks if this deck came from Sample Lab
  const customWaveformPeaks = useMemo(() => {
    const userMap = audioEngine.getUserAudio(activeSong.id);
    if (!userMap) return undefined;
    const out: Partial<Record<CutId, number[]>> = {};
    (['A', 'B', 'C'] as const).forEach((cid) => {
      const slice = userMap[cid];
      if (slice) {
        out[cid] = extractPeaksFromAudioBuffer(
          slice.buffer,
          104,
          slice.startSec / slice.buffer.duration,
          slice.endSec / slice.buffer.duration
        );
      }
    });
    return out;
  }, [activeSong.id]);

  // Reset interactive state when slide changes
  useEffect(() => {
    setInteractive(getDefaultInteractiveState(activeSlide));
    setProgress(0);
    setLiveBassHz(undefined);
    setLiveSemitones(undefined);
    stopSweep();
  }, [activeSlide, stopSweep]);

  // Stop audio when switching away from archive view
  useEffect(() => {
    if (view !== 'archive') {
      audioEngine.stop();
      stopSweep();
      setIsPlaying(false);
    }
  }, [view, stopSweep]);

  // Start or restart real AudioBuffer playback cleanly
  const startPlayback = useCallback(
    async (
      slide: BreakdownSlide,
      stateOverride?: Partial<SlideInteractiveState>,
      startAtProgress = 0
    ) => {
      let media = loadedMediaRef.current;
      if (!media || !media.hasRealAudio) {
        setIsLoadingMedia(true);
        media = await audioEngine.loadSongMedia(activeSong);
        setLoadedMedia(media);
        setIsLoadingMedia(false);
      }
      if (!media || !media.hasRealAudio) {
        setIsPlaying(false);
        return;
      }

      const merged = { ...interactiveRef.current, ...stateOverride };
      const userAudio = audioEngine.getUserAudio(activeSong.id);

      setIsPlaying(true);
      audioEngine.playSlide({
        song: activeSong,
        slide,
        media,
        pitchCompareMode: merged.pitchCompareMode,
        pitchOverride: merged.pitchOverride,
        reverseOverride: merged.reverseOverride,
        twoWaysMode: merged.twoWaysMode,
        customBlocks: merged.customBlocks.length > 0 ? merged.customBlocks : undefined,
        activeStems: merged.activeStems,
        crossfadeMix: merged.crossfadeMix,
        curveEndOverride: merged.curveEndOverride,
        userAudio,
        startProgress: startAtProgress,
        loop: !storyMode,
        onProgress: (p, meta) => {
          setProgress(p);
          if (meta?.bassHz !== undefined) setLiveBassHz(meta.bassHz);
          if (meta?.semitones !== undefined) setLiveSemitones(meta.semitones);
        },
        onEnded: () => {
          if (storyMode) {
            setSlideIndex((prev) => {
              if (prev < activeSong.slides.length - 1) {
                return prev + 1;
              }
              setIsPlaying(false);
              return prev;
            });
          } else {
            setIsPlaying(false);
          }
        },
      });
    },
    [activeSong, storyMode]
  );

  // Auto-play next slide when Story Mode advances slideIndex while playing
  const prevSlideIdRef = useRef<string>(activeSlide.id);
  useEffect(() => {
    if (prevSlideIdRef.current !== activeSlide.id) {
      prevSlideIdRef.current = activeSlide.id;
      if (isPlaying && view === 'archive') {
        const nextDefaults = getDefaultInteractiveState(activeSlide);
        setInteractive(nextDefaults);
        void startPlayback(activeSlide, nextDefaults, 0);
      } else {
        audioEngine.stop();
      }
    }
  }, [activeSlide, isPlaying, view, startPlayback]);

  useEffect(() => {
    return () => {
      audioEngine.stop();
      stopSweep();
    };
  }, [stopSweep]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      audioEngine.stop();
      stopSweep();
      setIsPlaying(false);
    } else {
      void startPlayback(activeSlide, undefined, progress >= 0.98 ? 0 : progress);
    }
  }, [isPlaying, stopSweep, startPlayback, activeSlide, progress]);

  const handleSelectSong = (songId: string) => {
    audioEngine.stop();
    stopSweep();
    setIsPlaying(false);
    setActiveSongId(songId);
    setSlideIndex(0);
    setProgress(0);
    setLoadedMedia(null);
  };

  const handleGoToSlide = (idx: number) => {
    const clamped = Math.max(0, Math.min(activeSong.slides.length - 1, idx));
    if (clamped === slideIndex) return;
    stopSweep();
    setSlideIndex(clamped);
    setProgress(0);
  };

  useEffect(() => {
    if (view !== 'archive') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleGoToSlide(slideIndex + 1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleGoToSlide(slideIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, handleTogglePlay, slideIndex, activeSong.slides.length]);

  const handleSeek = (pct: number) => {
    setProgress(pct);
    if (isPlaying) {
      void startPlayback(activeSlide, undefined, pct);
    }
  };

  const handleSelectPitchCompare = (mode: 'original' | 'processed') => {
    setInteractive((prev) => ({ ...prev, pitchCompareMode: mode }));
    void startPlayback(activeSlide, { pitchCompareMode: mode }, 0);
  };

  const handleChangePitchOverride = (semitones: number) => {
    setInteractive((prev) => ({
      ...prev,
      pitchOverride: semitones,
      pitchCompareMode: 'processed',
    }));
    if (isPlaying) {
      void startPlayback(
        activeSlide,
        { pitchOverride: semitones, pitchCompareMode: 'processed' },
        0
      );
    }
  };

  const handleToggleReverseOverride = () => {
    const nextRev = !interactive.reverseOverride;
    setInteractive((prev) => ({
      ...prev,
      reverseOverride: nextRev,
      pitchCompareMode: 'processed',
    }));
    void startPlayback(activeSlide, { reverseOverride: nextRev, pitchCompareMode: 'processed' }, 0);
  };

  const handleSelectTwoWays = (mode: 'hook' | 'verse') => {
    setInteractive((prev) => ({ ...prev, twoWaysMode: mode }));
    void startPlayback(activeSlide, { twoWaysMode: mode }, 0);
  };

  const handleToggleReconstructionCell = (cutId: CutId, barIndex: number) => {
    if (activeSlide.type !== 'reconstruction') return;
    audioEngine.auditionCut(
      activeSong,
      loadedMediaRef.current,
      cutId,
      activeSlide.pitchSemitones,
      activeSlide.reverseSample,
      audioEngine.getUserAudio(activeSong.id)
    );

    setInteractive((prev) => {
      const existingSame = prev.customBlocks.find(
        (b) => b.cutId === cutId && barIndex >= b.startBar && barIndex < b.startBar + b.spanBars
      );

      const nextBlocks: ChopBlock[] = [];
      for (const b of prev.customBlocks) {
        if (barIndex >= b.startBar && barIndex < b.startBar + b.spanBars) {
          if (b.spanBars === 2) {
            const otherBar = barIndex === b.startBar ? b.startBar + 1 : b.startBar;
            nextBlocks.push({
              id: `${b.id}-split`,
              cutId: b.cutId,
              startBar: otherBar,
              spanBars: 1,
            });
          }
          continue;
        }
        nextBlocks.push(b);
      }

      if (!existingSame) {
        nextBlocks.push({
          id: `usr-${cutId}-${barIndex}-${Date.now()}`,
          cutId,
          startBar: barIndex,
          spanBars: 1,
        });
      }

      nextBlocks.sort((a, b) => a.startBar - b.startBar);
      if (isPlaying) {
        void startPlayback(activeSlide, { customBlocks: nextBlocks }, progress);
      }
      return { ...prev, customBlocks: nextBlocks };
    });
  };

  const handleResetReconstruction = () => {
    if (activeSlide.type !== 'reconstruction') return;
    const reset = activeSlide.blocks.map((b) => ({ ...b }));
    setInteractive((prev) => ({ ...prev, customBlocks: reset }));
    if (isPlaying) {
      void startPlayback(activeSlide, { customBlocks: reset }, 0);
    }
  };

  const handleToggleStem = (stem: StemKey) => {
    setInteractive((prev) => {
      const nextVal = !prev.activeStems[stem];
      audioEngine.setStemActive(stem, nextVal);
      return {
        ...prev,
        activeStems: { ...prev.activeStems, [stem]: nextVal },
      };
    });
  };

  const handleSoloStem = (stem: StemKey) => {
    setInteractive((prev) => {
      const isAlreadySolo =
        prev.activeStems[stem] &&
        (['chops', 'bass', 'snare', 'hats'] as StemKey[])
          .filter((k) => k !== stem)
          .every((k) => !prev.activeStems[k]);

      const nextStems: Record<StemKey, boolean> = isAlreadySolo
        ? { chops: true, bass: true, snare: true, hats: true }
        : {
            chops: stem === 'chops',
            bass: stem === 'bass',
            snare: stem === 'snare',
            hats: stem === 'hats',
          };

      (['chops', 'bass', 'snare', 'hats'] as StemKey[]).forEach((k) =>
        audioEngine.setStemActive(k, nextStems[k])
      );
      return { ...prev, activeStems: nextStems };
    });
  };

  const handleChangeCrossfade = (mix01: number) => {
    stopSweep();
    audioEngine.setCrossfade(mix01);
    setInteractive((prev) => ({ ...prev, crossfadeMix: mix01 }));
  };

  const handleSweepCrossfade = () => {
    stopSweep();
    const startVal = interactive.crossfadeMix > 0.5 ? 1 : 0;
    const endVal = startVal === 0 ? 1 : 0;
    if (!isPlaying) {
      void startPlayback(activeSlide, { crossfadeMix: startVal }, 0);
    }
    let step = 0;
    const totalSteps = 50;
    sweepTimerRef.current = window.setInterval(() => {
      step++;
      const t = step / totalSteps;
      const val = startVal + (endVal - startVal) * t;
      audioEngine.setCrossfade(val);
      setInteractive((prev) => ({ ...prev, crossfadeMix: val }));
      if (step >= totalSteps) {
        stopSweep();
      }
    }, 60);
  };

  const handleChangeCurveEnd = (semitones: number) => {
    setInteractive((prev) => ({ ...prev, curveEndOverride: semitones }));
    if (isPlaying) {
      void startPlayback(activeSlide, { curveEndOverride: semitones }, 0);
    }
  };

  const handleBreakdownCreated = (breakdown: SongBreakdown) => {
    setSavedBreakdowns((prev) => {
      const next = [breakdown, ...prev.filter((b) => b.id !== breakdown.id)].slice(0, 12);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
    setLoadedMedia(null);
    setActiveSongId(breakdown.id);
    setSlideIndex(0);
    setView('archive');
  };

  const handlePublishLabDeck = (breakdown: SongBreakdown) => {
    setSessionLabDecks((prev) => [breakdown, ...prev]);
    setLoadedMedia(null);
    setActiveSongId(breakdown.id);
    setSlideIndex(0);
    setView('archive');
  };

  const handleDeleteSaved = (id: string) => {
    const nextSaved = savedBreakdowns.filter((b) => b.id !== id);
    const nextLab = sessionLabDecks.filter((b) => b.id !== id);
    setSavedBreakdowns(nextSaved);
    setSessionLabDecks(nextLab);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSaved));
    } catch {
      // Ignore
    }
    if (activeSongId === id) {
      handleSelectSong(CURATED_BREAKDOWNS[0].id);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#141312] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FAF8F2]/95 backdrop-blur-sm border-b border-[#E2DDD2]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setView('archive')}
            className="font-display text-lg font-extrabold tracking-tight text-[#141312] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cut Sheet
          </button>

          <nav
            aria-label="Primary"
            className="flex items-center gap-6 sm:gap-8 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setView('archive')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                view === 'archive'
                  ? 'text-[#141312] border-[#D92B4B]'
                  : 'text-[#6C675E] border-transparent hover:text-[#141312]'
              }`}
            >
              Archive
            </button>
            <button
              type="button"
              onClick={() => setView('breaker')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                view === 'breaker'
                  ? 'text-[#141312] border-[#D92B4B]'
                  : 'text-[#6C675E] border-transparent hover:text-[#141312]'
              }`}
            >
              Break Down
            </button>
            <button
              type="button"
              onClick={() => setView('lab')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                view === 'lab'
                  ? 'text-[#141312] border-[#D92B4B]'
                  : 'text-[#6C675E] border-transparent hover:text-[#141312]'
              }`}
            >
              Sample Lab
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setView(view === 'breaker' ? 'lab' : 'breaker')}
              className="px-4 py-2 text-xs font-semibold bg-[#141312] text-[#FAF8F2] rounded-[3px] hover:bg-[#2B2927] transition-colors whitespace-nowrap shrink-0"
            >
              {view === 'breaker' ? 'Open Sample Lab' : 'Break Down Song'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {view === 'archive' && (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
            {/* Curated & Custom Record Selector Bar */}
            <div className="mb-6 pb-4 border-b border-[#E2DDD2] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {allBreakdowns.map((song) => {
                  const selected = song.id === activeSong.id;
                  return (
                    <div key={song.id} className="inline-flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSelectSong(song.id)}
                        className={`px-3.5 py-2 text-left rounded-[3px] border transition-colors whitespace-nowrap ${
                          selected
                            ? 'bg-[#141312] text-[#FAF8F2] border-[#141312]'
                            : 'bg-white/70 text-[#141312] border-[#E2DDD2] hover:border-[#ABA497]'
                        }`}
                      >
                        <span className="text-xs font-semibold">{song.title}</span>
                        <span
                          className={`ml-2 text-xs ${
                            selected ? 'text-[#C7C1B5]' : 'text-[#6C675E]'
                          }`}
                        >
                          {song.artist}
                        </span>
                      </button>
                      {(song.isGenerated || song.isUserLab) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSaved(song.id)}
                          title={`Remove ${song.title}`}
                          className="ml-1 p-1.5 text-[#9A9488] hover:text-[#D92B4B] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="font-mono text-xs text-[#6C675E] tabular-nums whitespace-nowrap">
                {activeSong.bpm} BPM · {activeSong.key}
              </div>
            </div>

            {loadedMedia?.error && (
              <div className="mb-5 p-3 border border-[#D92B4B]/40 bg-[#FCEEF1] rounded-[3px] text-xs text-[#991B33]">
                {loadedMedia.error}
              </div>
            )}

            {/* Desktop Two-Column Editorial Stage + Dossier Rail */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left 7 Columns: Interactive Breakdown Card + Transport */}
              <div className="lg:col-span-7 space-y-4">
                <SlideCard
                  slide={activeSlide}
                  slideIndex={slideIndex}
                  totalSlides={activeSong.slides.length}
                  isPlaying={isPlaying}
                  progress={progress}
                  liveBassHz={liveBassHz}
                  liveSemitones={liveSemitones}
                  media={loadedMedia}
                  interactive={interactive}
                  customWaveformPeaks={customWaveformPeaks}
                  onSeek={handleSeek}
                  onSelectPitchCompare={handleSelectPitchCompare}
                  onChangePitchOverride={handleChangePitchOverride}
                  onToggleReverseOverride={handleToggleReverseOverride}
                  onSelectTwoWays={handleSelectTwoWays}
                  onToggleReconstructionCell={handleToggleReconstructionCell}
                  onResetReconstruction={handleResetReconstruction}
                  onAuditionCut={(cid, semi, rev) =>
                    audioEngine.auditionCut(
                      activeSong,
                      loadedMediaRef.current,
                      cid,
                      semi,
                      rev,
                      audioEngine.getUserAudio(activeSong.id)
                    )
                  }
                  onToggleStem={handleToggleStem}
                  onSoloStem={handleSoloStem}
                  onChangeCrossfade={handleChangeCrossfade}
                  onSweepCrossfade={handleSweepCrossfade}
                  onChangeCurveEnd={handleChangeCurveEnd}
                />

                {/* Tactile Transport & Story Playback Deck */}
                <div className="bg-[#F3EFE6] border border-[#E2DDD2] rounded-[4px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGoToSlide(slideIndex - 1)}
                      disabled={slideIndex === 0}
                      aria-label="Previous chapter"
                      className="p-2.5 rounded-[3px] border border-[#D8D2C5] bg-[#FAF8F2] text-[#141312] hover:border-[#141312] disabled:opacity-35 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={isLoadingMedia}
                      onClick={handleTogglePlay}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[3px] bg-[#141312] text-[#FAF8F2] text-sm font-medium hover:bg-[#2B2927] disabled:opacity-60 transition-colors whitespace-nowrap"
                    >
                      {isLoadingMedia ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Loading audio...</span>
                        </>
                      ) : isPlaying ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          <span>Play slide</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleGoToSlide(slideIndex + 1)}
                      disabled={slideIndex >= activeSong.slides.length - 1}
                      aria-label="Next chapter"
                      className="p-2.5 rounded-[3px] border border-[#D8D2C5] bg-[#FAF8F2] text-[#141312] hover:border-[#141312] disabled:opacity-35 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setStoryMode((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-xs font-mono border transition-colors whitespace-nowrap ${
                        storyMode
                          ? 'bg-[#141312] text-[#FAF8F2] border-[#141312]'
                          : 'bg-[#FAF8F2] text-[#5C5850] border-[#D8D2C5] hover:border-[#141312]'
                      }`}
                    >
                      <Repeat className="w-3.5 h-3.5" />
                      <span>{storyMode ? 'Auto-advance' : 'Loop slide'}</span>
                    </button>

                    <span className="font-mono text-xs text-[#6C675E] tabular-nums whitespace-nowrap">
                      {String(slideIndex + 1).padStart(2, '0')} /{' '}
                      {String(activeSong.slides.length).padStart(2, '0')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right 5 Columns: Dossier Summary, Sample Lineage & Chapter Rail */}
              <aside className="lg:col-span-5 space-y-6">
                <div className="border-t border-[#141312] pt-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 className="font-display text-xl font-bold text-[#141312]">
                      {activeSong.title}
                    </h2>
                    <span className="font-mono text-xs text-[#6C675E] tabular-nums">
                      {activeSong.year}
                    </span>
                  </div>
                  <p className="text-sm text-[#6C675E] mt-0.5">
                    {activeSong.artist} · Produced by {activeSong.producer}
                  </p>
                  <p className="mt-3 text-sm text-[#4A463F] leading-relaxed">
                    {activeSong.summary}
                  </p>

                  <div className="mt-5 pt-4 border-t border-[#E2DDD2] space-y-3">
                    <p className="font-mono text-[11px] tracking-[0.12em] uppercase text-[#6C675E]">
                      Samples &amp; transpositions
                    </p>
                    {activeSong.samples.map((samp, idx) => (
                      <div
                        key={`${samp.title}-${idx}`}
                        className="flex items-start justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#141312] truncate">
                            {samp.title}{' '}
                            <span className="font-normal text-[#6C675E]">({samp.year})</span>
                          </p>
                          <p className="text-xs text-[#5C5850]">
                            {samp.artist} — {samp.howUsed}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-medium text-[#D92B4B] tabular-nums whitespace-nowrap shrink-0">
                          {samp.pitchShiftLabel}
                        </span>
                      </div>
                    ))}
                  </div>

                  {activeSong.sources && activeSong.sources.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-[#E2DDD2]">
                      <p className="font-mono text-[11px] tracking-[0.12em] uppercase text-[#6C675E] mb-2">
                        Grounded sources
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {activeSong.sources.slice(0, 4).map((src, i) => (
                          <a
                            key={src.url + i}
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#1B5CD6] hover:underline truncate max-w-[220px]"
                          >
                            <span className="truncate">{src.title || src.url}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="border-t border-[#E2DDD2] pt-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-mono text-[11px] tracking-[0.12em] uppercase text-[#6C675E]">
                      Breakdown chapters
                    </h3>
                    <span className="font-mono text-[11px] text-[#9A9488]">
                      Space to play · ← / →
                    </span>
                  </div>

                  <ol className="divide-y divide-[#EAE5DA] border-y border-[#EAE5DA]">
                    {activeSong.slides.map((sl, idx) => {
                      const info = getSlideChapterTitle(sl);
                      const isCurrent = idx === slideIndex;
                      const badgeColor = info.cutBadge ? CUT_COLORS[info.cutBadge].main : '#6C675E';

                      return (
                        <li key={sl.id}>
                          <button
                            type="button"
                            onClick={() => handleGoToSlide(idx)}
                            className={`w-full py-2.5 px-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                              isCurrent
                                ? 'bg-[#F3EFE6] text-[#141312]'
                                : 'hover:bg-[#F3EFE6]/55 text-[#5C5850]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`font-mono text-xs tabular-nums shrink-0 ${
                                  isCurrent ? 'text-[#D92B4B] font-semibold' : 'text-[#9A9488]'
                                }`}
                              >
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span
                                className={`text-sm truncate ${
                                  isCurrent ? 'font-semibold text-[#141312]' : 'font-normal'
                                }`}
                              >
                                {info.label}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {info.cutBadge && (
                                <span
                                  className="font-mono text-[11px] font-bold"
                                  style={{ color: badgeColor }}
                                >
                                  {info.cutBadge}
                                </span>
                              )}
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[#9A9488] hidden sm:inline">
                                {sl.kicker.split(' ')[0]}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </aside>
            </div>
          </div>
        )}

        {view === 'breaker' && (
          <SongBreakerPanel onBreakdownCreated={handleBreakdownCreated} />
        )}

        {view === 'lab' && <SampleLabPanel onPublishDeck={handlePublishLabDeck} />}
      </main>

      <footer className="border-t border-[#E2DDD2] mt-12">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6C675E]">
          <span>Cut Sheet — Interactive Song &amp; Sample Anatomy</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setView('archive')}
              className="hover:text-[#141312] transition-colors"
            >
              Archive
            </button>
            <button
              type="button"
              onClick={() => setView('breaker')}
              className="hover:text-[#141312] transition-colors"
            >
              Break Down Any Song
            </button>
            <button
              type="button"
              onClick={() => setView('lab')}
              className="hover:text-[#141312] transition-colors"
            >
              Sample Lab
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

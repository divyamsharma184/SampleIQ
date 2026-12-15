import type {
  BreakdownSlide,
  CutId,
  SongBreakdown,
  StemKey,
} from '../types/breakdown';
import { extractPeaksFromAudioBuffer } from '../utils/waveform';

export interface UserAudioSlice {
  buffer: AudioBuffer;
  startSec: number;
  endSec: number;
}

export type UserAudioMap = Partial<Record<CutId, UserAudioSlice>>;

export interface LoadedSongMedia {
  recordBuffer: AudioBuffer | null;
  sampleBuffers: (AudioBuffer | null)[];
  recordArtworkUrl?: string;
  sampleArtworkUrls: (string | undefined)[];
  recordPeaks?: number[];
  samplePeaks: (number[] | undefined)[];
  hasRealAudio: boolean;
  error?: string;
}

export interface PlaybackOptions {
  song: SongBreakdown;
  slide: BreakdownSlide;
  media: LoadedSongMedia | null;
  pitchOverride?: number;
  stretchOverride?: number;
  reverseOverride?: boolean;
  pitchCompareMode?: 'original' | 'processed';
  twoWaysMode?: 'hook' | 'verse';
  customBlocks?: { cutId: CutId; startBar: number; spanBars: number }[];
  activeStems?: Record<StemKey, boolean>;
  crossfadeMix?: number;
  curveEndOverride?: number;
  userAudio?: UserAudioMap;
  startProgress?: number;
  loop?: boolean;
  onProgress?: (progress: number, meta?: { bassHz?: number; semitones?: number }) => void;
  onEnded?: () => void;
}

class CutSheetRealAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Stem band gain nodes (real crossover filter bank for rhythm-section)
  private stemGains: Record<StemKey, GainNode | null> = {
    chops: null,
    bass: null,
    snare: null,
    hats: null,
  };
  private bassAnalyser: AnalyserNode | null = null;
  private bassFreqData: Uint8Array<ArrayBuffer> | null = null;

  // Crossfade gain nodes (sample vs finished record)
  private crossfadeSampleGain: GainNode | null = null;
  private crossfadeRecordGain: GainNode | null = null;

  // Decode & resolution caches
  private decodedCache = new Map<string, AudioBuffer>();
  private reversedCache = new WeakMap<AudioBuffer, AudioBuffer>();
  private songMediaCache = new Map<string, LoadedSongMedia>();
  private userSongBuffers = new Map<string, UserAudioMap>();

  // Active playback tracking
  private isPlaying = false;
  private rafId: number | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private activeNodes = new Set<AudioNode>();
  private loopTimer: number | null = null;

  private playStartCtxTime = 0;
  private cycleDurationSec = 6;
  private currentOpts: PlaybackOptions | null = null;
  private activeStems: Record<StemKey, boolean> = {
    chops: true,
    bass: true,
    snare: true,
    hats: true,
  };
  private crossfadeMix = 0.2;

  public registerUserAudio(songId: string, slices: UserAudioMap) {
    this.userSongBuffers.set(songId, slices);
  }

  public getUserAudio(songId: string): UserAudioMap | undefined {
    return this.userSongBuffers.get(songId);
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.92;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public async decodeAudioFile(file: File): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    return await ctx.decodeAudioData(arrayBuffer);
  }

  private async fetchAndDecode(proxyUrl: string): Promise<AudioBuffer | null> {
    if (!proxyUrl) return null;
    if (this.decodedCache.has(proxyUrl)) {
      return this.decodedCache.get(proxyUrl)!;
    }
    try {
      const res = await fetch(proxyUrl);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const ctx = this.ensureContext();
      const decoded = await ctx.decodeAudioData(arr);
      this.decodedCache.set(proxyUrl, decoded);
      return decoded;
    } catch (err) {
      console.error('[audioEngine.fetchAndDecode] failed:', proxyUrl, err);
      return null;
    }
  }

  private async resolveTrackUrl(
    term: string,
    artist?: string,
    title?: string
  ): Promise<{ previewUrl?: string; artworkUrl?: string }> {
    try {
      const params = new URLSearchParams({ term });
      if (artist) params.set('artist', artist);
      if (title) params.set('title', title);
      const res = await fetch(`/api/track/resolve?${params.toString()}`);
      if (!res.ok) return {};
      const data = (await res.json()) as {
        track?: { previewUrl?: string; artworkUrl?: string };
      };
      return {
        previewUrl: data.track?.previewUrl,
        artworkUrl: data.track?.artworkUrl,
      };
    } catch {
      return {};
    }
  }

  /**
   * Loads real studio preview AudioBuffers + official 600x600 album art for a song and its samples.
   */
  public async loadSongMedia(song: SongBreakdown): Promise<LoadedSongMedia> {
    // If this is a Sample Lab deck with local user AudioBuffer slices, wrap directly
    const userSlices = this.userSongBuffers.get(song.id);
    if (song.isUserLab && userSlices?.A) {
      const buf = userSlices.A.buffer;
      const peaks = extractPeaksFromAudioBuffer(buf, 112);
      return {
        recordBuffer: buf,
        sampleBuffers: [buf],
        sampleArtworkUrls: [undefined],
        recordPeaks: peaks,
        samplePeaks: [peaks],
        hasRealAudio: true,
      };
    }

    const cached = this.songMediaCache.get(song.id);
    if (cached && cached.hasRealAudio) {
      return cached;
    }

    // Resolve record URL if not already embedded
    let recordPreviewUrl = song.audioConfig.recordPreviewUrl;
    let recordArtworkUrl = song.audioConfig.recordArtworkUrl || song.artwork.imageUrl;

    const resolvePromises: Promise<void>[] = [];

    if (!recordPreviewUrl && song.audioConfig.recordSearchQuery) {
      resolvePromises.push(
        this.resolveTrackUrl(
          song.audioConfig.recordSearchQuery,
          song.audioConfig.recordArtistMatch || song.artist,
          song.title
        ).then((r) => {
          recordPreviewUrl = r.previewUrl;
          if (r.artworkUrl) recordArtworkUrl = r.artworkUrl;
        })
      );
    }

    const samplePreviewUrls: (string | undefined)[] = song.samples.map((s) => s.previewUrl);
    const sampleArtworkUrls: (string | undefined)[] = song.samples.map(
      (s) => s.artworkUrl || s.artwork.imageUrl
    );

    song.samples.forEach((samp, idx) => {
      if (!samplePreviewUrls[idx]) {
        const q = samp.searchQuery || `${samp.artist} ${samp.title}`;
        resolvePromises.push(
          this.resolveTrackUrl(q, samp.artist, samp.title).then((r) => {
            samplePreviewUrls[idx] = r.previewUrl;
            if (r.artworkUrl) sampleArtworkUrls[idx] = r.artworkUrl;
          })
        );
      }
    });

    await Promise.all(resolvePromises);

    // Fetch & decode real audio buffers in parallel
    const [recordBuffer, ...sampleBuffers] = await Promise.all([
      recordPreviewUrl ? this.fetchAndDecode(recordPreviewUrl) : Promise.resolve(null),
      ...samplePreviewUrls.map((u) => (u ? this.fetchAndDecode(u) : Promise.resolve(null))),
    ]);

    const recordPeaks = recordBuffer
      ? extractPeaksFromAudioBuffer(
          recordBuffer,
          116,
          Math.min(0.8, song.audioConfig.recordWindowStartSec / Math.max(1, recordBuffer.duration)),
          Math.min(
            1,
            (song.audioConfig.recordWindowStartSec + song.audioConfig.recordWindowDurationSec) /
              Math.max(1, recordBuffer.duration)
          )
        )
      : undefined;

    const samplePeaks = sampleBuffers.map((buf) =>
      buf ? extractPeaksFromAudioBuffer(buf, 116, 0, Math.min(1, 14 / Math.max(1, buf.duration))) : undefined
    );

    const media: LoadedSongMedia = {
      recordBuffer,
      sampleBuffers,
      recordArtworkUrl,
      sampleArtworkUrls,
      recordPeaks,
      samplePeaks,
      hasRealAudio: Boolean(recordBuffer || sampleBuffers.some(Boolean)),
      error:
        !recordBuffer && !sampleBuffers.some(Boolean)
          ? 'Could not load studio audio previews for this track.'
          : undefined,
    };

    if (media.hasRealAudio) {
      this.songMediaCache.set(song.id, media);
    }
    return media;
  }

  /**
   * Returns a reversed copy of an AudioBuffer (cached via WeakMap).
   */
  public getReversedBuffer(buffer: AudioBuffer): AudioBuffer {
    const existing = this.reversedCache.get(buffer);
    if (existing) return existing;

    const ctx = this.ensureContext();
    const reversed = ctx.createBuffer(
      buffer.numberOfChannels,
      buffer.length,
      buffer.sampleRate
    );
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const src = buffer.getChannelData(ch);
      const dst = reversed.getChannelData(ch);
      for (let i = 0, len = src.length; i < len; i++) {
        dst[i] = src[len - 1 - i];
      }
    }
    this.reversedCache.set(buffer, reversed);
    return reversed;
  }

  /**
   * Also supports Sample Lab loading real studio samples from iTunes!
   */
  public async loadLabSamplePreset(preset: 'soul' | 'funk' | 'jazz'): Promise<{
    buffer: AudioBuffer;
    name: string;
    artist: string;
    artworkUrl?: string;
  } | null> {
    const queryMap = {
      soul: { term: 'Barbara Mason I Do Love You', artist: 'Barbara Mason', title: 'I Do Love You' },
      funk: { term: 'Edwin Birdsong Cola Bottle Baby', artist: 'Edwin Birdsong', title: 'Cola Bottle Baby' },
      jazz: { term: 'Herbie Hancock Jessica', artist: 'Herbie Hancock', title: 'Jessica' },
    };
    const q = queryMap[preset];
    const resolved = await this.resolveTrackUrl(q.term, q.artist, q.title);
    if (!resolved.previewUrl) return null;
    const buffer = await this.fetchAndDecode(resolved.previewUrl);
    if (!buffer) return null;
    return {
      buffer,
      name: q.title,
      artist: q.artist,
      artworkUrl: resolved.artworkUrl,
    };
  }

  public stop() {
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.loopTimer !== null) {
      window.clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    this.activeSources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped
      }
    });
    this.activeSources.clear();

    this.activeNodes.forEach((node) => {
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    });
    this.activeNodes.clear();
    this.stemGains = { chops: null, bass: null, snare: null, hats: null };
    this.crossfadeSampleGain = null;
    this.crossfadeRecordGain = null;
    this.bassAnalyser = null;
  }

  public setStemActive(stem: StemKey, active: boolean) {
    this.activeStems[stem] = active;
    if (!this.ctx) return;
    const gain = this.stemGains[stem];
    if (gain) {
      gain.gain.setTargetAtTime(active ? 1.0 : 0.0001, this.ctx.currentTime, 0.02);
    }
  }

  public setCrossfade(mix01: number) {
    this.crossfadeMix = Math.max(0, Math.min(1, mix01));
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Equal-power crossfade curve
    const sampleLevel = Math.cos(this.crossfadeMix * Math.PI * 0.5);
    const recordLevel = Math.sin(this.crossfadeMix * Math.PI * 0.5);
    if (this.crossfadeSampleGain) {
      this.crossfadeSampleGain.gain.setTargetAtTime(sampleLevel, now, 0.02);
    }
    if (this.crossfadeRecordGain) {
      this.crossfadeRecordGain.gain.setTargetAtTime(recordLevel, now, 0.02);
    }
  }

  /**
   * Instant one-shot MPC pad audition of a real sample slice!
   */
  public auditionCut(
    song: SongBreakdown,
    media: LoadedSongMedia | null,
    cutId: CutId,
    pitchSemitones: number,
    reverse = false,
    userAudio?: UserAudioMap
  ) {
    const ctx = this.ensureContext();
    const slice = this.resolveCutAudio(song, media, cutId, userAudio);
    if (!slice) return;

    const buf = reverse ? this.getReversedBuffer(slice.buffer) : slice.buffer;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = Math.pow(2, pitchSemitones / 12);
    src.playbackRate.value = rate;

    const env = ctx.createGain();
    const now = ctx.currentTime + 0.005;
    const playDur = Math.min(2.2, Math.max(0.45, slice.durationSec / rate));
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.95, now + 0.015);
    env.gain.setValueAtTime(0.95, now + Math.max(0.05, playDur - 0.06));
    env.gain.linearRampToValueAtTime(0.001, now + playDur);

    src.connect(env);
    env.connect(this.masterGain!);

    const offset = reverse
      ? Math.max(0, buf.duration - (slice.startSec + slice.durationSec))
      : Math.min(Math.max(0, buf.duration - 0.3), slice.startSec);

    src.start(now, offset, Math.min(buf.duration - offset, playDur * rate + 0.05));
    src.stop(now + playDur + 0.02);
  }

  private resolveCutAudio(
    song: SongBreakdown,
    media: LoadedSongMedia | null,
    cutId: CutId,
    userAudio?: UserAudioMap
  ): { buffer: AudioBuffer; startSec: number; durationSec: number } | null {
    const userSlice = userAudio?.[cutId] ?? userAudio?.A;
    if (userSlice) {
      return {
        buffer: userSlice.buffer,
        startSec: userSlice.startSec,
        durationSec: Math.max(0.3, userSlice.endSec - userSlice.startSec),
      };
    }

    const sliceSpec = song.audioConfig.cutSlices[cutId] ?? song.audioConfig.cutSlices.A;
    const sampleIdx = sliceSpec.sampleIndex ?? 0;
    const buf = media?.sampleBuffers[sampleIdx] ?? media?.sampleBuffers[0] ?? media?.recordBuffer ?? null;
    if (!buf) return null;

    const safeStart = Math.min(Math.max(0, sliceSpec.startSec), Math.max(0, buf.duration - 1.5));
    const safeDur = Math.min(sliceSpec.durationSec, Math.max(0.5, buf.duration - safeStart));
    return { buffer: buf, startSec: safeStart, durationSec: safeDur };
  }

  public playSlide(opts: PlaybackOptions) {
    this.stop();
    const ctx = this.ensureContext();
    this.currentOpts = opts;
    this.isPlaying = true;

    if (opts.activeStems) {
      this.activeStems = { ...opts.activeStems };
    } else if (opts.slide.type === 'rhythm-section') {
      this.activeStems = {
        chops: opts.slide.initialStems.includes('chops'),
        bass: opts.slide.initialStems.includes('bass'),
        snare: opts.slide.initialStems.includes('snare'),
        hats: opts.slide.initialStems.includes('hats'),
      };
    }
    if (typeof opts.crossfadeMix === 'number') {
      this.crossfadeMix = opts.crossfadeMix;
    }

    const startProg = Math.max(0, Math.min(0.96, opts.startProgress ?? 0));
    const scheduledDur = this.scheduleRealSlidePass(ctx, opts, startProg);
    this.cycleDurationSec = Math.max(1.8, scheduledDur);
    this.playStartCtxTime = ctx.currentTime - startProg * this.cycleDurationSec;

    const remainingMs = Math.max(120, (1 - startProg) * this.cycleDurationSec * 1000);
    this.loopTimer = window.setTimeout(() => {
      if (!this.isPlaying || !this.currentOpts) return;
      if (this.currentOpts.loop) {
        this.playSlide({ ...this.currentOpts, startProgress: 0 });
      } else {
        this.currentOpts.onProgress?.(1, this.computeLiveMeta(1, this.currentOpts));
        this.stop();
        this.currentOpts.onEnded?.();
      }
    }, remainingMs);

    const tick = () => {
      if (!this.isPlaying || !this.ctx || !this.currentOpts) return;
      const elapsed = this.ctx.currentTime - this.playStartCtxTime;
      const p = Math.max(0, Math.min(1, elapsed / this.cycleDurationSec));
      this.currentOpts.onProgress?.(p, this.computeLiveMeta(p, this.currentOpts));
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private scheduleRealSlidePass(
    ctx: AudioContext,
    opts: PlaybackOptions,
    startProg: number
  ): number {
    const { song, slide, media, userAudio } = opts;
    const now = ctx.currentTime + 0.02;

    // 1. ORIGINAL RECORDING SLIDE -> Real released song recording!
    if (slide.type === 'recording') {
      const buf = userAudio?.A?.buffer ?? media?.recordBuffer ?? media?.sampleBuffers[0] ?? null;
      if (!buf) return 8;
      const winStart = Math.min(
        song.audioConfig.recordWindowStartSec,
        Math.max(0, buf.duration - 4)
      );
      const winDur = Math.min(
        song.audioConfig.recordWindowDurationSec,
        Math.max(3, buf.duration - winStart)
      );
      this.playBufferSegment(ctx, buf, now, winStart + startProg * winDur, winDur * (1 - startProg), 1.0, this.masterGain!);
      return winDur;
    }

    // 2. ORIGINAL SAMPLE SLIDE -> Real original sample recording at 1.0x!
    if (slide.type === 'sample') {
      const slice = this.resolveCutAudio(song, media, slide.cutId, userAudio);
      if (!slice) return 6;
      const winStart = Math.max(0, slice.startSec - 1.2);
      const winDur = Math.min(10, Math.max(4.5, slice.durationSec + 2.4), slice.buffer.duration - winStart);
      this.playBufferSegment(ctx, slice.buffer, now, winStart + startProg * winDur, winDur * (1 - startProg), 1.0, this.masterGain!);
      return winDur;
    }

    // 3. PITCH & TIMING SLIDE -> Real sample slice Original (1.0x) vs Pitched / Reversed!
    if (slide.type === 'pitch-timing') {
      const slice = this.resolveCutAudio(song, media, slide.cutId, userAudio);
      if (!slice) return 4;

      const isOrig = (opts.pitchCompareMode ?? 'processed') === 'original';
      const semitones = isOrig ? 0 : (opts.pitchOverride ?? slide.pitchSemitones);
      const shouldReverse = isOrig ? false : (opts.reverseOverride ?? Boolean(slide.reverseSample));
      const rate = Math.pow(2, semitones / 12);

      const buf = shouldReverse ? this.getReversedBuffer(slice.buffer) : slice.buffer;
      const rawDur = Math.min(6.5, Math.max(2.6, slice.durationSec));
      const playbackDur = Math.max(1.8, Math.min(8.0, rawDur / rate));

      const baseOffset = shouldReverse
        ? Math.max(0, buf.duration - (slice.startSec + rawDur))
        : Math.min(Math.max(0, buf.duration - rawDur), slice.startSec);

      const seekBufOffset = baseOffset + startProg * rawDur;
      const remainingPlayDur = playbackDur * (1 - startProg);

      this.playBufferSegment(ctx, buf, now, seekBufOffset, remainingPlayDur, rate, this.masterGain!);
      return playbackDur;
    }

    // 4. RECONSTRUCTION GRID SLIDE -> Real sample audio chopped & sequenced across 4 bars!
    if (slide.type === 'reconstruction') {
      const blocks = opts.customBlocks && opts.customBlocks.length > 0 ? opts.customBlocks : slide.blocks;
      const bpm = slide.bpm || song.bpm || 100;
      const barSec = Math.max(1.1, Math.min(2.6, (60 / bpm) * 4));
      const totalDur = barSec * slide.bars;
      const rate = Math.pow(2, slide.pitchSemitones / 12);
      const shouldReverse = opts.reverseOverride ?? Boolean(slide.reverseSample);

      const startSecInCycle = startProg * totalDur;

      for (const blk of blocks) {
        const blkStart = blk.startBar * barSec;
        const blkDur = blk.spanBars * barSec;
        const blkEnd = blkStart + blkDur;
        if (blkEnd <= startSecInCycle + 0.02) continue;

        const slice = this.resolveCutAudio(song, media, blk.cutId, userAudio);
        if (!slice) continue;

        const buf = shouldReverse ? this.getReversedBuffer(slice.buffer) : slice.buffer;
        const trimIn = Math.max(0, startSecInCycle - blkStart);
        const schedWhen = now + Math.max(0, blkStart - startSecInCycle);
        const playLen = blkDur - trimIn;

        const baseOffset = shouldReverse
          ? Math.max(0, buf.duration - (slice.startSec + slice.durationSec))
          : Math.min(Math.max(0, buf.duration - 0.5), slice.startSec);

        this.playBufferSegment(ctx, buf, schedWhen, baseOffset + trimIn * rate, playLen, rate, this.masterGain!);
      }
      return totalDur;
    }

    // 5. TWO WAYS TO CUT IT -> Real sample audio played straight (Hook) vs bar-1 stutter loop (Verse)!
    if (slide.type === 'two-ways') {
      const slice = this.resolveCutAudio(song, media, slide.cutId, userAudio);
      if (!slice) return 6;

      const bpm = slide.bpm || song.bpm || 100;
      const barSec = Math.max(1.1, Math.min(2.4, (60 / bpm) * 4));
      const rate = Math.pow(2, slide.pitchSemitones / 12);
      const shouldReverse = opts.reverseOverride ?? Boolean(slide.reverseSample);
      const buf = shouldReverse ? this.getReversedBuffer(slice.buffer) : slice.buffer;
      const baseOffset = shouldReverse
        ? Math.max(0, buf.duration - (slice.startSec + slice.durationSec))
        : Math.min(Math.max(0, buf.duration - 1), slice.startSec);

      const mode = opts.twoWaysMode ?? 'hook';

      if (mode === 'hook') {
        const totalDur = barSec * 4;
        const startOffset = startProg * totalDur;
        this.playBufferSegment(
          ctx,
          buf,
          now,
          baseOffset + startOffset * rate,
          totalDur - startOffset,
          rate,
          this.masterGain!
        );
        return totalDur;
      } else {
        // Verse: stutter bar 1 twice (2-bar loop, played twice for 4-bar cycle)
        const totalDur = barSec * 2;
        const startSecInCycle = startProg * totalDur;
        for (let rep = 0; rep < 2; rep++) {
          const repStart = rep * barSec;
          const repEnd = repStart + barSec;
          if (repEnd <= startSecInCycle + 0.02) continue;
          const trimIn = Math.max(0, startSecInCycle - repStart);
          this.playBufferSegment(
            ctx,
            buf,
            now + Math.max(0, repStart - startSecInCycle),
            baseOffset + trimIn * rate,
            barSec - trimIn,
            rate,
            this.masterGain!
          );
        }
        return totalDur;
      }
    }

    // 6. RHYTHM SECTION / REAL 4-BAND CROSSOVER STEM ISOLATOR!
    if (slide.type === 'rhythm-section') {
      const buf = userAudio?.A?.buffer ?? media?.recordBuffer ?? media?.sampleBuffers[0] ?? null;
      if (!buf) return 8;

      const winStart = Math.min(
        song.audioConfig.recordWindowStartSec,
        Math.max(0, buf.duration - 4)
      );
      const winDur = Math.min(
        song.audioConfig.recordWindowDurationSec,
        Math.max(4, buf.duration - winStart)
      );

      const src = ctx.createBufferSource();
      src.buffer = buf;

      // Band 1: Sub / Bass (< 170 Hz, 24dB/oct lowpass)
      const bassLp1 = ctx.createBiquadFilter();
      bassLp1.type = 'lowpass';
      bassLp1.frequency.value = 170;
      const bassLp2 = ctx.createBiquadFilter();
      bassLp2.type = 'lowpass';
      bassLp2.frequency.value = 170;
      const bassGain = ctx.createGain();
      bassGain.gain.value = this.activeStems.bass ? 1.15 : 0.0001;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      this.bassAnalyser = analyser;
      this.bassFreqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      src.connect(bassLp1);
      bassLp1.connect(bassLp2);
      bassLp2.connect(analyser);
      analyser.connect(bassGain);
      bassGain.connect(this.masterGain!);

      // Band 2: Sample / Mids (175 Hz – 2100 Hz)
      const midHp = ctx.createBiquadFilter();
      midHp.type = 'highpass';
      midHp.frequency.value = 175;
      const midLp = ctx.createBiquadFilter();
      midLp.type = 'lowpass';
      midLp.frequency.value = 2100;
      const chopsGain = ctx.createGain();
      chopsGain.gain.value = this.activeStems.chops ? 1.0 : 0.0001;

      src.connect(midHp);
      midHp.connect(midLp);
      midLp.connect(chopsGain);
      chopsGain.connect(this.masterGain!);

      // Band 3: Snare / Presence (2100 Hz – 5400 Hz)
      const snareHp = ctx.createBiquadFilter();
      snareHp.type = 'highpass';
      snareHp.frequency.value = 2100;
      const snareLp = ctx.createBiquadFilter();
      snareLp.type = 'lowpass';
      snareLp.frequency.value = 5400;
      const snareGain = ctx.createGain();
      snareGain.gain.value = this.activeStems.snare ? 1.0 : 0.0001;

      src.connect(snareHp);
      snareHp.connect(snareLp);
      snareLp.connect(snareGain);
      snareGain.connect(this.masterGain!);

      // Band 4: Hats / Air (> 5400 Hz)
      const hatsHp = ctx.createBiquadFilter();
      hatsHp.type = 'highpass';
      hatsHp.frequency.value = 5400;
      const hatsGain = ctx.createGain();
      hatsGain.gain.value = this.activeStems.hats ? 1.05 : 0.0001;

      src.connect(hatsHp);
      hatsHp.connect(hatsGain);
      hatsGain.connect(this.masterGain!);

      this.stemGains = {
        chops: chopsGain,
        bass: bassGain,
        snare: snareGain,
        hats: hatsGain,
      };

      const offset = winStart + startProg * winDur;
      const remDur = winDur * (1 - startProg);
      src.start(now, offset, remDur);
      src.stop(now + remDur + 0.03);

      this.activeSources.add(src);
      [bassLp1, bassLp2, bassGain, analyser, midHp, midLp, chopsGain, snareHp, snareLp, snareGain, hatsHp, hatsGain].forEach(
        (n) => this.activeNodes.add(n)
      );
      return winDur;
    }

    // 7. BACK TO THE RECORD CROSSFADE -> Real Original Sample (flipped) <-> Real Released Record!
    if (slide.type === 'crossfade') {
      const sampleIdx = slide.sampleIndex ?? 0;
      const rawSampleBuf = userAudio?.A?.buffer ?? media?.sampleBuffers[sampleIdx] ?? media?.sampleBuffers[0] ?? null;
      const recordBuf = media?.recordBuffer ?? rawSampleBuf;
      if (!rawSampleBuf && !recordBuf) return 8;

      const winDur = Math.min(
        10,
        song.audioConfig.recordWindowDurationSec,
        recordBuf ? recordBuf.duration - 1 : 8
      );
      const remDur = winDur * (1 - startProg);

      const sampleGain = ctx.createGain();
      const recordGain = ctx.createGain();
      sampleGain.gain.value = Math.cos(this.crossfadeMix * Math.PI * 0.5);
      recordGain.gain.value = Math.sin(this.crossfadeMix * Math.PI * 0.5);
      sampleGain.connect(this.masterGain!);
      recordGain.connect(this.masterGain!);

      this.crossfadeSampleGain = sampleGain;
      this.crossfadeRecordGain = recordGain;
      this.activeNodes.add(sampleGain);
      this.activeNodes.add(recordGain);

      if (rawSampleBuf) {
        const shouldReverse = opts.reverseOverride ?? Boolean(slide.reverseSample);
        const sBuf = shouldReverse ? this.getReversedBuffer(rawSampleBuf) : rawSampleBuf;
        const rate = Math.pow(2, slide.pitchSemitones / 12);
        const sSlice = song.audioConfig.cutSlices.A;
        const baseStart = shouldReverse
          ? Math.max(0, sBuf.duration - (sSlice.startSec + Math.min(10, winDur * rate)))
          : Math.min(Math.max(0, sBuf.duration - 2), sSlice.startSec);
        this.playBufferSegment(ctx, sBuf, now, baseStart + startProg * winDur * rate, remDur, rate, sampleGain, true);
      }

      if (recordBuf) {
        const recStart = Math.min(song.audioConfig.recordWindowStartSec, Math.max(0, recordBuf.duration - winDur));
        this.playBufferSegment(ctx, recordBuf, now, recStart + startProg * winDur, remDur, 1.0, recordGain);
      }

      return winDur;
    }

    // 8. PITCH AUTOMATION CURVE -> Real sample audio with live automated playbackRate bend!
    if (slide.type === 'pitch-curve') {
      const sampleIdx = slide.sampleIndex ?? 0;
      const buf =
        userAudio?.A?.buffer ??
        media?.sampleBuffers[sampleIdx] ??
        media?.sampleBuffers[0] ??
        media?.recordBuffer ??
        null;
      if (!buf) return 7;

      const totalDur = 7.2;
      const remDur = totalDur * (1 - startProg);
      const startSt = slide.startSemitones;
      const endSt = opts.curveEndOverride ?? slide.endSemitones;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      // Schedule smooth playbackRate automation along the curve
      const samples = 24;
      for (let i = 0; i <= samples; i++) {
        const p = startProg + (1 - startProg) * (i / samples);
        const pPct = p * 100;
        let st = startSt;
        if (pPct >= slide.bendEndPct) {
          st = endSt;
        } else if (pPct > slide.bendStartPct) {
          const t = (pPct - slide.bendStartPct) / Math.max(1, slide.bendEndPct - slide.bendStartPct);
          st = startSt + (endSt - startSt) * (t * t * (3 - 2 * t));
        }
        const rate = Math.pow(2, st / 12);
        const atTime = now + (i / samples) * remDur;
        if (i === 0) src.playbackRate.setValueAtTime(rate, atTime);
        else src.playbackRate.linearRampToValueAtTime(rate, atTime);
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.92, now + 0.03);
      env.gain.setValueAtTime(0.92, now + Math.max(0.05, remDur - 0.08));
      env.gain.linearRampToValueAtTime(0.001, now + remDur);

      src.connect(env);
      env.connect(this.masterGain!);

      const sOffset = Math.min(Math.max(0, buf.duration - 4), song.audioConfig.cutSlices.A.startSec);
      src.start(now, sOffset);
      src.stop(now + remDur + 0.02);

      this.activeSources.add(src);
      this.activeNodes.add(env);
      return totalDur;
    }

    return 6;
  }

  private playBufferSegment(
    ctx: AudioContext,
    buffer: AudioBuffer,
    when: number,
    offsetSec: number,
    playDurationSec: number,
    playbackRate: number,
    destination: AudioNode,
    loopIfShort = false
  ) {
    if (playDurationSec <= 0.03) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, when);
    if (loopIfShort) {
      src.loop = true;
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, when);
    env.gain.linearRampToValueAtTime(0.95, when + 0.02);
    env.gain.setValueAtTime(0.95, when + Math.max(0.04, playDurationSec - 0.05));
    env.gain.linearRampToValueAtTime(0.001, when + playDurationSec);

    src.connect(env);
    env.connect(destination);

    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.08, offsetSec));
    if (loopIfShort) {
      src.start(when, safeOffset);
      src.stop(when + playDurationSec + 0.02);
    } else {
      const bufAvailable = Math.max(0.05, buffer.duration - safeOffset);
      const neededBufTime = playDurationSec * playbackRate;
      const actualBufDur = Math.min(bufAvailable, neededBufTime);
      src.start(when, safeOffset, actualBufDur);
      src.stop(when + actualBufDur / playbackRate + 0.02);
    }

    this.activeSources.add(src);
    this.activeNodes.add(env);
  }

  private computeLiveMeta(progress: number, opts: PlaybackOptions) {
    const slide = opts.slide;
    if (slide.type === 'rhythm-section') {
      // Read REAL dominant sub-bass frequency from Web Audio AnalyserNode!
      if (this.bassAnalyser && this.bassFreqData && this.ctx) {
        this.bassAnalyser.getByteFrequencyData(this.bassFreqData);
        const binHz = this.ctx.sampleRate / this.bassAnalyser.fftSize;
        let maxVal = 0;
        let maxBin = 1;
        // Scan 28 Hz – 150 Hz
        const minBin = Math.max(1, Math.floor(28 / binHz));
        const maxScanBin = Math.min(this.bassFreqData.length - 1, Math.ceil(150 / binHz));
        for (let b = minBin; b <= maxScanBin; b++) {
          if (this.bassFreqData[b] > maxVal) {
            maxVal = this.bassFreqData[b];
            maxBin = b;
          }
        }
        if (maxVal > 18) {
          return { bassHz: Math.round(maxBin * binHz) };
        }
      }
      return { bassHz: progress < 0.5 ? slide.bassFreqLowHz : slide.bassFreqHighHz };
    }

    if (slide.type === 'pitch-curve') {
      const startSt = slide.startSemitones;
      const endSt = opts.curveEndOverride ?? slide.endSemitones;
      const pPct = progress * 100;
      let st = startSt;
      if (pPct >= slide.bendEndPct) {
        st = endSt;
      } else if (pPct > slide.bendStartPct) {
        const t = (pPct - slide.bendStartPct) / Math.max(1, slide.bendEndPct - slide.bendStartPct);
        st = startSt + (endSt - startSt) * (t * t * (3 - 2 * t));
      }
      return { semitones: st };
    }

    return undefined;
  }
}

export const audioEngine = new CutSheetRealAudioEngine();

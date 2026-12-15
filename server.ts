import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface ResolvedTrack {
  trackName: string;
  artistName: string;
  albumName: string;
  releaseYear: string;
  previewUrl: string;
  artworkUrl: string;
  rawPreviewUrl: string;
  rawArtworkUrl: string;
}

const trackCache = new Map<string, ResolvedTrack | null>();

function isAllowedAppleAudioHost(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:') return false;
    return (
      u.hostname === 'audio-ssl.itunes.apple.com' ||
      u.hostname.endsWith('.itunes.apple.com') ||
      u.hostname.endsWith('.mzstatic.com')
    );
  } catch {
    return false;
  }
}

function isAllowedAppleImageHost(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:') return false;
    return u.hostname.endsWith('.mzstatic.com');
  } catch {
    return false;
  }
}

async function resolveRealTrack(
  query: string,
  preferredArtist?: string,
  preferredTitle?: string
): Promise<ResolvedTrack | null> {
  const cacheKey = `${query.toLowerCase()}|${(preferredArtist || '').toLowerCase()}`;
  if (trackCache.has(cacheKey)) {
    return trackCache.get(cacheKey) ?? null;
  }

  try {
    const url = `https://itunes.apple.com/search?media=music&entity=song&limit=10&term=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        releaseDate?: string;
        previewUrl?: string;
        artworkUrl100?: string;
      }>;
    };

    const results = (data.results ?? []).filter((r) => Boolean(r.previewUrl));
    if (results.length === 0) {
      trackCache.set(cacheKey, null);
      return null;
    }

    const qLower = query.toLowerCase();
    const artistLower = (preferredArtist || '').toLowerCase();
    const titleLower = (preferredTitle || '').toLowerCase();
    const wantsInstrumental = qLower.includes('instrumental');

    const scored = results.map((r) => {
      const t = (r.trackName || '').toLowerCase();
      const a = (r.artistName || '').toLowerCase();
      const col = (r.collectionName || '').toLowerCase();
      let score = 0;

      if (artistLower && (a.includes(artistLower) || artistLower.includes(a))) {
        score += 45;
      }
      if (titleLower && (t.includes(titleLower) || titleLower.includes(t))) {
        score += 40;
      }
      // Word overlap with query
      const words = qLower.split(/\s+/).filter((w) => w.length > 2);
      for (const w of words) {
        if (t.includes(w) || a.includes(w)) score += 6;
      }

      // Strongly penalize karaoke / tributes / lullabies / covers / unwanted instrumentals
      if (/(karaoke|tribute|lullaby|8-bit|ringtone|in the style of|made famous)/i.test(`${t} ${a} ${col}`)) {
        score -= 100;
      }
      if (!wantsInstrumental && /\binstrumental\b/i.test(t)) {
        score -= 45;
      }
      if (/\b(live|acoustic|sped up|slowed|nightcore|remix)\b/i.test(t) && !qLower.includes('remix')) {
        score -= 22;
      }
      return { r, score };
    });

    scored.sort((x, y) => y.score - x.score);
    const best = scored[0]?.r;
    if (!best || !best.previewUrl) {
      trackCache.set(cacheKey, null);
      return null;
    }

    const rawArtworkUrl = (best.artworkUrl100 || '').replace(/100x100bb/g, '600x600bb');
    const resolved: ResolvedTrack = {
      trackName: best.trackName || preferredTitle || query,
      artistName: best.artistName || preferredArtist || '',
      albumName: best.collectionName || '',
      releaseYear: best.releaseDate ? best.releaseDate.slice(0, 4) : '',
      rawPreviewUrl: best.previewUrl,
      rawArtworkUrl,
      previewUrl: `/api/audio-proxy?url=${encodeURIComponent(best.previewUrl)}`,
      artworkUrl: rawArtworkUrl
        ? `/api/image-proxy?url=${encodeURIComponent(rawArtworkUrl)}`
        : '',
    };

    trackCache.set(cacheKey, resolved);
    return resolved;
  } catch (err) {
    console.error('[resolveRealTrack] error:', err);
    return null;
  }
}

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const BREAKDOWN_SYSTEM_INSTRUCTION = `You are a musicologist and audio production analyst for "Cut Sheet", an editorial song-breakdown publication.
Given a song title and artist (and optional focus notes), use Google Search to verify REAL, factual sample credits, original release year, album, producer, BPM, musical key, whether the sample is reversed, and how the sample was chopped, pitched (in semitones), time-stretched, looped, and layered with drums/bass.

Never invent fake sample credits. If the song samples one or more real recordings, return the exact original song title and original artist so we can fetch their real studio audio preview and real album artwork.

Return ONLY a single valid JSON object (no markdown fences, no commentary before or after) matching this exact schema:
{
  "title": "Song Title",
  "artist": "Main Artist",
  "album": "Album Title",
  "year": "YYYY",
  "producer": "Producer Name(s)",
  "bpm": 96,
  "key": "F minor",
  "genre": "Hip-Hop",
  "summary": "2-sentence editorial summary of how the track was constructed from its sample(s).",
  "reverseSample": false,
  "samples": [
    {
      "title": "Original Sample Title",
      "artist": "Original Artist",
      "album": "Original Album",
      "year": "1972",
      "howUsed": "Short note on what part was lifted (e.g. Intro vocal harmony & chord stab)",
      "pitchShiftLabel": "+2 semitones"
    }
  ],
  "cuts": [
    {
      "cutId": "A",
      "cutName": "Backing vocals",
      "sampleIndex": 0,
      "timestampRange": "0:28.4 - 0:31.3",
      "startSec": 28.4,
      "endSec": 31.3,
      "originalDurationSec": 2.9,
      "processedDurationSec": 3.04,
      "pitchSemitones": 2,
      "stretchRatio": 1.05,
      "pitchHeadline": "Higher and longer",
      "pitchSubtitle": "Pitch it up two semitones and stretch it to fit the grid."
    },
    {
      "cutId": "B",
      "cutName": "Chord stab",
      "sampleIndex": 0,
      "timestampRange": "0:37.1 - 0:38.5",
      "startSec": 37.1,
      "endSec": 38.5,
      "originalDurationSec": 1.4,
      "processedDurationSec": 1.52,
      "pitchSemitones": 2,
      "stretchRatio": 1.05,
      "pitchHeadline": "Tight chord hit",
      "pitchSubtitle": "Truncated on the downbeat so it repeats cleanly."
    },
    {
      "cutId": "C",
      "cutName": "Lead vocal phrase",
      "sampleIndex": 0,
      "timestampRange": "1:19.6 - 1:25.2",
      "startSec": 79.6,
      "endSec": 85.2,
      "originalDurationSec": 5.6,
      "processedDurationSec": 6.08,
      "pitchSemitones": 2,
      "stretchRatio": 1.05,
      "pitchHeadline": "Let it run",
      "pitchSubtitle": "Kept intact on the hook, chopped tighter on the verse."
    }
  ],
  "recordingAnnotationA": "Listen for the opening sample motif.",
  "recordingAnnotationB": "Then the chopped chord repeats on bars three and four.",
  "reconstructionHeadline": "One cut, two hits",
  "reconstructionSubtitle": "Let A play for two bars, then trigger B twice.",
  "patternBlocks": [
    { "cutId": "A", "startBar": 0, "spanBars": 2 },
    { "cutId": "B", "startBar": 2, "spanBars": 1 },
    { "cutId": "B", "startBar": 3, "spanBars": 1 }
  ],
  "twoWaysHookHeadline": "Let it run",
  "twoWaysHookSubtitle": "The hook keeps all four bars of the sample phrase intact.",
  "twoWaysVerseHeadline": "Catch the first bar",
  "twoWaysVerseSubtitle": "The verse loops the opening bar twice to leave pocket for vocals.",
  "rhythmHeadline": "Isolate the mix bands",
  "rhythmSubtitle": "Solo or mute the real sub-bass, sample mids, snare crack, and top-end hats.",
  "bassFreqLowHz": 42,
  "bassFreqHighHz": 64,
  "crossfadeHeadline": "Back to the record",
  "crossfadeSubtitle": "Sweep between the raw flipped sample and the finished recording.",
  "pitchCurveHeadline": "Pitch & transition bend",
  "pitchCurveSubtitle": "Hear how the sample shifts across the phrase.",
  "pitchCurveStart": 2,
  "pitchCurveEnd": 4
}`;

function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    }
    throw new Error('Could not parse structured breakdown from model response.');
  }
}

function makeMonogram(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CS';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 9000) + 100;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

async function buildBreakdownFromAi(
  raw: Record<string, unknown>,
  sources: Array<{ url: string; title?: string }>
) {
  const title = String(raw.title || 'Untitled Track').trim();
  const artist = String(raw.artist || 'Unknown Artist').trim();
  const album = String(raw.album || 'Single').trim();
  const year = String(raw.year || '2024').trim();
  const producer = String(raw.producer || artist).trim();
  const bpm = clamp(Math.round(Number(raw.bpm) || 98), 60, 190);
  const key = String(raw.key || 'F minor').trim();
  const genre = String(raw.genre || 'Hip-Hop').trim();
  const reverseSample = Boolean(raw.reverseSample);
  const summary = String(
    raw.summary || `A step-by-step look at how ${title} flips its core sample material.`
  ).trim();
  const seedBase = hashSeed(`${title}-${artist}`);

  const rawSamples =
    Array.isArray(raw.samples) && raw.samples.length > 0
      ? raw.samples
      : [
          {
            title,
            artist,
            album,
            year,
            howUsed: 'Primary harmonic & melodic source material',
            pitchShiftLabel: '0 semitones',
          },
        ];

  // Resolve REAL iTunes audio previews + 600x600 artwork in parallel!
  const [resolvedRecord, ...resolvedSamples] = await Promise.all([
    resolveRealTrack(`${artist} ${title}`, artist, title),
    ...rawSamples.slice(0, 3).map((s: unknown) => {
      const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
      const sTitle = String(obj.title || '').trim();
      const sArtist = String(obj.artist || '').trim();
      return resolveRealTrack(`${sArtist} ${sTitle}`, sArtist, sTitle);
    }),
  ]);

  const mainArtwork = {
    style: 'abstract-press' as const,
    palette: ['#1E293B', '#D92B4B', '#F59E0B', '#FAF8F2'] as [string, string, string, string],
    monogram: makeMonogram(title),
    topLabel: artist.toUpperCase().slice(0, 18),
    bottomLabel: album.toUpperCase().slice(0, 18),
    imageUrl: resolvedRecord?.artworkUrl || undefined,
  };

  const samplePalettes: Array<[string, string, string, string]> = [
    ['#3B1F16', '#C85A17', '#F2C572', '#FAF6EE'],
    ['#1B2430', '#1B5CD6', '#93C5FD', '#F8FAFC'],
    ['#1D2E28', '#0F7A65', '#A7F3D0', '#F5FBF8'],
  ];

  const samples = rawSamples.slice(0, 3).map((s: unknown, idx: number) => {
    const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    const res = resolvedSamples[idx];
    const sTitle = String(obj.title || res?.trackName || 'Original Sample').trim();
    const sArtist = String(obj.artist || res?.artistName || 'Original Artist').trim();
    return {
      title: sTitle,
      artist: sArtist,
      album: String(obj.album || res?.albumName || 'LP').trim(),
      year: String(obj.year || res?.releaseYear || '1975').trim(),
      howUsed: String(obj.howUsed || 'Core chopped loop').trim(),
      pitchShiftLabel: String(obj.pitchShiftLabel || '0 semitones').trim(),
      searchQuery: `${sArtist} ${sTitle}`,
      previewUrl: res?.previewUrl || undefined,
      artworkUrl: res?.artworkUrl || undefined,
      artwork: {
        style: idx === 0 ? ('vintage-soul' as const) : ('noir-tape' as const),
        palette: samplePalettes[idx % samplePalettes.length],
        monogram: makeMonogram(sTitle),
        topLabel: sArtist.toUpperCase().slice(0, 18),
        bottomLabel: String(obj.year || res?.releaseYear || '1975'),
        imageUrl: res?.artworkUrl || undefined,
      },
    };
  });

  const rawCuts = Array.isArray(raw.cuts) && raw.cuts.length > 0 ? raw.cuts : [];
  const defaultCutDefs = [
    {
      cutId: 'A' as const,
      cutName: 'Main motif',
      sampleIndex: 0,
      timestampRange: '0:02.0 - 0:08.5',
      startSec: 2,
      endSec: 8.5,
      originalDurationSec: 3.2,
      processedDurationSec: 3.0,
      pitchSemitones: 2,
      stretchRatio: 0.94,
      pitchHeadline: 'Pitched to lock the groove',
      pitchSubtitle: 'Shifted in pitch and aligned to the target tempo.',
    },
    {
      cutId: 'B' as const,
      cutName: 'Chord stab',
      sampleIndex: 0,
      timestampRange: '0:09.0 - 0:13.0',
      startSec: 9,
      endSec: 13,
      originalDurationSec: 1.6,
      processedDurationSec: 1.5,
      pitchSemitones: 2,
      stretchRatio: 0.94,
      pitchHeadline: 'Tightened accent',
      pitchSubtitle: 'Shortened to repeat cleanly on the back half of the bar.',
    },
    {
      cutId: 'C' as const,
      cutName: 'Vocal / lead phrase',
      sampleIndex: 0,
      timestampRange: '0:14.0 - 0:20.0',
      startSec: 14,
      endSec: 20,
      originalDurationSec: 5.6,
      processedDurationSec: 5.2,
      pitchSemitones: 2,
      stretchRatio: 0.94,
      pitchHeadline: 'Hook phrase',
      pitchSubtitle: 'Full four-bar run vs tight one-bar verse chop.',
    },
  ];

  const cuts = [0, 1, 2].map((i) => {
    const src = (rawCuts[i] && typeof rawCuts[i] === 'object'
      ? rawCuts[i]
      : defaultCutDefs[i]) as Record<string, unknown>;
    const def = defaultCutDefs[i];
    const pitchSemitones = clamp(Number(src.pitchSemitones ?? def.pitchSemitones), -12, 12);
    const origDur = clamp(Number(src.originalDurationSec ?? def.originalDurationSec), 0.8, 12);
    const procDur = clamp(Number(src.processedDurationSec ?? def.processedDurationSec), 0.8, 12);
    return {
      cutId: ['A', 'B', 'C'][i] as 'A' | 'B' | 'C',
      cutName: String(src.cutName || def.cutName),
      sampleIndex: clamp(Number(src.sampleIndex ?? 0), 0, samples.length - 1),
      timestampRange: String(src.timestampRange || def.timestampRange),
      startSec: Number(src.startSec ?? def.startSec),
      endSec: Number(src.endSec ?? def.endSec),
      originalDurationSec: Number(origDur.toFixed(2)),
      processedDurationSec: Number(procDur.toFixed(2)),
      pitchSemitones: Math.round(pitchSemitones * 10) / 10,
      stretchRatio: Number((procDur / origDur).toFixed(2)),
      pitchHeadline: String(src.pitchHeadline || def.pitchHeadline),
      pitchSubtitle: String(src.pitchSubtitle || def.pitchSubtitle),
    };
  });

  const mainPitch = cuts[0].pitchSemitones;
  const s0 = samples[cuts[0].sampleIndex] || samples[0];
  const s1 = samples[cuts[1].sampleIndex] || samples[0];
  const s2 = samples[cuts[2].sampleIndex] || samples[0];

  const rawBlocks = Array.isArray(raw.patternBlocks) ? raw.patternBlocks : [];
  const blocks =
    rawBlocks.length >= 2
      ? rawBlocks.slice(0, 4).map((b: unknown, idx: number) => {
          const obj = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
          const cid = obj.cutId === 'B' || obj.cutId === 'C' ? obj.cutId : 'A';
          return {
            id: `blk-${idx}`,
            cutId: cid as 'A' | 'B' | 'C',
            startBar: clamp(Math.floor(Number(obj.startBar ?? idx)), 0, 3),
            spanBars: clamp(Math.floor(Number(obj.spanBars ?? 1)), 1, 2),
          };
        })
      : [
          { id: 'blk-0', cutId: 'A' as const, startBar: 0, spanBars: 2 },
          { id: 'blk-1', cutId: 'B' as const, startBar: 2, spanBars: 1 },
          { id: 'blk-2', cutId: 'B' as const, startBar: 3, spanBars: 1 },
        ];

  const curveStart = clamp(Number(raw.pitchCurveStart ?? mainPitch), -12, 12);
  const curveEnd = clamp(
    Number(raw.pitchCurveEnd ?? (curveStart === 0 ? 2 : curveStart + 2)),
    -12,
    12
  );
  const minY = Math.floor(Math.min(curveStart, curveEnd)) - 1;
  const maxY = Math.ceil(Math.max(curveStart, curveEnd)) + 1;
  const midY = Math.round((minY + maxY) / 2);

  const audioConfig = {
    recordSearchQuery: `${artist} ${title}`,
    recordArtistMatch: artist,
    recordPreviewUrl: resolvedRecord?.previewUrl,
    recordArtworkUrl: resolvedRecord?.artworkUrl,
    recordWindowStartSec: 4,
    recordWindowDurationSec: 12,
    reverseSample,
    cutSlices: {
      A: { startSec: 2, durationSec: 8, sampleIndex: cuts[0].sampleIndex },
      B: { startSec: 10, durationSec: 6, sampleIndex: cuts[1].sampleIndex },
      C: { startSec: 16, durationSec: 8, sampleIndex: cuts[2].sampleIndex },
      D: { startSec: 6, durationSec: 8, sampleIndex: Math.min(1, samples.length - 1) },
      E: { startSec: 18, durationSec: 8, sampleIndex: Math.min(1, samples.length - 1) },
    },
  };

  const slides = [
    {
      id: 'rec-intro',
      type: 'recording' as const,
      kicker: 'ORIGINAL RECORDING',
      rightMeta: `${bpm} BPM`,
      trackTitle: title,
      artist,
      album,
      producer,
      bpm,
      timeStartSec: 4.0,
      timeEndSec: 16.0,
      artwork: mainArtwork,
      segments: [
        {
          cutId: 'A' as const,
          startPct: 0,
          endPct: 50,
          caption: String(raw.recordingAnnotationA || `Listen for the ${cuts[0].cutName.toLowerCase()}.`),
        },
        {
          cutId: 'B' as const,
          startPct: 50,
          endPct: 100,
          caption: String(
            raw.recordingAnnotationB ||
              `Then the ${cuts[1].cutName.toLowerCase()} answers on bars three and four.`
          ),
        },
      ],
      footerLeft: `Produced by ${producer}`,
      waveSeed: seedBase + 1,
      pitchSemitones: mainPitch,
    },
    {
      id: 'sample-a',
      type: 'sample' as const,
      kicker: 'ORIGINAL SAMPLE',
      rightMeta: s0.year,
      cutId: 'A' as const,
      cutName: cuts[0].cutName,
      sampleIndex: cuts[0].sampleIndex,
      sampleTitle: s0.title,
      sampleArtist: s0.artist,
      sampleAlbum: s0.album,
      sampleYear: s0.year,
      timestampRange: cuts[0].timestampRange,
      startSec: cuts[0].startSec,
      endSec: cuts[0].endSec,
      bracketStartPct: 20,
      bracketEndPct: 84,
      footerLeft: 'Original recording speed',
      artwork: s0.artwork,
      waveSeed: seedBase + 2,
      bpm,
    },
    {
      id: 'pitch-a',
      type: 'pitch-timing' as const,
      kicker: 'PITCH AND TIMING',
      rightMeta: 'CUT A',
      cutId: 'A' as const,
      cutName: cuts[0].cutName,
      sampleIndex: cuts[0].sampleIndex,
      sampleTitle: s0.title.toUpperCase(),
      sampleTimestamp: cuts[0].timestampRange.split('-')[0].trim(),
      headline: cuts[0].pitchHeadline,
      subtitle: cuts[0].pitchSubtitle,
      topLabel: 'Original sample',
      bottomLabel: reverseSample
        ? 'Reversed & pitched'
        : cuts[0].pitchSemitones > 0
          ? 'Pitched up'
          : cuts[0].pitchSemitones < 0
            ? 'Pitched down'
            : 'Time-aligned',
      originalDurationSec: cuts[0].originalDurationSec,
      processedDurationSec: cuts[0].processedDurationSec,
      pitchSemitones: cuts[0].pitchSemitones,
      stretchRatio: cuts[0].stretchRatio,
      reverseSample,
      waveSeed: seedBase + 3,
      bpm,
    },
    {
      id: 'recon-main',
      type: 'reconstruction' as const,
      kicker: 'RECONSTRUCTION',
      rightMeta: `${bpm} BPM`,
      headline: String(raw.reconstructionHeadline || 'One cut, two hits'),
      subtitle: String(
        raw.reconstructionSubtitle || 'Click any chop block to re-sequence the real sample audio.'
      ),
      bpm,
      bars: 4,
      rows: ['A' as const, 'B' as const, 'C' as const],
      blocks,
      pitchSemitones: mainPitch,
      reverseSample,
      cutDescriptions: {
        A: cuts[0].cutName,
        B: cuts[1].cutName,
        C: cuts[2].cutName,
      },
      waveSeed: seedBase + 5,
    },
    {
      id: 'two-ways-c',
      type: 'two-ways' as const,
      kicker: 'TWO WAYS TO CUT IT',
      rightMeta: `${bpm} BPM`,
      cutId: 'C' as const,
      cutName: cuts[2].cutName,
      sampleIndex: cuts[2].sampleIndex,
      sampleTitle: s2.title.toUpperCase(),
      sampleTimestamp: cuts[2].timestampRange.split('-')[0].trim(),
      bpm,
      hookHeadline: String(raw.twoWaysHookHeadline || 'Let it run'),
      hookSubtitle: String(
        raw.twoWaysHookSubtitle || 'The hook keeps all four bars of the sample intact.'
      ),
      verseHeadline: String(raw.twoWaysVerseHeadline || 'Catch the first bar'),
      verseSubtitle: String(
        raw.twoWaysVerseSubtitle || 'The verse loops the opening bar twice to leave vocal room.'
      ),
      verseNote: 'Same start, twice',
      pitchSemitones: mainPitch,
      reverseSample,
      waveSeed: seedBase + 7,
    },
    {
      id: 'rhythm-layers',
      type: 'rhythm-section' as const,
      kicker: 'FREQUENCY ISOLATION',
      rightMeta: `${bpm} BPM`,
      headline: String(raw.rhythmHeadline || 'Isolate the mix bands'),
      subtitle: String(
        raw.rhythmSubtitle || 'Solo or mute real sub-bass, sample mids, snare crack, and top-end hats.'
      ),
      bpm,
      initialStems: ['chops', 'bass', 'snare', 'hats'],
      chopBlocks: blocks.map((b) => ({
        cutId: b.cutId,
        startBar: b.startBar,
        spanBars: b.spanBars,
      })),
      bassFreqLowHz: clamp(Math.round(Number(raw.bassFreqLowHz) || 42), 28, 95),
      bassFreqHighHz: clamp(Math.round(Number(raw.bassFreqHighHz) || 64), 40, 140),
      pitchSemitones: mainPitch,
      footerLeft: 'Real-time crossover stems',
      footerRight: 'MIDS · SUB · SNARE · HATS',
      waveSeed: seedBase + 8,
    },
    {
      id: 'crossfade-back',
      type: 'crossfade' as const,
      kicker: 'BACK TO THE RECORD',
      rightMeta: `${bpm} BPM`,
      headline: String(raw.crossfadeHeadline || 'Sample to finished record'),
      subtitle: String(
        raw.crossfadeSubtitle || 'Crossfade live between the real flipped sample and the released record.'
      ),
      bpm,
      timeRange: '0:04.0 - 0:16.0',
      rebuildLabel: s0.artist,
      recordLabel: title,
      rebuildArtwork: s0.artwork,
      recordArtwork: mainArtwork,
      segments: [
        { cutId: 'A' as const, startPct: 0, endPct: 50 },
        { cutId: 'B' as const, startPct: 50, endPct: 100 },
      ],
      pitchSemitones: mainPitch,
      reverseSample,
      sampleIndex: cuts[0].sampleIndex,
      waveSeed: seedBase + 9,
    },
    {
      id: 'pitch-bend',
      type: 'pitch-curve' as const,
      kicker: 'PITCH AUTOMATION',
      rightMeta: `${bpm} BPM`,
      headline: String(raw.pitchCurveHeadline || 'Bend the sample live'),
      subtitle: String(
        raw.pitchCurveSubtitle || 'Hear the real sample glide across semitones in real time.'
      ),
      bpm,
      sampleIndex: cuts[0].sampleIndex,
      relativeLabel: `Pitch relative to ${s0.title}`,
      startSemitones: curveStart,
      endSemitones: curveEnd,
      bendStartPct: 28,
      bendEndPct: 58,
      yTicks: [minY, midY, maxY],
      xLabels: ['A', 'A', 'B', 'C'],
      segments: [
        { cutId: 'A' as const, startPct: 0, endPct: 50 },
        { cutId: 'C' as const, startPct: 50, endPct: 100 },
      ],
      waveSeed: seedBase + 10,
    },
  ];

  // Keep s1 referenced for clean TS
  void s1;

  return {
    id: `ai-${Date.now()}-${seedBase}`,
    title,
    artist,
    album,
    year,
    producer,
    bpm,
    key,
    genre,
    summary,
    artwork: mainArtwork,
    samples,
    audioConfig,
    slides,
    sources,
    isGenerated: true,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Resolve real studio preview audio + 600x600 album art via iTunes Search API
  app.get('/api/track/resolve', async (req, res) => {
    const term = typeof req.query.term === 'string' ? req.query.term.trim() : '';
    const artist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
    const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    if (!term) {
      return res.status(400).json({ error: 'Missing search term' });
    }
    const resolved = await resolveRealTrack(term, artist, title);
    if (!resolved) {
      return res.status(404).json({ error: 'No matching audio preview found' });
    }
    return res.json({ track: resolved });
  });

  // Securely stream real Apple/iTunes M4A preview audio for Web Audio decodeAudioData (avoids browser CORS)
  app.get('/api/audio-proxy', async (req, res) => {
    const target = typeof req.query.url === 'string' ? req.query.url : '';
    if (!isAllowedAppleAudioHost(target)) {
      return res.status(400).json({ error: 'Invalid audio host' });
    }
    try {
      const upstream = await fetch(target);
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: 'Audio stream unavailable' });
      }
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mp4');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(Buffer.from(arrayBuf));
    } catch (err) {
      console.error('[GET /api/audio-proxy] error:', err);
      return res.status(502).json({ error: 'Failed to proxy audio preview' });
    }
  });

  // Securely proxy official Apple/iTunes album cover artwork
  app.get('/api/image-proxy', async (req, res) => {
    const target = typeof req.query.url === 'string' ? req.query.url : '';
    if (!isAllowedAppleImageHost(target)) {
      return res.status(400).json({ error: 'Invalid image host' });
    }
    try {
      const upstream = await fetch(target);
      if (!upstream.ok) {
        return res.status(upstream.status).end();
      }
      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(Buffer.from(arrayBuf));
    } catch {
      return res.status(502).end();
    }
  });

  app.post('/api/breakdown', async (req, res) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

      if (!query || query.length < 2) {
        return res.status(400).json({
          error: 'Please enter a song title and artist to break down.',
        });
      }

      if (query.length > 200) {
        return res.status(400).json({
          error: 'Query is too long. Please enter a concise song title and artist.',
        });
      }

      const ai = getAiClient();
      if (!ai) {
        return res.status(500).json({
          error:
            'GEMINI_API_KEY is not configured. Please check your API key in Settings > Secrets.',
        });
      }

      const prompt = notes
        ? `Break down the song: "${query}". Additional focus: "${notes}". Search for its verified original sample(s), producer, BPM, musical key, whether the sample is reversed, sample timestamps, pitch shift, time-stretch, and chop pattern, and return the JSON breakdown.`
        : `Break down the song: "${query}". Search for its verified original sample(s), producer, BPM, musical key, whether the sample is reversed, sample timestamps, pitch shift, time-stretch, and chop pattern, and return the JSON breakdown.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction: BREAKDOWN_SYSTEM_INSTRUCTION,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'The AI model returned an empty response. Please try again.',
        });
      }

      const sourcesMap = new Map<string, { url: string; title?: string }>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !sourcesMap.has(ann.url)) {
                  sourcesMap.set(ann.url, { url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      const parsed = extractJsonObject(rawText);
      const breakdown = await buildBreakdownFromAi(parsed, Array.from(sourcesMap.values()));

      return res.json({ breakdown });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      console.error('[POST /api/breakdown] Error:', message);

      if (
        message.includes('API_KEY_INVALID') ||
        message.includes('PERMISSION_DENIED') ||
        message.includes('403')
      ) {
        return res.status(403).json({
          error: 'Gemini API key error. Please verify your API key in Settings > Secrets.',
        });
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        return res.status(429).json({
          error: 'Rate limit reached on Gemini API. Please wait a moment and try again.',
        });
      }

      return res.status(500).json({
        error: `Could not generate song breakdown: ${message}`,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cut Sheet server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

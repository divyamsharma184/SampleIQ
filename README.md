# SampleIQ

**Interactive Song & Sample Breaker** — explore how iconic tracks were constructed from their original samples, hear real pitch shifts, tape reversals, chop sequences, frequency-band isolation, and live sample-to-record crossfades, or break down any song on demand.

**Live Demo:** [https://ais-pre-awmvat6ymu7o5jk4m3saf4-963713693593.asia-east1.run.app](https://ais-pre-awmvat6ymu7o5jk4m3saf4-963713693593.asia-east1.run.app)

---

## Features

- **Interactive Breakdown Archive**
  - Curated, playable multi-chapter song breakdowns (*Through the Wire*, *Money Trees*, *Harder, Better, Faster, Stronger*, *The Next Episode*, and *Juicy*) powered by real studio audio previews, official album artwork, and real waveforms extracted directly from decoded audio buffers.
  - **Pitch & Timing Comparison:** A/B compare the original sample against its pitched or reversed flip, with real-time tape speed (`-12` to `+12` semitones) and **Reverse Tape** controls.
  - **4-Bar Chop Reconstruction Grid:** Audition real sample slices (Cuts A, B, C) and click cells to re-sequence the 4-bar pattern live.
  - **Two Ways to Cut It:** Compare full 4-bar hook phrasing against tight 1-bar stuttered verse chops.
  - **Frequency Band Isolation:** Real-time 4-band Web Audio crossover filter bank (`Mids`, `Sub / 808`, `Snare`, `Hats / Air`) with mute/solo controls and live sub-bass FFT frequency readout.
  - **Sample-to-Record Crossfader:** Equal-power crossfader blending smoothly between the flipped original sample and the released record.
  - **Pitch Automation Curve:** Interactive SVG semitone bend curve synchronized with real-time `playbackRate` automation.
  - **Auto-Advance Story Mode & Keyboard Shortcuts:** Press `Space` to play/pause and `←` / `→` to navigate chapters.

- **Break Down Any Song (AI-Powered)**
  - Enter any track and artist to research verified sample credits, producer details, BPM, key, pitch shifts, and chop techniques using Gemini with Google Search grounding.
  - Automatically resolves real audio previews, official cover artwork, and clickable grounded web sources into a playable SampleIQ deck saved to your browser library.

- **Hands-On Sample Lab**
  - Upload your own `.mp3`, `.wav`, `.m4a`, or `.ogg` audio file—or load classic soul, funk, and jazz studio recordings—carve Cuts A, B, and C directly from the extracted waveform, shift pitch or reverse the tape, arrange a 4-bar sequence, and publish your own playable SampleIQ deck.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Audio Engine:** Web Audio API (`AudioBuffer` decoding, real-time `playbackRate` pitch shifting, buffer reversal, 4-band `BiquadFilterNode` crossover stems, `AnalyserNode` FFT sub-bass tracking, equal-power crossfading)
- **Backend:** Node.js, Express, `@google/genai` (Interactions API with Google Search grounding), server-side audio & artwork preview proxy

---

## Getting Started

### Prerequisites

- Node.js 20+
- A `GEMINI_API_KEY` (required for the **Break Down Any Song** AI feature)

### Installation

```bash
npm install
```

Copy `.env.example` to `.env` and add your Gemini API key:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY="your_gemini_api_key"
```

### Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Production Build

```bash
npm run build
NODE_ENV=production npm start
```

---

## Project Structure

```text
├── server.ts                        # Express API (Gemini breakdown, track resolver, audio/art proxy)
├── src/
│   ├── App.tsx                      # Main SampleIQ workspace, transport, and local library
│   ├── audio/songEngine.ts          # Real Web Audio DSP engine (decode, pitch, reverse, stems, crossfade)
│   ├── data/curatedBreakdowns.ts    # Curated real-audio song & sample breakdowns
│   ├── types/breakdown.ts           # TypeScript data models for slides and audio configs
│   ├── utils/waveform.ts            # AudioBuffer peak extraction & timecode/semitone formatters
│   └── components/
│       ├── SlideCard.tsx            # All 8 interactive breakdown slide types
│       ├── WaveformView.tsx         # Click-to-scrub SVG waveform with cut brackets & playhead
│       ├── VinylSleeve.tsx          # Official album jacket & spinning grooved vinyl renderer
│       ├── SongBreakerPanel.tsx     # AI Song Breakdown search & generator
│       └── SampleLabPanel.tsx       # Hands-on audio chopper & custom deck publisher
└── index.html
```

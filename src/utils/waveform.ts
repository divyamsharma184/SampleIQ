/**
 * Deterministic musical waveform generator and AudioBuffer peak extractor.
 */

export function generateWaveformPeaks(
  seed: number,
  barCount: number,
  style: 'full' | 'vocal' | 'stab' | 'hats' | 'snare' | 'bass' = 'full'
): number[] {
  let state = (seed * 1664525 + 1013904223) >>> 0;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const peaks: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const t = i / Math.max(1, barCount - 1);
    const r = nextRand();

    if (style === 'snare') {
      // Sharp transient spikes on beats 2 & 4 (or half-time beat 3)
      const beatPos = (t * 2) % 1;
      const dist = Math.abs(beatPos - 0.5);
      if (dist < 0.025) {
        peaks.push(0.82 + r * 0.18);
      } else if (dist < 0.085) {
        const decay = 1 - (dist - 0.025) / 0.06;
        peaks.push(0.08 + decay * decay * (0.55 + r * 0.25));
      } else {
        peaks.push(0.025);
      }
      continue;
    }

    if (style === 'hats') {
      const sixteenth = (t * 32) % 1;
      const accent = Math.floor(t * 32) % 2 === 0 ? 0.92 : 0.55;
      if (sixteenth < 0.28) {
        peaks.push(Math.min(1, accent * (0.55 + r * 0.45)));
      } else {
        peaks.push(0.08 + r * 0.12);
      }
      continue;
    }

    if (style === 'bass') {
      const barPos = (t * 4) % 1;
      const env = Math.exp(-barPos * 2.1);
      const wave = 0.55 + 0.45 * env;
      const jump = t > 0.5 ? 1.08 : 0.9;
      peaks.push(Math.min(1, Math.max(0.14, wave * jump * (0.75 + r * 0.25))));
      continue;
    }

    if (style === 'stab') {
      const hitPos = (t * 2) % 1;
      const env = Math.exp(-hitPos * 3.0);
      peaks.push(Math.min(1, Math.max(0.12, (0.2 + 0.78 * env) * (0.72 + r * 0.32))));
      continue;
    }

    if (style === 'vocal') {
      const phrase =
        0.48 +
        0.25 * Math.sin(t * Math.PI * 5.5 + seed * 0.2) +
        0.18 * Math.sin(t * Math.PI * 13 + seed * 0.7);
      const val = Math.max(0.1, Math.min(1, phrase * (0.62 + r * 0.5)));
      peaks.push(val);
      continue;
    }

    // 'full' dynamic mastered record waveform with micro-transients & phrasing
    const phraseEnv =
      0.56 +
      0.22 * Math.sin(t * Math.PI * 4 + seed) +
      0.14 * Math.cos(t * Math.PI * 11 + seed * 0.5);
    const beatTransient = ((t * 16) % 1) < 0.14 ? 0.16 : 0;
    const rawVal = phraseEnv * (0.58 + r * 0.52) + beatTransient;
    peaks.push(Math.max(0.12, Math.min(1, rawVal)));
  }

  return peaks;
}

export function extractPeaksFromAudioBuffer(
  buffer: AudioBuffer,
  barCount: number,
  startRatio = 0,
  endRatio = 1
): number[] {
  const channel = buffer.getChannelData(0);
  const startSample = Math.max(0, Math.floor(channel.length * startRatio));
  const endSample = Math.min(channel.length, Math.floor(channel.length * endRatio));
  const totalSamples = Math.max(1, endSample - startSample);
  const blockSize = Math.max(1, Math.floor(totalSamples / barCount));

  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const offset = startSample + i * blockSize;
    let peak = 0;
    const step = Math.max(1, Math.floor(blockSize / 64));
    for (let j = 0; j < blockSize && offset + j < endSample; j += step) {
      const abs = Math.abs(channel[offset + j]);
      if (abs > peak) peak = abs;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Math.max(0.06, Math.min(1, p / maxPeak)));
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${mins}:${whole.toString().padStart(2, '0')}.${tenths}`;
}

export function formatSemitones(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)}`;
}

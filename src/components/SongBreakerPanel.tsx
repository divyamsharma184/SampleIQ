import React, { useState } from 'react';
import { ArrowRight, Disc3, Loader2, Search } from 'lucide-react';
import type { SongBreakdown } from '../types/breakdown';

interface SongBreakerPanelProps {
  onBreakdownCreated: (breakdown: SongBreakdown) => void;
}

const SUGGESTED_SONGS = [
  'Kendrick Lamar - DUCKWORTH.',
  "J Dilla - Don't Cry",
  'MF DOOM - Rapp Snitch Knishes',
  'Kanye West - Bound 2',
  'Drake - Pound Cake / Paris Morton Music 2',
  'Nujabes - Feather',
];

export const SongBreakerPanel: React.FC<SongBreakerPanelProps> = ({
  onBreakdownCreated,
}) => {
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent, overrideQuery?: string) => {
    e.preventDefault();
    const targetQuery = (overrideQuery ?? query).trim();
    if (!targetQuery || loading) return;

    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: targetQuery, notes: notes.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate breakdown.');
      }
      if (!data?.breakdown) {
        throw new Error('Server returned an incomplete breakdown.');
      }
      onBreakdownCreated(data.breakdown as SongBreakdown);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="max-w-[920px] mx-auto py-8 px-4 sm:px-6">
      <div className="border-b border-[#E2DDD2] pb-6 mb-8">
        <p className="font-mono text-xs tracking-[0.14em] uppercase text-[#6C675E]">
          AI Sample Research · Grounded Web Search
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141312]">
          Break down any song
        </h1>
        <p className="mt-2.5 text-base text-[#5C5850] max-w-2xl leading-relaxed">
          Enter a song and artist to research its real original sample(s), producer credits, BPM,
          pitch transposition, chop structure, and drum arrangement—then explore it as an
          interactive SampleIQ deck.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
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
              disabled={loading}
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
            disabled={loading}
            className="w-full px-3.5 py-2.5 bg-white border border-[#D8D2C5] rounded-[3px] text-sm text-[#141312] placeholder:text-[#9A9488] focus:outline-none focus:border-[#141312] transition-colors"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 border border-[#D92B4B]/40 bg-[#FCEEF1] rounded-[3px] text-sm text-[#991B33]"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <p className="text-xs font-mono text-[#6C675E]">
            Researches verified sample credits, timestamps, pitch shifts, and BPM
          </p>
          <button
            type="submit"
            disabled={loading || query.trim().length < 2}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#141312] text-[#FAF8F2] text-sm font-medium rounded-[3px] hover:bg-[#2B2927] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Researching samples...</span>
              </>
            ) : (
              <>
                <Disc3 className="w-4 h-4" />
                <span>Generate SampleIQ Deck</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>

      {/* Quick-pick editorial index */}
      <div className="mt-8">
        <h2 className="font-mono text-xs tracking-[0.12em] uppercase text-[#6C675E] mb-3">
          Notable sample flips to try
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 border-t border-[#E2DDD2]">
          {SUGGESTED_SONGS.map((item, idx) => (
            <button
              key={item}
              type="button"
              disabled={loading}
              onClick={(e) => {
                setQuery(item);
                void handleSubmit(e, item);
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
    </section>
  );
};

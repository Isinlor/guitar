import { slidingWindowExhaustiveSearch } from '@/model/fingering/search';
import { TrackFingeringWithAlternatives } from '@/model/types';
import { describe, expect, it } from 'vitest';

describe('slidingWindowExhaustiveSearch', () => {

  const good = { string: 1, fret: 1, finger: 1 };
  const bad = { string: 2, fret: 6, finger: 4 };

  const createTrack = (length: number, badIndex: number): TrackFingeringWithAlternatives =>
    Array.from({ length }, (_, i) => ({
      note: 65, startTimeMs: i * 250, durationMs: 250,
      fingering: i === badIndex ? bad : good,
      fingeringAlternatives: [good, bad]
    }));

  it.each([1, 5, 7, 8, 9, 10, 20])('should improve the last note of a track with %i notes', (length) => {
    const result = slidingWindowExhaustiveSearch(createTrack(length, length - 1));
    expect(result.map(({ fingering }) => fingering)).toEqual(Array(length).fill(good));
  });

});

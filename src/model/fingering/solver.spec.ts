import { computeFingeringCost, defaultWeights, findCheapestPath, solveFingering } from '@/model/fingering/solver';
import { createRandom } from '@/model/fingering/testUtils';
import { movableFingerings, openPositionFingerings, TextbookFingering } from '@/model/fingering/textbookFingerings';
import { Instrument } from '@/model/instrument';
import { Fingering, MidiNote, NoteEvent, TrackFingering } from '@/model/types';
import { describe, expect, it } from 'vitest';

const guitar = Instrument.guitar();
const ukulele = Instrument.ukulele();

const createMelody = (notes: MidiNote[], intervalMs = 250): NoteEvent[] =>
  notes.map((note, i) => ({ note, startTimeMs: i * intervalMs, durationMs: intervalMs }));

const createChord = (notes: MidiNote[]): NoteEvent[] =>
  notes.map(note => ({ note, startTimeMs: 0, durationMs: 1000 }));

const toStrings = (fingerings: Fingering[]) =>
  fingerings.map(({ string, fret, finger }) => fret === 0 ? `${string}:0` : `${string}:${fret}(${finger})`);

const getFingerings = (trackFingering: TrackFingering) => trackFingering.map(({ fingering }) => fingering);

describe('Fingering solver', () => {

  describe('textbook fingerings', () => {

    // The solver finds playable alternatives here, but not the ones that are usually taught:
    // - it keeps the hand in the first position between E minor and D, using the fingers 2, 4, 3 for D,
    // - it plays D minor 7 on the ukulele with the open A string and the pinky on the fifth fret,
    // - it moves the hand back up one note earlier in the natural minor scale.
    // If such a test starts to pass, the fingering should be removed from the list.
    const knownDifferences = ['C, A minor, E minor, D', 'Ukulele C, C7, D minor 7, G7', 'Natural minor scale'];
    const isKnownDifference = ({ name }: TextbookFingering) => knownDifferences.includes(name);
    const isExpectedToMatch = (textbookFingering: TextbookFingering) => !isKnownDifference(textbookFingering);

    const checkFingering = ({ instrument, trackFingering }: TextbookFingering) => {
      const result = solveFingering(instrument, trackFingering);
      expect(toStrings(getFingerings(result))).toEqual(toStrings(getFingerings(trackFingering)));
    };

    const checkFingersOnGivenStrings = ({ instrument, trackFingering }: TextbookFingering) => {
      const { slices, shapes } = findCheapestPath(instrument, trackFingering, defaultWeights, ({ string }, note, events) =>
        events.some(event => trackFingering[event].note === note && trackFingering[event].fingering.string === string)
      );
      const fingerings = slices.flatMap(({ events }, i) => events.map(
        event => shapes[i].fingerings[shapes[i].notes.indexOf(trackFingering[event].note)]
      ));
      expect(toStrings(fingerings)).toEqual(toStrings(getFingerings(trackFingering)));
    };

    it.each(openPositionFingerings.filter(isExpectedToMatch))('should match $name', checkFingering);
    it.fails.each(openPositionFingerings.filter(isKnownDifference))('differs for $name', checkFingering);

    it.each(movableFingerings.filter(isExpectedToMatch))('should match the fingers of $name', checkFingersOnGivenStrings);
    it.fails.each(movableFingerings.filter(isKnownDifference))('differs in the fingers of $name', checkFingersOnGivenStrings);

  });

  describe('optimality', () => {

    it('should find the same cost as checking every fingering', () => {

      const random = createRandom(5);
      const instrument = new Instrument('short ukulele', 5, ukulele.baseFrequencies);

      const getAllFingerings = (noteEvents: NoteEvent[]): TrackFingering[] => noteEvents.reduce(
        (tracks, noteEvent) => tracks.flatMap(track => instrument.getStringFretAlternatives(noteEvent.note).flatMap(
          stringFret => (stringFret.fret === 0 ? [0] : [1, 2, 3, 4]).map(
            finger => [...track, { ...noteEvent, fingering: { ...stringFret, finger } }]
          )
        )),
        [[]] as TrackFingering[]
      );

      let checkedTracks = 0;
      for (let i = 0; i < 15; i++) {
        let startTimeMs = 0;
        const noteEvents = Array.from({ length: 4 }, () => ({
          note: 60 + Math.floor(random() * 15),
          startTimeMs: startTimeMs += [0, 100, 250, 600][Math.floor(random() * 4)],
          durationMs: [100, 800][Math.floor(random() * 2)]
        }));
        const lowestCost = Math.min(
          ...getAllFingerings(noteEvents).map(trackFingering => computeFingeringCost(instrument, trackFingering))
        );
        const result = solveFingering(instrument, noteEvents);
        if (lowestCost === Infinity) continue; // the notes can't be played together
        expect(computeFingeringCost(instrument, result)).toBeCloseTo(lowestCost);
        expect(findCheapestPath(instrument, noteEvents, defaultWeights).cost).toBeCloseTo(lowestCost);
        checkedTracks++;
      }
      expect(checkedTracks).toBeGreaterThanOrEqual(10);

    });

    it('should handle long tracks quickly', () => {
      const random = createRandom(2);
      const noteEvents = createMelody(Array.from({ length: 2000 }, () => 45 + Math.floor(random() * 25)));
      const start = performance.now();
      expect(solveFingering(guitar, noteEvents)).toHaveLength(2000);
      expect(performance.now() - start).toBeLessThan(5000);
    });

  });

  describe('time', () => {

    // the same shift between two hand positions, with different time available for it
    const createShift = (intervalMs: number): TrackFingering => [
      { string: 1, fret: 1, finger: 1 }, { string: 1, fret: 8, finger: 1 }
    ].map((fingering, i) => ({
      note: guitar.stringFretToMidiNote(fingering), startTimeMs: i * intervalMs, durationMs: intervalMs, fingering
    }));

    it('should make hand movement more expensive when there is less time for it', () => {
      const costs = [100, 250, 1000, 5000].map(intervalMs => computeFingeringCost(guitar, createShift(intervalMs)));
      expect(costs).toEqual([...costs].sort((a, b) => b - a));
      expect(costs[0]).toBeGreaterThan(costs[3]);
    });

    it('should count the time of an open string as available for the movement', () => {
      const [first, last] = createShift(500).map(noteEvent => ({ ...noteEvent, durationMs: 250 }));
      const openString = { note: 64, startTimeMs: 250, durationMs: 250, fingering: { string: 1, fret: 0, finger: 0 } };
      const weights = { ...defaultWeights, stringChange: 0 };
      expect(computeFingeringCost(guitar, [first, openString, last], weights))
        .toBeCloseTo(computeFingeringCost(guitar, [first, last], weights));
    });

  });

  describe('chords', () => {

    it('should play simultaneous notes on different strings', () => {
      const random = createRandom(3);
      for (let i = 0; i < 50; i++) {
        const lowest = 45 + Math.floor(random() * 15);
        const result = solveFingering(guitar, createChord([lowest, lowest + 3 + Math.floor(random() * 2)]));
        expect(new Set(result.map(({ fingering }) => fingering.string)).size).toBe(2);
      }
    });

    it('should not reuse the string of a note that is still ringing', () => {
      const bass = { note: 52, startTimeMs: 0, durationMs: 1000 };
      const melody = { note: 54, startTimeMs: 250, durationMs: 250 };
      const [{ fingering: bassFingering }, { fingering: melodyFingering }] = solveFingering(guitar, [bass, melody]);
      expect(melodyFingering.string).not.toBe(bassFingering.string);
    });

    it('should give the same fingering to duplicated notes', () => {
      const result = solveFingering(guitar, [...createMelody([60, 62]), { note: 62, startTimeMs: 250, durationMs: 500 }]);
      expect(result[2].fingering).toEqual(result[1].fingering);
    });

    it('should keep the melody and the bass when a chord is not playable', () => {
      const result = getFingerings(solveFingering(ukulele, createChord([60, 62, 64, 65, 67, 69, 72])));
      expect(result).toHaveLength(7);
      result.forEach(fingering => expect(fingering).toBeDefined());
      expect(result[0].string).not.toBe(result[6].string);
    });

  });

  it('should keep the order of the note events', () => {
    const noteEvents = createMelody([60, 64, 67, 65]);
    const reversed = [...noteEvents].reverse();
    expect(solveFingering(guitar, reversed)).toEqual(solveFingering(guitar, noteEvents).reverse());
  });

  it('should play every note of the kantele on its string', () => {
    const kantele = Instrument.kantele();
    const result = solveFingering(kantele, createMelody([55, 57, 59, 79]));
    expect(getFingerings(result).map(({ string }) => string)).toEqual([15, 14, 13, 1]);
  });

  it('should handle an empty track', () => {
    expect(solveFingering(guitar, [])).toEqual([]);
  });

  it('should report notes outside of the instrument range', () => {
    expect(() => solveFingering(guitar, createMelody([20])))
      .toThrow('No string fret alternatives available for note 20 on the guitar!');
  });

});

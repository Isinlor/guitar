import { computeComplexity, fingerVelocityPenalty, handMovementPenalty, setupSoftConstraints } from '@/model/fingering/penalties';
import { createRandom } from '@/model/fingering/testUtils';
import { Fingering, TrackFingering } from '@/model/types';
import { describe, expect, it } from 'vitest';

type ShortFingering = [string: number, fret: number, finger: number];

const createTrackFingering = (fingerings: ShortFingering[], startTimesMs: number[]): TrackFingering =>
  fingerings.map(([string, fret, finger], i) => ({
    note: 60, startTimeMs: startTimesMs[i], durationMs: 250, fingering: { string, fret, finger }
  }));

describe('Fingering penalties', () => {

  it('should count a hand shift once, however many open strings are played during it', () => {
    const direct = createTrackFingering([[2, 3, 1], [2, 8, 1]], [0, 250]);
    const throughOpenStrings = createTrackFingering([[2, 3, 1], [1, 0, 0], [1, 0, 0], [2, 8, 1]], [0, 250, 500, 750]);
    expect(handMovementPenalty(throughOpenStrings)).toBe(handMovementPenalty(direct));
  });

  it('should stay finite for simultaneous notes', () => {
    const duplicate = createTrackFingering([[1, 1, 1], [1, 1, 1]], [0, 0]);
    const barre = createTrackFingering([[1, 1, 1], [2, 1, 1]], [0, 0]);
    const oneFingerOnTwoFrets = createTrackFingering([[1, 1, 1], [2, 3, 1]], [0, 0]);
    expect(fingerVelocityPenalty(duplicate)).toBe(0);
    expect(fingerVelocityPenalty(barre)).toBe(0);
    expect(fingerVelocityPenalty(oneFingerOnTwoFrets)).toBeGreaterThan(1000);
    expect(Number.isFinite(computeComplexity(oneFingerOnTwoFrets))).toBe(true);
  });

  it('should give the same result when computed incrementally', () => {

    const random = createRandom(7);
    const randomInt = (max: number) => Math.floor(random() * max);
    const randomFingering = (): Fingering => {
      const string = 1 + randomInt(6);
      return random() < 0.25 ? { string, fret: 0, finger: 0 } : { string, fret: 1 + randomInt(9), finger: 1 + randomInt(4) };
    };

    for (let i = 0; i < 200; i++) {

      let time = 0;
      const track: TrackFingering = Array.from({ length: 8 }, () => ({
        note: 60 + randomInt(3), startTimeMs: time += randomInt(3) * 100, durationMs: 100, fingering: randomFingering()
      }));
      // the incremental penalties may modify the notes they are given
      const softConstraints = setupSoftConstraints(track.map(note => ({ ...note })));
      expect(softConstraints.getPenalty()).toBe(computeComplexity(track));

      for (let j = 0; j < 10; j++) {
        const index = randomInt(track.length);
        const fingering = randomFingering();
        softConstraints.change(index, track[index].fingering, fingering);
        track[index] = { ...track[index], fingering };
        expect(softConstraints.getPenalty()).toBe(computeComplexity(track));
      }

    }

  });

});

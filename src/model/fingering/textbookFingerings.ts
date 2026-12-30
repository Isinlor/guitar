import { Instrument } from "@/model/instrument";
import { NoteEventWithFingering, TrackFingering } from "@/model/types";

/**
 * Fingerings commonly taught to beginners, used to check that the solver agrees with guitar teachers.
 *
 * Notation: `string:fret(finger)`, or `string:0` for open strings. Notes joined with `+` are played together.
 */
export type TextbookFingering = {
  name: string;
  instrument: Instrument;
  trackFingering: TrackFingering;
};

const parse = (instrument: Instrument, notation: string, intervalMs: number, durationMs: number): TrackFingering =>
  notation.trim().split(/\s+/).flatMap((chord, i) => chord.split('+').map((note): NoteEventWithFingering => {
    const match = note.match(/^(\d+):(\d+)(?:\((\d)\))?$/);
    if (!match) throw new Error(`Invalid fingering ${note}!`);
    const [string, fret, finger] = [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
    return {
      note: instrument.stringFretToMidiNote({ string, fret }),
      startTimeMs: i * intervalMs,
      durationMs,
      fingering: { string, fret, finger }
    };
  }));

const melody = (name: string, instrument: Instrument, notation: string): TextbookFingering =>
  ({ name, instrument, trackFingering: parse(instrument, notation, 250, 250) });

const arpeggio = (name: string, notation: string): TextbookFingering =>
  ({ name, instrument: Instrument.guitar(), trackFingering: parse(Instrument.guitar(), notation, 250, 1500) });

const chords = (name: string, instrument: Instrument, notation: string): TextbookFingering =>
  ({ name, instrument, trackFingering: parse(instrument, notation, 2000, 2000) });

const guitar = Instrument.guitar();
const ukulele = Instrument.ukulele();

/** Pieces in the open position, where both the strings and the fingers are standard. */
export const openPositionFingerings: TextbookFingering[] = [
  melody('C major scale', guitar, '5:3(3) 4:0 4:2(2) 4:3(3) 3:0 3:2(2) 2:0 2:1(1) 2:0 3:2(2) 3:0 4:3(3) 4:2(2) 4:0 5:3(3)'),
  melody('G major scale', guitar, '6:3(3) 5:0 5:2(2) 5:3(3) 4:0 4:2(2) 4:4(4) 3:0 3:2(2) 2:0 2:1(1) 2:3(3) 1:0 1:2(2) 1:3(3)'),
  melody('Ode to Joy', guitar, '1:0 1:0 1:1(1) 1:3(3) 1:3(3) 1:1(1) 1:0 2:3(3) 2:1(1) 2:1(1) 2:3(3) 1:0 1:0 2:3(3) 2:3(3)'),
  melody('Ukulele C major scale', ukulele, '3:0 3:2(2) 2:0 2:1(1) 2:3(3) 1:0 1:2(2) 1:3(3)'),
  arpeggio('E minor arpeggio', '6:0 5:2(2) 4:2(3) 3:0 2:0 1:0 2:0 3:0 4:2(3) 5:2(2) 6:0'),
  arpeggio('E major arpeggio', '6:0 5:2(2) 4:2(3) 3:1(1) 2:0 1:0 2:0 3:1(1) 4:2(3) 5:2(2) 6:0'),
  arpeggio('A minor arpeggio', '5:0 4:2(2) 3:2(3) 2:1(1) 1:0 2:1(1) 3:2(3) 4:2(2) 5:0'),
  arpeggio('A major arpeggio', '5:0 4:2(1) 3:2(2) 2:2(3) 1:0 2:2(3) 3:2(2) 4:2(1) 5:0'),
  arpeggio('C major arpeggio', '5:3(3) 4:2(2) 3:0 2:1(1) 1:0 2:1(1) 3:0 4:2(2) 5:3(3)'),
  arpeggio('D major arpeggio', '4:0 3:2(1) 2:3(3) 1:2(2) 2:3(3) 3:2(1) 4:0'),
  arpeggio('D minor arpeggio', '4:0 3:2(2) 2:3(3) 1:1(1) 2:3(3) 3:2(2) 4:0'),
  chords('C, A minor, E minor, D', guitar, `
    5:3(3)+4:2(2)+3:0+2:1(1)+1:0 5:0+4:2(2)+3:2(3)+2:1(1)+1:0
    6:0+5:2(2)+4:2(3)+3:0+2:0+1:0 4:0+3:2(1)+2:3(3)+1:2(2)
  `),
  chords('Ukulele C, C7, D minor 7, G7', ukulele, `
    4:0+3:0+2:0+1:3(3) 4:0+3:0+2:0+1:1(1)
    4:2(2)+3:2(3)+2:1(1)+1:3(4) 4:0+3:2(2)+2:1(1)+1:2(3)
  `),
];

/** Patterns that can be moved along the neck, so only the fingers are standard once the strings are chosen. */
export const movableFingerings: TextbookFingering[] = [
  melody('Major scale', guitar, '6:3(2) 6:5(4) 5:2(1) 5:3(2) 5:5(4) 4:2(1) 4:4(3) 4:5(4) 3:2(1) 3:4(3) 3:5(4) 2:3(2) 2:5(4) 1:2(1) 1:3(2)'),
  melody('Natural minor scale', guitar, '6:5(1) 6:7(3) 6:8(4) 5:5(1) 5:7(3) 5:8(4) 4:5(1) 4:7(3) 3:4(1) 3:5(2) 3:7(4) 2:5(1) 2:6(2) 2:8(4) 1:5(1) 1:7(3) 1:8(4)'),
  melody('Minor pentatonic scale', guitar, '6:5(1) 6:8(4) 5:5(1) 5:7(3) 4:5(1) 4:7(3) 3:5(1) 3:7(3) 2:5(1) 2:8(4) 1:5(1) 1:8(4)'),
  melody('One finger per fret', guitar, '6:5(1) 6:6(2) 6:7(3) 6:8(4) 5:5(1) 5:6(2) 5:7(3) 5:8(4) 4:5(1) 4:6(2) 4:7(3) 4:8(4)'),
  melody('Shift along one string', guitar, '1:1(1) 1:3(3) 1:5(1) 1:7(3) 1:8(4)'),
  chords('E shape and A minor shape barre chords', guitar, `
    6:3(1)+5:5(3)+4:5(4)+3:4(2)+2:3(1)+1:3(1) 5:5(1)+4:7(3)+3:7(4)+2:6(2)+1:5(1)
  `),
];

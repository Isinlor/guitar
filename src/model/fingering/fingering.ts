import { solveFingering } from '@/model/fingering/solver';
import { Instrument } from '@/model/instrument';
import { Fingering, MidiNote, MidiNoteToFingeringAlternatives, NoteEvent, NoteEventWithFingeringAlternatives, TrackFingering } from "@/model/types";

export function fingeringToString(fingering: Fingering) {
  return `${fingering.string}:${fingering.fret}:${fingering.finger}`;
}

export function fretFingerToString(fingering: Fingering) {
  return `${fingering.fret}:${fingering.finger}`;
}

export function getUniqueNotes(noteEvents: NoteEvent[]): MidiNote[] {
  return [...new Set(noteEvents.map(({ note }) => note))].sort((a, b) => a - b);
}

export function getRange(notes: MidiNote[]): { min: MidiNote, max: MidiNote, range: number } {
  const min = Math.min(...notes);
  const max = Math.max(...notes);
  return { min, max, range: max - min + 1 };
}

export function transpose(noteEvents: NoteEvent[], transposition: number) {
  return noteEvents.map(note => {
    return {
      ...note,
      note: note.note + transposition
    }
  });
}

export function getNoteEventsWithFingeringAlternatives(
  noteEvents: NoteEvent[],
  midiNoteToFingeringAlternatives: MidiNoteToFingeringAlternatives
) {
  return noteEvents.map(noteEvent => {
    const fingeringAlternatives = midiNoteToFingeringAlternatives.get(noteEvent.note);
    if (!fingeringAlternatives) throw new Error(
      `No string fret alternatives available for note ${noteEvent.note}!`
    );
    return { ...noteEvent, fingeringAlternatives };
  });
}

export function makeRandomTrackFingering(noteEvents: NoteEventWithFingeringAlternatives[]) {
  return noteEvents.map(note => {
    const fingeringAlternatives = note.fingeringAlternatives;
    return {
      ...note,
      fingering: note.fingeringAlternatives[Math.floor(Math.random() * fingeringAlternatives.length)]
    };
  });
}

export function createTrackFingering(instrument: Instrument, noteEvents: NoteEvent[]): TrackFingering {

  const transposition = instrument.findMostAccurateTranspositionWithSmallestFretRange(getUniqueNotes(noteEvents));

  return solveFingering(instrument, transpose(noteEvents, transposition));

}

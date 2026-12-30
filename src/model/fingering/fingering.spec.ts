import { createTrackFingering } from '@/model/fingering/fingering';
import { Instrument } from '@/model/instrument';
import { getNoteEvents, readMidiFile } from '@/model/midi';
import { describe, expect, it } from 'vitest';

describe('createTrackFingering', () => {

  const noteEvents = getNoteEvents(readMidiFile('./music/hejsokoly.mid').tracks.find(({ notes }) => notes.length > 0)!);

  it.each(['guitar', 'ukulele', 'kantele'])('should play the whole song in one key on the %s', (instrumentName) => {

    const instrument = Instrument.get(instrumentName);
    const trackFingering = createTrackFingering(instrument, noteEvents);

    expect(trackFingering).toHaveLength(noteEvents.length);

    const transposition = trackFingering[0].note - noteEvents[0].note;
    trackFingering.forEach(({ note, startTimeMs, durationMs, fingering }, i) => {
      expect({ note: note - transposition, startTimeMs, durationMs }).toEqual(noteEvents[i]);
      expect(instrument.stringFretToMidiNote(fingering)).toBe(note);
    });

  });

});

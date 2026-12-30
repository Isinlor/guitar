import { getNoteEvents, transpose } from '@/model/midi';
import { Midi } from '@tonejs/midi';
import { describe, expect, it } from 'vitest';

describe('transpose', () => {

  it('should transpose the notes of the track', () => {
    const track = new Midi().addTrack();
    track.addNote({ midi: 60, time: 0, duration: 1 });
    track.addNote({ midi: 64, time: 1, duration: 1 });
    transpose(track, -2);
    expect(getNoteEvents(track).map(({ note }) => note)).toEqual([58, 62]);
  });

});

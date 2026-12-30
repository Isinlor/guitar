import { Instrument } from './instrument';
import { readMidiFile, transpose, writeMidiFile, getNoteEvents } from './midi';
import { getUniqueNotes } from './fingering/fingering';
import { computeFingeringCost, solveFingering } from './fingering/solver';
import fs from 'fs';
import { Midi } from '@tonejs/midi';

// const filename = './music/HarryPotter';
// const filename = './music/hejsokoly';
// const filename = './music/czerwonekorale';
const filename = './music/DragonBall-MakafushigiAdventure';
// const filename = './music/movingcastle';
const midi = readMidiFile(`${filename}.mid`);

console.log(midi.tracks.map(track => `${track.name} - ${track.instrument.name} - ${track.notes.length} notes`));

const track = midi.tracks.filter(track => track.notes.length > 0)[0];

const originalNotes = getUniqueNotes(getNoteEvents(track));

const instrument = Instrument.guitar();

const transposition = instrument.findLowestTranspositionWithSmallestFretRange(originalNotes);

transpose(track, transposition);

const noteEvents = getNoteEvents(track);

// adjust instrument to Acoustic Guitar (nylon)
track.instrument.number = 24;

const trackFingering = solveFingering(instrument, noteEvents);

console.log('cost', computeFingeringCost(instrument, trackFingering));

fs.writeFileSync(
  `${filename}-${instrument.name}.json`,
  JSON.stringify(trackFingering, null, 2)
);

const newMidi = new Midi();

const newTrack = newMidi.addTrack();
newTrack.instrument = track.instrument;
newTrack.notes = track.notes;

writeMidiFile(newMidi, `${filename}-${instrument.name}-transposed-simplified.mid`);
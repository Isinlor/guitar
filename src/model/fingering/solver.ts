import { Instrument } from "@/model/instrument";
import { Fingering, HandPosition, MidiNote, NoteEvent, StringFret, TrackFingering } from "@/model/types";

/**
 * Finds the cheapest fingering of a whole track with dynamic programming.
 *
 * The track is split into slices of notes that start together. Every slice has a set of hand shapes
 * that can play it while holding the notes that are still ringing. The fingering is the cheapest path
 * through one hand shape per slice.
 * The result is optimal for the given weights, and the time needed grows linearly with the track length.
 */

/** Notes starting within this time are played as a single chord. */
const CHORD_TOLERANCE_MS = 30;

/** Overlaps up to this time are treated as legato playing, not as notes that should ring together. */
const LEGATO_TOLERANCE_MS = 50;

/** Interval between notes at which the time dependent weights apply directly. */
const REFERENCE_INTERVAL_MS = 250;

/** How far from its natural fret a finger can reach. */
const MAX_REACH = 1;

export type FingeringWeights = {
  // cost of holding a hand shape
  extension: number; // per fret a finger reaches above its natural fret
  contraction: number; // per fret a finger reaches below its natural fret
  fullBarre: number; // per additional string covered by the index finger lying flat
  partialBarre: number; // per finger pressing more than one string in any other way
  finger: [index: number, middle: number, ring: number, pinky: number]; // per finger in use
  crossing: number; // per pair of fingers on one fret, with the higher finger on the thicker string
  position: number; // per fret the hand is away from the first position
  // cost of moving between hand shapes
  shift: number; // per change of the hand position, more when there is less time for it
  shiftDistance: number; // per fret of the hand movement, more when there is less time for it
  hop: number; // per finger moving to another place, more when there is less time for it
  stringChange: number; // per string between consecutive single notes
  cutOff: number; // per ringing note silenced before its end
};

/**
 * Tuned to agree with the fingers of common guitar and ukulele chords (https://github.com/tombatossals/chords-db),
 * the strings chosen by guitarists in recorded performances (GuitarSet, https://zenodo.org/records/3371780)
 * and textbook fingerings (see textbookFingerings.ts). Only the ratios between the weights matter.
 */
export const defaultWeights: FingeringWeights = {
  extension: 0.65,
  contraction: 0.35,
  fullBarre: 0.19,
  partialBarre: 4.5,
  finger: [0, 0.3, 0, 0.45],
  crossing: 0.6,
  position: 0.04,
  shift: 4,
  shiftDistance: 0.6,
  hop: 1.8,
  stringChange: 0.3,
  cutOff: 10,
};

type Slice = {
  startTimeMs: number;
  notes: MidiNote[]; // unique notes sorted from the lowest
  endTimesMs: Map<MidiNote, number>; // end time of each of the notes
  events: number[]; // indexes of the note events
};

type HandShape = {
  notes: MidiNote[]; // notes starting together, followed by the earlier notes that are still ringing
  startingNotesAmount: number;
  fingerings: Fingering[]; // fingering of each of the notes
  fretted: Fingering[]; // fingerings excluding open strings
  stringsPerFinger: number[]; // strings pressed by each finger, one bit per string
  fretPerFinger: number[];
  position: HandPosition; // the natural fret of the index finger
  cost: number;
};

type Path = { cost: number, slices: Slice[], shapes: HandShape[] };

type FingeringFilter = (fingering: Fingering, note: MidiNote, noteEventIndexes: number[]) => boolean;

export function solveFingering(
  instrument: Instrument, noteEvents: NoteEvent[], weights: FingeringWeights = defaultWeights
): TrackFingering {

  const fingerings: Fingering[] = [];

  const { slices, shapes } = findCheapestPath(instrument, noteEvents, weights);
  slices.forEach((slice, i) => slice.events.forEach(event => {
    const { note } = noteEvents[event];
    const { notes, fingerings: playable, position } = shapes[i];
    fingerings[event] = playable[notes.indexOf(note)] ?? getFallbackFingering(instrument, note, position);
  }));

  return noteEvents.map((noteEvent, i) => ({ ...noteEvent, fingering: fingerings[i] }));

}

/**
 * Computes the cost of a given fingering, assuming the best choice of hand positions.
 * The cost is infinite if the fingering can't be played.
 */
export function computeFingeringCost(
  instrument: Instrument, trackFingering: TrackFingering, weights: FingeringWeights = defaultWeights
): number {
  return findCheapestPath(instrument, trackFingering, weights, (fingering, note, events) => events.every(event => {
    const { note: expectedNote, fingering: expected } = trackFingering[event];
    return expectedNote !== note || (
      expected.string === fingering.string
      && expected.fret === fingering.fret
      && expected.finger === fingering.finger
    );
  })).cost;
}

export function findCheapestPath(
  instrument: Instrument, noteEvents: NoteEvent[], weights: FingeringWeights, filter?: FingeringFilter
): Path {

  const slices = getSlices(noteEvents);
  const getShapes = createHandShapesProvider(instrument, weights);

  // End times of the notes held by the previous hand shape, starting from the oldest note.
  let heldNotes = new Map<MidiNote, number>();

  const previousChoices: number[][] = [];
  const shapesPerSlice: HandShape[][] = [];
  let costs: number[] = [];

  for (let i = 0; i < slices.length; i++) {

    const { startTimeMs, notes, endTimesMs, events } = slices[i];

    const ringingNotes = [...heldNotes].filter(
      ([note, endTimeMs]) => endTimeMs > startTimeMs + LEGATO_TOLERANCE_MS && !notes.includes(note)
    );

    let shapes = getShapes(notes, ringingNotes.map(([note]) => note));

    heldNotes = new Map([...ringingNotes, ...endTimesMs].filter(([note]) => shapes[0].notes.includes(note)));

    if (filter) shapes = shapes.filter(({ notes, startingNotesAmount, fingerings }) =>
      fingerings.slice(0, startingNotesAmount).every((fingering, j) => filter(fingering, notes[j], events))
    );
    if (shapes.length === 0) return { cost: Infinity, slices, shapes: [] };
    shapesPerSlice.push(shapes);

    if (i === 0) {
      costs = shapes.map(({ cost }) => cost);
      continue;
    }

    // Moving is never cheaper than free, so once a previous shape alone costs more
    // than the best path found so far, the shapes after it can't be any better.
    const previousShapes = shapesPerSlice[i - 1];
    const previousCosts = costs;
    const cheapestFirst = previousCosts.map((_, index) => index).sort((a, b) => previousCosts[a] - previousCosts[b]);

    const getMoveCost = createMoveCost(slices, i, weights);
    const choices: number[] = [];
    costs = shapes.map((shape, shapeIndex) => {
      let bestCost = Infinity;
      for (const previousIndex of cheapestFirst) {
        if (previousCosts[previousIndex] >= bestCost) break;
        const cost = previousCosts[previousIndex] + getMoveCost(previousShapes[previousIndex], shape);
        if (cost < bestCost) {
          bestCost = cost;
          choices[shapeIndex] = previousIndex;
        }
      }
      return bestCost + shape.cost;
    });
    previousChoices.push(choices);

  }

  const cost = slices.length > 0 ? costs.reduce((min, cost) => Math.min(min, cost), Infinity) : 0;

  const shapes: HandShape[] = [];
  let choice = costs.indexOf(cost);
  for (let i = slices.length - 1; i >= 0; i--) {
    shapes[i] = shapesPerSlice[i][choice];
    if (i > 0) choice = previousChoices[i - 1][choice];
  }

  return { cost, slices, shapes };

}

function getSlices(noteEvents: NoteEvent[]): Slice[] {

  const order = noteEvents.map((_, index) => index)
    .sort((a, b) => noteEvents[a].startTimeMs - noteEvents[b].startTimeMs);

  const groups: number[][] = [];
  for (const event of order) {
    const group = groups[groups.length - 1];
    if (group && noteEvents[event].startTimeMs - noteEvents[group[0]].startTimeMs <= CHORD_TOLERANCE_MS) {
      group.push(event);
    } else {
      groups.push([event]);
    }
  }

  return groups.map(events => {
    const endTimesMs = new Map<MidiNote, number>();
    for (const event of events) {
      const { note, startTimeMs, durationMs } = noteEvents[event];
      endTimesMs.set(note, Math.max(startTimeMs + durationMs, endTimesMs.get(note) ?? 0));
    }
    return {
      startTimeMs: noteEvents[events[0]].startTimeMs,
      notes: [...endTimesMs.keys()].sort((a, b) => a - b),
      endTimesMs,
      events,
    };
  });

}

/**
 * Provides all hand shapes able to play the starting notes while holding the ringing ones.
 *
 * If it's not possible, the ringing notes are released first, starting from the oldest one.
 * Then the middle voices are left out, because the melody and the bass are the most recognizable.
 */
function createHandShapesProvider(
  instrument: Instrument, weights: FingeringWeights
): (startingNotes: MidiNote[], ringingNotes: MidiNote[]) => HandShape[] {

  const stringFretAlternatives = instrument.midiNoteToStringFretAlternatives;
  const getAlternatives = (note: MidiNote) => {
    const alternatives = stringFretAlternatives.get(note);
    if (!alternatives) throw new Error(`No string fret alternatives available for note ${note} on the ${instrument.name}!`);
    return alternatives;
  };

  const cache = new Map<string, HandShape[]>();

  const stringsAmount = instrument.strings.length;

  return (startingNotes: MidiNote[], ringingNotes: MidiNote[]) => {

    const key = `${startingNotes.join()};${ringingNotes.join()}`;
    const cached = cache.get(key);
    if (cached) return cached;

    startingNotes = [...startingNotes];
    ringingNotes = [...ringingNotes];

    const getShapes = () => startingNotes.length + ringingNotes.length > stringsAmount
      ? [] : getHandShapes(startingNotes, ringingNotes, getAlternatives, instrument.fretsAmount, weights);

    let shapes = getShapes();
    while (shapes.length === 0) {
      if (ringingNotes.length > 0) {
        ringingNotes.shift();
      } else {
        startingNotes.splice(Math.floor(startingNotes.length / 2), 1);
      }
      shapes = getShapes();
    }

    cache.set(key, shapes);
    return shapes;

  };

}

function getHandShapes(
  startingNotes: MidiNote[],
  ringingNotes: MidiNote[],
  getAlternatives: (note: MidiNote) => StringFret[],
  fretsAmount: number,
  weights: FingeringWeights
): HandShape[] {

  const notes = [...startingNotes, ...ringingNotes];
  const startingNotesAmount = startingNotes.length;
  const alternativesPerNote = notes.map(getAlternatives);
  const shapes: HandShape[] = [];

  // Position 0 stands for fingers squeezed on the first fret.
  for (let position = 0; position <= fretsAmount; position++) {

    const addNextNote = (fingerings: Fingering[]) => {

      if (fingerings.length === notes.length) {
        shapes.push(createHandShape(notes, startingNotesAmount, fingerings, position, weights));
        return;
      }

      for (const { string, fret } of alternativesPerNote[fingerings.length]) {
        if (fingerings.some(other => other.string === string)) continue;
        for (const finger of fret === 0 ? [0] : [1, 2, 3, 4]) {
          if (fret !== 0 && Math.abs(getReach(fret, finger, position)) > MAX_REACH) continue;
          const candidate = [...fingerings, { string, fret, finger }];
          if (isPlayable(candidate)) addNextNote(candidate);
        }
      }

    };

    addNextNote([]);

  }

  return shapes;

}

function createHandShape(
  notes: MidiNote[],
  startingNotesAmount: number,
  fingerings: Fingering[],
  position: HandPosition,
  weights: FingeringWeights
): HandShape {

  const fretted = fingerings.filter(({ fret }) => fret !== 0);
  const stringsPerFinger = [0, 0, 0, 0];
  const fretPerFinger = [0, 0, 0, 0];
  for (const { string, fret, finger } of fretted) {
    stringsPerFinger[finger - 1] |= 1 << string;
    fretPerFinger[finger - 1] = fret;
  }

  const cost = getHandShapeCost(fingerings, fretted, position, weights);
  return { notes, startingNotesAmount, fingerings, fretted, stringsPerFinger, fretPerFinger, position, cost };

}

/**
 * Distance between the fret and the natural fret of the finger, with one finger per fret.
 */
function getReach(fret: number, finger: number, position: HandPosition): number {
  return fret - (position + finger - 1);
}

/**
 * Checks if the last fingering can be held together with all the others.
 */
function isPlayable(fingerings: Fingering[]): boolean {

  const added = fingerings[fingerings.length - 1];

  return fingerings.every(other => {
    if (other === added || other.finger === 0 || added.finger === 0) return true;
    if (other.finger === added.finger) return other.fret === added.fret;
    if (other.fret === added.fret) return true;
    return (other.finger < added.finger) === (other.fret < added.fret);
  }) && [1, 2, 3, 4].every(finger => {
    // a finger pressing many strings also presses all the strings in between
    const pressed = fingerings.filter(fingering => fingering.finger === finger);
    if (pressed.length < 2) return true;
    const strings = pressed.map(({ string }) => string);
    const [min, max] = [Math.min(...strings), Math.max(...strings)];
    return fingerings.every(({ string, fret }) => string < min || string > max || fret >= pressed[0].fret);
  });

}

function getHandShapeCost(
  fingerings: Fingering[], fretted: Fingering[], position: HandPosition, weights: FingeringWeights
): number {

  if (fretted.length === 0) return 0;

  let cost = weights.position * Math.abs(position - 1);
  for (const finger of new Set(fretted.map(({ finger }) => finger))) {
    const pressed = fretted.filter(fingering => fingering.finger === finger);
    const reach = getReach(pressed[0].fret, finger, position);
    cost += weights.finger[finger - 1];
    cost += reach > 0 ? weights.extension * reach : weights.contraction * -reach;
    if (pressed.length > 1) {
      // It's hard to lay the index finger flat without touching the open strings.
      const isTouchingOpenStrings = fretted.length < fingerings.length;
      const strings = pressed.map(({ string }) => string);
      const coveredStrings = Math.max(...strings) - Math.min(...strings);
      cost += finger === 1 && !isTouchingOpenStrings ? weights.fullBarre * coveredStrings : weights.partialBarre;
    }
  }

  fretted.forEach((a, i) => fretted.slice(i + 1).forEach(b => {
    if (areCrossed(a, b)) cost += weights.crossing;
  }));

  return cost;

}

/**
 * On a single fret, fingers line up naturally from the thickest to the thinnest string.
 */
function areCrossed(a: Fingering, b: Fingering): boolean {
  return a.fret === b.fret && a.finger !== b.finger && (a.finger < b.finger) === (a.string < b.string);
}

function createMoveCost(slices: Slice[], index: number, weights: FingeringWeights) {

  const from = slices[index - 1];
  const to = slices[index];

  const interval = to.startTimeMs - from.startTimeMs;
  // While only open strings are played, the hand has been free to move since the slice before them.
  const intervalWithFreeHand = index > 1 ? to.startTimeMs - slices[index - 2].startTimeMs : interval;

  const urgency = REFERENCE_INTERVAL_MS / interval;
  const urgencyWithFreeHand = REFERENCE_INTERVAL_MS / intervalWithFreeHand;

  return (previous: HandShape, next: HandShape): number => {

    let cost = 0;

    const distance = Math.abs(next.position - previous.position);
    if (distance > 0) {
      const isHandFree = previous.fretted.length === 0;
      cost += (weights.shift + weights.shiftDistance * distance) * (isHandFree ? urgencyWithFreeHand : urgency);
    }

    for (let i = 0; i < previous.stringsPerFinger.length; i++) {
      const strings = previous.stringsPerFinger[i];
      const nextStrings = next.stringsPerFinger[i];
      if (!strings || !nextStrings) continue;
      const isOnSameString = (strings & nextStrings) !== 0;
      const isOnSameFret = previous.fretPerFinger[i] === next.fretPerFinger[i];
      // A finger sliding along the string together with the whole hand helps to find the new position.
      const isHopping = !isOnSameString || (!isOnSameFret && distance === 0);
      if (isHopping) cost += weights.hop * urgency;
    }

    if (distance === 0) {
      for (const a of previous.fretted) for (const b of next.fretted) {
        if (a.string !== b.string && areCrossed(a, b)) cost += weights.crossing;
      }
    }

    if (previous.startingNotesAmount === 1 && next.startingNotesAmount === 1) {
      cost += weights.stringChange * Math.abs(previous.fingerings[0].string - next.fingerings[0].string);
    }

    for (let i = next.startingNotesAmount; i < next.notes.length; i++) {
      const held = previous.fingerings[previous.notes.indexOf(next.notes[i])];
      const { string, fret, finger } = next.fingerings[i];
      if (held.string !== string || held.fret !== fret) {
        cost += weights.cutOff;
      } else if (held.finger !== finger) {
        cost += weights.hop * urgency;
      }
    }

    return cost;

  };

}

/**
 * Notes that can't be played together with the rest of the chord still get a place on the fretboard.
 */
function getFallbackFingering(instrument: Instrument, note: MidiNote, position: HandPosition): Fingering {
  const { string, fret } = instrument.getStringFretAlternatives(note)
    .reduce((lowest, alternative) => alternative.fret < lowest.fret ? alternative : lowest);
  return { string, fret, finger: fret === 0 ? 0 : Math.min(4, Math.max(1, fret - position + 1)) };
}

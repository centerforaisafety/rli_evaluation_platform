import { Midi } from '@tonejs/midi';
import type { Track } from '@tonejs/midi';
import type { Note } from '@tonejs/midi/dist/Note';

export interface MidiTrackSummary {
  index: number;
  name: string;
  channel: number;
  instrument: {
    number: number | null;
    name: string | null;
    family: string | null;
  };
  noteCount: number;
  isDrum: boolean;
}

export interface MidiSummary {
  durationSeconds: number;
  ppq: number;
  trackSummaries: MidiTrackSummary[];
  tempos: TempoSummary[];
  timeSignatures: TimeSignatureSummary[];
  keySignatures: KeySignatureSummary[];
}

export interface ParsedMidi {
  midi: Midi;
  summary: MidiSummary;
}

export interface TempoSummary {
  bpm: number;
  ticks: number;
  timeSeconds: number;
}

export interface TimeSignatureSummary {
  ticks: number;
  timeSeconds: number;
  numerator: number;
  denominator: number;
  measures?: number;
}

export interface KeySignatureSummary {
  ticks: number;
  timeSeconds: number;
  key: string;
  scale: string;
}

function toTrackSummary(track: Track, index: number): MidiTrackSummary {
  const instrument = track.instrument;

  return {
    index,
    name: track.name || `Track ${index + 1}`,
    channel: track.channel,
    instrument: {
      number: instrument.number ?? null,
      name: instrument.name ?? null,
      family: instrument.family ?? null
    },
    noteCount: track.notes.length,
    isDrum: instrument.percussion
  };
}

// fallback duration when header metadata is missing or zero
function getDurationFromNotes(tracks: Track[]): number {
  const lastNote = tracks
    .flatMap((track) => track.notes)
    .reduce<Note | null>((acc, note) => {
      if (!acc) return note;

      const accEnd = acc.time + acc.duration;
      const noteEnd = note.time + note.duration;

      return noteEnd > accEnd ? note : acc;
    }, null);

  if (!lastNote) {
    return 0;
  }

  return lastNote.time + lastNote.duration;
}

// expose both the parsed midi object and summary stats for the ui
export function parseMidiFile(buffer: ArrayBuffer): ParsedMidi {
  const midi = new Midi(buffer);
  const duration = midi.duration || getDurationFromNotes(midi.tracks);
  const ticksToSeconds = (ticks: number) => midi.header.ticksToSeconds(ticks);

  return {
    midi,
    summary: {
      durationSeconds: duration,
      ppq: midi.header.ppq,
      trackSummaries: midi.tracks.map(toTrackSummary),
      tempos: midi.header.tempos.map((tempo) => ({
        bpm: tempo.bpm,
        ticks: tempo.ticks,
        timeSeconds: tempo.time ?? ticksToSeconds(tempo.ticks)
      })),
      timeSignatures: midi.header.timeSignatures.map((timeSignature) => ({
        ticks: timeSignature.ticks,
        timeSeconds: ticksToSeconds(timeSignature.ticks),
        numerator: timeSignature.timeSignature[0],
        denominator: timeSignature.timeSignature[1],
        measures: timeSignature.measures
      })),
      keySignatures: midi.header.keySignatures.map((keySignature) => ({
        ticks: keySignature.ticks,
        timeSeconds: ticksToSeconds(keySignature.ticks),
        key: keySignature.key,
        scale: keySignature.scale
      }))
    }
  };
}

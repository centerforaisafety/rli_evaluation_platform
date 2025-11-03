import type { Midi, Track } from '@tonejs/midi';
import type { Note } from '@tonejs/midi/dist/Note';
import type { PolySynth, ToneAudioNode } from 'tone';

import { ensureToneStarted, loadTone } from './toneClient';

type ToneModule = typeof import('tone');

export interface MidiPlayerOptions {
  /**
   * Output volume (0 - 1). Defaults to 0.8 to prevent clipping.
   */
  volume?: number;
  /**
   * Repeat playback automatically.
   */
  loop?: boolean;
  /**
   * Optional custom destination. Falls back to Tone.Destination.
   */
  destination?: ToneAudioNode;
  /**
   * Provide a custom synth/sampler factory if default PolySynth isn't sufficient.
   * The returned synth should NOT be connected; the helper will wire it to the gain node.
   */
  createSynth?: (tone: ToneModule) => PolySynth;
}

export interface MidiPlayer {
  readonly duration: number;
  readonly disposed: boolean;
  start(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(seconds: number): void;
  setVolume(volume: number): void;
  setLoop(loop: boolean): void;
  getVolume(): number;
  getSeconds(): number;
  getProgress(): number;
  dispose(): void;
}

interface ScheduledTrack {
  track: Track;
  part: import('tone').Part;
  synth: PolySynth;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function createNoteEvents(track: Track) {
  return track.notes.map((note: Note) => [note.time, note] as const);
}

// build a tone.js-backed scheduler around the parsed midi
export async function createMidiPlayer(
  midi: Midi,
  options: MidiPlayerOptions = {}
): Promise<MidiPlayer> {
  const Tone = await loadTone();
  const {
    Transport,
    Gain,
    PolySynth: PolySynthConstructor,
    Destination
  } = Tone;

  const duration = midi.duration || getDurationFromMidi(midi);

  // Reset the shared transport before scheduling new events.
  Transport.pause();
  Transport.cancel();
  Transport.seconds = 0;

  Transport.loop = Boolean(options.loop);
  Transport.loopStart = 0;
  Transport.loopEnd = duration;

  const output = options.destination ?? Destination;
  const volume = clamp(options.volume ?? 0.8, 0, 1);
  const gain = new Gain(volume).connect(output);

  const scheduledTracks: ScheduledTrack[] = midi.tracks
    .filter((track) => track.notes.length > 0)
    .map((track) => {
      // assign a synth voice that loosely matches the track's program info
      const { voiceOptions, velocityScale } = resolveVoiceForTrack(track);
      const synth = options.createSynth?.(Tone)
        ?? new PolySynthConstructor(Tone.Synth, voiceOptions);
      synth.connect(gain);

      const part = new Tone.Part((time, note: Note) => {
        const adjustedVelocity = clamp(note.velocity * velocityScale, 0, 1);
        synth.triggerAttackRelease(note.name, note.duration, time, adjustedVelocity);
      }, createNoteEvents(track)).start(0);

      return {
        track,
        part,
        synth
      };
    });

  let disposed = false;

  const player: MidiPlayer = {
    get duration() {
      return duration;
    },
    get disposed() {
      return disposed;
    },
    async start() {
      if (disposed) return;

      await ensureToneStarted();
      if (Transport.state !== 'started') {
        Transport.start();
      }
    },
    pause() {
      if (disposed) return;
      Transport.pause();
    },
    stop() {
      if (disposed) return;
      Transport.stop();
      Transport.seconds = 0;
    },
    seek(seconds: number) {
      if (disposed) return;
      const clamped = clamp(seconds, 0, duration);
      Transport.seconds = clamped;
    },
    setVolume(nextVolume: number) {
      if (disposed) return;
      gain.gain.value = clamp(nextVolume, 0, 1);
    },
    setLoop(loopEnabled: boolean) {
      if (disposed) return;
      Transport.loop = loopEnabled;
    },
    getVolume() {
      return gain.gain.value;
    },
    getSeconds() {
      return Transport.seconds;
    },
    getProgress() {
      if (!duration) return 0;
      return clamp(Transport.seconds / duration, 0, 1);
    },
    dispose() {
      if (disposed) return;
      disposed = true;

      Transport.pause();
      Transport.seconds = 0;

      scheduledTracks.forEach(({ part, synth }) => {
        part.dispose();
        synth.releaseAll();
        synth.dispose();
      });

      gain.dispose();
      Transport.cancel();
    }
  };

  return player;
}

function getDurationFromMidi(midi: Midi): number {
  const notes = midi.tracks.flatMap((track) => track.notes);

  if (notes.length === 0) {
    return 0;
  }

  return notes.reduce((max, note) => {
    const end = note.time + note.duration;
    return end > max ? end : max;
  }, 0);
}

// lightweight heuristic to pick synth settings that mimic the track's instrument
function resolveVoiceForTrack(
  track: Track
): {
  voiceOptions: Record<string, unknown>;
  velocityScale: number;
} {
  const family = track.instrument.family?.toLowerCase() ?? '';
  const instrumentName = track.instrument.name?.toLowerCase() ?? '';
  const isPercussion = track.instrument.percussion || track.channel === 9;

  if (isPercussion) {
    return {
      voiceOptions: {
        oscillator: { type: 'square' },
        envelope: { attack: 0.001, decay: 0.12, sustain: 0.05, release: 0.2 }
      },
      velocityScale: 1.1
    };
  }

  if (family.includes('guitar') || family.includes('bass')) {
    return {
      voiceOptions: {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.005, decay: 0.2, sustain: 0.4, release: 1.5 }
      },
      velocityScale: 0.9
    };
  }

  if (family.includes('string') || family.includes('voice') || instrumentName.includes('violin')) {
    return {
      voiceOptions: {
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.2, decay: 0.3, sustain: 0.6, release: 2.5 }
      },
      velocityScale: 0.8
    };
  }

  if (family.includes('brass') || family.includes('reed')) {
    return {
      voiceOptions: {
        oscillator: { type: 'square' },
        envelope: { attack: 0.05, decay: 0.25, sustain: 0.5, release: 1.4 }
      },
      velocityScale: 0.8
    };
  }

  if (family.includes('organ')) {
    return {
      voiceOptions: {
        oscillator: { type: 'square' },
        envelope: { attack: 0.02, decay: 0.1, sustain: 0.9, release: 1.2 }
      },
      velocityScale: 0.7
    };
  }

  if (family.includes('synth') || instrumentName.includes('lead')) {
    return {
      voiceOptions: {
        oscillator: { type: 'square' },
        envelope: { attack: 0.01, decay: 0.15, sustain: 0.5, release: 0.8 }
      },
      velocityScale: 1
    };
  }

  return {
    voiceOptions: {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.01, decay: 0.2, sustain: 0.6, release: 1.5 }
    },
    velocityScale: 1
  };
}

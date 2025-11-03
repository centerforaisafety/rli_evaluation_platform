import type * as ToneModule from 'tone';

let toneImport: Promise<typeof ToneModule> | null = null;

// delay importing tone until we know we're on the client
export async function loadTone(): Promise<typeof ToneModule> {
  if (typeof window === 'undefined') {
    throw new Error('tone.js helpers can only be used in a browser environment.');
  }

  if (!toneImport) {
    toneImport = import('tone');
  }

  return toneImport;
}

// browsers require a user gesture before the audio context can run
export async function ensureToneStarted(): Promise<void> {
  const Tone = await loadTone();

  if (Tone.getContext().state !== 'running') {
    await Tone.start();
  }
}

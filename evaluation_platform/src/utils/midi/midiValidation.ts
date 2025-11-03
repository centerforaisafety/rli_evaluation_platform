const HEADER_ID = 'MThd';
const TRACK_ID = 'MTrk';
const HEADER_SIZE = 14; // 4-byte id + 4-byte length + 6-byte payload
const TRACK_HEADER_SIZE = 8; // 4-byte id + 4-byte length

export interface MidiValidationResult {
  valid: boolean;
  reason?: string;
  tracks?: number;
}

// verify the midi header exists and all declared track chunks are present
export function validateMidiFile(buffer: ArrayBuffer): MidiValidationResult {
  if (buffer.byteLength < HEADER_SIZE) {
    return invalid('File is too small to contain a MIDI header.');
  }

  const view = new DataView(buffer);

  if (readFourCC(view, 0) !== HEADER_ID) {
    return invalid('Missing MIDI header chunk (MThd).');
  }

  const headerLength = view.getUint32(4, false);
  if (headerLength !== 6) {
    return invalid(`Unexpected MIDI header length (${headerLength}).`);
  }

  const format = view.getUint16(8, false);
  const trackCount = view.getUint16(10, false);

  if (trackCount === 0) {
    return invalid('MIDI file declares zero tracks.');
  }

  let offset = HEADER_SIZE;
  let tracksFound = 0;

  while (tracksFound < trackCount) {
    if (offset + TRACK_HEADER_SIZE > buffer.byteLength) {
      return invalid('Incomplete track chunk header.');
    }

    const chunkId = readFourCC(view, offset);
    const chunkLength = view.getUint32(offset + 4, false);
    offset += TRACK_HEADER_SIZE;

    if (chunkId !== TRACK_ID) {
      return invalid(`Unexpected chunk "${chunkId}" (expected MTrk).`);
    }

    if (chunkLength === 0) {
      // zero-length tracks are valid (e.g. tempo tracks); continue scanning
      tracksFound += 1;
      continue;
    }

    if (offset + chunkLength > buffer.byteLength) {
      return invalid('Track chunk reports a length longer than the file.');
    }

    offset += chunkLength;
    tracksFound += 1;
  }

  if (tracksFound < trackCount) {
    return invalid('File ended before all declared tracks were read.');
  }

  return {
    valid: true,
    tracks: tracksFound,
    reason: format === 1 && trackCount === 1
      ? 'Format 1 file with a single track'
      : undefined
  };
}

function readFourCC(view: DataView, offset: number) {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function invalid(reason: string): MidiValidationResult {
  return { valid: false, reason };
}

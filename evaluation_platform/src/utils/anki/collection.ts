import { Uint8ArrayWriter } from '@zip.js/zip.js';

import { loadSqlDatabase } from '@/utils/sql';

import type { LoadedCollection } from './types';
import type { ZipJsEntry } from './types';
import { selectCollectionEntry, listAvailableCandidates, type CollectionFilename } from './selection';
import { decompressCollectionPayload } from './decompress';

function ensureUint8Array(data: unknown, filename: string): Uint8Array {
  if (data instanceof Uint8Array) {
    return data;
  }

  throw new Error(`Collection entry "${filename}" did not return Uint8Array data.`);
}

export async function loadCollectionDatabase(entries: ZipJsEntry[]): Promise<LoadedCollection> {
  const selection = selectCollectionEntry(entries);

  if (!selection) {
    const available = listAvailableCandidates(entries);
    const expectedList = ['collection.anki21b', 'collection.anki21', 'collection.anki2', 'collection.anki'].join(', ');

    if (available.length === 0) {
      throw new Error(`No collection database found inside APKG. Expected one of: ${expectedList}.`);
    }

    throw new Error(
      `Could not read collection database. Found candidates [${available.join(', ')}], but none expose readable data via ZIP reader.`
    );
  }

  if (typeof selection.entry.getData !== 'function') {
    throw new Error(`Collection entry "${selection.filename}" is missing a getData handler.`);
  }

  // zip.js streams data differently per runtime, so always coerce into a predictable byte array
  const rawData = await selection.entry.getData(new Uint8ArrayWriter());
  const byteData = ensureUint8Array(rawData, selection.filename);
  const payload = await decompressCollectionPayload(selection.filename, byteData);

  // sql.js expects an in-memory sqlite byte buffer and stays fully client-side
  const database = await loadSqlDatabase(payload);

  return {
    filename: selection.filename as CollectionFilename,
    database,
  };
}

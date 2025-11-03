import type { ZipJsEntry } from './types';

// priority of collection file to look for
export const COLLECTION_CANDIDATES = ['collection.anki21b', 'collection.anki21', 'collection.anki2', 'collection.anki'] as const;

export type CollectionFilename = typeof COLLECTION_CANDIDATES[number];

export interface CollectionSelection {
  filename: CollectionFilename;
  entry: ZipJsEntry;
  triedFilenames: CollectionFilename[];
}

export function selectCollectionEntry(entries: ZipJsEntry[]): CollectionSelection | null {
  // prioritise modern zstd dumps but keep compatibility with legacy exports
  const tried: CollectionFilename[] = [];

  for (const filename of COLLECTION_CANDIDATES) {
    const entry = entries.find((candidate) => candidate.filename === filename && typeof candidate.getData === 'function');
    tried.push(filename);

    if (entry) {
      return {
        filename,
        entry,
        triedFilenames: tried,
      };
    }
  }

  return null;
}

export function listAvailableCandidates(entries: ZipJsEntry[]): CollectionFilename[] {
  return entries
    .map((entry) => entry.filename)
    .filter((filename): filename is CollectionFilename => COLLECTION_CANDIDATES.includes(filename as CollectionFilename));
}

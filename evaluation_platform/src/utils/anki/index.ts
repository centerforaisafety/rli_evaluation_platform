// expose a single surface so consumers don't wire individual modules manually
export { loadCollectionDatabase } from './collection';
export { decompressCollectionPayload } from './decompress';
export { extractCollectionMetadata, buildNoteFieldIndex } from './metadata';
export { assembleCollectionCards } from './assembly';
export { loadAnkiPackageFromSource } from './pipeline';

export type {
  AssemblyResult,
  AssembledCard,
  AssembledDeck,
  CollectionMetadata,
  IndexedNoteFields,
  LoadedCollection,
  LoadedAnkiPackage,
  MediaAsset,
  MediaResolution,
  RenderedCard,
  RenderedCollection,
  ResolvedDeck,
  ZipJsEntry,
} from './types';

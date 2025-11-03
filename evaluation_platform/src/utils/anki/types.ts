// centralized definition for the sql.js, zip.js, and anki metadata interfaces.

/** Minimal subset of the zip.js entry contract needed to read deck archives. */
export interface ZipJsEntry {
  filename: string;
  getData?: (...args: any[]) => Promise<unknown>;
}

/** Shape of the sql.js query response we rely on when inspecting the deck database. */
export interface SqlJsQueryResult {
  columns: string[];
  values: unknown[][];
}

/** Minimal surface of the sql.js Database used by the viewer logic. */
export interface SqlJsDatabase {
  exec: (sql: string) => SqlJsQueryResult[];
}

export interface LoadedCollection {
  filename: string;
  database: SqlJsDatabase;
}

/** Representation of a deck definition stored inside Anki’s collection table. */
export interface AnkiDeckJson {
  id: number;
  name: string;
  mod?: number;
  usn?: number;
  desc?: string;
  [key: string]: unknown;
}

/** Field definition metadata describing how note values are ordered and rendered. */
export interface AnkiModelField {
  name: string;
  ord: number;
  sticky?: boolean;
  font?: string;
  size?: number;
  [key: string]: unknown;
}

/** Card template metadata used to render front/back HTML inside Anki. */
export interface AnkiModelTemplate {
  name: string;
  ord: number;
  qfmt: string;
  afmt: string;
  [key: string]: unknown;
}

export interface AnkiModelJson {
  id: number;
  name: string;
  type: number;
  mod?: number;
  usn?: number;
  sortf?: number;
  did?: number;
  flds: AnkiModelField[];
  tmpls: AnkiModelTemplate[];
  [key: string]: unknown;
}

/** Per-deck configuration block that Anki stores alongside model & deck metadata. */
export interface AnkiDeckConfigJson {
  id: number;
  name: string;
  [key: string]: unknown;
}

/** Aggregated metadata extracted from the collection database. */
export interface CollectionMetadata {
  decks: Record<string, AnkiDeckJson>;
  models: Record<string, AnkiModelJson>;
  deckConfigurations: Record<string, AnkiDeckConfigJson>;
  collectionConfig: Record<string, unknown>;
}

/** Convenient index of note fields keyed both by position and field name. */
export interface IndexedNoteFields {
  id: number;
  modelId: number;
  rawFields: string[];
  fieldsByName: Record<string, string>;
  rawTags: string;
  tags: string[];
}

/** Raw card row pulled from the SQLite database. */
export interface RawCardRow {
  id: number;
  noteId: number;
  deckId: number;
  templateOrd: number;
  mod: number;
  usn: number;
  type: number;
  queue: number;
  due: number;
  interval: number;
  factor: number;
  repetitions: number;
  lapses: number;
  left: number;
  originalDue: number;
  originalDeckId: number;
  flags: number;
  data: string;
}

/** Fully assembled card ready for rendering logic. */
export interface AssembledCard {
  cardId: number;
  noteId: number;
  deckId: number;
  deckName: string | null;
  modelId: number;
  modelName: string | null;
  templateOrd: number;
  templateName: string | null;
  fields: Record<string, string>;
  fieldList: string[];
  tags: string[];
  rawQuestionTemplate: string;
  rawAnswerTemplate: string;
  rawCard: RawCardRow;
}

/** Grouped deck container produced by the assembly pipeline. */
export interface AssembledDeck {
  id: number;
  name: string | null;
  cards: AssembledCard[];
}

/** Result structure returned by the assembly pipeline. */
export interface AssemblyResult {
  cards: AssembledCard[];
  decks: Record<number, AssembledDeck>;
  issues: string[];
}

/** Media asset resolved from the APKG manifest and zip entries. */
export interface MediaAsset {
  filename: string;
  zipFilename: string;
  mimeType: string;
  size: number;
  blobUrl: string;
}

/** HTML rendering wrapper around an assembled card including resolved media usage. */
export interface RenderedCard {
  cardId: number;
  noteId: number;
  deckId: number;
  deckName: string | null;
  modelId: number;
  modelName: string | null;
  templateOrd: number;
  templateName: string | null;
  tags: string[];
  fields: Record<string, string>;
  fieldList: string[];
  frontHtml: string;
  backHtml: string;
  referencedMedia: string[];
  missingMedia: string[];
}

/** Deck container produced after HTML rendering and media resolution. */
export interface ResolvedDeck {
  id: number;
  name: string | null;
  cards: RenderedCard[];
}

/** Collection rendering result that can be fed directly to the viewer UI layer. */
export interface RenderedCollection {
  cards: RenderedCard[];
  decks: Record<number, ResolvedDeck>;
  issues: string[];
}

/** Aggregated media resolution metadata shared with the UI for diagnostics. */
export interface MediaResolution {
  assets: Record<string, MediaAsset>;
  referencedByCard: Record<number, string[]>;
  missingByCard: Record<number, string[]>;
  blobUrls: string[];
  issues: string[];
  cleanup: () => void;
}

/** High-level result produced by the end-to-end APKG loading pipeline. */
export interface LoadedAnkiPackage {
  metadata: CollectionMetadata;
  noteIndex: Record<number, IndexedNoteFields>;
  assembly: AssemblyResult;
  rendered: RenderedCollection;
  media: MediaResolution;
  issues: string[];
}

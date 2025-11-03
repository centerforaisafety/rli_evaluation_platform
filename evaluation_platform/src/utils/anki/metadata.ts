import type {
  AnkiDeckConfigJson,
  AnkiDeckJson,
  AnkiModelField,
  AnkiModelJson,
  AnkiModelTemplate,
  CollectionMetadata,
  IndexedNoteFields,
  SqlJsDatabase,
  SqlJsQueryResult,
} from './types';

const FIELD_SEPARATOR = '\u001f';

interface SingleRow {
  [column: string]: unknown;
}

function mapQueryResult(result: SqlJsQueryResult[]): SingleRow | null {
  if (result.length === 0) {
    return null;
  }

  const [first] = result;
  if (!first || first.values.length === 0) {
    return null;
  }

  const [rowValues] = first.values;
  const row: SingleRow = {};

  first.columns.forEach((column, index) => {
    row[column] = rowValues[index];
  });

  return row;
}

function mapQueryRows(result: SqlJsQueryResult[]): SingleRow[] {
  if (result.length === 0) {
    return [];
  }

  const [first] = result;
  return first.values.map((rowValues) => {
    const row: SingleRow = {};
    first.columns.forEach((column, index) => {
      row[column] = rowValues[index];
    });
    return row;
  });
}

function ensureJsonObject<T>(value: unknown, fieldName: string): Record<string, T> {
  if (typeof value !== 'string') {
    throw new Error(`Expected column "${fieldName}" to be a JSON string.`);
  }

  if (value.trim() === '') {
    return {};
  }

  try {
    const parsed = JSON.parse(value) as Record<string, T>;
    return parsed ?? {};
  } catch (error) {
    throw new Error(`Failed to parse JSON for column "${fieldName}": ${(error as Error).message}`);
  }
}

function ensureJsonRecord(value: unknown, fieldName: string): Record<string, unknown> {
  if (typeof value !== 'string') {
    throw new Error(`Expected column "${fieldName}" to be a JSON string.`);
  }

  if (value.trim() === '') {
    return {};
  }

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return parsed ?? {};
  } catch (error) {
    throw new Error(`Failed to parse JSON for column "${fieldName}": ${(error as Error).message}`);
  }
}

export function extractCollectionMetadata(database: SqlJsDatabase): CollectionMetadata {
  // anki keeps decks/models serialized as json blobs; grab them once so other stages stay deterministic
  const row = mapQueryResult(database.exec('SELECT decks, models, dconf, conf FROM col LIMIT 1;'));

  if (!row) {
    throw new Error('Collection metadata not found (no rows in "col" table).');
  }

  const decks = ensureJsonObject<AnkiDeckJson>(row.decks, 'decks');
  let models = ensureJsonObject<AnkiModelJson>(row.models, 'models');
  const deckConfigurations = ensureJsonObject<AnkiDeckConfigJson>(row.dconf, 'dconf');
  const collectionConfig = ensureJsonRecord(row.conf, 'conf');

  if (Object.keys(models).length === 0) {
    // newer schema splits metadata across multiple tables, so rebuild the in-memory json when needed
    models = buildModelsFromModernSchema(database);
  }

  return {
    decks,
    models,
    deckConfigurations,
    collectionConfig,
  };
}

interface NoteRow {
  id: number;
  mid: number;
  flds: string;
  tags: string;
}

export function parseNoteRows(database: SqlJsDatabase): NoteRow[] {
  const result = database.exec('SELECT id, mid, flds, tags FROM notes;');
  if (result.length === 0) {
    return [];
  }

  const [first] = result;
  const idIndex = first.columns.indexOf('id');
  const midIndex = first.columns.indexOf('mid');
  const fieldsIndex = first.columns.indexOf('flds');
  const tagsIndex = first.columns.indexOf('tags');

  if (idIndex === -1 || midIndex === -1 || fieldsIndex === -1 || tagsIndex === -1) {
    throw new Error('Expected columns "id", "mid", "flds", and "tags" in notes table.');
  }

  return first.values.map((values) => ({
    id: Number(values[idIndex]),
    mid: Number(values[midIndex]),
    flds: String(values[fieldsIndex]),
    tags: String(values[tagsIndex] ?? ''),
  }));
}

export function buildNoteFieldIndex(database: SqlJsDatabase, models: Record<string, AnkiModelJson>): Record<number, IndexedNoteFields> {
  const notes = parseNoteRows(database);
  const index: Record<number, IndexedNoteFields> = {};

  for (const note of notes) {
    const model = models[String(note.mid)];
    if (!model) {
      continue;
    }

    const rawFields = note.flds.split(FIELD_SEPARATOR);
    const fieldsByName: Record<string, string> = {};

    model.flds.forEach((field, fieldIndex) => {
      const ordIndex = typeof field.ord === 'number' ? field.ord : fieldIndex;
      fieldsByName[field.name] = rawFields[ordIndex] ?? '';
    });

    index[note.id] = {
      id: note.id,
      modelId: note.mid,
      rawFields,
      fieldsByName,
      rawTags: note.tags,
      tags: note.tags.split(' ').filter(Boolean),
    };
  }

  return index;
}

// Modern schema helpers

function buildModelsFromModernSchema(database: SqlJsDatabase): Record<string, AnkiModelJson> {
  const models: Record<string, AnkiModelJson> = {};

  const notetypes = mapQueryRows(database.exec('SELECT id, name, mtime_secs, usn FROM notetypes;'));
  if (notetypes.length === 0) {
    return models;
  }

  const fieldsRows = mapQueryRows(
    database.exec('SELECT ntid, ord, name FROM fields ORDER BY ntid, ord;')
  );

  const templatesRows = mapQueryRows(
    database.exec('SELECT ntid, ord, name, mtime_secs, usn, config FROM templates ORDER BY ntid, ord;')
  );

  const fieldsByNt = new Map<number, SingleRow[]>();
  fieldsRows.forEach((row) => {
    const ntid = Number(row.ntid);
    if (!fieldsByNt.has(ntid)) {
      fieldsByNt.set(ntid, []);
    }
    fieldsByNt.get(ntid)!.push(row);
  });

  const templatesByNt = new Map<number, SingleRow[]>();
  templatesRows.forEach((row) => {
    const ntid = Number(row.ntid);
    if (!templatesByNt.has(ntid)) {
      templatesByNt.set(ntid, []);
    }
    templatesByNt.get(ntid)!.push(row);
  });

  notetypes.forEach((notetype) => {
    const id = Number(notetype.id);
    const name = typeof notetype.name === 'string' ? notetype.name : `Model ${id}`;
    const fields: AnkiModelField[] = (fieldsByNt.get(id) ?? []).map((fieldRow, index) => ({
      name: typeof fieldRow.name === 'string' ? fieldRow.name : `Field ${index + 1}`,
      ord: Number(fieldRow.ord ?? index),
    }));

    const templates: AnkiModelTemplate[] = (templatesByNt.get(id) ?? []).map((templateRow, index) => {
      const ord = Number(templateRow.ord ?? index);
      const configBytes = templateRow.config as Uint8Array | undefined;
      const decoded = configBytes ? decodeTemplateConfig(configBytes) : { qfmt: '', afmt: '' };
      return {
        name: typeof templateRow.name === 'string' ? templateRow.name : `Card ${ord + 1}`,
        ord,
        qfmt: decoded.qfmt,
        afmt: decoded.afmt,
      };
    });

    models[String(id)] = {
      id,
      name,
      type: 0,
      mod: Number(notetype.mtime_secs ?? Date.now() / 1000),
      usn: Number(notetype.usn ?? 0),
      flds: fields,
      tmpls: templates,
    };
  });

  return models;
}

function decodeTemplateConfig(config: Uint8Array): { qfmt: string; afmt: string } {
  try {
    const entries = readProtoFields(config);
    const qfmt = entries.get(1)?.[0] ?? '';
    const afmt = entries.get(2)?.[0] ?? '';
    return { qfmt, afmt };
  } catch (error) {
    console.warn('[anki] Failed to decode template config:', error);
    return { qfmt: '', afmt: '' };
  }
}

function readProtoFields(buffer: Uint8Array): Map<number, string[]> {
  const fields = new Map<number, string[]>();
  let offset = 0;

  const readVarint = (): number => {
    let shift = 0;
    let result = 0;
    while (true) {
      if (offset >= buffer.length) {
        throw new Error('Unexpected end of buffer while reading varint');
      }
      const byte = buffer[offset++];
      result |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) {
        break;
      }
      shift += 7;
    }
    return result;
  };

  const readBytes = (length: number): Uint8Array => {
    const end = offset + length;
    if (end > buffer.length) {
      throw new Error('Unexpected end of buffer while reading bytes');
    }
    const slice = buffer.subarray(offset, end);
    offset = end;
    return slice;
  };

  while (offset < buffer.length) {
    const tag = buffer[offset++];
    const fieldNumber = tag >> 3;
    const wireType = tag & 0x07;

    if (wireType === 2) {
      const length = readVarint();
      const data = readBytes(length);
      const value = new TextDecoder('utf-8').decode(data);
      if (!fields.has(fieldNumber)) {
        fields.set(fieldNumber, []);
      }
      fields.get(fieldNumber)!.push(value);
    } else if (wireType === 5) {
      readBytes(4);
    } else if (wireType === 1) {
      readBytes(8);
    } else {
      throw new Error(`Unsupported wire type ${wireType} for field ${fieldNumber}`);
    }
  }

  return fields;
}

export { FIELD_SEPARATOR, mapQueryRows };

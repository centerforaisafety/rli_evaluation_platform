import type {
  AnkiDeckJson,
  AnkiModelJson,
  AnkiModelTemplate,
  AssemblyResult,
  AssembledCard,
  AssembledDeck,
  CollectionMetadata,
  IndexedNoteFields,
  RawCardRow,
  SqlJsDatabase,
} from './types';

import { FIELD_SEPARATOR } from './metadata';

function parseCardRows(database: SqlJsDatabase): RawCardRow[] {
  // normalize sqlite query output so downstream logic never touches raw column indexes
  const result = database.exec(
    'SELECT id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data FROM cards;'
  );

  if (result.length === 0) {
    return [];
  }

  const [first] = result;
  const columnIndex = (name: string) => {
    const index = first.columns.indexOf(name);
    if (index === -1) {
      throw new Error(`Expected column "${name}" in cards table.`);
    }
    return index;
  };

  const idx = {
    id: columnIndex('id'),
    nid: columnIndex('nid'),
    did: columnIndex('did'),
    ord: columnIndex('ord'),
    mod: columnIndex('mod'),
    usn: columnIndex('usn'),
    type: columnIndex('type'),
    queue: columnIndex('queue'),
    due: columnIndex('due'),
    ivl: columnIndex('ivl'),
    factor: columnIndex('factor'),
    reps: columnIndex('reps'),
    lapses: columnIndex('lapses'),
    left: columnIndex('left'),
    odue: columnIndex('odue'),
    odid: columnIndex('odid'),
    flags: columnIndex('flags'),
    data: columnIndex('data'),
  };

  return first.values.map((values): RawCardRow => ({
    id: Number(values[idx.id]),
    noteId: Number(values[idx.nid]),
    deckId: Number(values[idx.did]),
    templateOrd: Number(values[idx.ord]),
    mod: Number(values[idx.mod]),
    usn: Number(values[idx.usn]),
    type: Number(values[idx.type]),
    queue: Number(values[idx.queue]),
    due: Number(values[idx.due]),
    interval: Number(values[idx.ivl]),
    factor: Number(values[idx.factor]),
    repetitions: Number(values[idx.reps]),
    lapses: Number(values[idx.lapses]),
    left: Number(values[idx.left]),
    originalDue: Number(values[idx.odue]),
    originalDeckId: Number(values[idx.odid]),
    flags: Number(values[idx.flags]),
    data: String(values[idx.data] ?? ''),
  }));
}

function buildDeckNameIndex(database: SqlJsDatabase, metadata: CollectionMetadata): Record<number, string> {
  // start with names from metadata because older apkg files sometimes lack a decks table
  const deckNameMap = new Map<number, string>();

  Object.values(metadata.decks).forEach((deck: AnkiDeckJson) => {
    if (deck?.id != null && typeof deck.name === 'string') {
      deckNameMap.set(deck.id, deck.name);
    }
  });

  try {
    const result = database.exec('SELECT id, name FROM decks;');
    if (result.length) {
      const [first] = result;
      const idIndex = first.columns.indexOf('id');
      const nameIndex = first.columns.indexOf('name');
      if (idIndex !== -1 && nameIndex !== -1) {
        first.values.forEach((row: unknown[]) => {
          const deckId = Number(row[idIndex]);
          const name = String(row[nameIndex] ?? '');
          if (Number.isFinite(deckId) && name) {
            deckNameMap.set(deckId, name);
          }
        });
      }
    }
  } catch (error) {
    console.warn('[anki] Failed to read deck names from table:', error instanceof Error ? error.message : error);
  }

  const lookup: Record<number, string> = {};
  deckNameMap.forEach((value, key) => {
    lookup[key] = value;
  });
  return lookup;
}

function findTemplate(model: AnkiModelJson, templateOrd: number): AnkiModelTemplate | null {
  if (!model?.tmpls?.length) {
    return null;
  }

  const directMatch = model.tmpls.find((template: AnkiModelTemplate) => template.ord === templateOrd);
  if (directMatch) {
    return directMatch;
  }

  return model.tmpls[templateOrd] ?? null;
}

export function assembleCollectionCards(
  database: SqlJsDatabase,
  metadata: CollectionMetadata,
  noteIndex: Record<number, IndexedNoteFields>
): AssemblyResult {
  const rawCards = parseCardRows(database);
  const deckNames = buildDeckNameIndex(database, metadata);

  const assembledCards: AssembledCard[] = [];
  const decks: Record<number, AssembledDeck> = {};
  const issues: string[] = [];

  for (const rawCard of rawCards) {
    const note = noteIndex[rawCard.noteId];
    if (!note) {
      // keep rendering path alive even when the deck has dangling ids
      issues.push(`Card ${rawCard.id} references missing note ${rawCard.noteId}.`);
      continue;
    }

    const model = metadata.models[String(note.modelId)];
    if (!model) {
      // this mirrors anki's own resilience when users delete notetypes by accident
      issues.push(`Note ${note.id} references missing model ${note.modelId}.`);
      continue;
    }

    const template = findTemplate(model, rawCard.templateOrd);
    if (!template) {
      issues.push(`Model ${model.id} is missing template ordinal ${rawCard.templateOrd} (card ${rawCard.id}).`);
      continue;
    }

    const deckName = deckNames[rawCard.deckId] ?? null;
    const card: AssembledCard = {
      cardId: rawCard.id,
      noteId: rawCard.noteId,
      deckId: rawCard.deckId,
      deckName,
      modelId: model.id,
      modelName: model.name ?? null,
      templateOrd: rawCard.templateOrd,
      templateName: template.name ?? null,
      fields: { ...note.fieldsByName },
      fieldList: [...note.rawFields],
      tags: [...note.tags],
      rawQuestionTemplate: template.qfmt,
      rawAnswerTemplate: template.afmt,
      rawCard: rawCard,
    };

    assembledCards.push(card);

    if (!decks[rawCard.deckId]) {
      decks[rawCard.deckId] = {
        id: rawCard.deckId,
        name: deckName,
        cards: [],
      };
    }
    decks[rawCard.deckId].cards.push(card);
  }

  Object.values(decks).forEach((deck) => {
    deck.cards.sort((a, b) => a.cardId - b.cardId);
  });

  assembledCards.sort((a, b) => a.cardId - b.cardId);

  return {
    cards: assembledCards,
    decks,
    issues,
  };
}

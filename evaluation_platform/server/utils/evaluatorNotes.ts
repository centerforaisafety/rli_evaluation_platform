import fs from 'node:fs';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';

import { parse as parseCsv } from 'csv-parse/sync';
import { z } from 'zod/v4';

import config from '../config';

export type EvaluatorNoteLink = {
  label: string;
  url: string;
};

export type EvaluatorNote = {
  title?: string;
  body: string;
  links?: EvaluatorNoteLink[];
};

type NotesCache = {
  path: string;
  mtimeMs: number;
  notes: Map<string, EvaluatorNote>;
};

const NOTE_LOG_PREFIX = '[EvaluatorNotes]';

const linkSchema = z.object({
  label: z.string().trim().min(1),
  url: z.string().trim().min(1)
});

let cache: NotesCache | null = null;
let missingFileLogged = false;

export async function getEvaluatorNote(taskId: string): Promise<EvaluatorNote | null> {
  const notes = await loadEvaluatorNotes();
  return notes.get(taskId) ?? null;
}

export async function getEvaluatorNotes(): Promise<Map<string, EvaluatorNote>> {
  return loadEvaluatorNotes();
}

async function loadEvaluatorNotes(): Promise<Map<string, EvaluatorNote>> {
  const filePath = config.evaluatorNotesPath;

  if (!filePath) {
    return new Map();
  }

  if (!fs.existsSync(filePath)) {
    if (!missingFileLogged) {
      console.warn(`${NOTE_LOG_PREFIX} Configured notes file not found: ${filePath}`);
      missingFileLogged = true;
    }
    cache = null;
    return new Map();
  }

  try {
    const fileStat = await stat(filePath);

    // reuse parsed notes if the source file timestamp has not changed
    if (cache && cache.path === filePath && cache.mtimeMs === fileStat.mtimeMs) {
      return cache.notes;
    }

    const raw = await readFile(filePath, 'utf8');
    const ext = path.extname(filePath).toLowerCase();

    const notes = ext === '.csv' ? parseCsvNotes(raw) : unsupportedFormat(ext, filePath);

    cache = {
      path: filePath,
      mtimeMs: fileStat.mtimeMs,
      notes
    } satisfies NotesCache;

    missingFileLogged = false;
    return notes;
  } catch (error) {
    console.error(`${NOTE_LOG_PREFIX} Failed to load evaluator notes:`, error);
    cache = null;
    return new Map();
  }
}

function unsupportedFormat(ext: string, filePath: string): Map<string, EvaluatorNote> {
  console.warn(`${NOTE_LOG_PREFIX} Unsupported evaluator notes format '${ext}' for file ${filePath}`);
  return new Map();
}

type RawNote = {
  taskId: unknown;
  title?: unknown;
  body?: unknown;
  message?: unknown;
  note?: unknown;
  links?: unknown;
};

function parseCsvNotes(raw: string): Map<string, EvaluatorNote> {
  const records: RawNote[] = parseCsv(raw, {
    columns: true,
    skip_empty_lines: true,
    trim: true
  });

  return buildNotesMap(records);
}

function buildNotesMap(rows: RawNote[]): Map<string, EvaluatorNote> {
  // merge entries from multiple rows while preferring the latest duplicate
  const notes = new Map<string, EvaluatorNote>();

  for (const row of rows) {
    const normalized = normalizeRow(row);
    if (!normalized) continue;

    if (notes.has(normalized.taskId)) {
      console.warn(
        `${NOTE_LOG_PREFIX} Duplicate entry for task '${normalized.taskId}'; using the latest occurrence.`
      );
    }

    notes.set(normalized.taskId, normalized.note);
  }

  return notes;
}

function normalizeRow(row: RawNote): { taskId: string; note: EvaluatorNote } | null {
  const taskId = String(row.taskId ?? '').trim();

  if (!taskId) {
    console.warn(`${NOTE_LOG_PREFIX} Skipping entry without a taskId.`);
    return null;
  }

  const title = coerceOptionalString(row.title ?? undefined);
  const bodyCandidate =
    coerceOptionalString(row.body ?? undefined) ??
    coerceOptionalString(row.message ?? undefined) ??
    coerceOptionalString(row.note ?? undefined);

  if (!bodyCandidate) {
    console.warn(`${NOTE_LOG_PREFIX} Skipping task '${taskId}' because it is missing body/message content.`);
    return null;
  }

  const links = normalizeLinks(row.links);

  const note = {
    ...(title ? { title } : {}),
    body: bodyCandidate,
    ...(links && links.length ? { links } : {})
  } satisfies EvaluatorNote;

  return { taskId, note };
}

function coerceOptionalString(value?: unknown): string | undefined {
  if (value == null) return undefined;
  const str = String(value).trim();
  return str.length ? str : undefined;
}

function normalizeLinks(raw: unknown): EvaluatorNoteLink[] | undefined {
  if (raw == null) return undefined;

  // normalise a variety of link encodings (string, list, or object form)
  const entries: EvaluatorNoteLink[] = [];

  if (typeof raw === 'string') {
    for (const chunk of raw.split(';')) {
      const part = chunk.trim();
      if (!part) continue;

      const [label, url] = part.split('|').map((segment) => segment.trim());
      const finalUrl = url ?? label;

      if (!finalUrl) continue;

      entries.push({
        label: label && url ? label : finalUrl,
        url: finalUrl
      });
    }
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        const parsed = normalizeLinks(item);
        if (parsed) entries.push(...parsed);
        continue;
      }

      if (item && typeof item === 'object') {
        const url = coerceOptionalString((item as Record<string, unknown>).url);
        if (!url) continue;

        const label =
          coerceOptionalString((item as Record<string, unknown>).label) ?? url;

        entries.push({ label, url });
      }
    }
  } else if (typeof raw === 'object') {
    const possibleLink = normalizeLinks([raw]);
    if (possibleLink) entries.push(...possibleLink);
  }

  const validated = entries
    .map((entry) => ({ label: entry.label.trim(), url: entry.url.trim() }))
    .filter((entry) => entry.label && entry.url)
    .map((entry) => {
      const result = linkSchema.safeParse(entry);
      return result.success ? result.data : null;
    })
    .filter((entry): entry is EvaluatorNoteLink => entry !== null);

  return validated.length ? validated : undefined;
}

export function clearEvaluatorNotesCache() {
  cache = null;
}

import { BlobReader, HttpReader, ZipReader } from '@zip.js/zip.js';
import type { AssemblyResult, LoadedAnkiPackage, MediaResolution, MediaAsset, RenderedCard, RenderedCollection, ResolvedDeck, ZipJsEntry } from './types';

import { buildNoteFieldIndex, extractCollectionMetadata } from './metadata';
import { loadCollectionDatabase } from './collection';
import { assembleCollectionCards } from './assembly';
import { renderCardTemplates } from './templates';
import { loadMediaAssets, readMediaManifest, resolveCardMedia } from './media';

export interface ApkgSource {
  url: string;
  name: string;
  size?: number;
}

export interface LoadAnkiPackageOptions {
  fetch?: typeof fetch;
  signal?: AbortSignal;
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
}

export async function loadAnkiPackageFromSource(
  source: ApkgSource,
  options: LoadAnkiPackageOptions = {}
): Promise<LoadedAnkiPackage> {
  // everything flows through a single archive read so we avoid juggling multiple streams per stage
  const entries = await readApkgEntries(source, options);
  if (!entries.length) {
    throw new Error('APKG archive is empty.');
  }

  const { database } = await loadCollectionDatabase(entries);
  const metadata = extractCollectionMetadata(database);
  const noteIndex = buildNoteFieldIndex(database, metadata.models);
  const assembly = assembleCollectionCards(database, metadata, noteIndex);

  const manifest = await readMediaManifest(entries);
  const mediaAssets = await loadMediaAssets(entries, manifest, {
    createObjectURL: options.createObjectURL,
    revokeObjectURL: options.revokeObjectURL,
  });

  // render html only after media is ready so we can rewrite references in one pass
  const renderedResult = renderAssembledCollection(assembly, mediaAssets.assets);

  const mediaResolution: MediaResolution = {
    assets: mediaAssets.assets,
    referencedByCard: renderedResult.referencedByCard,
    missingByCard: renderedResult.missingByCard,
    blobUrls: mediaAssets.blobUrls,
    issues: mediaAssets.issues,
    cleanup: once(mediaAssets.cleanup),
  };

  const issues = Array.from(new Set([...renderedResult.rendered.issues, ...mediaAssets.issues]));

  return {
    metadata,
    noteIndex,
    assembly,
    rendered: renderedResult.rendered,
    media: mediaResolution,
    issues,
  };
}

async function readApkgEntries(source: ApkgSource, options: LoadAnkiPackageOptions): Promise<ZipJsEntry[]> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  if (!fetchImpl) {
    throw new Error('Fetch API is unavailable; cannot load APKG file.');
  }

  let reader: ZipReader<unknown> | null = null;

  try {
    // try streaming first; falls back to full download when the runtime can't read range requests
    reader = new ZipReader(new HttpReader(source.url));
    const entries = await reader.getEntries();
    await reader.close();
    return entries as unknown as ZipJsEntry[];
  } catch (httpError) {
    if (reader) {
      try {
        await reader.close();
      } catch (error) {
        console.warn('[anki] Failed to close HTTP zip reader:', error);
      }
    }

    const response = await fetchImpl(source.url, { signal: options.signal });
    if (!response.ok) {
      throw new Error(`Failed to fetch APKG file: ${response.status} ${response.statusText}`);
    }
    const blob = await response.blob();

    const blobReader = new ZipReader(new BlobReader(blob));
    try {
      const entries = await blobReader.getEntries();
      await blobReader.close();
      return entries as unknown as ZipJsEntry[];
    } catch (blobError) {
      try {
        await blobReader.close();
      } catch (error) {
        console.warn('[anki] Failed to close blob zip reader:', error);
      }
      const httpMessage = httpError instanceof Error ? httpError.message : String(httpError);
      const blobMessage = blobError instanceof Error ? blobError.message : String(blobError);
      throw new Error(
        `Failed to read APKG file. HttpReader error: ${httpMessage}. BlobReader error: ${blobMessage}`
      );
    }
  }
}

interface RenderCollectionResult {
  rendered: RenderedCollection;
  referencedByCard: Record<number, string[]>;
  missingByCard: Record<number, string[]>;
}

function renderAssembledCollection(
  assembly: AssemblyResult,
  assets: Record<string, MediaAsset>
): RenderCollectionResult {
  const cards: RenderedCard[] = [];
  const decks: Record<number, ResolvedDeck> = {};
  const issues: string[] = [...assembly.issues];
  const referencedByCard: Record<number, string[]> = {};
  const missingByCard: Record<number, string[]> = {};

  // Stage every rendered card so we can prefer mixed-media variants (e.g., GIF + prompt)
  // over video-only duplicates before finalizing the decks.
  const candidateCards = assembly.cards.map((card) => {
    const templateResult = renderCardTemplates(card);
    issues.push(...templateResult.issues);

    const mediaResult = resolveCardMedia(card, templateResult.frontHtml, templateResult.backHtml, assets);
    issues.push(...mediaResult.issues);

    const renderedCard: RenderedCard = {
      cardId: card.cardId,
      noteId: card.noteId,
      deckId: card.deckId,
      deckName: card.deckName,
      modelId: card.modelId,
      modelName: card.modelName,
      templateOrd: card.templateOrd,
      templateName: card.templateName,
      tags: [...card.tags],
      fields: { ...card.fields },
      fieldList: [...card.fieldList],
      frontHtml: mediaResult.frontHtml,
      backHtml: mediaResult.backHtml,
      referencedMedia: mediaResult.referencedMedia,
      missingMedia: mediaResult.missingMedia,
    };

    const referencedAssets = mediaResult.referencedMedia
      .map((filename) => assets[filename])
      .filter((asset): asset is MediaAsset => Boolean(asset));
    // Flags true when the card only references video media; those are the redundant KC68 entries we want to drop whenever a richer alternative exists.
    const hasVideoMedia = referencedAssets.some((asset) => asset.mimeType.startsWith('video/'));
    const hasNonVideoMedia = referencedAssets.some((asset) => !asset.mimeType.startsWith('video/'));
    const isVideoOnly = mediaResult.referencedMedia.length > 0 && hasVideoMedia && !hasNonVideoMedia;

    return {
      rendered: renderedCard,
      referenced: mediaResult.referencedMedia,
      missing: mediaResult.missingMedia,
      isVideoOnly,
    };
  });

  // If we have at least one mixed-media card, keep only those. Otherwise retain whatever
  // the deck supplied (important for decks that legitimately contain video-only content).
  const preferredCards = candidateCards.filter((candidate) => !candidate.isVideoOnly);
  const finalCards = preferredCards.length > 0 ? preferredCards : candidateCards;

  finalCards.forEach(({ rendered, referenced, missing }) => {
    cards.push(rendered);
    referencedByCard[rendered.cardId] = referenced;
    missingByCard[rendered.cardId] = missing;

    if (!decks[rendered.deckId]) {
      decks[rendered.deckId] = {
        id: rendered.deckId,
        name: rendered.deckName,
        cards: [],
      };
    }
    decks[rendered.deckId].cards.push(rendered);
  });

  cards.sort((a, b) => a.cardId - b.cardId);
  Object.values(decks).forEach((deck) => {
    deck.cards.sort((a, b) => a.cardId - b.cardId);
  });

  return {
    rendered: {
      cards,
      decks,
      issues,
    },
    referencedByCard,
    missingByCard,
  };
}

function once(fn: () => void): () => void {
  let called = false;
  return () => {
    if (called) return;
    called = true;
    try {
      fn();
    } catch (error) {
      console.warn('[anki] Error during cleanup:', error);
    }
  };
}

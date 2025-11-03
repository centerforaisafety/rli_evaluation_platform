import { Uint8ArrayWriter } from '@zip.js/zip.js';

import { getMimeType, isAudio, isVideo } from './mediaHelpers';
import { decompressZstdPayload, isZstdPayload } from './decompress';

import type { MediaAsset, AssembledCard } from './types';
import type { ZipJsEntry } from './types';

export interface MediaManifest {
  [zipEntry: string]: string;
}

export interface LoadMediaAssetsOptions {
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
}

export interface LoadMediaAssetsResult {
  assets: Record<string, MediaAsset>;
  issues: string[];
  blobUrls: string[];
  cleanup: () => void;
}

export interface ResolveCardMediaResult {
  frontHtml: string;
  backHtml: string;
  referencedMedia: string[];
  missingMedia: string[];
  issues: string[];
}

export async function readMediaManifest(entries: ZipJsEntry[]): Promise<MediaManifest> {
  const manifestEntry = entries.find((entry) => entry.filename === 'media');
  if (!manifestEntry || typeof manifestEntry.getData !== 'function') {
    return {};
  }

  const raw = await manifestEntry.getData(new Uint8ArrayWriter());
  const bytePayload = ensureUint8Array(raw, 'media');
  const isCompressed = isZstdPayload(bytePayload);
  // modern anki decks store the media manifest zstd-compressed, but older decks leave it as plaintext json
  const manifestBytes = isCompressed ? await decompressZstdPayload(bytePayload) : bytePayload;
  const firstContentByte = findFirstNonWhitespace(manifestBytes);
  const isJsonManifest = firstContentByte !== -1 && manifestBytes[firstContentByte] === 0x7b; // '{'

  if (isJsonManifest) {
    const jsonText = decodeUtf8(manifestBytes);
    if (!jsonText.trim()) {
      return {};
    }

    try {
      return JSON.parse(jsonText) as MediaManifest;
    } catch (error) {
      const preview = createPreview(jsonText);
      throw new Error(
        `Failed to parse media manifest JSON: ${(error as Error).message}. Preview: ${preview}`
      );
    }
  }

  return parseBinaryMediaManifest(manifestBytes);
}

function decodeUtf8(buffer: Uint8Array): string {
  const decoder = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true });
  return decoder.decode(buffer);
}

function createPreview(text: string): string {
  const sanitized = text
    .slice(0, 120)
    .replace(/\s+/g, ' ')
    .replace(/[^\u0020-\u007e]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `${sanitized}${text.length > 120 ? '…' : ''}`;
}

function findFirstNonWhitespace(bytes: Uint8Array): number {
  for (let index = 0; index < bytes.length; index += 1) {
    const value = bytes[index];
    if (value !== 0x20 && value !== 0x09 && value !== 0x0a && value !== 0x0d) {
      return index;
    }
  }

  return -1;
}

function parseBinaryMediaManifest(bytes: Uint8Array): MediaManifest {
  const manifest: MediaManifest = {};
  let offset = 0;
  let entryIndex = 0;

  while (offset < bytes.length) {
    const { value: tag, nextOffset } = readVarint(bytes, offset);
    offset = nextOffset;

    if (tag === 0) {
      break;
    }

    const fieldNumber = tag >> 3;
    const wireType = tag & 0x07;

    if (fieldNumber !== 1 || wireType !== 2) {
      offset = skipField(bytes, offset, wireType);
      continue;
    }

    const { value: length, nextOffset: afterLength } = readVarint(bytes, offset);
    offset = afterLength;
    const end = offset + length;

    if (end > bytes.length) {
      throw new Error('Media manifest entry exceeds buffer length.');
    }

    const entryBytes = bytes.subarray(offset, end);
    offset = end;

    const filename = parseBinaryMediaEntry(entryBytes);
    if (filename) {
      manifest[String(entryIndex)] = filename;
    }

    entryIndex += 1;
  }

  return manifest;
}

function parseBinaryMediaEntry(bytes: Uint8Array): string | null {
  let offset = 0;
  let filename: string | null = null;

  while (offset < bytes.length) {
    const { value: tag, nextOffset } = readVarint(bytes, offset);
    offset = nextOffset;

    if (tag === 0) {
      break;
    }

    const fieldNumber = tag >> 3;
    const wireType = tag & 0x07;

    if (fieldNumber === 1 && wireType === 2) {
      const { value: length, nextOffset: afterLength } = readVarint(bytes, offset);
      offset = afterLength;
      const end = offset + length;
      if (end > bytes.length) {
        throw new Error('Media manifest filename exceeds entry bounds.');
      }
      filename = decodeUtf8(bytes.subarray(offset, end));
      offset = end;
      continue;
    }

    offset = skipField(bytes, offset, wireType);
  }

  return filename;
}

function readVarint(bytes: Uint8Array, startOffset: number): { value: number; nextOffset: number } {
  let offset = startOffset;
  let shift = 0;
  let value = 0;

  while (offset < bytes.length) {
    const byte = bytes[offset];
    offset += 1;
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value, nextOffset: offset };
    }
    shift += 7;
    if (shift > 35) {
      throw new Error('Varint exceeds 5 bytes.');
    }
  }

  throw new Error('Unexpected end of buffer while reading varint.');
}

function skipField(bytes: Uint8Array, offset: number, wireType: number): number {
  switch (wireType) {
    case 0: {
      const { nextOffset } = readVarint(bytes, offset);
      return nextOffset;
    }
    case 1:
      return offset + 8;
    case 2: {
      const { value: length, nextOffset } = readVarint(bytes, offset);
      return nextOffset + length;
    }
    case 5:
      return offset + 4;
    default:
      throw new Error(`Unsupported wire type ${wireType} in media manifest.`);
  }
}

export async function loadMediaAssets(
  entries: ZipJsEntry[],
  manifest: MediaManifest,
  options: LoadMediaAssetsOptions = {}
): Promise<LoadMediaAssetsResult> {
  const assets: Record<string, MediaAsset> = {};
  const issues: string[] = [];
  const blobUrls: string[] = [];

  const createObjectURL =
    options.createObjectURL ??
    (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL.bind(URL) : undefined);

  const revokeObjectURL =
    options.revokeObjectURL ??
    (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function' ? URL.revokeObjectURL.bind(URL) : undefined);

  for (const [zipFilename, mediaName] of Object.entries(manifest)) {
    if (!mediaName) {
      continue;
    }

    const entry = entries.find((candidate) => candidate.filename === zipFilename);
    if (!entry || typeof entry.getData !== 'function') {
      issues.push(`Media file "${mediaName}" (entry ${zipFilename}) is missing from archive.`);
      continue;
    }

    let data: Uint8Array;
    try {
      const raw = await entry.getData(new Uint8ArrayWriter());
      data = ensureUint8Array(raw, zipFilename);
    } catch (error) {
      issues.push(`Failed to read media entry "${zipFilename}": ${(error as Error).message}`);
      continue;
    }

    if (data.byteLength === 0) {
      issues.push(`Media file "${mediaName}" is empty.`);
      continue;
    }

    if (isZstdPayload(data)) {
      try {
        // some media entries (mostly audio) ship zstd-wrapped to keep apkg size down
        data = await decompressZstdPayload(data);
      } catch (error) {
        issues.push(`Failed to decompress media file "${mediaName}": ${(error as Error).message}`);
        continue;
      }
    }

    const mimeType = getMimeType(mediaName);
    let blobUrl: string;

    if (createObjectURL) {
      const blob = new Blob([data], { type: mimeType });
      blobUrl = createObjectURL(blob);
      blobUrls.push(blobUrl);
    } else {
      blobUrl = toDataUrl(data, mimeType);
    }

    assets[mediaName] = {
      filename: mediaName,
      zipFilename,
      mimeType,
      size: data.byteLength,
      blobUrl,
    };
  }

  const cleanup = () => {
    if (!blobUrls.length || !revokeObjectURL) {
      return;
    }

    blobUrls.forEach((url) => {
      try {
        revokeObjectURL(url);
      } catch (error) {
        console.warn('[anki] Failed to revoke media blob URL:', error);
      }
    });
  };

  return { assets, issues, blobUrls, cleanup };
}

export function resolveCardMedia(
  card: AssembledCard,
  frontHtml: string,
  backHtml: string,
  assets: Record<string, MediaAsset>
): ResolveCardMediaResult {
  const referenced = new Set<string>();
  const missing = new Set<string>();
  const issues: string[] = [];

  const processSoundDirectives = (html: string): string => {
    return html.replace(/\[sound:([^\]]+)\]/gi, (match, rawFilename: string) => {
      const filename = rawFilename.trim();
      if (!filename) {
        return '';
      }

      const asset = assets[filename];
      if (!asset) {
        missing.add(filename);
        issues.push(`Card ${card.cardId} references missing media file "${filename}".`);
        return `<span data-missing-media="${escapeHtmlAttribute(filename)}">${filename}</span>`;
      }

      referenced.add(filename);
      if (isVideo(filename) || asset.mimeType.startsWith('video/')) {
        return `<video controls style="max-width:100%;height:auto;" src="${asset.blobUrl}" type="${asset.mimeType}">Your browser does not support the video tag.</video>`;
      }

      return `<audio controls style="width:100%;" src="${asset.blobUrl}" type="${asset.mimeType}">Your browser does not support the audio tag.</audio>`;
    });
  };

  let processedFront = processSoundDirectives(frontHtml);
  let processedBack = processSoundDirectives(backHtml);

  processedFront = replaceAttributeReferences(processedFront, assets, referenced, issues, card.cardId);
  processedBack = replaceAttributeReferences(processedBack, assets, referenced, issues, card.cardId);

  return {
    frontHtml: processedFront,
    backHtml: processedBack,
    referencedMedia: Array.from(referenced),
    missingMedia: Array.from(missing),
    issues,
  };
}

function replaceAttributeReferences(
  html: string,
  assets: Record<string, MediaAsset>,
  referenced: Set<string>,
  issues: string[],
  cardId: number
): string {
  const attributeWithQuotes = /\b(src|poster|href)\s*=\s*(['"])([^'"`]+)\2/g;
  const attributeWithBackticks = /\b(src|poster|href)\s*=\s*(`)([^`]+)\1/g;
  const setAttributePattern = /setAttribute\(\s*(['"`])(src|href|poster)\1\s*,\s*(['"`])([^'"`]+)\3\s*\)/g;
  const setAttributeBacktickPattern = /setAttribute\(\s*(`)(src|href|poster)\1\s*,\s*(`)([^`]+)\3\s*\)/g;
  const propertyPattern = /([A-Za-z0-9_$.[\]]+\s*\.\s*(?:src|href|poster)\s*=\s*)(['"`])([^'"`]+)\2/g;
  const propertyBacktickPattern = /([A-Za-z0-9_$.[\]]+\s*\.\s*(?:src|href|poster)\s*=\s*)(`)([^`]+)\2/g;

  const replaceValue = (value: string, attribute: string): string => {
    const asset = assets[value];
    if (!asset) {
      return value;
    }

    // switch html attributes to resolved blob urls so the viewer can play inline media
    referenced.add(asset.filename);
    return asset.blobUrl;
  };

  const replaceInMatch = (match: string, prefix: string, quote: string, value: string): string => {
    const replaced = replaceValue(value, prefix);
    return `${prefix}${quote}${replaced}${quote}`;
  };

  let output = html.replace(attributeWithQuotes, (match, attr: string, quote: string, value: string) =>
    replaceInMatch(match, `${attr}=`, quote, value)
  );

  output = output.replace(attributeWithBackticks, (match, attr: string, quote: string, value: string) =>
    replaceInMatch(match, `${attr}=`, quote, value)
  );

  output = output.replace(setAttributePattern, (match, quote1: string, attr: string, quote2: string, value: string) => {
    const replaced = replaceValue(value, attr);
    return `setAttribute(${quote1}${attr}${quote1}, ${quote2}${replaced}${quote2})`;
  });

  output = output.replace(setAttributeBacktickPattern, (match, quote1: string, attr: string, quote2: string, value: string) => {
    const replaced = replaceValue(value, attr);
    return `setAttribute(${quote1}${attr}${quote1}, ${quote2}${replaced}${quote2})`;
  });

  output = output.replace(propertyPattern, (match, prefix: string, quote: string, value: string) => {
    const replaced = replaceValue(value, 'property');
    return `${prefix}${quote}${replaced}${quote}`;
  });

  output = output.replace(propertyBacktickPattern, (match, prefix: string, quote: string, value: string) => {
    const replaced = replaceValue(value, 'property');
    return `${prefix}${quote}${replaced}${quote}`;
  });

  const danglingMatches = output.match(/\b(src|href|poster)\s*=\s*[^'"` >][^ >]*/g);
  if (danglingMatches) {
    danglingMatches.forEach((match) => {
      issues.push(`Card ${cardId} contains media reference that could not be resolved: ${match}`);
    });
  }

  return output;
}

function ensureUint8Array(data: unknown, filename: string): Uint8Array {
  if (data instanceof Uint8Array) {
    return data;
  }

  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }

  if (ArrayBuffer.isView(data)) {
    const view = data as ArrayBufferView;
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }

  if (Array.isArray(data)) {
    return new Uint8Array(data as number[]);
  }

  throw new Error(`Media entry "${filename}" did not return a Uint8Array payload.`);
}

function toDataUrl(data: Uint8Array, mimeType: string): string {
  if (typeof Buffer === 'function') {
    const base64 = Buffer.from(data).toString('base64');
    return `data:${mimeType};base64,${base64}`;
  }

  throw new Error('Unable to create blob or data URL for media asset; missing URL.createObjectURL and Buffer implementations.');
}

function escapeHtmlAttribute(value: string): string {
  return value.replace(/["&<>'`]/g, (char) => {
    switch (char) {
      case '"':
        return '&quot;';
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '\'':
        return '&#39;';
      case '`':
        return '&#96;';
      default:
        return char;
    }
  });
}

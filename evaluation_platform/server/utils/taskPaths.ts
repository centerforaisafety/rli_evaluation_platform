import path from 'node:path';

import config from '../config';


export const TASK_PATH_PREFIXES = ['/tasks/', '/task/', '/task', '/brief/', '/brief'];

export function sanitizeRequestedPath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    return null;
  }

  const normalized = rawPath.replace(/\\/g, '/');
  const matched = findSupportedPrefix(normalized);
  if (!matched) return null;

  const withoutPrefix = normalized.slice(matched.length).replace(/^\/+/, '');
  if (withoutPrefix.includes('..')) return null;
  return `${matched}${withoutPrefix}`;
}

export function findSupportedPrefix(requestedPath: string): string | undefined {
  return TASK_PATH_PREFIXES.find(prefix => requestedPath.startsWith(prefix));
}

export function mapPathToS3Key(requestedPath: string) {
  if (!config.s3) return null;

  const matchedPrefix = findSupportedPrefix(requestedPath);
  if (!matchedPrefix) return null;

  const relativePath = requestedPath.slice(matchedPrefix.length).replace(/^\/+/, '');
  return `${config.s3.tasksPrefix}${relativePath}`;
}

export function mapPathToLocalFile(requestedPath: string) {
  if (!config.publicPath) return null;

  const matchedPrefix = findSupportedPrefix(requestedPath);
  if (!matchedPrefix) return null;

  const sanitizedPath = requestedPath.replace(/^\/+/, '');
  return path.join(config.publicPath, sanitizedPath);
}


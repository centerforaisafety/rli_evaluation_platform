import { z } from 'zod/v4';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../config';
import crypto from "node:crypto";


const comparisonSchema = z.object({
  hash: z.string(),
  taskId: z.string(),
  leftOptionPath: z.string(),
  rightOptionPath: z.string(),
  leftModelName: z.string(),
  rightModelName: z.string(),
  isLeftAI: z.boolean(),
  isRightAI: z.boolean(),
  createdAt: z.iso.datetime()
});

export type Comparison = z.infer<typeof comparisonSchema>;

export async function getComparisons() {
  const comparisons: Comparison[] = [];
  if (!existsSync(config.comparisonsDir)) return comparisons;

  const files = (await readdir(config.comparisonsDir))
    .filter((file) => file.endsWith('.json') && file !== 'summary.json');
  
  for (const file of files) {
    const data = await getComparisonByFile(file);
    if (!data) continue; // TODO: mark invalid?
    comparisons.push(data);
  }

  // TODO: delete invalid comparisons?

  return comparisons;
}

export async function getComparisonByHash(hash: string) {
  return getComparisonByFile(`${hash}.json`);
}

async function getComparisonByFile(file: string) {
  try {
    const raw = await readFile(path.join(config.comparisonsDir, file), 'utf8');
    const { success, data } = await comparisonSchema.safeParseAsync(JSON.parse(raw));

    return success ? data : null;
  } catch (error) {
    return null;
  }
}

export function generateComparisonHash(taskId: string, optionA: string, optionB: string) {
  const data = `${taskId}:${optionA}:${optionB}`;
  return crypto.createHash('sha256').update(data).digest('hex').substring(0, 12);
}

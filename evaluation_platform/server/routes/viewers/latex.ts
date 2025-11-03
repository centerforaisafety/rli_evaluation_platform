import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { z } from 'zod/v4';

import config from '../../config';
import {
  getLatexCompiler,
  LatexCompilationError,
  LatexEngine,
  LatexEngineNotFoundError
} from '../../utils/latex';
import { mapPathToLocalFile, mapPathToS3Key, sanitizeRequestedPath } from '../../utils/taskPaths';
import { getAllKeysForPrefix, streamFileFromS3, streamToBuffer } from '../../utils/s3';


const router = Router();

const compileSchema = z.object({
  path: z.string(),
  engine: z.enum(['pdflatex', 'xelatex', 'lualatex', 'tectonic']).optional(),
});

router.post('/compile', async (req, res) => {
  const parsed = compileSchema.safeParse(req.body);
  if (!parsed.success) {
    return void res.status(400).json({ error: 'Invalid request body', details: parsed.error.flatten() });
  }

  const sanitizedPath = sanitizeRequestedPath(parsed.data.path);
  if (!sanitizedPath) {
    return void res.status(400).json({ error: 'Invalid or unsupported path' });
  }

  if (!sanitizedPath.toLowerCase().endsWith('.tex')) {
    return void res.status(400).json({ error: 'Requested file is not a .tex source file' });
  }

  try {
    const compiler = getLatexCompiler();
    let entryPath: string;
    let projectRoot: string;
    let cleanupDir: string | null = null;

    if (config.storageMode === 's3') {
      const s3Key = mapPathToS3Key(sanitizedPath);
      if (!s3Key) {
        return void res.status(404).json({ error: 'Unable to resolve requested file' });
      }

      const lastSlash = s3Key.lastIndexOf('/');
      const projectPrefix = lastSlash >= 0 ? s3Key.slice(0, lastSlash + 1) : '';
      const relativeEntry = lastSlash >= 0 ? s3Key.slice(lastSlash + 1) : s3Key;

      const objects = await getAllKeysForPrefix(projectPrefix);
      if (!objects || objects.length === 0) {
        return void res.status(404).json({ error: 'Source project not found in S3' });
      }

      cleanupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'latex-s3-'));

      for (const obj of objects) {
        const key = obj.Key;
        if (!key || key.endsWith('/')) continue;
        if (!key.startsWith(projectPrefix)) continue;

        const relativeKey = key.slice(projectPrefix.length);
        if (relativeKey.length === 0 || relativeKey.includes('..')) {
          console.warn(`Skipping suspicious S3 key: ${key}`);
          continue;
        }

        const localFilePath = path.join(cleanupDir, relativeKey);
        await fs.mkdir(path.dirname(localFilePath), { recursive: true });
        const stream = await streamFileFromS3(key);
        const buffer = await streamToBuffer(stream);
        await fs.writeFile(localFilePath, buffer);

        if (obj.LastModified instanceof Date) {
          const seconds = obj.LastModified.getTime() / 1000;
          await fs.utimes(localFilePath, seconds, seconds).catch(() => {});
        }
      }

      entryPath = path.join(cleanupDir, relativeEntry);
      projectRoot = cleanupDir;

      const exists = await fs.stat(entryPath).then(stat => stat.isFile()).catch(() => false);
      if (!exists) {
        await fs.rm(cleanupDir, { recursive: true, force: true });
        return void res.status(404).json({ error: 'Entry file not found in S3 project' });
      }

      try {
        const result = await compiler.compile({
          entryPath,
          projectRoot,
          engine: parsed.data.engine as LatexEngine | undefined,
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
        res.setHeader('X-Latex-Compile-Cache-Key', result.cacheKey);
        res.setHeader('X-Latex-Compile-Time', result.elapsedMs.toFixed(0));
        res.setHeader('X-Latex-Compile-Cache', result.fromCache ? 'hit' : 'miss');
        res.setHeader('X-Latex-Compile-Log-Length', result.log.length.toString());
        res.setHeader('X-Latex-Engine', result.engine);
        res.send(result.pdf);
      } finally {
        if (cleanupDir) {
          await fs.rm(cleanupDir, { recursive: true, force: true }).catch(() => {});
        }
      }

      return;
    }

    const absolutePath = mapPathToLocalFile(sanitizedPath);
    if (!absolutePath) {
      return void res.status(404).json({ error: 'Unable to resolve requested file' });
    }

    try {
      const stat = await fs.stat(absolutePath);
      if (!stat.isFile()) {
        return void res.status(400).json({ error: 'Requested path does not point to a file' });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return void res.status(404).json({ error: 'Source file not found' });
      }
      console.error('Failed to stat LaTeX file:', error);
      return void res.status(500).json({ error: 'Failed to inspect source file' });
    }

    projectRoot = path.dirname(absolutePath);
    entryPath = absolutePath;

    const { pdf, cacheKey, elapsedMs, log, fromCache, engine: engineUsed } = await compiler.compile({
      entryPath,
      projectRoot,
      engine: parsed.data.engine as LatexEngine | undefined,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    res.setHeader('X-Latex-Compile-Cache-Key', cacheKey);
    res.setHeader('X-Latex-Compile-Time', elapsedMs.toFixed(0));
    res.setHeader('X-Latex-Compile-Cache', fromCache ? 'hit' : 'miss');
    res.setHeader('X-Latex-Compile-Log-Length', log.length.toString());
    res.setHeader('X-Latex-Engine', engineUsed);
    res.send(pdf);
  } catch (error: unknown) {
    console.error('LaTeX compilation failed:', error);

    if (error instanceof LatexEngineNotFoundError) {
      return void res.status(500).json({
        error: `LaTeX engine "${error.engine}" is not available on the server`,
      });
    }

    if (error instanceof LatexCompilationError) {
      return void res.status(422).json({
        error: 'Failed to compile LaTeX project',
        engine: error.engine,
        log: truncateLog(error.log),
      });
    }

    const message = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({
      error: 'Failed to compile LaTeX project',
      message,
    });
  }
});

function truncateLog(log: string, limit = 8000) {
  if (log.length <= limit) return log;
  return `${log.slice(0, limit)}\n...\n[log truncated]`;
}

export default router;

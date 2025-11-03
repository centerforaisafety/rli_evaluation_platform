import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs/promises';

import config from '../../config';
import { streamFileFromS3, streamToBuffer } from '../../utils/s3';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const psdModule = require('psd');
const PSD: any = psdModule?.default ?? psdModule;

const router = Router();

router.get('/flatten', async (req, res) => {
  try {
    const rawPath = req.query.path;
    if (typeof rawPath !== 'string' || rawPath.length === 0) {
      return void res.status(400).json({ error: 'Missing path query parameter' });
    }

    console.log(`Flatten request for ${rawPath}`);

    const buffer = await loadPsdBuffer(rawPath);
    if (!buffer) {
      return void res.status(404).json({ error: 'PSD file not found' });
    }

    if (buffer.length === 0) {
      return void res.status(204).end();
    }

    const psd = new PSD(buffer);
    psd.parse();

    const image = psd.image;
    if (!image || typeof image.toPng !== 'function') {
      return void res.status(422).json({ error: 'Unable to rasterize PSD file' });
    }

    const png = image.toPng();
    if (!png?.pack) {
      return void res.status(422).json({ error: 'Unable to rasterize PSD file' });
    }

    const chunks: Buffer[] = [];
    png
      .pack()
      .on('data', (chunk: Buffer) => chunks.push(chunk))
      .on('error', (err: Error) => {
        console.error('Error generating PNG stream:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to rasterize PSD file' });
        } else {
          res.end();
        }
      })
      .on('end', () => {
        if (res.headersSent) return;
        res.setHeader('Content-Type', 'image/png');
        console.log(`Flatten successful for ${rawPath} (${buffer.length} bytes -> ${chunks.reduce((acc, chunk) => acc + chunk.length, 0)} bytes PNG)`);
        res.send(Buffer.concat(chunks));
      });
  } catch (error) {
    console.error('Error flattening PSD:', error);
    res.status(500).json({ error: 'Failed to flatten PSD file' });
  }
});

async function loadPsdBuffer(requestedPath: string): Promise<Buffer | null> {
  if (config.storageMode === 's3') {
    const key = mapPathToS3Key(requestedPath);
    if (!key) return null;

    const stream = await streamFileFromS3(key);
    return await streamToBuffer(stream);
  }

  const localPath = mapPathToLocalFile(requestedPath);
  if (!localPath) return null;

  try {
    return await fs.readFile(localPath);
  } catch {
    return null;
  }
}

const TASK_PATH_PREFIXES = ['/tasks/', '/task/', '/task', '/brief/', '/brief'];

function findSupportedPrefix(requestedPath: string): string | undefined {
  return TASK_PATH_PREFIXES.find(prefix => requestedPath.startsWith(prefix));
}

function mapPathToS3Key(requestedPath: string) {
  if (!config.s3) return null;

  const matchedPrefix = findSupportedPrefix(requestedPath);
  if (!matchedPrefix) return null;

  const relativePath = requestedPath.slice(matchedPrefix.length).replace(/^\/+/, '');
  return `${config.s3.tasksPrefix}${relativePath}`;
}

function mapPathToLocalFile(requestedPath: string) {
  if (!config.publicPath) return null;

  const matchedPrefix = findSupportedPrefix(requestedPath);
  if (!matchedPrefix) return null;

  const sanitizedPath = requestedPath.replace(/^\/+/, '');
  return path.join(config.publicPath, sanitizedPath);
}

export default router;

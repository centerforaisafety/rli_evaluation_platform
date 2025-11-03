import { Router } from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { writeFile, mkdir } from "node:fs/promises";
import mime from 'mime-types';

// Utils
import config from '../config';
import { streamFileFromS3, streamToString } from '../utils/s3';


const router = Router();

// Serve files from S3
router.get('/*', async (req, res) => {
  try {
    // Get the requested path
    // @ts-ignore
    const requestedPath = req.params[0];
    const s3Key = `${config.s3.tasksPrefix}${requestedPath}`;

    // Check if we should use cache (only if lazy loading is enabled)
    const cacheEnabled = config.lazyLoadingEnabled && config.cacheDir;
    if (cacheEnabled && !existsSync(config.cacheDir)) {
      await mkdir(config.cacheDir, { recursive: true });
    }
    const cachePath = path.join(config.cacheDir, config.s3.tasksPrefix, requestedPath);

    // If cache is enabled and file exists in cache, serve from cache
    if (cacheEnabled && existsSync(cachePath)) {
      console.log(`Serving from cache: ${requestedPath}`);
      return void res.sendFile(cachePath);
    }

    // Get file from S3
    const stream = await streamFileFromS3(s3Key);

    // Determine content type based on file extension
    const ext = path.extname(requestedPath).toLowerCase();

    // Handle Brotli-compressed files
    if (ext === '.br') {
      // Set Content-Encoding header for Brotli files
      res.setHeader('Content-Encoding', 'br');
      
      // Determine content type based on the original file extension (before .br)
      const originalPath = requestedPath.slice(0, -3); // Remove .br extension
      const originalExt = path.extname(originalPath).toLowerCase();
      
      if (originalExt === '.js') {
        res.setHeader('Content-Type', 'application/javascript');
      } else if (originalExt === '.wasm') {
        res.setHeader('Content-Type', 'application/wasm');
      } else if (originalExt === '.data' || originalExt === '') {
        res.setHeader('Content-Type', 'application/octet-stream');
      } else {
        const contentType = mime.lookup(originalExt) || 'application/octet-stream';
        res.setHeader('Content-Type', contentType);
      }
    } else {
      const contentType = mime.lookup(ext) || 'application/octet-stream';
      res.setHeader('Content-Type', contentType);
    }

    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    // For text files, we might want to process them (but not Brotli-compressed files)
    const textExtensions = ['.txt', '.md', '.js', '.jsx', '.ts', '.tsx', '.json', '.html', '.htm', '.css', '.xml', '.csv'];

    if (ext !== '.br' && textExtensions.includes(ext)) {
      const content = await streamToString(stream);

      // For HTML files, add base URL if needed
      if (ext === '.html' || ext === '.htm') {
        let modifiedContent = content;

        if (!content.includes('<base')) {
          // Use absolute URL for base href (including protocol and domain)
          // This is required because the HTML is loaded in an iframe with srcDoc (null origin)
          // Relative base hrefs don't work in iframes with null origin when using new URL()
          // URL-encode the path to handle spaces and special characters
          const dirPath = path.dirname(requestedPath);
          const encodedPath = dirPath.split('/').map(segment => encodeURIComponent(segment)).join('/');
          const baseUrl = `${config.baseUrl}/tasks/${encodedPath}/`;
          modifiedContent = modifiedContent.replace('<head>', `<head>\n<base href="${baseUrl}">`);
        }

        // Fix absolute paths that would bypass the base href
        // Convert paths like src="/assets/..." to src="assets/..." so they respect the base href
        // This regex matches src/href attributes with values starting with / but not //
        modifiedContent = modifiedContent.replace(
          /\b(src|href)=["']\/(?!\/)(.*?)["']/g,
          (match, attr, path) => `${attr}="${path}"`
        );

        // Fix Unity WebGL builds that reference .gz files when only uncompressed versions exist
        if (modifiedContent.includes('createUnityInstance') && modifiedContent.includes('.gz"')) {
          // Remove .gz extensions from Unity loader URLs
          modifiedContent = modifiedContent.replace(/\.data\.gz"/g, '.data"');
          modifiedContent = modifiedContent.replace(/\.framework\.js\.gz"/g, '.framework.js"');
          modifiedContent = modifiedContent.replace(/\.wasm\.gz"/g, '.wasm"');
        }

        res.send(modifiedContent);
      } else {
        res.send(content);
      }
    } else {
      for await (const chunk of stream) {
        res.write(chunk);
      }
      res.end();
    }

    // Cache the file if lazy loading/caching is enabled
    // if (cacheEnabled) {
    //   const cacheDir = path.dirname(cachePath);
    //   if (!existsSync(cacheDir)) {
    //     await mkdir(cacheDir, { recursive: true });
    //   }
    //   await writeFile(cachePath, buffer);
    //   console.log(`Cached file: ${requestedPath}`);
    // }
  } catch (error) {
    console.error('Error serving file from S3:', error);
    if (error && typeof error === 'object' && 'name' in error && error.name === 'NoSuchKey') {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.status(500).json({ error: 'Failed to retrieve file' });
  }
});

export default router;

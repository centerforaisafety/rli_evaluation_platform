import { Router } from 'express';
import path from 'node:path';

// Utils
import type { ComparisonResponse, Directory, File, FileNode } from './comparisons';
import {
  listDirectoryContents,
  streamFileFromS3,
  getAllKeysForPrefix,
  streamToString,
  generatePresignedUrlForKey
} from '../utils/s3';
import { getComparisonByHash, getComparisons } from '../utils/comparisons';
import { getEvaluatorNote } from '../utils/evaluatorNotes';
import config from '../config';


const router = Router();

// Get all comparisons
router.get('/', async (req, res) => {
  const comparisons = await getComparisons();
  res.json({ comparisons });
});

// Get comparison data by hash (S3 version)
router.get('/:hash', async (req, res) => {
  try {
    const { hash } = req.params;
    const comparison = await getComparisonByHash(hash);

    if (!comparison) {
      return void res.status(404).json({ error: 'Comparison not found' });
    }

    // Define S3 paths
    const taskPrefix = `${config.s3.tasksPrefix}${comparison.taskId}/`;

    // Check for brief materials in various possible locations
    const possibleBriefPrefixes = [
      `${taskPrefix}project/`,  // New RLI structure
      `${taskPrefix}brief/`,     // Old structure
      `${taskPrefix}task/`,
      `${taskPrefix}Task/`       // Handle capitalization variations
    ];

    // Handle brief content and files
    let briefContent = '';
    let briefFiles: FileNode[] = [];
    let briefPrefix = null;

    // Try each possible brief prefix until we find one that exists and has content
    for (const prefix of possibleBriefPrefixes) {
      try {
        // Test if this prefix exists and has content
        const contents = await listDirectoryContents(prefix);
        if (contents && contents.length > 0) {
          briefPrefix = prefix;
          console.log(`Found brief directory at: ${prefix}`);
          break;
        }
      } catch (error) {
        // This prefix doesn't exist, try the next one
        continue;
      }
    }
    
    if (briefPrefix) {
      try {
        // Try to get brief.md or brief.txt
        const briefMdKey = `${briefPrefix}brief.md`;
        const briefTxtKey = `${briefPrefix}brief.txt`;
        
        try {
          briefContent = await streamToString(await streamFileFromS3(briefMdKey));
        } catch (err) {
          // Try brief.txt if brief.md doesn't exist
          try {
            briefContent = await streamToString(await streamFileFromS3(briefTxtKey));
          } catch (err2) {
            // No brief file found, that's okay
          }
        }

        // Get other files in brief directory
        const allBriefFiles = await parseS3Directory(briefPrefix);
        briefFiles = allBriefFiles.filter(file => 
          file.name !== 'brief.txt' && file.name !== 'brief.md'
        );
      } catch (err) {
        if (err instanceof Error) console.log('Error reading brief directory:', err.message);
      }
    } else {
      console.log('No brief directory found in any expected location');
    }

    const [left, right, evaluatorNotes] = await Promise.all([
      parseS3Directory(`${taskPrefix}${comparison.leftOptionPath}/`),
      parseS3Directory(`${taskPrefix}${comparison.rightOptionPath}/`),
      // pull task guidance alongside file listings
      getEvaluatorNote(comparison.taskId)
    ]);

    // Return the comparison data
    res.json({
      comparison,
      left,
      right,
      brief: {
        content: briefContent,
        files: briefFiles,
        evaluatorNotes: evaluatorNotes ?? undefined
      }
    } satisfies ComparisonResponse);
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: 'Failed to load comparison data' });
  }
});

type IntermediateFileNode = IntermediateDirectory | File;

type IntermediateDirectory = Omit<Directory, 'children'> & {
  children: { [key: string]: IntermediateFileNode }
};

export async function parseS3Directory(prefix: string) {
  const objects = await getAllKeysForPrefix(prefix);

  // Build tree structure
  const tree: { [key: string]: IntermediateFileNode } = {};

  for (const file of objects) {
    const relativePath = file.Key?.slice(prefix.length);
    if (!relativePath) continue;

    const parts = relativePath.split('/').filter(p => p);
    if (parts.length === 0) continue;

    let current = tree;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!current[parts[i]]) {
        current[parts[i]] = {
          type: 'folder',
          name: parts[i],
          children: {}
        };
      }

      const node = current[parts[i]];
      if (node.type === 'file') continue;
      current = node.children;
    }

    // Add file info
    const url = `/tasks/${file.Key!.slice(config.s3.tasksPrefix.length)}`;
    const fileName = parts[parts.length - 1];
    current[fileName] = {
      type: 'file',
      name: fileName,
      url
    };

    // For HTML files, add base URL if not present
    if (file.Key!.endsWith('.html') || file.Key!.endsWith('.htm')) {
      const stream = await streamFileFromS3(file.Key!);
      let content = await streamToString(stream);

      if (!content.includes('<base')) {
        // Use absolute URL for base href (including protocol and domain)
        // This is required because the HTML is loaded in an iframe with srcDoc (null origin)
        // Relative base hrefs don't work in iframes with null origin when using new URL()
        // URL-encode the path to handle spaces and special characters
        const dirPath = path.dirname(file.Key!.substring(config.s3.tasksPrefix.length));
        const encodedPath = dirPath.split('/').map(segment => encodeURIComponent(segment)).join('/');
        const baseUrl = `${config.baseUrl}/tasks/${encodedPath}/`;
        content = content.replace('<head>', `<head>\n<base href="${baseUrl}">`);
      }

      // Fix Unity WebGL builds that reference .gz files when only uncompressed versions exist
      if (content.includes('createUnityInstance') && content.includes('.gz"')) {
        // Remove .gz extensions from Unity loader URLs
        content = content.replace(/\.data\.gz"/g, '.data"');
        content = content.replace(/\.framework\.js\.gz"/g, '.framework.js"');
        content = content.replace(/\.wasm\.gz"/g, '.wasm"');
      }

      current[fileName].content = content;
    } else if (
      /\.(mp4|m4v|mkv|webm|mov|avi|wmv|mp3|wav|ogg|aac|m4a|ppt|pptx|doc|docx|xls|xlsx|xlsm|jpg|jpeg|png|svg|webp|gif|bmp)/i.test(file.Key!)
    ) {
      // For potentially large files, stream them from S3 directly
      current[fileName].url = await generatePresignedUrlForKey(file.Key!);
    }
  }

  return treeToArray(tree);
}

function treeToArray(node: { [key: string]: IntermediateFileNode }): FileNode[] {
  return Object.values(node).map((d) => {
    if (d.type === 'file') return d;
    return { ...d, children: treeToArray(d.children) };
  })
}

export default router;

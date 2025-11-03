import { Router } from 'express';
import { z } from "zod/v4";
import path from 'node:path';
import fs from 'node:fs';

// Utils
import config from '../config';
import { getEvalResults } from '../utils/results';
import { Comparison, getComparisonByHash, getComparisons } from '../utils/comparisons';
import { getEvaluatorNote } from '../utils/evaluatorNotes';
import type { EvaluatorNote } from '../utils/evaluatorNotes';


const router = Router();

export type FileNode = File | Directory;

export type Directory = {
  name: string,
  type: 'folder',
  children: FileNode[]
}

export type File = {
  name: string,
  type: 'file',
  url: string,
  content?: string // Included for text files
}

export type ComparisonResponse = {
  comparison: Comparison,
  left: FileNode[],
  right: FileNode[],
  brief: {
    content: string,
    files: FileNode[],
    evaluatorNotes?: EvaluatorNote | null
  }
}

type IncompleteComparison = Comparison & {
  completed: number,
  remaining: number, // TODO: this is duplicated info
}

// Get all comparisons
router.get('/', async (req, res) => {
  const comparisons = await getComparisons();
  res.json({ comparisons });
});

const incompleteSchema = z.object({
  requiredCompletions: z.coerce.number().int().positive().default(1)
});

// Get incomplete comparisons (requires eval results to determine)
router.get('/incomplete', async (req, res) => {
  const { success, data, error } = await incompleteSchema.safeParseAsync(req.query);
  if (!success) {
    return void res.status(400).json({ error: error.message });
  }

  const requiredCount = data.requiredCompletions;

  // Get all comparisons
  const comparisons = await getComparisons();
  const results = await getEvalResults();

  // Filter comparisons to find incomplete ones
  const incomplete = comparisons
    .filter((c) => (results[c.hash] ?? 0) < requiredCount)
    .map((c) => ({
      ...c,
      completed: results[c.hash] ?? 0,
      remaining: requiredCount - (results[c.hash] ?? 0)
    } satisfies IncompleteComparison))
    .sort((a, b) => a.taskId.localeCompare(b.taskId));

  res.json({
    comparisons: incomplete,
    total: incomplete.length,
    requiredCompletions: requiredCount
  });
});

const linksSchema = z.object({
  requiredCompletions: z.coerce.number().int().positive().default(1),
  format: z.literal(['json', 'csv', 'txt']).default('json'),
  baseUrl: z.string().default('')
});

// Get comparison links for download
router.get('/links/:type', async (req, res) => {
  try {
    const { type } = req.params;
    const { success, data, error } = await linksSchema.safeParseAsync(req.query);
    if (!success) {
      return void res.status(400).json({ error: error.message });
    }

    const { requiredCompletions: requiredCount, format, baseUrl } = data;

    const comparisons = await getComparisons();
    const results = await getEvalResults();

    // Filter comparisons based on type
    const links = [];
    
    for (const comparison of comparisons) {
      const completionCount = results[comparison.hash] ?? 0;
      const isIncomplete = completionCount < requiredCount;

      // Filter based on type
      let includeComparison = false;

      switch (type) {
        case 'all':
          includeComparison = true;
          break;
        case 'incomplete':
          includeComparison = isIncomplete;
          break;
        case 'complete':
          includeComparison = !isIncomplete;
          break;
        case 'ai-vs-human':
          includeComparison = comparison.isLeftAI !== comparison.isRightAI;
          break;
        case 'incomplete-ai-vs-human':
          includeComparison = (comparison.isLeftAI !== comparison.isRightAI) && isIncomplete;
          break;
        default:
          return void res.status(400).json({
            error: 'Invalid type. Must be one of: all, incomplete, complete, ai-vs-human, incomplete-ai-vs-human'
          });
      }

      if (includeComparison) {
        const url = baseUrl ? `${baseUrl}/compare/${comparison.hash}` : `/compare/${comparison.hash}`;
        links.push({
          hash: comparison.hash,
          taskId: comparison.taskId,
          url,
          models: `${comparison.leftOptionPath} vs ${comparison.rightOptionPath}`,
          completionCount,
          remainingCount: requiredCount - completionCount,
          isComplete: !isIncomplete
        });
      }
    }

    // Sort by task ID for consistency
    links.sort((a, b) => a.taskId.localeCompare(b.taskId));

    // Return in requested format
    if (format === 'txt') {
      const urlList = links.map(link => link.url).join('\n');
      res.setHeader('Content-Type', 'text/plain');
      res.setHeader('Content-Disposition', `attachment; filename="${type}_comparison_links.txt"`);
      res.send(urlList);
    } else if (format === 'csv') {
      const csv = [
        'hash,taskId,url,models,completionCount,remainingCount,isComplete',
        ...links.map(link => 
          `${link.hash},${link.taskId},${link.url},"${link.models}",${link.completionCount},${link.remainingCount},${link.isComplete}`
        )
      ].join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${type}_comparison_links.csv"`);
      res.send(csv);
    } else {
      res.json({
        links,
        total: links.length,
        type,
        requiredCompletions: requiredCount
      });
    }
  } catch (error) {
    console.error('Error getting comparison links:', error);
    res.status(500).json({ error: 'Failed to get comparison links' });
  }
});

// Get comparison data by hash
router.get('/:hash', async (req, res) => {
  try {
    const { hash } = req.params;
    const comparison = await getComparisonByHash(hash);
    
    if (!comparison) {
      return void res.status(404).json({ error: 'Comparison not found' });
    }

    // Define paths
    const taskPath = path.join(config.tasksDir, comparison.taskId);
    const briefPath = path.join(taskPath, 'project');
    const leftPath = path.join(taskPath, comparison.leftOptionPath);
    const rightPath = path.join(taskPath, comparison.rightOptionPath);

    // Check if required directories exist
    if (!fs.existsSync(leftPath) || !fs.existsSync(rightPath)) {
      return void res.status(404).json({ error: 'Comparison data not found' });
    }

    // Handle brief content and files
    let briefContent = '';
    let briefFiles: FileNode[] = [];

    if (fs.existsSync(briefPath)) {
      // Read brief.txt if it exists
      const briefTxtPath = path.join(briefPath, 'brief.txt');
      const briefMdPath = path.join(briefPath, 'brief.md');
      
      if (fs.existsSync(briefTxtPath)) {
        briefContent = fs.readFileSync(briefTxtPath, 'utf-8');
      } else if (fs.existsSync(briefMdPath)) {
        briefContent = fs.readFileSync(briefMdPath, 'utf-8');
      }

      // Get other files in brief directory
      briefFiles = (await parseLocalDirectory(briefPath)).filter(file =>
        file.name !== 'brief.txt' && file.name !== 'brief.md'
      );
    }

    const [left, right, evaluatorNotes] = await Promise.all([
      parseLocalDirectory(leftPath),
      parseLocalDirectory(rightPath),
      // load optional evaluator guidance without blocking file traversal
      getEvaluatorNote(comparison.taskId)
    ])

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

async function parseLocalDirectory(folderPath: string): Promise<FileNode[]> {
  const items = fs.readdirSync(folderPath, { withFileTypes: true });

  return Promise.all(items.map(async (item) => {
    const itemPath = path.join(folderPath, item.name);
    // Create the URL path properly
    const relativePath = `/tasks/${path.relative(config.tasksDir, itemPath)}`;
    const cleanPath = relativePath.split(path.sep).join('/');

    const url = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;

    if (item.isDirectory()) {
      return {
        name: item.name,
        type: 'folder',
        children: await parseLocalDirectory(itemPath)
      };
    }

    let content = undefined;
    if (item.name.endsWith('.html') || item.name.endsWith('.htm')) {
      try {
        // For HTML files, make sure we load with a specific encoding
        content = fs.readFileSync(itemPath, 'utf-8');
        // Add base URL for resources if not present
        if (!content.includes('<base')) {
          // Use absolute URL for base href (including protocol and domain)
          // This is required because the HTML is loaded in an iframe with srcDoc (null origin)
          // Relative base hrefs don't work in iframes with null origin when using new URL()
          const relativePath = path.relative(config.tasksDir, path.dirname(itemPath));
          const baseUrl = `${config.baseUrl}/tasks/${relativePath.split(path.sep).join('/')}/`;
          content = content.replace('<head>', `<head>\n<base href="${baseUrl}">`);
        }

        // Fix Unity WebGL builds that reference .gz files when only uncompressed versions exist
        if (content.includes('createUnityInstance') && content.includes('.gz"')) {
          // Remove .gz extensions from Unity loader URLs
          content = content.replace(/\.data\.gz"/g, '.data"');
          content = content.replace(/\.framework\.js\.gz"/g, '.framework.js"');
          content = content.replace(/\.wasm\.gz"/g, '.wasm"');
        }
      } catch (err) {
        console.error(`Error reading file ${item.name}:`, err);
      }
    }

    return {
      name: item.name,
      type: 'file',
      url,
      ...(content ? { content } : {})
    };
  }));
}

export default router;

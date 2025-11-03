import { Router } from 'express';
import { z } from "zod/v4";
import path from 'node:path';
import fs from 'node:fs';

// Utils
import config from '../config';
import { getComparisonByHash } from '../utils/comparisons';
import { saveResult } from '../utils/results';


const router = Router();

const resultsSchema = z.object({
  userId: z.string(),
  comparisonId: z.string(),
  rating: z.literal(['worse', 'equal', 'better']),
  explanation: z.string()
});

export type ResultsPostParameters = z.infer<typeof resultsSchema>;

// Post evaluation result
router.post('/', async (req, res) => {
  try {
    // Validate required fields
    const { data, success, error } = await resultsSchema.safeParseAsync(req.body);
    if (!success) {
      console.log(error);
      return void res.status(400).json({ error: 'Missing required fields' });
    }

    const { userId, comparisonId, rating, explanation } = data;
    const comparison = await getComparisonByHash(comparisonId);

    // Check if comparison exists
    if (!comparison) {
      return void res.status(404).json({ error: 'Comparison not found' });
    }

    // Save result object
    await saveResult({
      userId,
      comparisonId,
      taskId: comparison.taskId,
      rating,
      explanation,
      ipAddress: req.ip || 'unknown',
      userAgent: req.headers['user-agent'] || 'unknown',
      timestamp: new Date().toISOString()
    });

    return void res.json({ success: true });
  } catch (error) {
    console.error('Error saving evaluation result:', error);
    return void res.status(500).json({ error: 'Failed to save evaluation' });
  }
});

// Get all results
router.get('/', (req, res) => {
  try {
    const resultsDir = config.resultsDir;
    const results = [];
    
    // Get task directories
    const taskDirs = fs.readdirSync(resultsDir, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);
    
    // Process each task directory
    for (const taskDir of taskDirs) {
      const taskPath = path.join(resultsDir, taskDir);
      const resultFiles = fs.readdirSync(taskPath)
        .filter(file => file.endsWith('.json'));
      
      // Add results from this task
      for (const file of resultFiles) {
        const filePath = path.join(taskPath, file);
        try {
          const fileContent = fs.readFileSync(filePath, 'utf8');
          const result = JSON.parse(fileContent);
          result.taskId = result.taskId || taskDir; // Ensure taskId is set
          results.push(result);
        } catch (err) {
          console.error(`Error reading result file ${filePath}:`, err);
        }
      }
    }
    
    // Also check for any results in the root directory (for backward compatibility)
    const rootResultFiles = fs.readdirSync(resultsDir)
      .filter(file => file.endsWith('.json'));
    
    for (const file of rootResultFiles) {
      const filePath = path.join(resultsDir, file);
      try {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        results.push(JSON.parse(fileContent));
      } catch (err) {
        console.error(`Error reading result file ${filePath}:`, err);
      }
    }

    return void res.json({ results });
  } catch (error) {
    console.error('Error getting results:', error);
    return void res.status(500).json({ error: 'Failed to get results' });
  }
});

export default router;

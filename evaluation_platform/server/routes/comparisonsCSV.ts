import { Router } from 'express';
import { readFile } from 'node:fs/promises';

// Utils
import type { ComparisonResponse } from './comparisons';
import { Comparison, generateComparisonHash } from '../utils/comparisons';
import { parseS3Directory } from './comparisonsS3';
import config from '../config';
import { getEvaluatorNote } from '../utils/evaluatorNotes';


const router = Router();
let comparisonMap: { [hash: string]: Comparison & { briefPath: string } } | null = null;

async function loadComparisonsCSV() {
  const raw = await readFile(config.comparisonsCSVPath!, 'utf8');
  const lines = raw.split('\n')
    .slice(1)
    .filter((l) => l)
    .map((l) => l.trim().split(','));

  const repetitionMap: { [idAgent: string]: [string, string] } = {};
  const res: { [hash: string]: Comparison & { briefPath: string } } = {};

  for (const [taskId, agent, repetition, aiPath, humanPath, briefPath] of lines) {
    if (repetitionMap[taskId]) {
      const [r, hash] = repetitionMap[taskId + agent];

      // If the previously parsed task had a later repetition, skip parsing this one.
      // Otherwise, delete the previous task in favor of the later repetition.
      if (r > repetition) continue;
      delete res[hash];
    }

    const hash = generateComparisonHash(taskId, agent, repetition);
    repetitionMap[taskId + agent] = [repetition, hash];

    res[hash] = {
      hash,
      taskId,
      leftModelName: 'human',
      rightModelName: agent,
      leftOptionPath: humanPath.slice(`s3://${config.s3.bucketName}/`.length),
      rightOptionPath: aiPath.slice(`s3://${config.s3.bucketName}/`.length),
      briefPath: briefPath.slice(`s3://${config.s3.bucketName}/`.length),
      isLeftAI: false,
      isRightAI: true,
      createdAt: repetition
    }
  }

  return res;
}

// Get all comparisons
router.get('/', async (req, res) => {
  if (!comparisonMap) {
    comparisonMap = await loadComparisonsCSV();
  }
  res.json({ comparisons: Object.values(comparisonMap) });
});

// Get comparison data by hash (S3 version)
router.get('/:hash', async (req, res) => {
  const { hash } = req.params;

  if (!comparisonMap) {
    comparisonMap = await loadComparisonsCSV();
  }
  const comparison = comparisonMap[hash];

  if (!comparison) {
    return void res.status(404).json({ error: 'Comparison not found' });
  }

  const [left, right, briefFiles, evaluatorNotes] = await Promise.all([
    parseS3Directory(comparison.leftOptionPath),
    parseS3Directory(comparison.rightOptionPath), // TODO: make consistent with other router?
    parseS3Directory(comparison.briefPath),
    // reuse the shared lookup so csv-backed tasks behave the same way
    getEvaluatorNote(comparison.taskId)
  ]);

  const brief = briefFiles.find((f) => f.name === 'brief.md')
    ?? briefFiles.find((f) => f.name === 'brief.txt');

  res.json({
    comparison,
    left,
    right,
    brief: {
      content: brief?.type === 'file' ? brief.content! : 'Missing brief content',
      files: briefFiles,
      evaluatorNotes: evaluatorNotes ?? undefined
    }
  } satisfies ComparisonResponse);
});

export default router;

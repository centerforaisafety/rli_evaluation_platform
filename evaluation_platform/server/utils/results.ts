import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import config from '../config';


type Result = {
  userId: string,
  comparisonId: string,
  taskId: string,
  rating: 'worse' | 'equal' | 'better',
  explanation: string,
  ipAddress: string,
  userAgent: string,
  timestamp: string
}

export async function saveResult(result: Result) {
  // Create task directory if it doesn't exist
  const taskDir = path.join(config.resultsDir, result.taskId);
  if (!existsSync(taskDir)) {
    await mkdir(taskDir, { recursive: true });
  }

  // Create unique filename using timestamp and userId
  const timestamp = new Date().getTime();
  const resultFilename = `${result.userId}_${result.comparisonId}_${timestamp}.json`;
  const resultPath = path.join(taskDir, resultFilename);

  await writeFile(resultPath, JSON.stringify(result, null, 2));
}

export async function getEvalResults() {
  const resultsByComparison: { [key: string]: number } = {};
  if (!existsSync(config.resultsDir)) return resultsByComparison;

  const tasks = (await readdir(config.resultsDir, { withFileTypes: true }))
    .filter((file) => file.isDirectory());

  for (const task of tasks) {
    const results = await readdir(path.join(config.resultsDir, task.name));

    // TODO: do we care about what the results are here?

    resultsByComparison[task.name] = results.length;
  }

  return resultsByComparison;
}

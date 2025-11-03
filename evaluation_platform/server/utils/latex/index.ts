import path from 'node:path';

import config from '../../config';
import { LatexCompiler } from './compiler';


const compiler = new LatexCompiler(path.join(config.cacheDir, 'latex'));

export function getLatexCompiler() {
  return compiler;
}

export * from './compiler';


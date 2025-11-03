import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { dir as makeTempDir } from 'tmp-promise';


export type LatexEngine = 'tectonic' | 'pdflatex' | 'xelatex' | 'lualatex';

export type CompileOptions = {
  entryPath: string;
  projectRoot: string;
  engine?: LatexEngine;
  timeoutMs?: number;
};

export type CompileResult = {
  pdf: Buffer;
  cacheKey: string;
  elapsedMs: number;
  log: string;
  fromCache: boolean;
  engine: LatexEngine;
};

type CachedPayload = {
  pdf: Buffer;
  elapsedMs: number;
  log: string;
};

type EngineRunResult = {
  stdout: string;
  stderr: string;
};

export class LatexEngineNotFoundError extends Error {
  constructor(public readonly engine: LatexEngine) {
    super(`LaTeX engine "${engine}" was not found on PATH`);
    this.name = 'LatexEngineNotFoundError';
  }
}

export class LatexCompilationError extends Error {
  constructor(
    public readonly engine: LatexEngine,
    public readonly log: string,
    message?: string
  ) {
    super(message ?? `LaTeX compilation failed using engine "${engine}"`);
    this.name = 'LatexCompilationError';
  }
}

/**
 * LatexCompiler orchestrates execution of LaTeX engines, caching compiled
 * artefacts and preventing redundant concurrent compilations.
 */
export class LatexCompiler {
  private readonly cacheDir: string;
  private readonly inFlight = new Map<string, Promise<CompileResult>>();

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
  }

  /**
   * Compile a LaTeX project, optionally preferring a specific engine.
   * Falls back to other engines when none is supplied or when the preferred
   * engine is unavailable.
   */
  async compile(options: CompileOptions): Promise<CompileResult> {
    const engines = this.getEnginesToTry(options.engine);
    let lastError: unknown = new Error('No LaTeX engine available');

    for (const engine of engines) {
      const cacheKey = await this.createProjectCacheKey(
        options.projectRoot,
        options.entryPath,
        engine
      );

      const cached = await this.tryReadCache(cacheKey);
      if (cached) {
        return {
          ...cached,
          cacheKey,
          fromCache: true,
          engine,
        };
      }

      const inProgress = this.inFlight.get(cacheKey);
      if (inProgress) {
        try {
          return await inProgress;
        } catch (error) {
          lastError = error;
          continue;
        }
      }

      const task = this.executeCompile({
        ...options,
        engine,
        cacheKey,
      }).finally(() => {
        this.inFlight.delete(cacheKey);
      });

      this.inFlight.set(cacheKey, task);

      try {
        return await task;
      } catch (error) {
        lastError = error;
        if (error instanceof LatexEngineNotFoundError) {
          continue;
        }
        throw error;
      }
    }

    throw lastError;
  }

  private getEnginesToTry(preferred?: LatexEngine): LatexEngine[] {
    if (preferred) {
      return [preferred];
    }
    return ['tectonic', 'xelatex', 'lualatex', 'pdflatex'];
  }

  private async executeCompile(options: {
    entryPath: string;
    projectRoot: string;
    engine: LatexEngine;
    timeoutMs?: number;
    cacheKey: string;
  }): Promise<CompileResult> {
    await this.ensureCacheDir();

    const { path: workspacePath, cleanup } = await this.createWorkspace(options.projectRoot);
    const entryFilename = path.basename(options.entryPath);
    await this.ensurePageColorInjection(workspacePath, entryFilename);

    const start = performance.now();
    try {
      const runResult = await this.runEngine({
        engine: options.engine,
        workingDirectory: workspacePath,
        entryFilename,
        timeoutMs: options.timeoutMs ?? 120_000,
      });

      const elapsedMs = performance.now() - start;

      const pdfPath = this.resolvePdfPath(workspacePath, entryFilename);
      const log = await this.collectLog(workspacePath, entryFilename, runResult);

      let pdf: Buffer;
      try {
        pdf = await fs.readFile(pdfPath);
      } catch (error) {
        throw new LatexCompilationError(
          options.engine,
          log,
          `Compiled PDF not found at ${pdfPath}: ${(error as Error).message}`
        );
      }

      await this.writeCache(options.cacheKey, pdf, log, elapsedMs, options.engine);

      return {
        pdf,
        cacheKey: options.cacheKey,
        elapsedMs,
        log,
        fromCache: false,
        engine: options.engine,
      };
    } finally {
      await cleanup().catch(async () => {
        await fs.rm(workspacePath, { recursive: true, force: true });
      });
    }
  }

  private async ensurePageColorInjection(workingDirectory: string, entryFilename: string) {
    try {
      const entryPath = path.join(workingDirectory, entryFilename);
      let source = await fs.readFile(entryPath, 'utf8');

      if (/\\pagecolor\b/.test(source)) return;

      const xcolorRegex = /\\usepackage(?:\[[^\]]*\])?\{xcolor\}/;
      const requireRegex = /\\RequirePackage\{xcolor\}/;
      const hasXcolor = xcolorRegex.test(source) || requireRegex.test(source);

      const pageColorSnippet = '\\pagecolor{white}\n\\color{black}\n';

      if (hasXcolor) {
        const match = xcolorRegex.exec(source) ?? requireRegex.exec(source);
        if (match) {
          const insertPos = (match.index ?? 0) + match[0].length;
          source = source.slice(0, insertPos) + '\n' + pageColorSnippet + source.slice(insertPos);
        } else {
          source = pageColorSnippet + source;
        }
      } else {
        const documentclassMatch = source.match(/^[ \t]*\\documentclass[^\n]*\n/m);
        const injection = '\\usepackage{xcolor}\n' + pageColorSnippet;
        if (documentclassMatch) {
          const idx = documentclassMatch.index ?? 0;
          const insertPos = idx + documentclassMatch[0].length;
          source = source.slice(0, insertPos) + injection + source.slice(insertPos);
        } else {
          source = injection + source;
        }
      }

      await fs.writeFile(entryPath, source, 'utf8');
    } catch (error) {
      console.warn('Unable to inject page color for LaTeX entry:', error);
    }
  }

  private resolvePdfPath(workingDirectory: string, entryFilename: string) {
    const parsed = path.parse(entryFilename);
    return path.join(workingDirectory, `${parsed.name}.pdf`);
  }

  private async runEngine(options: {
    engine: LatexEngine;
    workingDirectory: string;
    entryFilename: string;
    timeoutMs: number;
  }): Promise<EngineRunResult> {
    const command = this.commandForEngine(options.engine);
    const args = this.argsForEngine(options.engine, options.entryFilename);

    return await this.spawnProcess({
      command,
      args,
      cwd: options.workingDirectory,
      timeoutMs: options.timeoutMs,
      engine: options.engine,
    });
  }

  private commandForEngine(engine: LatexEngine): string {
    switch (engine) {
      case 'tectonic':
        return 'tectonic';
      case 'pdflatex':
        return 'pdflatex';
      case 'xelatex':
        return 'xelatex';
      case 'lualatex':
        return 'lualatex';
      default:
        return engine;
    }
  }

  private argsForEngine(engine: LatexEngine, entryFilename: string): string[] {
    switch (engine) {
      case 'tectonic':
        return ['--keep-logs', '--synctex=none', entryFilename];
      case 'xelatex':
      case 'lualatex':
      case 'pdflatex':
      default:
        return ['-interaction=nonstopmode', '-halt-on-error', entryFilename];
    }
  }

  private async spawnProcess(options: {
    command: string;
    args: string[];
    cwd: string;
    timeoutMs: number;
    engine: LatexEngine;
  }): Promise<EngineRunResult> {
    return await new Promise<EngineRunResult>((resolve, reject) => {
      const env = { ...process.env };
      if (options.engine === 'tectonic') {
        env.TEXMF_CACHE = this.getTectonicCacheDir();
      }

      const child = spawn(options.command, options.args, {
        cwd: options.cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';

      const timeout = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new LatexCompilationError(
          options.engine,
          `${stdout}\n${stderr}`,
          `LaTeX engine "${options.command}" timed out after ${options.timeoutMs} ms`
        ));
      }, options.timeoutMs);

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');

      child.stdout.on('data', (chunk) => {
        stdout += chunk;
      });

      child.stderr.on('data', (chunk) => {
        stderr += chunk;
      });

      child.on('error', (error: NodeJS.ErrnoException) => {
        clearTimeout(timeout);
        if (error.code === 'ENOENT') {
          reject(new LatexEngineNotFoundError(options.engine));
        } else {
          reject(new LatexCompilationError(options.engine, `${stdout}\n${stderr}`, error.message));
        }
      });

      child.on('close', (code) => {
        clearTimeout(timeout);
        if (code === 0) {
          resolve({ stdout, stderr });
        } else {
          reject(new LatexCompilationError(
            options.engine,
            `${stdout}\n${stderr}`,
            `LaTeX engine "${options.command}" exited with code ${code}`
          ));
        }
      });
    });
  }

  private async collectLog(
    workingDirectory: string,
    entryFilename: string,
    runResult: EngineRunResult
  ): Promise<string> {
    const parsed = path.parse(entryFilename);
    const logPath = path.join(workingDirectory, `${parsed.name}.log`);

    try {
      const log = await fs.readFile(logPath, 'utf8');
      return log;
    } catch {
      const combined = `${runResult.stdout}\n${runResult.stderr}`.trim();
      return combined.length > 0 ? combined : 'No log output captured';
    }
  }

  private async ensureCacheDir() {
    await fs.mkdir(this.cacheDir, { recursive: true });
    await fs.mkdir(path.join(this.cacheDir, 'artifacts'), { recursive: true });
    await fs.mkdir(this.getTectonicCacheDir(), { recursive: true });
  }

  private getTectonicCacheDir() {
    return path.join(this.cacheDir, 'tectonic-cache');
  }

  private async createWorkspace(sourceDir: string): Promise<{ path: string; cleanup: () => Promise<void> }> {
    const tmp = await makeTempDir({ prefix: 'latex-', unsafeCleanup: true });
    await fs.cp(sourceDir, tmp.path, { recursive: true });

    const cleanup = async () => {
      await tmp.cleanup();
    };

    return { path: tmp.path, cleanup };
  }

  private async createProjectCacheKey(rootDir: string, entryPath: string, engine: LatexEngine): Promise<string> {
    const hash = createHash('sha1');
    hash.update(engine);
    hash.update(path.relative(rootDir, entryPath));

    await this.walkFiles(rootDir, async (file) => {
      const stat = await fs.stat(file);
      hash.update(path.relative(rootDir, file));
      hash.update(stat.size.toString());
      hash.update(stat.mtimeMs.toString());
    });

    return hash.digest('hex');
  }

  private async walkFiles(dir: string, visitor: (filePath: string) => Promise<void>) {
    const stack: string[] = [dir];

    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) continue;

      const entries = await fs.readdir(current, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));

      for (const entry of entries) {
        const fullPath = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(fullPath);
        } else if (entry.isFile()) {
          await visitor(fullPath);
        }
      }
    }
  }

  private async tryReadCache(cacheKey: string): Promise<CachedPayload | null> {
    try {
      const artifactPath = path.join(this.cacheDir, 'artifacts', `${cacheKey}.pdf`);
      const metaPath = path.join(this.cacheDir, 'artifacts', `${cacheKey}.json`);

      const [pdf, metaRaw] = await Promise.all([
        fs.readFile(artifactPath),
        fs.readFile(metaPath, 'utf8'),
      ]);

      const meta = JSON.parse(metaRaw) as { elapsedMs: number; log: string };

      return {
        pdf,
        elapsedMs: meta.elapsedMs,
        log: meta.log,
      };
    } catch {
      return null;
    }
  }

  private async writeCache(
    cacheKey: string,
    pdf: Buffer,
    log: string,
    elapsedMs: number,
    engine: LatexEngine
  ) {
    const artifactPath = path.join(this.cacheDir, 'artifacts', `${cacheKey}.pdf`);
    const metaPath = path.join(this.cacheDir, 'artifacts', `${cacheKey}.json`);

    await Promise.all([
      fs.writeFile(artifactPath, pdf),
      fs.writeFile(metaPath, JSON.stringify({ elapsedMs, log, engine }, null, 2), 'utf8'),
    ]);
  }
}

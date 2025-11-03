import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Components
import ViewerContainer from '@/components/viewers/ViewerContainer';
import SyntaxHighlighter from '@/components/SyntaxHighlighter';

// Utils
import type { DefaultViewerProps } from '@/components/viewers/FallbackViewer';
import { useViewerRegistry } from '@/utils/ViewerContext';
import { useTextFileContent } from '@/hooks/useFileContent';

type ViewerMode = 'rendered' | 'source';

type PersistedState = {
  mode: ViewerMode;
  pdfUrl: string | null;
  cacheKey: string | null;
  lastElapsedMs: number | null;
  lastSourceSignature: string | null;
  lastCompiledAt: number | null;
  engine: string | null;
};

type UiState = {
  loading: boolean;
  error: string | null;
  cacheHit: boolean | null;
  logLength: number | null;
};

const defaultPersistedState: PersistedState = {
  mode: 'rendered',
  pdfUrl: null,
  cacheKey: null,
  lastElapsedMs: null,
  lastSourceSignature: null,
  lastCompiledAt: null,
  engine: null,
};

const compileEndpoint = '/api/viewers/latex/compile';

/**
 * LatexViewer renders LaTeX sources by requesting server-side compilation and
 * providing a toggle between rendered PDF and source code views.
 */
export default function LatexViewer({ file, viewerId, active }: DefaultViewerProps) {
  const id = viewerId ?? `latex-${file?.url ?? file?.name ?? 'unknown'}`;
  const viewerRegistry = useViewerRegistry();

  const persistedFromRegistry = viewerRegistry.register(id, defaultPersistedState) as PersistedState;
  const [persistedState, setPersistedStateRaw] = useState<PersistedState>({ ...defaultPersistedState, ...persistedFromRegistry });
  const [uiState, setUiState] = useState<UiState>({
    loading: false,
    error: null,
    cacheHit: null,
    logLength: null,
  });

  const pdfUrlRef = useRef<string | null>(persistedState.pdfUrl);
  const abortController = useRef<AbortController | null>(null);

  const signature = useMemo(() => {
    const name = file?.name ?? 'unknown';
    const url = file?.url ?? name;
    return `${url}::${name}`;
  }, [file?.name, file?.url]);

  const setPersistedState = useCallback((updater: ((prev: PersistedState) => PersistedState) | PersistedState) => {
    setPersistedStateRaw(prev => {
      const next = typeof updater === 'function' ? (updater as (prev: PersistedState) => PersistedState)(prev) : updater;
      if (prev.pdfUrl && prev.pdfUrl !== next.pdfUrl) {
        URL.revokeObjectURL(prev.pdfUrl);
      }
      viewerRegistry.updateState(id, next);
      pdfUrlRef.current = next.pdfUrl;
      return next;
    });
  }, [id, viewerRegistry]);

  useEffect(() => {
    return () => {
      abortController.current?.abort();
      if (pdfUrlRef.current) {
        URL.revokeObjectURL(pdfUrlRef.current);
        pdfUrlRef.current = null;
      }
    };
  }, []);

  const { content: sourceContent, loading: loadingSource, error: sourceError } = useTextFileContent(file);

  const compile = useCallback(async (force = false) => {
    if (!file?.url) return;

    const alreadyCompiled = persistedState.lastSourceSignature === signature && persistedState.pdfUrl;
    if (!force && alreadyCompiled) return;

    abortController.current?.abort();
    const controller = new AbortController();
    abortController.current = controller;

    setUiState(prev => ({
      ...prev,
      loading: true,
      error: null,
    }));

    try {
      const response = await fetch(compileEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          path: file.url,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `${response.status} ${response.statusText}`;
        try {
          const data = await response.json();
          if (data?.error) {
            message = `${data.error}${data.message ? `: ${data.message}` : ''}`;
          }
        } catch {
          // Ignore JSON parse failures; fall back to status text
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      const pdfUrl = URL.createObjectURL(blob);

      const headerCache = response.headers.get('X-Latex-Compile-Cache');
      const elapsedHeader = response.headers.get('X-Latex-Compile-Time');
      const cacheKey = response.headers.get('X-Latex-Compile-Cache-Key');
      const logLengthHeader = response.headers.get('X-Latex-Compile-Log-Length');

      const elapsed = elapsedHeader ? Number.parseFloat(elapsedHeader) : null;
      const logLength = logLengthHeader ? Number.parseInt(logLengthHeader, 10) : null;

      const engine = response.headers.get('X-Latex-Engine');

      setPersistedState(prev => ({
        ...prev,
        pdfUrl,
        cacheKey: cacheKey ?? prev.cacheKey,
        lastElapsedMs: elapsed ?? prev.lastElapsedMs,
        lastSourceSignature: signature,
        lastCompiledAt: Date.now(),
        engine: engine ?? prev.engine,
      }));

      setUiState(prev => ({
        ...prev,
        loading: false,
        error: null,
        cacheHit: headerCache === 'hit',
        logLength,
      }));
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        return;
      }

      const message = error instanceof Error ? error.message : 'Failed to compile LaTeX source';
      setUiState(prev => ({
        ...prev,
        loading: false,
        error: message,
      }));
    }
  }, [file?.url, persistedState.lastSourceSignature, persistedState.pdfUrl, setPersistedState, signature]);

  useEffect(() => {
    if (!active) return;
    void compile(false);
  }, [active, compile, signature]);

  const handleToggleMode = () => {
    setPersistedState(prev => ({
      ...prev,
      mode: prev.mode === 'rendered' ? 'source' : 'rendered',
    }));
  };

  const handleRecompile = () => {
    void compile(true);
  };

  const showFatalError = !persistedState.pdfUrl && !!uiState.error;

  const viewerControls = (
    <>
      <button
        onClick={handleToggleMode}
        className="cursor-pointer px-2 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs"
      >
        {persistedState.mode === 'rendered' ? 'Show Source' : 'Show Rendered'}
      </button>
      <button
        onClick={handleRecompile}
        className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs disabled:opacity-60"
        disabled={uiState.loading}
      >
        {uiState.loading ? 'Compiling…' : 'Recompile'}
      </button>
    </>
  );

  return (
    <ViewerContainer
      title={file.name}
      loading={(uiState.loading && !persistedState.pdfUrl) || (loadingSource && !sourceContent)}
      error={showFatalError ? uiState.error : sourceError}
      controls={viewerControls}
      errorTitle="LaTeX Viewer Error"
    >
      <div className="flex flex-col h-full overflow-hidden bg-gray-100">
        {uiState.error && !showFatalError && (
          <div className="px-3 py-2 text-xs text-red-600 bg-red-50 border-b border-red-200">
            {uiState.error}
          </div>
        )}
        <div className="flex-1 min-h-0">
          {persistedState.mode === 'source' || !persistedState.pdfUrl ? (
            <SyntaxHighlighter
              style={{ height: '100%', width: '100%', fontSize: 'var(--text-sm)', lineHeight: 'var(--tw-leading, var(--text-sm--line-height))' }}
              language="tex"
            >
              {sourceContent ?? ''}
            </SyntaxHighlighter>
          ) : (
            <iframe
              src={persistedState.pdfUrl}
              title={`${file.name} compiled PDF`}
              className="w-full h-full border-none bg-white"
            />
          )}
        </div>
      </div>
    </ViewerContainer>
  );
}

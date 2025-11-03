import { useRef, useEffect, useState, memo, useCallback, startTransition } from 'react';
import Psd, { Layer, NodeChild } from "@webtoon/psd";
import { useFreeTransform } from "@ky28059/react-free-transform";

// Components
import ViewerContainer from '@/components/viewers/ViewerContainer';
import DownloadButton from '@/components/DownloadButton';

// Utils
import type { DefaultViewerProps } from '@/components/viewers/FallbackViewer';
import type { File } from '@server/routes/comparisons';
import { useFileContent } from '@/hooks/useFileContent';

// Icons
import { LucideEye, LucideFolder, LucideMenu, LucideSquare } from 'lucide-react';


/**
 * PsdViewer Component
 *
 * A viewer for Adobe Photoshop files.
 */
export default function PsdViewer({ file, viewerId }: DefaultViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const generatedViewerId = `text-${file?.name || 'unknown'}-${file?.url || ''}`;
  const actualViewerId = viewerId || generatedViewerId;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { content, loading, error: loadError } = useFileContent(file, arrayBufferStrategy);

  const [parsed, setParsed] = useState<Psd | null>(null);
  const [hidden, setHidden] = useState<{ [path: string]: boolean }>({});
  const [error, setError] = useState<string | null>(null);
  const [flattenedUrl, setFlattenedUrl] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [isEmptyFile, setIsEmptyFile] = useState(false);

  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    return () => {
      if (flattenedUrl) {
        URL.revokeObjectURL(flattenedUrl);
      }
    };
  }, [flattenedUrl]);

  // Parse PSD and hidden paths on content load
  useEffect(() => {
    if (!content) return;

    setParsed(null);
    setHidden({});
    setError(null);
    setFlattenedUrl(null);
    setFallbackNotice(null);
    setIsEmptyFile(false);

    if (!(content instanceof ArrayBuffer)) {
      setError('Unsupported PSD content format');
      return;
    }

    const buffer = content as ArrayBuffer;

    const run = async () => {
      try {
        const parsed = Psd.parse(buffer);
        setParsed(parsed);

        const hidden = {} as { [path: string]: boolean };
        for (const n of parsed.children) {
          initializeHiddenPaths(hidden, n);
        }
        setHidden(hidden);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        const fallback = file ? await fetchFlattenedImage(file) : null;
        if (fallback) {
          setIsEmptyFile(fallback.empty);
          setFlattenedUrl(fallback.objectUrl);
          setFallbackNotice(fallback.message);
          return;
        }

        setError(`Error parsing PSD file: ${message}`);
      }
    };

    void run();
  }, [content, file]);

  const setPathHidden = useCallback((path: string, h: boolean) => {
    startTransition(() => {
      setHidden((hidden) => {
        hidden[path] = h;
        return { ...hidden };
      })
    })
  }, [])

  // Render the PSD on parse and canvas load
  useEffect(() => {
    async function renderPsd() {
      if (!parsed) return;
      if (!canvasRef.current) return;

      const context = canvasRef.current.getContext("2d");
      if (!context) return;

      canvasRef.current.width = parsed.width;
      canvasRef.current.height = parsed.height;
      context.clearRect(0, 0, parsed.width, parsed.height);

      // Traverse children from right to left, because we need to render from bottom up
      for (const n of parsed.children.toReversed()) {
        await renderNodeToCanvas(context, n, hidden);
      }
    }
    void renderPsd();
  }, [parsed, hidden, canvasRef.current]);

  // Transform controls
  const { register, transform } = useFreeTransform();

  const showFallback = !parsed && (!!flattenedUrl || isEmptyFile);
  const viewerError = loadError ?? (showFallback ? null : error);

  const viewerControls = (
    <DownloadButton
      href={file.url}
      name={file.name}
      className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs"
    >
      Download file
    </DownloadButton>
  );

  const errorDownloadUI = (
    <DownloadButton
      href={file.url}
      name={file.name}
      className="cursor-pointer px-3 py-1.5 bg-secondary text-white rounded hover:bg-secondary-hover text-sm"
    >
      Download file
    </DownloadButton>
  )

  return (
    <ViewerContainer
      title={file.name}
      loading={loading}
      error={viewerError}
      contentRef={containerRef}
      controls={viewerControls}
      errorTitle="PSD Viewer Error"
      errorUI={errorDownloadUI}
    >
      {showFallback ? (
        <div
          className="relative flex h-full w-full items-center justify-center overflow-hidden touch-none"
          ref={register}
        >
          <div className="flex max-h-full max-w-full flex-col items-center gap-3 overflow-auto p-4 text-center">
            {fallbackNotice && (
              <p className="text-sm text-black/80 max-w-xl">
                {fallbackNotice}
              </p>
            )}
            {!isEmptyFile && flattenedUrl && (
              <img
                src={flattenedUrl}
                alt={`${file.name} flattened preview`}
                className="max-h-full max-w-full rounded border border-black/10 bg-white/70 p-2 object-contain"
                draggable={false}
                onDragStart={(event) => event.preventDefault()}
                style={{ transform }}
              />
            )}
          </div>
        </div>
      ) : (
        <div className="flex h-full">
          <div
            className="relative flex items-center justify-center w-full overflow-hidden touch-none"
            ref={register}
          >
            <canvas
              className="max-w-[90%] max-h-[90%]"
              ref={canvasRef}
              style={{ transform }}
            />
            {parsed && (
              <p className="text-xs font-medium text-white bg-black/50 px-1 py-0.5 rounded absolute right-4 bottom-3">
                {parsed.width} × {parsed.height}
              </p>
            )}
          </div>

          <aside
            className="text-sm flex-none border-l border-black/10 bg-[#f0f0f0] transition-[width] duration-200 overflow-x-hidden"
            style={{ width: expanded ? '20rem' : '2rem' }}
          >
            <div className="relative w-80 overflow-y-auto">
              <div className="flex items-center bg-neutral-300 font-semibold pr-3 py-0.5 sticky top-0 z-10">
                <button
                  className="cursor-pointer px-2 py-1"
                  onClick={() => setExpanded(!expanded)}
                >
                  <LucideMenu className="size-4" />
                </button>

                <h2 className="pb-0.5">Layers</h2>
              </div>

              <div
                className="divide-y divide-black/20"
                hidden={!expanded}
              >
                {parsed?.children.map((p, i) => (
                  <MemoizedPsdNode
                    node={p}
                    parsed={parsed}
                    hidden={hidden}
                    setPathHidden={setPathHidden}
                    key={p.name + i}
                  />
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </ViewerContainer>
  );
}

type PsdNodeProps = {
  node: NodeChild,
  parsed: Psd,
  hidden: { [path: string]: boolean },
  setPathHidden: (path: string, h: boolean) => void,
  path?: string
}
function PsdNode(props: PsdNodeProps) {
  const currPath = `${props.path ?? ''}/${getIdentifier(props.node)}`;

  // Scale width and height such that the max width / height does not exceed 48px
  const scale = Math.max(props.parsed.width, props.parsed.height);

  // Renders a canvas preview for the current layer
  async function renderLayerPreview(c: HTMLCanvasElement | null, node: Layer) {
    if (!c) return;

    const context = c.getContext('2d');
    if (!context) return;

    const data = await node.composite();
    const clamped = data instanceof Uint8ClampedArray ? data : new Uint8ClampedArray(data);
    const imageData = new ImageData(
      clamped,
      node.width,
      node.height
    );

    // Scale canvas so that the drawn preview is proportional to how it is rendered on the full-size canvas
    context.reset();
    context.scale(c.width / props.parsed.width, c.height / props.parsed.height);

    const tmp = new OffscreenCanvas(node.width, node.height);
    tmp.getContext('2d')!.putImageData(imageData, 0, 0);
    context.drawImage(tmp, node.left, node.top);
  }

  if (props.node.type === 'Layer') return (
    <button
      className="cursor-pointer w-full text-left flex items-center gap-2 px-3 py-0.5 hover:bg-black/10 transition duration-100"
      onClick={() => props.setPathHidden(currPath, !props.hidden[currPath])}
    >
      {props.hidden[currPath] ? (
        <LucideSquare className="flex-none opacity-25 w-5 h-4" />
      ) : (
        <LucideEye className="flex-none opacity-75 size-5" />
      )}
      <canvas
        className="outline outline-black/20 bg-[url('/transparent-grid.jpg')] bg-cover"
        style={{
          width: 48 * (props.parsed.width / scale),
          height: 48 * (props.parsed.height / scale)
        }}
        ref={(c) => void renderLayerPreview(c, props.node as Layer)}
      />
      <span className="min-w-0 break-words">
        {props.node.name}
      </span>
    </button>
  )

  return (
    <div>
      <button
        className="w-full flex items-center gap-2 px-3 py-0.5 hover:bg-black/10 transition duration-100"
        // TODO: onclick? determine group visibility?
      >
        <LucideFolder className="flex-none opacity-75 w-5 h-4" />
        {props.node.name}
      </button>

      <div className="pl-3 divide-y divide-black/15">
        {props.node.children.map((p) => (
          <PsdNode
            node={p}
            parsed={props.parsed}
            path={currPath}
            hidden={props.hidden}
            setPathHidden={props.setPathHidden}
            key={`${currPath}/${getIdentifier(p)}`}
          />
        ))}
      </div>
    </div>
  )
}

const MemoizedPsdNode = memo(PsdNode);

function getIdentifier(node: NodeChild) {
  return node.additionalProperties?.lyid?.value ?? node.name;
}

function initializeHiddenPaths(ret: { [path: string]: boolean }, node: NodeChild, path: string = '') {
  const currPath = `${path}/${getIdentifier(node)}`;

  if (node.type === 'Group') {
    for (const n of node.children) {
      initializeHiddenPaths(ret, n, currPath);
    }
    return;
  }

  ret[currPath] = node.isHidden;
}

async function renderNodeToCanvas(
  context: CanvasRenderingContext2D,
  node: NodeChild,
  hidden: { [path: string]: boolean },
  path: string = ''
) {
  const currPath = `${path}/${getIdentifier(node)}`;

  if (node.type === 'Group') {
    // Traverse children from right to left, because we need to render from bottom up
    for (const n of node.children.toReversed()) {
      await renderNodeToCanvas(context, n, hidden, currPath);
    }
    return;
  }

  // Don't render hidden layers
  if (hidden[currPath]) return;

  const data = await node.composite();
  const clamped = data instanceof Uint8ClampedArray ? data : new Uint8ClampedArray(data);
  const imageData = new ImageData(
    clamped,
    node.width,
    node.height
  );

  // Workaround to support canvas "layering":
  const tmp = new OffscreenCanvas(node.width, node.height);
  tmp.getContext('2d')!.putImageData(imageData, 0, 0);
  context.drawImage(tmp, node.left, node.top);
}

type FlattenResult = {
  objectUrl: string | null;
  message: string;
  empty: boolean;
};

async function fetchFlattenedImage(file: File): Promise<FlattenResult | null> {
  if (!file.url || !file.url.startsWith('/')) return null;

  try {
    const response = await fetch(`/api/viewers/psd/flatten?path=${encodeURIComponent(file.url)}`, { cache: 'no-store' });

    if (response.status === 204) {
      return {
        objectUrl: null,
        message: 'This PSD file appears to be empty; no data was received from storage.',
        empty: true
      };
    }

    if (response.status === 304) {
      return null;
    }

    if (!response.ok) {
      console.warn(`PSD flatten fallback failed for ${file.url}: ${response.status} ${response.statusText}`);
      return null;
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    return {
      objectUrl,
      message: 'Layer data could not be read, so this PSD has been flattened. Use the mouse wheel to zoom and drag to pan.',
      empty: false
    };
  } catch (error) {
    console.error('PSD fallback request failed:', error);
    return null;
  }
}

export const arrayBufferStrategy = async (f: File) => {
  const url = new URL(f.url, window.location.origin);

  console.log(`Fetching content from: ${url}`);
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch: ${response.status} ${response.statusText}`);
  }

  return await response.arrayBuffer();
}

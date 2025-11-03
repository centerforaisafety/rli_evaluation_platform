import { useEffect, useRef, useState } from 'react';

import ViewerContainer from './ViewerContainer';
import type { DefaultViewerProps } from '@/components/viewers/FallbackViewer';
import { loadAnkiPackageFromSource, type LoadedAnkiPackage, type ResolvedDeck, type RenderedCard } from '@/utils/anki';

export default function AnkiViewer({ file }: DefaultViewerProps) {
  const [packageResult, setPackageResult] = useState<LoadedAnkiPackage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cleanupRef = useRef<() => void>(() => {});

  useEffect(() => {
    let canceled = false;
    setError(null);
    setPackageResult(null);

    const cleanupPrevious = () => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = () => {};
      }
    };

    const loadPackage = async () => {
      cleanupPrevious();

      try {
        // run the shared anki pipeline so the viewer gets assembled cards, media, and issues in one pass
        const result = await loadAnkiPackageFromSource({ url: file.url, name: file.name });
        if (canceled) {
          result.media.cleanup();
          return;
        }

        cleanupRef.current = result.media.cleanup;
        const devFlag =
          typeof import.meta !== 'undefined' &&
          typeof (import.meta as unknown as { env?: Record<string, unknown> }).env === 'object'
            ? (import.meta as unknown as { env: Record<string, unknown> }).env?.DEV
            : undefined;

        if (result.issues.length && Boolean(devFlag)) {
          // surface pipeline diagnostics in dev so broken apkg exports are easier to debug
          console.warn('[AnkiViewer] Load completed with warnings:', result.issues);
        }
        setPackageResult(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
      }
    };

    void loadPackage();

    return () => {
      canceled = true;
      cleanupPrevious();
    };
  }, [file.url, file.name]);

  const collection = packageResult?.rendered ?? null;
  const decks: ResolvedDeck[] = collection ? (Object.values(collection.decks) as ResolvedDeck[]) : [];
  const issues: string[] = packageResult?.issues ?? [];

  return (
    <ViewerContainer
      title={file.name}
      errorTitle="Anki Viewer Error"
      loading={!collection && !error}
    >
      {error ? (
        <ErrorPanel message={error} />
      ) : (
        <div className="p-8 overflow-y-auto flex justify-center w-full">
          <div className="w-full max-w-4xl">
          {collection && decks.length === 0 && (
            <p className="text-sm text-gray-600">No decks found in this collection.</p>
          )}
          {issues.length > 0 && (
            <div className="mb-6 rounded border border-yellow-200 bg-yellow-50 p-4">
              <h5 className="text-sm font-semibold text-yellow-800">Warnings</h5>
              <ul className="mt-2 list-disc pl-5 text-xs text-yellow-700">
                {issues.map((issue: string, index: number) => (
                  <li key={index}>{issue}</li>
                ))}
              </ul>
            </div>
          )}
          {decks.map((deck) => (
            <DeckSection deck={deck} key={deck.id} />
          ))}
          </div>
        </div>
      )}
    </ViewerContainer>
  );
}

function DeckSection({ deck }: { deck: ResolvedDeck }) {
  return (
    <div className="mb-12">
      <h4 className="text-center text-sm font-semibold">
        {deck.name ?? 'Unnamed Deck'} ({deck.cards.length} cards)
      </h4>

      <div className="mt-4 flex flex-col items-center gap-6">
        {deck.cards.map((card: RenderedCard) => (
          <RenderedCardView key={card.cardId} card={card} />
        ))}
      </div>
    </div>
  );
}

function RenderedCardView({ card }: { card: RenderedCard }) {
  const [flipped, setFlipped] = useState(false);

  return (
    <button
      className="w-full max-w-3xl min-h-36 cursor-pointer rounded-lg bg-white px-6 py-4 shadow-lg"
      onClick={() => setFlipped((state) => !state)}
    >
      <div
        className="markdown"
        dangerouslySetInnerHTML={{
          __html: flipped ? card.backHtml : card.frontHtml,
        }}
      />
    </button>
  );
}

function ErrorPanel({ message }: { message: string }) {
  return (
    <div className="p-8">
      <div className="bg-red-50 border border-red-200 rounded-lg p-6">
        <div className="flex items-center mb-4">
          <div className="flex-shrink-0">
            <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-red-800">APKG File Error</h3>
          </div>
        </div>
        <div className="text-sm text-red-700">
          <p className="mb-2">{message}</p>
          <p className="text-xs text-red-600 mt-2">
            <strong>Possible solutions:</strong>
            <br />• Try re-uploading the APKG file
            <br />• Check if the file was created properly in Anki
            <br />• Verify the file is not corrupted
          </p>
        </div>
      </div>
    </div>
  );
}

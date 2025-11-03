import { useRef, useState, useEffect } from 'react';

// Components
import ViewerContainer from '@/components/viewers/ViewerContainer';
import SyntaxHighlighter from "@/components/SyntaxHighlighter";

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import { useTextFileContent } from '@/hooks/useFileContent';
import useFullscreen from '@/hooks/useFullscreen';


/**
 * HTML Viewer Component
 *
 * A viewer for HTML files that can show both rendered HTML and source code.
 *
 * Rendering strategy:
 * 1. If HTML contains meta refresh tag (which often causes CSP violations),
 *    automatically strip it and use blob URL
 * 2. Otherwise, load HTML with direct file URL - this allows JavaScript frameworks
 *    like Construct 3 to properly resolve relative URLs using location.href
 */
export default function HtmlViewer({ file, viewerId }: DefaultViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showSource, setShowSource] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  // Fetch content (needed for source view and meta refresh detection)
  const { content, loading, error } = useTextFileContent(file);
  const { isFullscreen, toggleFullscreen } = useFullscreen({ element: () => containerRef.current });

  // Check if content has meta refresh and create blob URL if needed
  useEffect(() => {
    if (content) {
      // Check if HTML has meta refresh tag
      const hasMetaRefresh = /<meta[^>]+http-equiv=["']refresh["'][^>]*>/i.test(content);

      if (hasMetaRefresh) {
        console.log('Meta refresh detected, using blob URL with refresh stripped and links fixed');
        // Strip meta refresh tags that cause CSP violations
        let modifiedContent = content.replace(/<meta[^>]+http-equiv=["']refresh["'][^>]*>/gi, '');

        // Add target="_blank" to all anchor tags that don't already have a target
        // This makes links open in a new tab instead of trying to navigate within the iframe
        modifiedContent = modifiedContent.replace(
          /<a\s+([^>]*?)(?<!target=["'][^"']*["']\s*)>/gi,
          (match, attrs) => {
            // Only add target if it doesn't already exist
            if (!/target\s*=/i.test(attrs)) {
              return `<a ${attrs} target="_blank">`;
            }
            return match;
          }
        );

        const blob = new Blob([modifiedContent], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        setBlobUrl(url);

        // Cleanup: revoke the blob URL when component unmounts or content changes
        return () => {
          URL.revokeObjectURL(url);
        };
      } else {
        // No meta refresh, use direct URL
        setBlobUrl(null);
      }
    }
  }, [content]);

  // Define viewer controls
  const viewerControls = (
    <>
      <button
        onClick={() => setShowSource(!showSource)}
        className="cursor-pointer px-2 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs"
      >
        {showSource ? "Show Rendered" : "Show Source"}
      </button>
      <button
        onClick={toggleFullscreen}
        className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs"
      >
        {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
      </button>
    </>
  );

  return (
    <ViewerContainer
      title={file.name}
      loading={loading}
      error={error}
      controls={viewerControls}
      contentRef={containerRef}
      errorTitle="HTML Viewer Error"
      style={{
        height: isFullscreen ? '100vh' : '100%',
      }}
    >
      {showSource ? (
        content && (
          <SyntaxHighlighter
            style={{ height: '100%', width: '100%', fontSize: 'var(--text-sm)', lineHeight: 'var(--tw-leading, var(--text-sm--line-height))' }}
            language="html"
          >
            {content}
          </SyntaxHighlighter>
        )
      ) : (
        <div className="iframe-container w-full h-full overflow-auto">
          <iframe
            src={blobUrl || file.url}
            title={file?.name || 'HTML Preview'}
            className="w-full h-full border-none"
            sandbox="allow-scripts allow-same-origin allow-popups"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
    </ViewerContainer>
  );
}

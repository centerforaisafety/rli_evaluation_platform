import { useState } from 'react';

// Components
import ViewerContainer from '@/components/viewers/ViewerContainer';
import SyntaxHighlighter from "@/components/SyntaxHighlighter";
import Markdown from "@/components/Markdown";

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import { useTextFileContent } from '@/hooks/useFileContent';


/**
 * Markdown Viewer Component
 * 
 * A viewer for Markdown files that can show both rendered markdown and source code.
 */
export default function MarkdownViewer({ file, viewerId }: DefaultViewerProps) {
  const [showSource, setShowSource] = useState(false);

  const { content, loading, error } = useTextFileContent(file);

  // Define viewer controls
  const viewerControls = (
    <>
      <button
        onClick={() => setShowSource(!showSource)}
        className="cursor-pointer px-2 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs"
      >
        {showSource ? "Show Rendered" : "Show Source"}
      </button>
    </>
  );

  return (
    <ViewerContainer
      title={file.name}
      loading={loading}
      error={error}
      controls={viewerControls}
      errorTitle="Markdown Viewer Error"
    >
      {content && (
        showSource ? (
          <SyntaxHighlighter
            style={{ height: '100%', width: '100%', fontSize: 'var(--text-sm)', lineHeight: 'var(--tw-leading, var(--text-sm--line-height))' }}
            language="md"
          >
            {content}
          </SyntaxHighlighter>
        ) : (
          <Markdown className="px-6 py-4 h-full overflow-auto">
            {content}
          </Markdown>
        )
      )}
    </ViewerContainer>
  );
}

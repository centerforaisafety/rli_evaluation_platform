import ViewerContainer from '@/components/viewers/ViewerContainer';
import SyntaxHighlighter from "@/components/SyntaxHighlighter";

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import { useTextFileContent } from '@/hooks/useFileContent';


/**
 * TextViewer Component
 * 
 * A viewer for text-based files (txt, md, js, etc.)
 */
export default function TextViewer({ file, viewerId }: DefaultViewerProps) {
  const { content, loading, error } = useTextFileContent(file);

  const ext = file.name.toLowerCase().split('.').pop();

  return (
    <ViewerContainer
      title={file.name}
      loading={loading}
      error={error}
      errorTitle="Text Viewer Error"
    >
      {(!content || content?.length > 30000) ? (
        <pre className="p-4 whitespace-pre-wrap text-sm overflow-auto h-full bg-gray-50 font-mono">
          {content || ''}
        </pre>
      ) : (
        <SyntaxHighlighter
          style={{ height: '100%', width: '100%', fontSize: 'var(--text-sm)', lineHeight: 'var(--tw-leading, var(--text-sm--line-height))' }}
          language={ext}
        >
          {content}
        </SyntaxHighlighter>
      )}
    </ViewerContainer>
  );
}

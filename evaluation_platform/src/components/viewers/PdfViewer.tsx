import { useRef, useState } from 'react';

// Components
import ViewerContainer from './ViewerContainer';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import useFullscreen from '@/hooks/useFullscreen';


/**
 * PdfViewer Component
 * 
 * A viewer for PDF files that maintains scroll position and page number.
 */
export default function PdfViewer({ file, viewerId }: DefaultViewerProps) {
  const containerRef = useRef(null);

  // State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Custom hooks
  const { isFullscreen, toggleFullscreen } = useFullscreen({
    element: () => containerRef.current
  });
  
  const handleIframeError = () => {
    setLoading(false);
    setError('Failed to load PDF file');
  };

  // Create error UI with download buttons
  // TODO: keep this?
  const errorUI = (
    <div className="flex gap-3 mt-4">
      <a 
        href={file.url} 
        target="_blank"
        rel="noopener noreferrer"
        className="bg-purple-500 hover:bg-purple-600 text-white font-medium py-2 px-4 rounded"
      >
        Open in Browser
      </a>
      <a
        href={file.url} 
        download={file.name}
        className="bg-green-500 hover:bg-green-600 text-white font-medium py-2 px-4 rounded"
      >
        Download
      </a>
    </div>
  );

  // Define viewer controls
  const viewerControls = (
    <>
      <button
        onClick={toggleFullscreen}
        className="cursor-pointer px-2 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs"
      >
        {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
      </button>
    </>
  );

  return (
    <ViewerContainer
      title={file?.name}
      loading={loading}
      error={error} // TODO?
      controls={viewerControls}
      contentRef={containerRef}
      errorTitle="PDF Viewer Error"
      errorUI={errorUI}
      style={{
        height: isFullscreen ? '100vh' : '100%',
      }}
    >
      <div className="h-full overflow-auto bg-gray-800">
        {/* Browser-native PDF viewer - eliminates PDF.js JavaScript errors */}
        <iframe
          src={file.url}
          title={file.name || 'PDF Document'}
          className="w-full h-full bg-white"
          onError={handleIframeError}
          onLoad={() => setLoading(false)}
          style={{ 
            border: 'none',
            minHeight: '500px' // Ensure adequate height for PDF viewing
          }}
        />
      </div>
    </ViewerContainer>
  );
};

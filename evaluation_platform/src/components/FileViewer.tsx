import { useState, useEffect, memo } from 'react';

// Utils
import { getViewerForFile } from '@/utils/ViewerFactory';
import { ViewerRegistryProvider } from '@/utils/ViewerContext';
import type { File } from '@server/routes/comparisons';

import './FileViewer.css';


type FileViewerProps = {
  file: File
}

/**
 * FileViewer Component
 * 
 * A unified file viewer that uses ViewManager to maintain mounted components
 * and ViewerRegistry for state persistence. This component selects the
 * appropriate viewer based on file type and allows switching between files
 * without losing state.
 */
function FileViewer({ file }: FileViewerProps) {
  // Store all viewed files to keep them mounted
  const [viewedFiles, setViewedFiles] = useState<{ [key: string]: File }>({});
  const [activeFileId, setActiveFileId] = useState<string | null>(null);

  // Add a file to the viewedFiles list if it's not already there
  useEffect(() => {
    if (!file) return;

    const fileId = `file-${file.name || 'unnamed'}-${file.url || ''}`;
    setActiveFileId(fileId);

    if (!viewedFiles[fileId]) {
      setViewedFiles(prev => ({
        ...prev,
        [fileId]: file
      }));
    }
  }, [file, viewedFiles]);

  return (
    <ViewerRegistryProvider>
      <div className="h-full overflow-hidden">
        {(!file || !activeFileId) ? (
          <div className="flex items-center justify-center h-full text-gray-500">
            No file selected.
          </div>
        ) : (
          <div className="relative w-full h-full max-h-full flex flex-col overflow-hidden">
            {Object.entries(viewedFiles).map(([id, file]) => {
              const Component = getViewerForFile(file);
              const active = id === activeFileId;

              return (
                <div
                  key={id}
                  style={{
                    display: active ? 'block' : 'none',
                    transition: 'opacity 0.2s ease-in-out',
                    opacity: active ? 1 : 0,
                  }}
                  data-view-id={id}
                  className="grow relative w-full h-full max-h-full overflow-hidden min-h-0"
                >
                  <Component
                    file={file}
                    viewerId={id}
                    active={active}
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </ViewerRegistryProvider>
  );
}

export default memo(FileViewer);

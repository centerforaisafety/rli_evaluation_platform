import ViewerContainer from './ViewerContainer';
import DownloadButton from '@/components/DownloadButton';
import type { File } from '@server/routes/comparisons';


export type DefaultViewerProps = {
  file: File,
  viewerId?: string,
  active: boolean
}

/**
 * FallbackViewer Component
 * 
 * A fallback viewer for file types that aren't supported by other viewers.
 * Provides download options for the file.
 */
export default function FallbackViewer({ file }: DefaultViewerProps) {
  const fileExtension = file.name?.split('.').pop()?.toLowerCase() || 'unknown';

  return (
    <ViewerContainer
      title={file.name}
      errorTitle="Unsupported File Type"
    >
      <div className="h-full flex flex-col items-center justify-center text-center px-4 pt-2 pb-6">
        <p className="text-gray-700 mb-4">
          Preview not available for file type: {fileExtension}
        </p>

        <div className="flex gap-3 text-sm">
          <a
            href={file.url}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-secondary hover:bg-secondary-hover text-white font-medium py-2 px-4 rounded"
          >
            Open in Browser
          </a>
          <DownloadButton
            href={file.url}
            name={file.name}
            className="bg-theme hover:bg-theme-hover text-white font-medium py-2 px-4 rounded"
          >
            Download File
          </DownloadButton>
        </div>
      </div>
    </ViewerContainer>
  );
}

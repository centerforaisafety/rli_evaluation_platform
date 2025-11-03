import { useEffect, useRef, useState } from 'react';

// Components
import ViewerContainer from './ViewerContainer';
import DownloadButton from '@/components/DownloadButton';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import useFullscreen from '@/hooks/useFullscreen';

/**
 * Video Viewer Component
 * 
 * A refactored video viewer that uses custom hooks for file loading
 * and fullscreen behavior.
 */
export default function VideoViewer({ file, active }: DefaultViewerProps) {
  const containerRef = useRef(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [error, setError] = useState<string | null>(null);

  const { isFullscreen, toggleFullscreen } = useFullscreen({ element: () => containerRef.current });

  // Automatically pause video when viewer becomes inactive
  useEffect(() => {
    if (!videoRef.current) return;
    if (active) return;

    videoRef.current.pause();
  }, [active, videoRef.current]);

  // Define viewer controls
  const viewerControls = (
    <button
      onClick={toggleFullscreen}
      className="px-3 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs"
    >
      {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
    </button>
  );

  const errorDownloadUI = (
    <DownloadButton
      href={file.url}
      name={file.name}
      className="cursor-pointer px-3 py-1.5 bg-secondary text-white rounded hover:bg-secondary-hover text-sm"
    >
      Download file
    </DownloadButton>
  );

  return (
    <ViewerContainer
      title={file?.name}
      controls={viewerControls}
      contentRef={containerRef}
      errorTitle="Video Viewer Error"
      error={error}
      errorUI={errorDownloadUI}
      style={{
        height: isFullscreen ? '100vh' : '100%',
      }}
    >
      <div className="flex items-center justify-center h-full bg-black">
        <video
          ref={videoRef}
          src={file.url}
          controls
          className="max-w-full max-h-full"
          controlsList="nodownload"
          playsInline
          onError={(e) => setError(`Failed to load video: ${mediaErrorCodeToMessage((e.target as HTMLVideoElement).error!.code)}.`)}
        >
          Your browser does not support the video tag.
        </video>
      </div>
    </ViewerContainer>
  );
}

// https://developer.mozilla.org/en-US/docs/Web/API/MediaError/code
function mediaErrorCodeToMessage(code: number) {
  switch (code) {
    case 1: return 'Fetch aborted by user';
    case 2: return 'Fetch failed';
    case 3: return 'Video decode error';
    case 4: return 'Your browser does not support this video codec';
  }
  return 'unknown error';
}

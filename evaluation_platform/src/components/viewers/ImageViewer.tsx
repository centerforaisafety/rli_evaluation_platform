import { useEffect, useRef, useState } from 'react';
import ViewerContainer from './ViewerContainer';
import { useFreeTransform } from "@ky28059/react-free-transform";
import exifr from 'exifr';

// Hooks
import useFullscreen from '@/hooks/useFullscreen';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";


/**
 * ImageViewer Component
 * 
 * A viewer for image files with zoom and fullscreen capabilities.
 */
export default function ImageViewer({ file }: DefaultViewerProps) {
  const [error, setError] = useState<string | null>(null);

  const [size, setSize] = useState<[number, number] | null>(null);
  const [exif, setExif] = useState<any>({});

  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  // Fullscreen controls
  const { isFullscreen, toggleFullscreen } = useFullscreen({ element: () => containerRef.current });

  // Transform controls
  const { register, transform, zoom, reset } = useFreeTransform();

  const zoomIn = () => zoom(0.2);
  const zoomOut = () => zoom(-0.2);

  // Parse EXIF data from image element on load
  useEffect(() => {
    async function parseExif() {
      if (!imageRef.current) return;
      const exif = await exifr.parse(imageRef.current);
      setExif(exif);
    }

    void parseExif();
  }, [imageRef.current]);

  function getDPIString() {
    let xRes: number = exif['XResolution'];
    let yRes: number = exif['YResolution'];

    if (!xRes || !yRes) return null;

    // Convert centimeters to inches
    if (exif['ResolutionUnit'] && exif['ResolutionUnit'] === 'centimeters') {
      xRes /= 2.54;
      yRes /= 2.54;
    }

    return xRes === yRes
      ? `${xRes} dpi`
      : `${xRes} dpi (x), ${yRes} dpi (y)`;
  }

  // Define viewer controls
  const viewerControls = (
    <>
      <button
        onClick={zoomOut}
        className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs"
        // disabled={zoom <= 0.5}
      >
        -
      </button>
      <button
        onClick={reset}
        className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs"
      >
        Reset image
      </button>
      <button
        onClick={zoomIn}
        className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs"
        // disabled={zoom >= 3}
      >
        +
      </button>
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
      error={error}
      controls={viewerControls}
      contentRef={containerRef}
      errorTitle="Image Viewer Error"
      style={{
        height: isFullscreen ? '100vh' : '100%',
      }}
    >
      <div
        className="flex h-full bg-gray-100"
      >
        <div
          className="flex items-center justify-center h-full w-full overflow-hidden touch-none"
          ref={register}
        >
          <img
            src={file.url}
            alt={file.name || 'Image'}
            ref={imageRef}
            draggable={false}
            style={{ transform }}
            onLoad={(e) => {
              setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight]);
            }}
            onError={(e) => {
              setError(`Failed to load image file`);
            }}
            className="max-w-full max-h-full object-contain"
          />
        </div>

        {exif && getDPIString() && (
          <p className="text-xs font-medium text-white bg-black/50 px-1 py-0.5 rounded absolute left-4 bottom-3">
            {getDPIString()}
          </p>
        )}

        {size && (
          <p className="text-xs font-medium text-white bg-black/50 px-1 py-0.5 rounded absolute right-4 bottom-3">
            {size[0]} × {size[1]}
          </p>
        )}
      </div>
    </ViewerContainer>
  );
}

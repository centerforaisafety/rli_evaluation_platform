import { useEffect, useRef, useState } from 'react';
import ViewerContainer from './ViewerContainer';
import { useFreeTransform } from "@ky28059/react-free-transform";
import { fromUrl, fromBlob } from 'geotiff';

// Hooks
import useFullscreen from '@/hooks/useFullscreen';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";

/**
 * TiffViewer Component
 * 
 * A viewer for TIFF image files with zoom and fullscreen capabilities.
 * Uses geotiff library to decode TIFF files and display them on a canvas.
 */
export default function TiffViewer({ file }: DefaultViewerProps) {
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<[number, number] | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Fullscreen controls
  const { isFullscreen, toggleFullscreen } = useFullscreen({ element: () => containerRef.current });

  // Transform controls
  const { register, transform, zoom, reset } = useFreeTransform();

  const zoomIn = () => zoom(0.2);
  const zoomOut = () => zoom(-0.2);

  // Load and decode TIFF file
  useEffect(() => {
    async function loadTiff() {
      if (!file.url || !canvasRef.current) return;

      try {
        console.log('Loading TIFF from:', file.url);

        // Fetch the TIFF file as blob first
        const response = await fetch(file.url);
        if (!response.ok) {
          throw new Error(`Failed to fetch TIFF file: ${response.statusText}`);
        }

        const blob = await response.blob();
        console.log('Fetched blob:', blob.type, blob.size);
        
        // Load TIFF using geotiff
        const tiff = await fromBlob(blob);
        console.log('TIFF loaded successfully');
        
        // Get the first image
        const image = await tiff.getImage();
        console.log('Image dimensions:', image.getWidth(), 'x', image.getHeight());
        
        const width = image.getWidth();
        const height = image.getHeight();
        setSize([width, height]);

        // Set canvas dimensions
        const canvas = canvasRef.current;
        if (!canvas) return;
        
        canvas.width = width;
        canvas.height = height;

        // Get canvas context
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Failed to get canvas context');
        }

        // Get image metadata
        const samplesPerPixel = image.getSamplesPerPixel();
        const fileDirectory = image.fileDirectory;
        const photometricInterpretation = fileDirectory.PhotometricInterpretation;
        
        console.log('Samples per pixel:', samplesPerPixel);
        console.log('Photometric interpretation:', photometricInterpretation);
        console.log('File directory:', fileDirectory);
        console.log('Bits per sample:', image.getBitsPerSample());
        
        // Create ImageData
        const imageData = ctx.createImageData(width, height);
        
        // Check if it's a palette-based image (PhotometricInterpretation === 3)
        if (photometricInterpretation === 3) {
          // Palette color - read as RGB
          console.log('Detected palette-based TIFF, reading as RGB');
          const rgba = await image.readRGB();
          console.log('RGB data read, length:', rgba.length);
          
          // Copy RGB data to canvas
          const rgbaData = rgba as Uint8Array;
          for (let i = 0; i < rgbaData.length; i += 3) {
            const pixelIndex = i / 3;
            const outputIdx = pixelIndex * 4;
            
            imageData.data[outputIdx] = rgbaData[i];       // R
            imageData.data[outputIdx + 1] = rgbaData[i + 1]; // G
            imageData.data[outputIdx + 2] = rgbaData[i + 2]; // B
            imageData.data[outputIdx + 3] = 255;            // A
          }
        } else {
          // Read raster data with interleaving based on samples per pixel
          const rasters = await image.readRasters({ 
            interleave: samplesPerPixel > 1 
          });
          
          console.log('Raster data read, array type:', rasters.constructor.name);
          console.log('Raster data length:', rasters.length);
          
          // Get bit depth for normalization
          const bitsPerSample = image.getBitsPerSample();
          const maxValue = Math.pow(2, bitsPerSample[0]) - 1;
          
          console.log('Max value for normalization:', maxValue);
          
          // Handle different formats based on samples per pixel
          if (samplesPerPixel === 1 && photometricInterpretation !== 3) {
            // Grayscale
            const data = rasters as any;
            for (let i = 0; i < width * height; i++) {
              const normalized = maxValue > 255 ? Math.round((data[i] / maxValue) * 255) : data[i];
              imageData.data[i * 4] = normalized;     // R
              imageData.data[i * 4 + 1] = normalized; // G
              imageData.data[i * 4 + 2] = normalized; // B
              imageData.data[i * 4 + 3] = 255;        // A
            }
          } else if (samplesPerPixel === 3 || samplesPerPixel === 4) {
            // RGB or RGBA - data is interleaved
            const data = rasters as any;
            const pixelCount = width * height;
            
            for (let i = 0; i < pixelCount; i++) {
              const baseIdx = i * samplesPerPixel;
              const outputIdx = i * 4;
              
              imageData.data[outputIdx] = maxValue > 255 ? Math.round((data[baseIdx] / maxValue) * 255) : data[baseIdx];         // R
              imageData.data[outputIdx + 1] = maxValue > 255 ? Math.round((data[baseIdx + 1] / maxValue) * 255) : data[baseIdx + 1]; // G
              imageData.data[outputIdx + 2] = maxValue > 255 ? Math.round((data[baseIdx + 2] / maxValue) * 255) : data[baseIdx + 2]; // B
              imageData.data[outputIdx + 3] = samplesPerPixel === 4 
                ? (maxValue > 255 ? Math.round((data[baseIdx + 3] / maxValue) * 255) : data[baseIdx + 3])
                : 255; // A
            }
          } else {
            throw new Error(`Unsupported format: samplesPerPixel=${samplesPerPixel}, photometric=${photometricInterpretation}`);
          }
        }

        // Draw the image on canvas
        ctx.putImageData(imageData, 0, 0);
        console.log('Image drawn to canvas');

      } catch (err) {
        console.error('Failed to load TIFF:', err);
        setError(err instanceof Error ? err.message : 'Failed to load TIFF file');
      }
    }

    loadTiff();
  }, [file.url]);

  // Define viewer controls
  const viewerControls = (
    <>
      <button
        onClick={zoomOut}
        className="cursor-pointer px-2 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs"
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
      errorTitle="TIFF Viewer Error"
      style={{
        height: isFullscreen ? '100vh' : '100%',
      }}
    >
      <div className="flex h-full bg-gray-100">
        <div
          className="flex items-center justify-center h-full w-full overflow-hidden touch-none"
          ref={register}
        >
          <canvas
            ref={canvasRef}
            style={{ transform }}
            className="max-w-full max-h-full object-contain"
          />
        </div>

        {size && (
          <p className="text-xs font-medium text-white bg-black/50 px-1 py-0.5 rounded absolute right-4 bottom-3">
            {size[0]} × {size[1]}
          </p>
        )}
      </div>
    </ViewerContainer>
  );
}
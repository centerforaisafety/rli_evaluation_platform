import { ReactNode, useEffect, useRef, useState } from 'react';
import { parseWebStream, IAudioMetadata } from 'music-metadata';

// Components
import ViewerContainer from './ViewerContainer';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";


/**
 * Audio Viewer Component
 * 
 * A refactored audio viewer that uses custom hooks for file loading.
 */
export default function AudioViewer({ file, active }: DefaultViewerProps) {
  const [metadata, setMetadata] = useState<IAudioMetadata | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  // Get file extension for audio type
  const fileExtension = file.name?.split('.').pop()?.toLowerCase() || '';

  useEffect(() => {
    async function parseMetadata() {
      const response = await fetch(file.url);

      // Extract the Content-Length header and convert it to a number
      const contentLength = response.headers.get('Content-Length');
      const size = contentLength ? parseInt(contentLength, 10) : undefined;

      // Parse the metadata from the web stream
      const metadata = await parseWebStream(response.body!, {
        mimeType: response.headers.get('Content-Type')!,
        size
      });

      console.log(metadata);
      setMetadata(metadata);
    }

    void parseMetadata();
  }, []);

  // Automatically pause audio when viewer becomes inactive
  useEffect(() => {
    if (!audioRef.current) return;
    if (active) return;

    audioRef.current.pause();
  }, [active, audioRef.current]);

  return (
    <ViewerContainer
      title={file.name}
      errorTitle="Audio Viewer Error"
      style={{
        height: 'auto',
        minHeight: '160px'
      }}
    >
      <div className="flex flex-col p-8 overflow-y-auto">
        <audio
          ref={audioRef}
          controls
          className="w-full flex-none"
        >
          <source src={file.url} type={`audio/${fileExtension}`} />
          Your browser does not support the audio element.
        </audio>

        {metadata && (
          <div className="mt-6">
            <h4 className="font-semibold text-sm mb-1">Audio metadata:</h4>
            <table className="border border-black/20 text-sm w-full text-left">
              <thead>
              <tr>
                <th className="w-40 px-2 py-1 bg-black/10 border border-black/20">Property</th>
                <th className="px-2 py-1 bg-black/10 border border-black/20">Value</th>
              </tr>
              </thead>
              <tbody>
              <MetadataRow label="Bitrate">{metadata.format.bitrate}</MetadataRow>
              <MetadataRow label="Container">{metadata.format.container}</MetadataRow>
              <MetadataRow label="Tool">{metadata.format.tool}</MetadataRow>
              <MetadataRow label="Codec">{metadata.format.codec}</MetadataRow>
              <MetadataRow label="Codec profile">{metadata.format.codecProfile}</MetadataRow>
              <MetadataRow label="Duration (seconds)">{metadata.format.duration}</MetadataRow>
              <MetadataRow label="Sample rate">{metadata.format.sampleRate}</MetadataRow>
              <MetadataRow label="Bits / sample">{metadata.format.bitsPerSample}</MetadataRow>
              <MetadataRow label="Samples">{metadata.format.numberOfSamples}</MetadataRow>
              <MetadataRow label="Channels">{metadata.format.numberOfChannels}</MetadataRow>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </ViewerContainer>
  );
}

function MetadataRow(props: { label: string, children: ReactNode }) {
  return (
    <tr>
      <td className="px-2 py-1 border border-black/20 bg-gray-50">{props.label}</td>
      <td className="px-2 py-1 border border-black/20 bg-gray-50">{props.children}</td>
    </tr>
  )
}

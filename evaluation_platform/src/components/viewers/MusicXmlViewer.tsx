import { useEffect, useRef, useState } from 'react';
import * as alphaTab from '@coderline/alphatab';

// Components
import ViewerContainer from './ViewerContainer';

// Utils
import type { DefaultViewerProps } from "@/components/viewers/FallbackViewer";
import useFullscreen from '@/hooks/useFullscreen';

/**
 * MusicXML Viewer Component
 *
 * A viewer for MusicXML files that renders sheet music and provides audio playback.
 * Uses alphaTab library for rendering and alphaSynth for MIDI playback.
 */
export default function MusicXmlViewer({ file, active }: DefaultViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);
  const [containerReady, setContainerReady] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalTime, setTotalTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const isSeekingRef = useRef(false);

  // Fullscreen controls
  const { isFullscreen, toggleFullscreen } = useFullscreen({ element: () => containerRef.current });

  // Callback ref to know when the alphaTab container is ready
  const alphaTabContainerRef = useRef<HTMLDivElement | null>(null);
  const setAlphaTabContainerRef = (element: HTMLDivElement | null) => {
    alphaTabContainerRef.current = element;
    if (element) {
      setContainerReady(true);
    }
  };

  // Initialize alphaTab
  useEffect(() => {
    if (!containerReady || !alphaTabContainerRef.current || !file.url) {
      return;
    }

    try {
      setIsLoading(true);
      setError(null);

      // Create alphaTab API
      const api = new alphaTab.AlphaTabApi(alphaTabContainerRef.current, {
        player: {
          enablePlayer: true,
          soundFont: 'https://cdn.jsdelivr.net/npm/@coderline/alphatab@latest/dist/soundfont/sonivox.sf2',
        },
        display: {
          staveProfile: alphaTab.StaveProfile.Default,
        }
      });

      apiRef.current = api;

      // Register event listeners BEFORE loading the file
      api.scoreLoaded.on(() => {
        console.log('MusicXML score loaded successfully');
        setIsLoading(false);
      });

      api.renderFinished.on(() => {
        console.log('MusicXML rendering finished');
      });

      api.error.on((e) => {
        console.error('AlphaTab error:', e);
        setError(`Failed to load MusicXML file: ${e.message || 'Unknown error'}`);
        setIsLoading(false);
      });

      // Playback event listeners
      api.playerReady.on(() => {
        console.log('Player ready');
      });

      api.playerStateChanged.on((e) => {
        setIsPlaying(e.state === alphaTab.synth.PlayerState.Playing);
      });

      api.playerPositionChanged.on((e) => {
        // Only update if user is not currently seeking
        if (!isSeekingRef.current) {
          setCurrentTime(e.currentTime / 1000); // Convert to seconds
        }
        setTotalTime(e.endTime / 1000);
      });

      // Fetch and load the MusicXML file AFTER registering event listeners
      fetch(file.url)
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
          return response.arrayBuffer();
        })
        .then(arrayBuffer => {
          api.load(arrayBuffer);
        })
        .catch(err => {
          console.error('Failed to fetch MusicXML file:', err);
          setError(`Failed to fetch file: ${err.message}`);
          setIsLoading(false);
        });

      // Cleanup
      return () => {
        if (apiRef.current) {
          apiRef.current.destroy();
          apiRef.current = null;
        }
      };
    } catch (err) {
      console.error('Failed to initialize alphaTab:', err);
      setError(err instanceof Error ? err.message : 'Failed to initialize music viewer');
      setIsLoading(false);
    }
  }, [file.url, containerReady]);

  // Auto-pause when viewer becomes inactive
  useEffect(() => {
    if (!active && apiRef.current && isPlaying) {
      apiRef.current.pause();
    }
  }, [active, isPlaying]);

  // Playback controls
  const handlePlayPause = () => {
    if (!apiRef.current) return;

    if (isPlaying) {
      apiRef.current.pause();
    } else {
      apiRef.current.play();
    }
  };

  const handleStop = () => {
    if (!apiRef.current) return;
    apiRef.current.stop();
    setCurrentTime(0);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    if (apiRef.current) {
      apiRef.current.masterVolume = newVolume;
    }
  };

  const handleSeekStart = () => {
    isSeekingRef.current = true;
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Update the displayed position while dragging
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
  };

  const handleSeekEnd = (e: React.SyntheticEvent<HTMLInputElement>) => {
    if (!apiRef.current) return;
    const target = e.target as HTMLInputElement;
    const seekTime = parseFloat(target.value) * 1000; // Convert to milliseconds
    apiRef.current.tickPosition = seekTime;
    // Keep seeking flag true briefly to ignore stale position updates
    setTimeout(() => {
      isSeekingRef.current = false;
    }, 100);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Define viewer controls
  const viewerControls = (
    <>
      <div className="flex items-center gap-2">
        <button
          onClick={handlePlayPause}
          disabled={isLoading}
          className="cursor-pointer px-3 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isPlaying ? '⏸ Pause' : '▶ Play'}
        </button>
        <button
          onClick={handleStop}
          disabled={isLoading}
          className="cursor-pointer px-3 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs disabled:opacity-50 disabled:cursor-not-allowed"
        >
          ⏹ Stop
        </button>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-gray-600">{formatTime(currentTime)} / {formatTime(totalTime)}</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <label className="text-xs text-gray-600">Volume:</label>
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={volume}
          onChange={handleVolumeChange}
          className="w-20"
          disabled={isLoading}
        />

        <button
          onClick={toggleFullscreen}
          className="cursor-pointer px-2 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs ml-2"
        >
          {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
        </button>
      </div>
    </>
  );

  return (
    <ViewerContainer
      title={file?.name}
      loading={isLoading}
      error={error}
      controls={viewerControls}
      contentRef={containerRef}
      errorTitle="MusicXML Viewer Error"
      style={{
        height: isFullscreen ? '100vh' : '100%',
      }}
    >
      <div className="flex flex-col h-full bg-white">
        {/* Progress bar */}
        {!isLoading && totalTime > 0 && (
          <div className="w-full px-4 py-2 bg-gray-50 border-b">
            <input
              type="range"
              min="0"
              max={totalTime}
              step="0.1"
              value={currentTime}
              onMouseDown={handleSeekStart}
              onTouchStart={handleSeekStart}
              onChange={handleSeekChange}
              onMouseUp={handleSeekEnd}
              onTouchEnd={handleSeekEnd}
              className="w-full cursor-pointer"
            />
          </div>
        )}

        {/* alphaTab container */}
        <div
          ref={setAlphaTabContainerRef}
          className="flex-1 overflow-auto"
          style={{ minHeight: '400px' }}
        />
      </div>
    </ViewerContainer>
  );
}

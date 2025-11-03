import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import ViewerContainer from './ViewerContainer';
import type { DefaultViewerProps } from './FallbackViewer';

import {
  createMidiPlayer,
  parseMidiFile,
  type MidiPlayer,
  type MidiSummary,
  validateMidiFile
} from '@/utils/midi';

const DEFAULT_VOLUME = 0.8;

export default function MidiViewer({ file, active }: DefaultViewerProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<MidiSummary | null>(null);
  const [player, setPlayer] = useState<MidiPlayer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);

  const playerRef = useRef<MidiPlayer | null>(null);
  const rafRef = useRef<number | null>(null);
  const loopRef = useRef(loop);
  const volumeRef = useRef(volume);

  const duration = useMemo(() => {
    if (player?.duration) return player.duration;
    if (summary?.durationSeconds) return summary.durationSeconds;
    return 0;
  }, [player, summary]);

  const disposePlayer = useCallback((instance?: MidiPlayer | null) => {
    const target = instance ?? playerRef.current;
    if (!target) return;

    target.dispose();
    if (target === playerRef.current) {
      playerRef.current = null;
    }
  }, []);

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  useEffect(() => {
    volumeRef.current = volume;
    if (player && !player.disposed) {
      player.setVolume(volume);
    }
  }, [player, volume]);

  useEffect(() => {
    let cancelled = false;

    const loadMidi = async () => {
      if (!file.url) {
        setError('Missing MIDI file URL.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setSummary(null);
      setIsPlaying(false);
      setCurrentTime(0);

      disposePlayer();
      setPlayer(null);

      try {
        const response = await fetch(file.url);
        if (!response.ok) {
          throw new Error(`Failed to fetch MIDI: ${response.status} ${response.statusText}`);
        }

        const buffer = await response.arrayBuffer();
        if (cancelled) return;

        // bail out early if the midi file is structurally incomplete
        const validation = validateMidiFile(buffer);
        if (!validation.valid) {
          setError(`Invalid MIDI file: ${validation.reason ?? 'Unknown structural issue.'}`);
          return;
        }

        const parsed = parseMidiFile(buffer);
        if (cancelled) return;

        const midiPlayer = await createMidiPlayer(parsed.midi, {
          volume: volumeRef.current
        });

        if (cancelled) {
          midiPlayer.dispose();
          return;
        }

        midiPlayer.setLoop(loopRef.current);
        playerRef.current = midiPlayer;
        setSummary(parsed.summary);
        setPlayer(midiPlayer);
        setCurrentTime(0);
      } catch (err) {
        if (cancelled) return;

        disposePlayer();
        const message = err instanceof Error ? err.message : 'Unknown error while loading MIDI file.';
        setError(message);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadMidi();

    return () => {
      cancelled = true;
      disposePlayer();
    };
  }, [disposePlayer, file.url]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!player) return;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (isPlaying && active) {
      const update = () => {
        if (!player || player.disposed) return;

        const seconds = player.getSeconds();
        setCurrentTime(seconds);

        if (!loopRef.current && player.duration && seconds >= player.duration) {
          player.stop();
          setIsPlaying(false);
          setCurrentTime(0);
          return;
        }

        rafRef.current = requestAnimationFrame(update);
      };

      rafRef.current = requestAnimationFrame(update);
    } else if (player && !player.disposed) {
      setCurrentTime(player.getSeconds());
    }

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [active, isPlaying, player]);

  useEffect(() => {
    if (!player) return;
    if (active) return;

    player.pause();
    setIsPlaying(false);
  }, [active, player]);

  const handlePlayPause = async () => {
    if (!player || player.disposed) return;

    if (isPlaying) {
      player.pause();
      setIsPlaying(false);
      return;
    }

    try {
      await player.start();
      setIsPlaying(true);
    } catch (err) {
      console.error('Failed to start MIDI playback', err);
    }
  };

  const handleStop = () => {
    if (!player || player.disposed) return;

    player.stop();
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleSeek = (event: ChangeEvent<HTMLInputElement>) => {
    if (!player || player.disposed) return;

    const nextTime = Number(event.target.value);
    player.seek(nextTime);
    setCurrentTime(nextTime);
  };

  const handleVolumeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextVolume = Number(event.target.value);
    setVolume(nextVolume);
    volumeRef.current = nextVolume;
    if (player && !player.disposed) {
      player.setVolume(nextVolume);
    }
  };

  const handleToggleLoop = () => {
    const next = !loop;
    setLoop(next);
    loopRef.current = next;
    if (player && !player.disposed) {
      player.setLoop(next);
    }
  };

  const primaryControls = (
    <>
      <button
        onClick={handlePlayPause}
        disabled={!player || loading}
        className="cursor-pointer px-3 py-1 bg-theme text-white rounded hover:bg-theme-hover text-xs disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isPlaying ? 'Pause' : 'Play'}
      </button>
      <button
        onClick={handleStop}
        disabled={!player || loading}
        className="cursor-pointer px-3 py-1 bg-secondary text-white rounded hover:bg-secondary-hover text-xs disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Stop
      </button>
      <button
        onClick={handleToggleLoop}
        disabled={!player || loading}
        aria-pressed={loop}
        className={`cursor-pointer px-3 py-1 rounded text-xs border disabled:opacity-50 disabled:cursor-not-allowed ${
          loop
            ? 'bg-purple-600 border-purple-600 text-white'
            : 'bg-white border-black/20 text-gray-700 hover:bg-gray-100'
        }`}
      >
        Loop {loop ? 'On' : 'Off'}
      </button>
    </>
  );

  return (
    <ViewerContainer
      title={file.name}
      loading={loading}
      error={error}
      controls={primaryControls}
      errorTitle="MIDI Viewer Error"
      style={{ minHeight: '320px' }}
    >
      <div className="flex flex-col gap-6 p-6 overflow-y-auto">
        <section>
          <div className="flex items-center justify-between text-xs text-gray-600 mb-2">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(duration, 0.01)}
            step={0.01}
            value={clampValue(currentTime, 0, duration)}
            onChange={handleSeek}
            disabled={!player || loading}
            className="w-full accent-purple-600"
          />
        </section>

        <section className="flex flex-col gap-3">
          <label className="flex items-center gap-3 text-sm text-gray-700">
            <span className="w-16">Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={handleVolumeChange}
              className="flex-1 accent-purple-600"
              disabled={!player || loading}
            />
            <span className="w-12 text-xs text-gray-500 text-right">
              {Math.round(volume * 100)}%
            </span>
          </label>
        </section>

        {summary && (
          <section className="grid gap-4 md:grid-cols-2 text-sm text-gray-700">
            <div className="space-y-2">
              <h4 className="font-semibold text-gray-800 text-sm">Overview</h4>
              <div className="flex flex-col gap-1 text-xs text-gray-600">
                <span>Duration: {formatTime(summary.durationSeconds)}</span>
                <span>PPQ: {summary.ppq}</span>
                {summary.tempos.length > 0 && (
                  <span>
                    Tempo: {summary.tempos.map((tempo) =>
                      `${tempo.bpm} bpm @ ${formatTime(tempo.timeSeconds)}`
                    ).join(', ')}
                  </span>
                )}
                {summary.timeSignatures.length > 0 && (
                  <span>
                    Time Signature: {summary.timeSignatures.map((ts) =>
                      `${ts.numerator}/${ts.denominator} @ ${formatTime(ts.timeSeconds)}`
                    ).join(', ')}
                  </span>
                )}
                {summary.keySignatures.length > 0 && (
                  <span>
                    Key: {summary.keySignatures.map((key) =>
                      `${key.key} ${key.scale} @ ${formatTime(key.timeSeconds)}`
                    ).join(', ')}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-gray-800 text-sm">Tracks</h4>
              <div className="border border-black/10 rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50 text-gray-600">
                      <th className="text-left px-3 py-2 font-medium">Track</th>
                      <th className="text-left px-3 py-2 font-medium">Instrument</th>
                      <th className="text-right px-3 py-2 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.trackSummaries.map((track) => (
                      <tr key={track.index} className="border-t border-black/10">
                        <td className="px-3 py-2">
                          <div className="flex flex-col">
                            <span className="font-medium text-gray-800">{track.name}</span>
                            <span className="text-gray-500">
                              Channel {track.channel}{track.isDrum ? ' · Percussion' : ''}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-gray-600">
                          {formatInstrument(track)}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-600">
                          {track.noteCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </div>
    </ViewerContainer>
  );
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0:00';

  const totalSeconds = Math.floor(value);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function clampValue(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  if (max <= min) return min;
  return Math.min(Math.max(value, min), max);
}

function formatInstrument(track: MidiSummary['trackSummaries'][number]) {
  const instrumentName = track.instrument.name
    || track.instrument.family
    || `Program ${track.instrument.number ?? 'n/a'}`;

  return track.isDrum ? `${instrumentName} (drums)` : instrumentName;
}

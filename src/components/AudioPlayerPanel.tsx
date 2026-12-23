import {
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { WaveformScrubber } from "./WaveformScrubber";
import { formatFileSize, formatTime } from "../lib/audio";
import type { AudioTake } from "../lib/audio";

const SPEED_OPTIONS = [0.85, 1, 1.15, 1.25] as const;

interface AudioPlayerPanelProps {
  take: AudioTake | null;
  isPlaying: boolean;
  isGenerating: boolean;
  elapsedSeconds: number;
  currentTime: number;
  duration: number;
  playbackRate: number;
  volume: number;
  isMuted: boolean;
  onTogglePlay: () => void;
  onSeek: (ratio: number) => void;
  onSkip: (deltaSeconds: number) => void;
  onSpeedChange: (rate: number) => void;
  onVolumeChange: (nextVolume: number) => void;
  onToggleMute: () => void;
  onDownload: () => void;
  onGenerate: () => void;
  onOpenVideo: () => void;
}

export function AudioPlayerPanel({
  take,
  isPlaying,
  isGenerating,
  elapsedSeconds,
  currentTime,
  duration,
  playbackRate,
  volume,
  isMuted,
  onTogglePlay,
  onSeek,
  onSkip,
  onSpeedChange,
  onVolumeChange,
  onToggleMute,
  onDownload,
  onGenerate,
  onOpenVideo,
}: AudioPlayerPanelProps) {
  const effectiveDuration = duration || take?.duration || 0;
  const progress = effectiveDuration > 0 ? currentTime / effectiveDuration : 0;

  if (!take) {
    return (
      <div className="border-t border-line px-6 py-6 sm:px-9">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">
              {isGenerating
                ? `Menyusun narasi suara… (${elapsedSeconds} dtk)`
                : "Audio belum dibuat untuk naskah ini"}
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              {isGenerating
                ? "Menghasilkan rekaman jernih sesuai pilihan suara dan pembawaan."
                : "Tekan tombol di samping untuk mendengarkan dan mengunduh hasil dalam format WAV."}
            </p>
          </div>
          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isGenerating ? "Memproses…" : "Buat Suara"}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="border-t border-line px-6 py-6 sm:px-9">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <div className="flex items-center gap-2">
          <span className="font-medium text-ink">{take.voice}</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{take.tone}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatFileSize(take.byteLength)}</span>
          <span aria-hidden="true">·</span>
          <span>WAV 24 kHz</span>
        </div>
        <div className="font-mono text-xs tabular-nums text-ink">
          {formatTime(currentTime)} <span className="text-ink-muted">/ {formatTime(effectiveDuration)}</span>
        </div>
      </div>

      <WaveformScrubber
        peaks={take.peaks}
        progress={progress}
        duration={effectiveDuration}
        disabled={isGenerating}
        onSeek={onSeek}
      />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Jeda audio" : "Putar audio"}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-colors duration-150 hover:bg-accent-hover"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 translate-x-0.5 fill-current" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSkip(-10)}
            aria-label="Mundur 10 detik"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-recess hover:text-ink"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onSkip(10)}
            aria-label="Maju 10 detik"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-recess hover:text-ink"
          >
            <RotateCw className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="ml-1 hidden items-center gap-2 sm:flex">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted || volume === 0 ? "Nyalakan suara" : "Bisukan suara"}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-recess hover:text-ink"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(event) => onVolumeChange(Number(event.target.value))}
              aria-label="Volume"
              className="volume-slider w-20"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center rounded-lg bg-recess p-1"
            role="group"
            aria-label="Kecepatan putar"
          >
            {SPEED_OPTIONS.map((rate) => {
              const active = playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onSpeedChange(rate)}
                  className={`min-h-[32px] whitespace-nowrap rounded-md px-2.5 font-mono text-xs tabular-nums transition-colors duration-150 ${
                    active
                      ? "bg-paper font-medium text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {rate === 1 ? "1.0×" : `${rate}×`}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onDownload}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-paper px-3.5 py-2 text-sm font-medium text-ink transition-colors duration-150 hover:bg-recess"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>WAV</span>
          </button>

          <button
            type="button"
            onClick={onOpenVideo}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
          >
            <Film className="h-4 w-4" aria-hidden="true" />
            <span>Buat Video</span>
          </button>
        </div>
      </div>
    </div>
  );
}

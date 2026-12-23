import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

interface WaveformScrubberProps {
  peaks: number[];
  progress: number;
  duration: number;
  disabled?: boolean;
  onSeek: (ratio: number) => void;
}

export function WaveformScrubber({
  peaks,
  progress,
  duration,
  disabled = false,
  onSeek,
}: WaveformScrubberProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const clampedProgress = Math.max(0, Math.min(1, progress));

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = 64;
      const dpr = window.devicePixelRatio || 1;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const safePeaks = peaks.length > 0 ? peaks : Array.from({ length: 84 }, () => 0.14);
      const count = safePeaks.length;
      const gap = width < 420 ? 2 : 3;
      const barWidth = Math.max(2, (width - gap * (count - 1)) / count);
      const centerY = height / 2;
      const maxBarHeight = height - 10;

      for (let i = 0; i < count; i += 1) {
        const barRatio = i / Math.max(1, count - 1);
        const amplitude = safePeaks[i];
        const barHeight = Math.max(4, amplitude * maxBarHeight);
        const x = i * (barWidth + gap);
        const y = centerY - barHeight / 2;

        if (disabled) {
          ctx.fillStyle = "#e0e5ea";
        } else if (barRatio <= clampedProgress) {
          ctx.fillStyle = "#1d3a54";
        } else if (hoverRatio !== null && barRatio <= hoverRatio) {
          ctx.fillStyle = "#8ea3b5";
        } else {
          ctx.fillStyle = "#cfd7df";
        }

        const radius = Math.min(2, barWidth / 2);
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, radius);
        ctx.fill();
      }

      if (!disabled && hoverRatio !== null) {
        const hoverX = Math.max(1, Math.min(width - 1, hoverRatio * width));
        ctx.fillStyle = "rgba(29, 58, 84, 0.35)";
        ctx.fillRect(hoverX - 0.5, 2, 1, height - 4);
      }
    };

    draw();

    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [peaks, clampedProgress, hoverRatio, disabled]);

  const ratioFromEvent = (clientX: number): number => {
    const container = containerRef.current;
    if (!container) return 0;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    onSeek(ratioFromEvent(event.clientX));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const ratio = ratioFromEvent(event.clientX);
    setHoverRatio(ratio);
    if (isDragging) {
      onSeek(ratio);
    }
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || duration <= 0) return;
    const step = 5 / duration;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      onSeek(Math.min(1, clampedProgress + step));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      onSeek(Math.max(0, clampedProgress - step));
    } else if (event.key === "Home") {
      event.preventDefault();
      onSeek(0);
    } else if (event.key === "End") {
      event.preventDefault();
      onSeek(1);
    }
  };

  return (
    <div
      ref={containerRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Posisi pemutaran audio"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(clampedProgress * duration)}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        setHoverRatio(null);
        setIsDragging(false);
      }}
      onKeyDown={handleKeyDown}
      className={`relative h-16 w-full select-none rounded-md ${
        disabled ? "cursor-default" : "cursor-pointer"
      }`}
    >
      <canvas ref={canvasRef} className="block h-16 w-full" />
    </div>
  );
}

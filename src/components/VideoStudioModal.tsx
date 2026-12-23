import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { formatTime } from "../lib/audio";
import type { AudioTake } from "../lib/audio";
import {
  VIDEO_ASPECTS,
  VIDEO_THEMES,
  buildParagraphTimeline,
  buildVideoFilename,
  getAspectConfig,
  pickSupportedVideoMimeType,
  renderVideoFrame,
} from "../lib/videoRenderer";
import type { VideoAspect, VideoTheme } from "../lib/videoRenderer";

interface VideoStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  take: AudioTake;
  defaultTitle: string;
  backgroundImageSrc: string;
}

export function VideoStudioModal({
  isOpen,
  onClose,
  take,
  defaultTitle,
  backgroundImageSrc,
}: VideoStudioModalProps) {
  const [aspect, setAspect] = useState<VideoAspect>("9:16");
  const [theme, setTheme] = useState<VideoTheme>("fajar");
  const [title, setTitle] = useState(defaultTitle);
  const [showWaveform, setShowWaveform] = useState(true);
  const [muteDuringExport, setMuteDuringExport] = useState(false);

  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedVideo, setExportedVideo] = useState<{
    url: string;
    extension: "mp4" | "webm";
    byteLength: number;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const exportCtxRef = useRef<AudioContext | null>(null);
  const exportSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number | null>(null);
  const exportedUrlRef = useRef<string | null>(null);
  const cancelledRef = useRef(false);

  const aspectConfig = useMemo(() => getAspectConfig(aspect), [aspect]);
  const paragraphs = useMemo(() => buildParagraphTimeline(take.text), [take.text]);

  useEffect(() => {
    setTitle(defaultTitle);
  }, [defaultTitle, take.id]);

  // Preload background illustration & fonts once.
  useEffect(() => {
    if (!isOpen) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = backgroundImageSrc;
    img.onload = () => {
      bgImageRef.current = img;
      drawStaticFrame(0);
    };
    bgImageRef.current = img;

    if (document.fonts?.ready) {
      document.fonts.ready.then(() => drawStaticFrame(0)).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, backgroundImageSrc]);

  // Decode WAV take into AudioBuffer for sample-accurate playback & recording.
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    audioBufferRef.current = null;

    const loadBuffer = async () => {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      try {
        const res = await fetch(take.objectUrl);
        const arrayBuf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf);
        if (active) {
          audioBufferRef.current = decoded;
        }
      } catch {
        // Handled cleanly if user clicks preview/export.
      } finally {
        await ctx.close().catch(() => undefined);
      }
    };

    loadBuffer();
    return () => {
      active = false;
    };
  }, [isOpen, take.objectUrl]);

  const stopPreview = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop();
      } catch {
        // Already stopped.
      }
      previewSourceRef.current.disconnect();
      previewSourceRef.current = null;
    }
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => undefined);
      previewCtxRef.current = null;
    }
    setIsPreviewPlaying(false);
  };

  const stopExport = (cancelOnly: boolean) => {
    if (cancelOnly) {
      cancelledRef.current = true;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (exportSourceRef.current) {
      try {
        exportSourceRef.current.stop();
      } catch {
        // Already stopped.
      }
      exportSourceRef.current.disconnect();
      exportSourceRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore recorder teardown errors.
      }
    }
    if (exportCtxRef.current) {
      exportCtxRef.current.close().catch(() => undefined);
      exportCtxRef.current = null;
    }
    if (cancelOnly) {
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  const drawStaticFrame = (timeSec: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = aspectConfig.width;
    canvas.height = aspectConfig.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    renderVideoFrame({
      ctx,
      width: aspectConfig.width,
      height: aspectConfig.height,
      theme,
      title,
      paragraphs,
      currentTime: timeSec,
      duration: Math.max(0.1, take.duration),
      showWaveform,
      peaks: take.peaks,
      backgroundImage: bgImageRef.current,
    });
  };

  // Redraw preview frame whenever visual settings change.
  useEffect(() => {
    if (!isOpen || isPreviewPlaying || isExporting || exportedVideo) return;
    drawStaticFrame(Math.min(take.duration * 0.12, 1.5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, aspect, theme, title, showWaveform, paragraphs, take.duration, exportedVideo]);

  // Escape key & full cleanup on close/unmount.
  useEffect(() => {
    if (!isOpen) return;

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isExporting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      stopPreview();
      stopExport(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isExporting]);

  useEffect(() => {
    return () => {
      if (exportedUrlRef.current) {
        URL.revokeObjectURL(exportedUrlRef.current);
        exportedUrlRef.current = null;
      }
    };
  }, []);

  if (!isOpen) return null;

  const clearExportedVideo = () => {
    if (exportedUrlRef.current) {
      URL.revokeObjectURL(exportedUrlRef.current);
      exportedUrlRef.current = null;
    }
    setExportedVideo(null);
    setExportError(null);
    setExportProgress(0);
  };

  const ensureAudioBuffer = async (): Promise<AudioBuffer> => {
    if (audioBufferRef.current) return audioBufferRef.current;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("Browser ini belum mendukung pemrosesan audio untuk video.");
    }
    const ctx = new AudioCtx();
    try {
      const res = await fetch(take.objectUrl);
      const arrayBuf = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf);
      audioBufferRef.current = decoded;
      return decoded;
    } finally {
      await ctx.close().catch(() => undefined);
    }
  };

  const handleTogglePreview = async () => {
    if (isExporting) return;
    if (isPreviewPlaying) {
      stopPreview();
      drawStaticFrame(Math.min(take.duration * 0.12, 1.5));
      return;
    }

    setExportError(null);
    clearExportedVideo();

    try {
      const buffer = await ensureAudioBuffer();
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = aspectConfig.width;
      canvas.height = aspectConfig.height;
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      previewCtxRef.current = audioCtx;
      await audioCtx.resume();

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      source.connect(analyser);
      analyser.connect(audioCtx.destination);
      previewSourceRef.current = source;

      const startTime = audioCtx.currentTime;
      setIsPreviewPlaying(true);

      const tick = () => {
        const elapsed = audioCtx.currentTime - startTime;
        analyser.getByteFrequencyData(freqData);
        const liveBars = Array.from(freqData.slice(0, 34), (v) => v / 255);

        renderVideoFrame({
          ctx: ctx2d,
          width: aspectConfig.width,
          height: aspectConfig.height,
          theme,
          title,
          paragraphs,
          currentTime: Math.min(elapsed, buffer.duration),
          duration: buffer.duration,
          showWaveform,
          peaks: take.peaks,
          liveBars,
          backgroundImage: bgImageRef.current,
        });

        if (elapsed < buffer.duration) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };

      source.onended = () => {
        stopPreview();
        drawStaticFrame(0);
      };

      source.start();
      rafRef.current = window.requestAnimationFrame(tick);
    } catch (error) {
      stopPreview();
      setExportError(
        error instanceof Error ? error.message : "Gagal memutar pratinjau video."
      );
    }
  };

  const handleExportVideo = async () => {
    stopPreview();
    clearExportedVideo();
    setExportError(null);
    cancelledRef.current = false;

    if (typeof MediaRecorder === "undefined") {
      setExportError("Browser Anda belum mendukung perekaman video otomatis.");
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.captureStream !== "function") {
      setExportError("Browser Anda belum mendukung ekspor video dari kanvas.");
      return;
    }

    try {
      setIsExporting(true);
      setExportProgress(0);

      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      const buffer = await ensureAudioBuffer();
      canvas.width = aspectConfig.width;
      canvas.height = aspectConfig.height;
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) {
        throw new Error("Tidak dapat menyiapkan kanvas video.");
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      exportCtxRef.current = audioCtx;
      await audioCtx.resume();

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      const streamDestination = audioCtx.createMediaStreamDestination();
      const speakerGain = audioCtx.createGain();
      speakerGain.gain.value = muteDuringExport ? 0 : 0.7;

      source.connect(analyser);
      analyser.connect(streamDestination);
      analyser.connect(speakerGain);
      speakerGain.connect(audioCtx.destination);
      exportSourceRef.current = source;

      // Render initial frame before starting MediaRecorder.
      renderVideoFrame({
        ctx: ctx2d,
        width: aspectConfig.width,
        height: aspectConfig.height,
        theme,
        title,
        paragraphs,
        currentTime: 0,
        duration: buffer.duration,
        showWaveform,
        peaks: take.peaks,
        backgroundImage: bgImageRef.current,
      });

      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...streamDestination.stream.getAudioTracks(),
      ]);

      const { mimeType, extension } = pickSupportedVideoMimeType();
      const recorder = mimeType
        ? new MediaRecorder(combinedStream, {
            mimeType,
            videoBitsPerSecond: 3_500_000,
            audioBitsPerSecond: 128_000,
          })
        : new MediaRecorder(combinedStream);

      recorderRef.current = recorder;
      const chunks: Blob[] = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      const recordingFinished = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          const finalType = mimeType || `video/${extension}`;
          resolve(new Blob(chunks, { type: finalType }));
        };
        recorder.onerror = () => {
          reject(new Error("Terjadi gangguan saat merekam video."));
        };
      });

      recorder.start(250);
      const startTime = audioCtx.currentTime;

      const tick = () => {
        if (cancelledRef.current) return;
        const elapsed = audioCtx.currentTime - startTime;
        const clamped = Math.min(elapsed, buffer.duration);
        analyser.getByteFrequencyData(freqData);
        const liveBars = Array.from(freqData.slice(0, 34), (v) => v / 255);

        renderVideoFrame({
          ctx: ctx2d,
          width: aspectConfig.width,
          height: aspectConfig.height,
          theme,
          title,
          paragraphs,
          currentTime: clamped,
          duration: buffer.duration,
          showWaveform,
          peaks: take.peaks,
          liveBars,
          backgroundImage: bgImageRef.current,
        });

        setExportProgress(Math.min(99, Math.round((clamped / Math.max(0.1, buffer.duration)) * 100)));

        if (elapsed < buffer.duration) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };

      source.onended = () => {
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        // Render final settled frame briefly before stopping recorder.
        renderVideoFrame({
          ctx: ctx2d,
          width: aspectConfig.width,
          height: aspectConfig.height,
          theme,
          title,
          paragraphs,
          currentTime: buffer.duration,
          duration: buffer.duration,
          showWaveform,
          peaks: take.peaks,
          backgroundImage: bgImageRef.current,
        });
        window.setTimeout(() => {
          if (recorder.state !== "inactive") {
            recorder.stop();
          }
        }, 250);
      };

      source.start();
      rafRef.current = window.requestAnimationFrame(tick);

      const finalBlob = await recordingFinished;
      canvasStream.getTracks().forEach((track) => track.stop());
      combinedStream.getTracks().forEach((track) => track.stop());

      if (cancelledRef.current) {
        return;
      }

      if (finalBlob.size === 0) {
        throw new Error("Hasil rekaman video kosong. Coba gunakan browser Chrome atau Edge.");
      }

      const url = URL.createObjectURL(finalBlob);
      exportedUrlRef.current = url;
      setExportProgress(100);
      setExportedVideo({
        url,
        extension,
        byteLength: finalBlob.size,
      });
    } catch (error) {
      if (!cancelledRef.current) {
        setExportError(
          error instanceof Error ? error.message : "Gagal membuat video. Silakan coba kembali."
        );
      }
    } finally {
      if (exportCtxRef.current) {
        exportCtxRef.current.close().catch(() => undefined);
        exportCtxRef.current = null;
      }
      exportSourceRef.current = null;
      recorderRef.current = null;
      setIsExporting(false);
    }
  };

  const handleDownloadVideo = () => {
    if (!exportedVideo) return;
    const link = document.createElement("a");
    link.href = exportedVideo.url;
    link.download = buildVideoFilename(title, aspect, exportedVideo.extension);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio Video"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e151d]/75 p-4 backdrop-blur-xs sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-line bg-paper shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Film className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <h2 className="truncate font-serif text-lg font-semibold text-ink">
              Ubah Menjadi Video
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              if (isExporting) stopExport(true);
              onClose();
            }}
            aria-label="Tutup studio video"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-recess hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1.25fr)_320px]">
          {/* Preview / Export Stage */}
          <div className="flex flex-col items-center justify-center bg-canvas px-6 py-6 sm:px-8">
            <div
              className="relative flex w-full items-center justify-center overflow-hidden rounded-lg border border-line bg-[#111923]"
              style={{
                maxHeight: aspect === "9:16" ? "58vh" : "52vh",
                aspectRatio: `${aspectConfig.width} / ${aspectConfig.height}`,
                maxWidth: aspect === "9:16" ? "330px" : aspect === "1:1" ? "440px" : "100%",
              }}
            >
              {exportedVideo ? (
                <video
                  src={exportedVideo.url}
                  controls
                  playsInline
                  className="h-full w-full object-contain"
                />
              ) : (
                <canvas
                  ref={canvasRef}
                  className="h-full w-full object-contain"
                />
              )}
            </div>

            {isExporting && (
              <div className="mt-5 w-full max-w-md">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>Merekam video sinkron dengan suara…</span>
                  <span className="font-mono tabular-nums text-ink">{exportProgress}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-150"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            {exportError && (
              <div
                role="alert"
                className="mt-4 flex w-full max-w-md items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                <span>{exportError}</span>
              </div>
            )}

            {!isExporting && !exportedVideo && (
              <div className="mt-5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-line bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-recess"
                >
                  {isPreviewPlaying ? (
                    <Pause className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{isPreviewPlaying ? "Hentikan Pratinjau" : "Putar Pratinjau"}</span>
                </button>
              </div>
            )}

            {exportedVideo && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadVideo}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Unduh {exportedVideo.extension.toUpperCase()} (
                    {(exportedVideo.byteLength / (1024 * 1024)).toFixed(1)} MB)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={clearExportedVideo}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-line bg-paper px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-recess"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Ubah Desain</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Control Column */}
          <div className="flex flex-col border-t border-line px-6 py-6 lg:border-t-0 lg:border-l">
            <div>
              <h3 className="text-sm font-semibold text-ink">Format video</h3>
              <div className="mt-3 space-y-2" role="radiogroup" aria-label="Format rasio video">
                {VIDEO_ASPECTS.map((item) => {
                  const active = aspect === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={isExporting}
                      onClick={() => {
                        stopPreview();
                        clearExportedVideo();
                        setAspect(item.id);
                      }}
                      className={`flex min-h-[48px] w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                        active
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-line bg-paper text-ink hover:bg-canvas"
                      } disabled:opacity-60`}
                    >
                      <span className="text-sm font-medium">{item.label}</span>
                      <span className="text-[11px] text-ink-muted">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6">
              <h3 className="text-sm font-semibold text-ink">Tampilan latar</h3>
              <div className="mt-3 space-y-2" role="radiogroup" aria-label="Tampilan latar video">
                {VIDEO_THEMES.map((item) => {
                  const active = theme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={isExporting}
                      onClick={() => {
                        stopPreview();
                        clearExportedVideo();
                        setTheme(item.id);
                      }}
                      className={`flex min-h-[48px] w-full items-center gap-3 rounded-lg border px-3.5 py-2 text-left transition-colors ${
                        active
                          ? "border-accent bg-accent-soft"
                          : "border-line bg-paper hover:bg-canvas"
                      } disabled:opacity-60`}
                    >
                      <span
                        className="h-7 w-7 shrink-0 rounded-md border border-black/10"
                        style={{ background: item.swatch }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span
                          className={`block text-sm font-medium ${
                            active ? "text-accent" : "text-ink"
                          }`}
                        >
                          {item.label}
                        </span>
                        <span className="block text-[11px] text-ink-muted">{item.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6">
              <label htmlFor="video-title-input" className="block text-sm font-semibold text-ink">
                Judul di atas video
              </label>
              <input
                id="video-title-input"
                type="text"
                value={title}
                disabled={isExporting}
                maxLength={80}
                onChange={(event) => {
                  clearExportedVideo();
                  setTitle(event.target.value);
                }}
                placeholder="Kosongkan jika tanpa judul"
                className="mt-2 min-h-[40px] w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink transition-colors focus:border-accent focus:bg-paper focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="mt-5 space-y-3 border-t border-line pt-4">
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-ink">
                <span>Gelombang suara</span>
                <input
                  type="checkbox"
                  checked={showWaveform}
                  disabled={isExporting}
                  onChange={(event) => {
                    clearExportedVideo();
                    setShowWaveform(event.target.checked);
                  }}
                  className="h-4 w-4 accent-[#1d3a54]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-ink">
                <span className="inline-flex items-center gap-1.5">
                  {muteDuringExport ? (
                    <VolumeX className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  )}
                  <span>Bisukan saat ekspor</span>
                </span>
                <input
                  type="checkbox"
                  checked={muteDuringExport}
                  disabled={isExporting}
                  onChange={(event) => setMuteDuringExport(event.target.checked)}
                  className="h-4 w-4 accent-[#1d3a54]"
                />
              </label>
            </div>

            <div className="mt-auto pt-6">
              {isExporting ? (
                <button
                  type="button"
                  onClick={() => stopExport(true)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 transition-colors hover:bg-red-100"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Batalkan Ekspor</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleExportVideo}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                >
                  <Film className="h-4 w-4" aria-hidden="true" />
                  <span>{exportedVideo ? "Ekspor Ulang Video" : "Ekspor & Unduh Video"}</span>
                </button>
              )}
              <p className="mt-2.5 text-center text-[11px] leading-relaxed text-ink-muted">
                Durasi ekspor mengikuti panjang audio ({formatTime(take.duration)}) agar animasi teks dan suara sinkron.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

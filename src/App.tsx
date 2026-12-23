import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Film,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { AudioPlayerPanel } from "./components/AudioPlayerPanel";
import { VideoStudioModal } from "./components/VideoStudioModal";
import {
  DEFAULT_MANUSCRIPT,
  MANUSCRIPT_PRESETS,
  TONE_PRESETS,
  VOICES,
  base64ToBlob,
  buildDownloadFilename,
  containsArabic,
  countWords,
  decodeAudioMetadata,
  estimateDurationSeconds,
  formatFileSize,
  formatTime,
  splitParagraphsWithRanges,
} from "./lib/audio";
import type { AudioTake, ToneId, VoiceId } from "./lib/audio";

const HERO_IMAGE_SRC = "/src/assets/images/still_horizon_after_storm_1798045979791.jpg";
const MAX_TEXT_LENGTH = 5000;
const DRAFT_STORAGE_KEY = "suara-refleksi-draft-v1";

function loadSavedDraft(): string {
  try {
    const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    return saved !== null ? saved : DEFAULT_MANUSCRIPT;
  } catch {
    return DEFAULT_MANUSCRIPT;
  }
}

export default function App() {
  const [text, setText] = useState<string>(loadSavedDraft);
  const [mode, setMode] = useState<"read" | "edit">("edit");
  const [selectedVoice, setSelectedVoice] = useState<VoiceId>("Charon");
  const [selectedTone, setSelectedTone] = useState<ToneId>("reflektif");
  const [customDirection, setCustomDirection] = useState("");
  const [imageError, setImageError] = useState(false);

  const [takes, setTakes] = useState<AudioTake[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isVideoOpen, setIsVideoOpen] = useState(false);
  const [videoTakeId, setVideoTakeId] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const takesRef = useRef<AudioTake[]>([]);
  const pendingAutoplayRef = useRef(false);

  takesRef.current = takes;

  const activeTake = useMemo(
    () => takes.find((item) => item.id === activeTakeId) ?? null,
    [takes, activeTakeId]
  );

  const activePreset = useMemo(
    () => MANUSCRIPT_PRESETS.find((preset) => preset.text.trim() === text.trim()) ?? null,
    [text]
  );

  const paragraphs = useMemo(() => splitParagraphsWithRanges(text), [text]);
  const wordCount = useMemo(() => countWords(text), [text]);
  const estimatedSeconds = useMemo(() => estimateDurationSeconds(text), [text]);
  const isEdited = text.trim() !== DEFAULT_MANUSCRIPT.trim();
  const displayTitle = activePreset?.title ?? "Naskah Kustom";

  const activeParagraphIndex = useMemo(() => {
    const total = duration || activeTake?.duration || 0;
    if (!activeTake || total <= 0 || (!isPlaying && currentTime === 0)) {
      return -1;
    }
    const matchesCurrentText = activeTake.text.trim() === text.trim();
    if (!matchesCurrentText) return -1;

    const ratio = currentTime / total;
    const found = paragraphs.findIndex((p) => ratio >= p.startRatio && ratio < p.endRatio);
    return found === -1 ? paragraphs.length - 1 : found;
  }, [activeTake, currentTime, duration, isPlaying, paragraphs, text]);

  // Revoke object URLs only when the studio unmounts.
  useEffect(() => {
    return () => {
      takesRef.current.forEach((item) => URL.revokeObjectURL(item.objectUrl));
    };
  }, []);

  // Save edited manuscript draft locally so edits persist across refreshes.
  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, text);
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
  }, [text]);

  useEffect(() => {
    if (!isGenerating) {
      setElapsedSeconds(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  // Keep <audio> element synchronized with selected take.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!activeTake) {
      audio.pause();
      audio.removeAttribute("src");
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    audio.src = activeTake.objectUrl;
    audio.playbackRate = playbackRate;
    audio.volume = isMuted ? 0 : volume;
    audio.load();
    setCurrentTime(0);
    setDuration(activeTake.duration);

    if (pendingAutoplayRef.current) {
      pendingAutoplayRef.current = false;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
    // Only reload when activeTake changes; speed/volume handled separately below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTake?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = isMuted ? 0 : volume;
      audio.muted = isMuted;
    }
  }, [volume, isMuted]);

  const handleGenerate = async (openVideoWhenReady = false) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setErrorMessage("Masukkan teks naskah terlebih dahulu sebelum membuat suara.");
      setMode("edit");
      return;
    }
    if (trimmed.length > MAX_TEXT_LENGTH) {
      setErrorMessage(
        `Panjang naskah maksimal ${MAX_TEXT_LENGTH.toLocaleString("id-ID")} karakter.`
      );
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    const tonePreset = TONE_PRESETS.find((t) => t.id === selectedTone) ?? TONE_PRESETS[0];
    const combinedStyle = customDirection.trim()
      ? `${tonePreset.stylePrompt} Additional direction: ${customDirection.trim()}`
      : tonePreset.stylePrompt;

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          voice: selectedVoice,
          language: "id-ID",
          style: combinedStyle,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        audio?: string;
        mimeType?: string;
        byteLength?: number;
        error?: string;
      } | null;

      if (!response.ok || !payload?.audio) {
        throw new Error(payload?.error || "Gagal memproses suara. Silakan coba kembali.");
      }

      const mimeType = payload.mimeType || "audio/wav";
      const blob = base64ToBlob(payload.audio, mimeType);
      const objectUrl = URL.createObjectURL(blob);
      const { duration: decodedDuration, peaks } = await decodeAudioMetadata(blob, 96);

      const newTake: AudioTake = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
        text: trimmed,
        voice: selectedVoice,
        tone: selectedTone,
        customDirection: customDirection.trim(),
        objectUrl,
        mimeType,
        byteLength: payload.byteLength || blob.size,
        duration: decodedDuration,
        peaks,
      };

      pendingAutoplayRef.current = !openVideoWhenReady;
      setTakes((prev) => [newTake, ...prev]);
      setActiveTakeId(newTake.id);

      if (openVideoWhenReady) {
        setVideoTakeId(newTake.id);
        setIsVideoOpen(true);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Terjadi gangguan saat membuat suara. Silakan coba lagi."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleOpenVideoForCurrent = () => {
    const trimmed = text.trim();
    if (activeTake && activeTake.text.trim() === trimmed) {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        audio.pause();
      }
      setVideoTakeId(activeTake.id);
      setIsVideoOpen(true);
      return;
    }
    void handleGenerate(true);
  };

  const handleOpenVideoForTake = (take: AudioTake) => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setVideoTakeId(take.id);
    setIsVideoOpen(true);
  };

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !activeTake) return;

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handleSeekRatio = (ratio: number) => {
    const audio = audioRef.current;
    const total = duration || activeTake?.duration || 0;
    if (!audio || total <= 0) return;
    const nextTime = Math.max(0, Math.min(total, ratio * total));
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleSkip = (deltaSeconds: number) => {
    const audio = audioRef.current;
    const total = duration || activeTake?.duration || 0;
    if (!audio || total <= 0) return;
    const nextTime = Math.max(0, Math.min(total, audio.currentTime + deltaSeconds));
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleParagraphClick = (startRatio: number) => {
    if (!activeTake || activeTake.text.trim() !== text.trim()) return;
    handleSeekRatio(startRatio);
    const audio = audioRef.current;
    if (audio && audio.paused) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => undefined);
    }
  };

  const handleDownloadTake = (take: AudioTake) => {
    const link = document.createElement("a");
    link.href = take.objectUrl;
    link.download = buildDownloadFilename(take.voice, take.tone);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSelectTake = (take: AudioTake) => {
    if (take.id === activeTakeId) {
      handleTogglePlay();
      return;
    }
    pendingAutoplayRef.current = true;
    setActiveTakeId(take.id);
    if (take.text !== text) {
      setText(take.text);
    }
  };

  const handleDeleteTake = (takeId: string) => {
    setTakes((prev) => {
      const target = prev.find((t) => t.id === takeId);
      if (target) {
        URL.revokeObjectURL(target.objectUrl);
      }
      const next = prev.filter((t) => t.id !== takeId);
      if (activeTakeId === takeId) {
        setActiveTakeId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) {
            setDuration(event.currentTarget.duration);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          <a
            href="#naskah"
            className="shrink-0 whitespace-nowrap font-serif text-lg font-semibold tracking-tight text-ink"
          >
            Suara Refleksi
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-7 text-sm font-medium text-ink-muted sm:flex"
          >
            <a
              href="#naskah"
              className="shrink-0 whitespace-nowrap transition-colors duration-150 hover:text-ink"
            >
              Naskah
            </a>
            <a
              href="#suara"
              className="shrink-0 whitespace-nowrap transition-colors duration-150 hover:text-ink"
            >
              Suara
            </a>
            <a
              href="#rekaman"
              className="shrink-0 whitespace-nowrap transition-colors duration-150 hover:text-ink"
            >
              Rekaman
            </a>
          </nav>

          <button
            type="button"
            onClick={() => void handleGenerate(false)}
            disabled={isGenerating}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isGenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isGenerating ? "Memproses…" : "Buat Suara"}</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10 lg:py-12">
        {errorMessage && (
          <div
            role="alert"
            className="mb-8 flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Tutup pesan kesalahan"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-700 transition-colors hover:bg-red-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.58fr)_minmax(320px,1fr)] lg:gap-10">
          {/* Primary Column: Manuscript & Audio Player */}
          <section
            id="naskah"
            className="overflow-hidden rounded-xl border border-line bg-paper"
          >
            <div className="px-6 pt-8 pb-7 sm:px-9 sm:pt-10">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span>Naskah Refleksi</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{wordCount} kata</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    ±{formatTime(estimatedSeconds)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="inline-flex items-center rounded-lg bg-recess p-1"
                    role="tablist"
                    aria-label="Mode naskah"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "edit"}
                      onClick={() => setMode("edit")}
                      className={`inline-flex min-h-[30px] items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors duration-150 ${
                        mode === "edit"
                          ? "bg-paper text-ink shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      <span>Edit Teks</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "read"}
                      onClick={() => setMode("read")}
                      className={`min-h-[30px] whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors duration-150 ${
                        mode === "read"
                          ? "bg-paper text-ink shadow-xs"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Pratinjau
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyText}
                    aria-label="Salin naskah"
                    title="Salin naskah"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-paper text-ink-muted transition-colors duration-150 hover:bg-recess hover:text-ink"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <h1 className="mt-5 font-serif text-[clamp(1.75rem,3vw,2.45rem)] font-semibold leading-[1.2] tracking-tight text-ink">
                {displayTitle}
              </h1>

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                {MANUSCRIPT_PRESETS.map((preset) => {
                  const selected = activePreset?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setText(preset.text);
                        setErrorMessage(null);
                      }}
                      className={`whitespace-nowrap border-b pb-1 transition-colors duration-150 ${
                        selected
                          ? "border-accent font-medium text-accent"
                          : "border-transparent text-ink-muted hover:text-ink"
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="my-6 h-px w-full bg-line" />

              {mode === "read" ? (
                <div
                  onDoubleClick={() => setMode("edit")}
                  className="max-w-prose space-y-5 font-serif text-[1.1rem] leading-[1.85] text-ink sm:text-[1.16rem]"
                >
                  {paragraphs.length === 0 ? (
                    <p className="italic text-ink-muted">
                      Naskah masih kosong. Klik Edit Teks untuk menulis atau menempel teks baru.
                    </p>
                  ) : (
                    paragraphs.map((paragraph, index) => {
                      const isActiveParagraph = index === activeParagraphIndex;
                      const isSeekable = Boolean(
                        activeTake && activeTake.text.trim() === text.trim()
                      );
                      const isArabic = containsArabic(paragraph.text);
                      const isSourceCitation =
                        /^(Surat |Hadits riwayat )/i.test(paragraph.text) &&
                        paragraph.text.length < 64;
                      const isTranslation = paragraph.text.startsWith("Artinya:");
                      const useDropCap =
                        index === 0 && !isArabic && paragraph.text.length >= 90;

                      if (isArabic) {
                        return (
                          <p
                            key={`${index}-${paragraph.text.slice(0, 16)}`}
                            dir="rtl"
                            lang="ar"
                            onClick={() => handleParagraphClick(paragraph.startRatio)}
                            style={{ fontFamily: "var(--font-arabic)" }}
                            className={`rounded-xl border px-6 py-5 text-right text-[1.6rem] leading-[2.3] text-ink transition-colors duration-200 sm:text-[1.85rem] ${
                              isActiveParagraph
                                ? "border-accent/30 bg-accent-soft"
                                : isSeekable
                                ? "cursor-pointer border-line bg-canvas hover:bg-recess/70"
                                : "border-line bg-canvas"
                            }`}
                          >
                            {paragraph.text}
                          </p>
                        );
                      }

                      return (
                        <p
                          key={`${index}-${paragraph.text.slice(0, 16)}`}
                          onClick={() => handleParagraphClick(paragraph.startRatio)}
                          className={`-mx-3 rounded-lg px-3 py-1.5 transition-colors duration-200 ${
                            isActiveParagraph
                              ? "bg-accent-soft text-ink"
                              : isSeekable
                              ? "cursor-pointer hover:bg-canvas"
                              : ""
                          } ${
                            isSourceCitation
                              ? "font-sans text-xs font-medium tracking-wide text-ink-muted"
                              : isTranslation
                              ? "italic text-ink/90"
                              : ""
                          } ${
                            useDropCap
                              ? "first-letter:float-left first-letter:mr-2.5 first-letter:mt-1 first-letter:font-serif first-letter:text-[3.35rem] first-letter:font-semibold first-letter:leading-[0.82] first-letter:text-accent"
                              : ""
                          }`}
                        >
                          {paragraph.text}
                        </p>
                      );
                    })
                  )}
                </div>
              ) : (
                <div>
                  <label htmlFor="manuscript-editor" className="sr-only">
                    Edit naskah untuk diubah menjadi suara
                  </label>
                  <textarea
                    id="manuscript-editor"
                    dir="auto"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    rows={15}
                    maxLength={MAX_TEXT_LENGTH}
                    placeholder="Tulis atau tempel naskah yang ingin diubah menjadi suara..."
                    className="min-h-[340px] w-full resize-y rounded-lg border border-line bg-canvas px-4 py-4 font-serif text-[1.0625rem] leading-[1.85] text-ink transition-colors duration-150 focus:border-accent focus:bg-paper focus:outline-none"
                  />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
                    <span className="font-mono tabular-nums">
                      {text.length.toLocaleString("id-ID")} / {MAX_TEXT_LENGTH.toLocaleString("id-ID")} karakter
                    </span>
                    <div className="flex flex-wrap items-center gap-4">
                      {text.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setText("")}
                          className="inline-flex items-center gap-1.5 font-medium text-ink-muted transition-colors hover:text-ink"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Kosongkan</span>
                        </button>
                      )}
                      {isEdited && (
                        <button
                          type="button"
                          onClick={() => setText(DEFAULT_MANUSCRIPT)}
                          className="inline-flex items-center gap-1.5 font-medium text-accent transition-colors hover:text-accent-hover"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Kembalikan naskah awal</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {mode === "read" && (
                <p className="mt-6 text-xs text-ink-muted">
                  {activeTake && activeTake.text.trim() === text.trim()
                    ? "Ketuk paragraf untuk melompat ke bagian tersebut, atau klik dua kali untuk mengedit."
                    : "Klik dua kali paragraf atau pilih Edit Teks untuk mengubah isi naskah."}
                </p>
              )}
            </div>

            <AudioPlayerPanel
              take={activeTake}
              isPlaying={isPlaying}
              isGenerating={isGenerating}
              elapsedSeconds={elapsedSeconds}
              currentTime={currentTime}
              duration={duration}
              playbackRate={playbackRate}
              volume={volume}
              isMuted={isMuted}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeekRatio}
              onSkip={handleSkip}
              onSpeedChange={setPlaybackRate}
              onVolumeChange={(next) => {
                setVolume(next);
                if (next > 0 && isMuted) setIsMuted(false);
              }}
              onToggleMute={() => setIsMuted((prev) => !prev)}
              onDownload={() => activeTake && handleDownloadTake(activeTake)}
              onGenerate={() => void handleGenerate(false)}
              onOpenVideo={handleOpenVideoForCurrent}
            />
          </section>

          {/* Secondary Column: Atmospheric Illustration + Voice Controls */}
          <aside id="suara" className="space-y-6">
            <figure className="overflow-hidden rounded-xl border border-line bg-paper">
              <div className="aspect-[4/3] w-full overflow-hidden bg-recess">
                {imageError ? (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#e2e8ee] via-[#cfd9e3] to-[#b5c4d2] px-6 text-center">
                    <span className="font-serif text-base italic text-accent">
                      Hening setelah badai
                    </span>
                  </div>
                ) : (
                  <img
                    src={HERO_IMAGE_SRC}
                    alt="Pemandangan danau berkabut yang tenang saat fajar setelah hujan"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <figcaption className="px-5 py-3.5 font-serif text-xs italic text-ink-muted">
                Ilustrasi — Ketenangan setelah melewati badai yang tak diceritakan.
              </figcaption>
            </figure>

            <div className="rounded-xl border border-line bg-paper px-6 py-6">
              <h2 className="text-sm font-semibold text-ink">Karakter suara</h2>
              <div
                role="radiogroup"
                aria-label="Pilih karakter suara"
                className="mt-3 divide-y divide-line"
              >
                {VOICES.map((voice) => {
                  const selected = selectedVoice === voice.id;
                  return (
                    <button
                      key={voice.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSelectedVoice(voice.id)}
                      className="flex min-h-[48px] w-full items-center justify-between gap-4 py-2.5 text-left transition-colors duration-150 hover:text-accent"
                    >
                      <div className="min-w-0">
                        <span
                          className={`block text-sm font-medium ${
                            selected ? "text-accent" : "text-ink"
                          }`}
                        >
                          {voice.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-ink-muted">
                          {voice.gender} · {voice.character}
                        </span>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                          selected
                            ? "border-accent bg-accent text-white"
                            : "border-line bg-paper"
                        }`}
                        aria-hidden="true"
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-6">
                <h2 className="text-sm font-semibold text-ink">Pembawaan</h2>
                <div
                  className="mt-3 grid grid-cols-2 gap-2"
                  role="radiogroup"
                  aria-label="Pilih pembawaan narasi"
                >
                  {TONE_PRESETS.map((tone) => {
                    const active = selectedTone === tone.id;
                    return (
                      <button
                        key={tone.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSelectedTone(tone.id)}
                        className={`min-h-[56px] rounded-lg border px-3 py-2.5 text-left transition-colors duration-150 ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-line bg-paper text-ink hover:bg-canvas"
                        }`}
                      >
                        <span className="block text-sm font-medium">{tone.label}</span>
                        <span className="mt-0.5 block text-[11px] text-ink-muted">
                          {tone.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6">
                <label
                  htmlFor="custom-direction"
                  className="block text-sm font-semibold text-ink"
                >
                  Arahan tambahan
                </label>
                <input
                  id="custom-direction"
                  type="text"
                  value={customDirection}
                  onChange={(event) => setCustomDirection(event.target.value)}
                  maxLength={180}
                  placeholder="Misal: sedikit lebih pelan di kalimat terakhir"
                  className="mt-2 min-h-[42px] w-full rounded-lg border border-line bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 transition-colors duration-150 focus:border-accent focus:bg-paper focus:outline-none"
                />
              </div>

              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  onClick={() => void handleGenerate(false)}
                  disabled={isGenerating}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Memproses suara… ({elapsedSeconds} dtk)</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {activeTake ? "Buat Ulang Suara" : "Ubah Menjadi Suara"}
                      </span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleOpenVideoForCurrent}
                  disabled={isGenerating}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-line bg-paper px-5 py-2.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-recess disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Film className="h-4 w-4 text-accent" aria-hidden="true" />
                  <span>Ubah Menjadi Video</span>
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* Session Takes List */}
        <section id="rekaman" className="mt-12 border-t border-line pt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-xl font-semibold text-ink">Riwayat rekaman</h2>
            <span className="text-xs text-ink-muted">
              {takes.length === 0
                ? "Belum ada rekaman pada sesi ini"
                : `${takes.length} rekaman siap dibandingkan`}
            </span>
          </div>

          {takes.length === 0 ? (
            <p className="mt-4 text-sm text-ink-muted">
              Setiap kali Anda menekan Buat Suara, hasilnya tersimpan sementara di sini agar mudah dibandingkan antar karakter suara.
            </p>
          ) : (
            <div className="mt-5 divide-y divide-line overflow-hidden rounded-xl border border-line bg-paper">
              {takes.map((take) => {
                const isSelected = take.id === activeTakeId;
                const snippet = take.text.length > 96 ? `${take.text.slice(0, 96)}…` : take.text;
                return (
                  <div
                    key={take.id}
                    className={`flex flex-col gap-4 px-5 py-4 transition-colors duration-150 sm:flex-row sm:items-center sm:justify-between ${
                      isSelected ? "bg-accent-soft/60" : "hover:bg-canvas"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectTake(take)}
                      className="flex min-w-0 flex-1 items-start gap-3.5 text-left"
                    >
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          isSelected
                            ? "bg-accent text-white"
                            : "border border-line bg-paper text-ink"
                        }`}
                        aria-hidden="true"
                      >
                        <Play className="h-3.5 w-3.5 translate-x-0.5 fill-current" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-semibold text-ink">{take.voice}</span>
                          <span className="text-ink-muted" aria-hidden="true">·</span>
                          <span className="capitalize text-ink-muted">{take.tone}</span>
                          <span className="text-ink-muted" aria-hidden="true">·</span>
                          <span className="font-mono text-xs tabular-nums text-ink-muted">
                            {formatTime(take.duration)}
                          </span>
                          <span className="text-ink-muted" aria-hidden="true">·</span>
                          <span className="font-mono text-xs tabular-nums text-ink-muted">
                            {formatFileSize(take.byteLength)}
                          </span>
                        </span>
                        <span className="mt-1 block truncate font-serif text-sm text-ink-muted">
                          {snippet}
                        </span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenVideoForTake(take)}
                        aria-label={`Ubah rekaman ${take.voice} menjadi video`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-paper px-3.5 text-xs font-medium text-ink transition-colors duration-150 hover:bg-recess"
                      >
                        <Film className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        <span>Video</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadTake(take)}
                        aria-label={`Unduh rekaman ${take.voice}`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-paper px-3.5 text-xs font-medium text-ink transition-colors duration-150 hover:bg-recess"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>WAV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTake(take.id)}
                        aria-label={`Hapus rekaman ${take.voice}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-recess hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="mt-10 border-t border-line py-7">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-ink-muted">
          <span>Suara Refleksi</span>
          <span>Format keluaran WAV · MP4/WebM</span>
        </div>
      </footer>

      {(() => {
        const videoTake = takes.find((item) => item.id === videoTakeId) ?? activeTake;
        if (!isVideoOpen || !videoTake) return null;
        const matchedPreset = MANUSCRIPT_PRESETS.find(
          (preset) => preset.text.trim() === videoTake.text.trim()
        );
        return (
          <VideoStudioModal
            isOpen={isVideoOpen}
            onClose={() => setIsVideoOpen(false)}
            take={videoTake}
            defaultTitle={matchedPreset?.title ?? "Naskah Refleksi"}
            backgroundImageSrc={HERO_IMAGE_SRC}
          />
        );
      })()}
    </div>
  );
}

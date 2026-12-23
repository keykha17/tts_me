import { containsArabic, formatTime, splitParagraphsWithRanges } from "./audio";
import type { ParagraphRange } from "./audio";

export type VideoAspect = "9:16" | "16:9" | "1:1";
export type VideoTheme = "fajar" | "malam" | "kertas";

export interface VideoAspectConfig {
  id: VideoAspect;
  label: string;
  hint: string;
  width: number;
  height: number;
}

export interface VideoThemeConfig {
  id: VideoTheme;
  label: string;
  hint: string;
  swatch: string;
}

export const VIDEO_ASPECTS: VideoAspectConfig[] = [
  {
    id: "9:16",
    label: "9:16 Vertikal",
    hint: "Reels · TikTok · Status",
    width: 720,
    height: 1280,
  },
  {
    id: "16:9",
    label: "16:9 Lanskap",
    hint: "YouTube · Presentasi",
    width: 1280,
    height: 720,
  },
  {
    id: "1:1",
    label: "1:1 Persegi",
    hint: "Feed Instagram",
    width: 960,
    height: 960,
  },
];

export const VIDEO_THEMES: VideoThemeConfig[] = [
  {
    id: "fajar",
    label: "Fajar Kabut",
    hint: "Foto latar dengan scrim gelap",
    swatch: "linear-gradient(135deg, #2d3f50 0%, #687f93 100%)",
  },
  {
    id: "malam",
    label: "Malam Tenang",
    hint: "Biru malam hangat & hening",
    swatch: "linear-gradient(135deg, #0d1620 0%, #1d3a54 100%)",
  },
  {
    id: "kertas",
    label: "Kertas Arsip",
    hint: "Terang, bersih, & klasik",
    swatch: "linear-gradient(135deg, #f4f5f2 0%, #dfe5ea 100%)",
  },
];

export function getAspectConfig(aspect: VideoAspect): VideoAspectConfig {
  return VIDEO_ASPECTS.find((item) => item.id === aspect) ?? VIDEO_ASPECTS[0];
}

export function pickSupportedVideoMimeType(): { mimeType: string; extension: "mp4" | "webm" } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "", extension: "webm" };
  }

  const candidates: Array<{ mimeType: string; extension: "mp4" | "webm" }> = [
    { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", extension: "mp4" },
    { mimeType: "video/mp4", extension: "mp4" },
    { mimeType: "video/webm;codecs=vp9,opus", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", extension: "webm" },
    { mimeType: "video/webm", extension: "webm" },
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: "", extension: "webm" };
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let currentLine = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${currentLine} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      lines.push(currentLine);
      currentLine = words[i];
    }
  }
  lines.push(currentLine);
  return lines;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  zoom: number
) {
  const imgRatio = image.naturalWidth / Math.max(1, image.naturalHeight);
  const canvasRatio = width / Math.max(1, height);

  let drawW = width;
  let drawH = height;

  if (imgRatio > canvasRatio) {
    drawH = height * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = width * zoom;
    drawH = drawW / imgRatio;
  }

  const x = (width - drawW) / 2;
  const y = (height - drawH) / 2;
  ctx.drawImage(image, x, y, drawW, drawH);
}

export interface RenderFrameOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  theme: VideoTheme;
  title: string;
  paragraphs: ParagraphRange[];
  currentTime: number;
  duration: number;
  showWaveform: boolean;
  peaks: number[];
  liveBars?: number[];
  backgroundImage?: HTMLImageElement | null;
}

export function renderVideoFrame(options: RenderFrameOptions) {
  const {
    ctx,
    width,
    height,
    theme,
    title,
    paragraphs,
    currentTime,
    duration,
    showWaveform,
    peaks,
    liveBars,
    backgroundImage,
  } = options;

  const safeDuration = Math.max(0.01, duration);
  const progress = Math.max(0, Math.min(1, currentTime / safeDuration));
  const isLightTheme = theme === "kertas";
  const isPortrait = height > width;
  const minSide = Math.min(width, height);

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 1. Background layer
  if (theme === "fajar") {
    ctx.fillStyle = "#16222e";
    ctx.fillRect(0, 0, width, height);

    if (backgroundImage && backgroundImage.complete && backgroundImage.naturalWidth > 0) {
      // Gentle Ken Burns slow zoom across the duration of the narration
      const zoom = 1.03 + progress * 0.08;
      drawCoverImage(ctx, backgroundImage, width, height, zoom);
    } else {
      const fallbackGrad = ctx.createLinearGradient(0, 0, width, height);
      fallbackGrad.addColorStop(0, "#243546");
      fallbackGrad.addColorStop(1, "#41576c");
      ctx.fillStyle = fallbackGrad;
      ctx.fillRect(0, 0, width, height);
    }

    // Measured contrast scrim so white typography always clears 4.5:1
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, "rgba(12, 20, 29, 0.58)");
    scrim.addColorStop(0.5, "rgba(12, 20, 29, 0.64)");
    scrim.addColorStop(1, "rgba(10, 17, 25, 0.78)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  } else if (theme === "malam") {
    const baseGrad = ctx.createLinearGradient(0, 0, width * 0.4, height);
    baseGrad.addColorStop(0, "#0e1722");
    baseGrad.addColorStop(0.55, "#152536");
    baseGrad.addColorStop(1, "#1e364c");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle shifting atmospheric light
    const glowX = width * (0.3 + 0.4 * Math.sin(progress * Math.PI));
    const glowY = height * 0.38;
    const radial = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, minSide * 0.85);
    radial.addColorStop(0, "rgba(130, 165, 198, 0.14)");
    radial.addColorStop(1, "rgba(14, 23, 34, 0)");
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);
  } else {
    // Kertas arsip (light theme)
    ctx.fillStyle = "#f4f6f7";
    ctx.fillRect(0, 0, width, height);

    const frameMargin = Math.round(minSide * 0.055);
    ctx.strokeStyle = "#d5dce2";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      frameMargin,
      frameMargin,
      width - frameMargin * 2,
      height - frameMargin * 2
    );
  }

  // Palette tokens
  const primaryTextColor = isLightTheme ? "#171b20" : "#f7f9fb";
  const secondaryTextColor = isLightTheme ? "#525f6d" : "rgba(235, 241, 247, 0.72)";
  const accentColor = isLightTheme ? "#1d3a54" : "#d8e6f2";
  const ruleColor = isLightTheme ? "rgba(29, 58, 84, 0.18)" : "rgba(255, 255, 255, 0.22)";

  const padX = Math.round(width * (isPortrait ? 0.1 : 0.12));
  const maxTextWidth = width - padX * 2;
  const topAnchorY = Math.round(height * (isPortrait ? 0.11 : 0.12));
  const bottomAnchorY = Math.round(height * (isPortrait ? 0.87 : 0.86));

  // 2. Top editorial title
  const trimmedTitle = title.trim();
  if (trimmedTitle) {
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `500 ${Math.round(minSide * 0.028)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = secondaryTextColor;
    ctx.fillText(trimmedTitle, width / 2, topAnchorY, maxTextWidth);

    // Delicate hairline divider beneath title
    ctx.fillStyle = ruleColor;
    ctx.fillRect(width / 2 - 28, topAnchorY + Math.round(minSide * 0.032), 56, 1.5);
  }

  // 3. Active paragraph + smooth fade transition
  const activeParagraph =
    paragraphs.find((p) => progress >= p.startRatio && progress < p.endRatio) ??
    paragraphs[paragraphs.length - 1];

  if (activeParagraph) {
    const segSpan = Math.max(0.01, activeParagraph.endRatio - activeParagraph.startRatio);
    const localProgress = Math.max(0, Math.min(1, (progress - activeParagraph.startRatio) / segSpan));
    const fadeWindow = Math.min(0.14, 0.55 / safeDuration / segSpan);

    let alpha = 1;
    if (localProgress < fadeWindow) {
      alpha = localProgress / Math.max(0.001, fadeWindow);
    } else if (localProgress > 1 - fadeWindow) {
      alpha = (1 - localProgress) / Math.max(0.001, fadeWindow);
    }
    alpha = Math.max(0, Math.min(1, alpha));
    const subtleRise = (1 - alpha) * 10;

    const isArabic = containsArabic(activeParagraph.text);
    const isSourceCitation =
      /^(Surat |Hadits riwayat )/i.test(activeParagraph.text) &&
      activeParagraph.text.length < 64;
    const isTranslation = activeParagraph.text.startsWith("Artinya:");

    const baseFontSize = isArabic
      ? Math.round(minSide * (isPortrait ? 0.068 : 0.056))
      : isSourceCitation
      ? Math.round(minSide * 0.032)
      : isTranslation
      ? Math.round(minSide * (isPortrait ? 0.042 : 0.038))
      : Math.round(minSide * (isPortrait ? 0.05 : 0.045));

    const maxBodyHeight = (bottomAnchorY - topAnchorY) * 0.62;
    let fontSize = baseFontSize;
    let lines: string[] = [];
    let lineHeight = fontSize * 1.55;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (isArabic) {
        ctx.direction = "rtl";
        ctx.font = `400 ${fontSize}px "Amiri", "Traditional Arabic", serif`;
        lineHeight = fontSize * 1.95;
      } else if (isSourceCitation) {
        ctx.direction = "ltr";
        ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        lineHeight = fontSize * 1.55;
      } else if (isTranslation) {
        ctx.direction = "ltr";
        ctx.font = `italic 400 ${fontSize}px "Lora", Georgia, serif`;
        lineHeight = fontSize * 1.62;
      } else {
        ctx.direction = "ltr";
        ctx.font = `400 ${fontSize}px "Lora", Georgia, serif`;
        lineHeight = fontSize * 1.58;
      }

      lines = wrapTextLines(ctx, activeParagraph.text, maxTextWidth);
      if (lines.length * lineHeight <= maxBodyHeight || fontSize <= 18) {
        break;
      }
      fontSize = Math.round(fontSize * 0.88);
    }

    const totalTextHeight = lines.length * lineHeight;
    const centerY = (topAnchorY + bottomAnchorY) / 2 - Math.round(minSide * 0.015);
    const startY = centerY - totalTextHeight / 2 + lineHeight / 2 + subtleRise;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Subtle soft panel behind Arabic verses for reverent legibility
    if (isArabic) {
      const boxPadX = Math.round(minSide * 0.045);
      const boxPadY = Math.round(minSide * 0.04);
      const boxW = Math.min(width - padX * 1.2, maxTextWidth + boxPadX * 1.4);
      const boxH = totalTextHeight + boxPadY * 2;
      ctx.fillStyle = isLightTheme
        ? "rgba(255, 255, 255, 0.72)"
        : "rgba(255, 255, 255, 0.06)";
      ctx.strokeStyle = ruleColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect((width - boxW) / 2, centerY - boxH / 2 + subtleRise, boxW, boxH, 16);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = isSourceCitation ? secondaryTextColor : primaryTextColor;
    lines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, startY + idx * lineHeight);
    });
    ctx.restore();
  }

  // 4. Bottom audio waveform + hairline progress + timestamp
  ctx.direction = "ltr";
  const barAreaWidth = Math.min(maxTextWidth, Math.round(width * 0.62));
  const barStartX = (width - barAreaWidth) / 2;

  if (showWaveform) {
    const barCount = 34;
    const barGap = Math.max(3, Math.round(barAreaWidth / (barCount * 3.1)));
    const barW = Math.max(3, (barAreaWidth - barGap * (barCount - 1)) / barCount);
    const maxWaveH = Math.round(minSide * 0.055);
    const waveCenterY = bottomAnchorY - Math.round(minSide * 0.032);

    for (let i = 0; i < barCount; i += 1) {
      let amplitude = 0.2;
      if (liveBars && liveBars.length > 0) {
        const mapped = Math.floor((i / barCount) * liveBars.length);
        amplitude = Math.max(0.12, Math.min(1, liveBars[mapped] ?? 0.2));
      } else if (peaks.length > 0) {
        const mapped = Math.floor((i / barCount) * peaks.length);
        amplitude = Math.max(0.12, Math.min(1, peaks[mapped] ?? 0.2));
      }

      const barH = Math.max(4, amplitude * maxWaveH);
      const x = barStartX + i * (barW + barGap);
      const y = waveCenterY - barH / 2;
      const barRatio = i / Math.max(1, barCount - 1);

      ctx.fillStyle = barRatio <= progress ? accentColor : ruleColor;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, Math.min(2, barW / 2));
      ctx.fill();
    }
  }

  // Hairline progress bar
  const trackY = bottomAnchorY + Math.round(minSide * 0.022);
  ctx.fillStyle = ruleColor;
  ctx.beginPath();
  ctx.roundRect(barStartX, trackY, barAreaWidth, 3, 2);
  ctx.fill();

  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect(barStartX, trackY, Math.max(3, barAreaWidth * progress), 3, 2);
  ctx.fill();

  // Subtle timestamp
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `400 ${Math.round(minSide * 0.023)}px "IBM Plex Mono", monospace`;
  ctx.fillStyle = secondaryTextColor;
  ctx.fillText(
    `${formatTime(currentTime)} / ${formatTime(duration)}`,
    width / 2,
    trackY + Math.round(minSide * 0.032)
  );

  ctx.restore();
}

export function buildParagraphTimeline(text: string): ParagraphRange[] {
  return splitParagraphsWithRanges(text);
}

export function buildVideoFilename(title: string, aspect: VideoAspect, extension: "mp4" | "webm") {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const ratioSlug = aspect.replace(":", "x");
  return `${slug || "suara-refleksi"}-${ratioSlug}.${extension}`;
}

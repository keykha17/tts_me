import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(["Charon", "Kore", "Zephyr", "Fenrir", "Puck"]);
const MAX_TEXT_LENGTH = 5000;
const MAX_STYLE_LENGTH = 540;
const ARABIC_SCRIPT_RE = /[\u0600-\u06FF]/;

// Dedicated v1beta client for Gemini 3.8 TTS models.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface AudioCandidate {
  data?: string;
  mime_type?: string;
}

function extractAudioOutput(interaction: unknown): AudioCandidate | null {
  if (!interaction || typeof interaction !== "object") {
    return null;
  }

  const record = interaction as {
    output_audio?: AudioCandidate;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string }>;
    }>;
  };

  if (record.output_audio?.data) {
    return record.output_audio;
  }

  if (Array.isArray(record.steps)) {
    for (let i = record.steps.length - 1; i >= 0; i -= 1) {
      const step = record.steps[i];
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        const audioPart = step.content.find((part) => part?.type === "audio" && part.data);
        if (audioPart) {
          return { data: audioPart.data, mime_type: audioPart.mime_type };
        }
      }
    }
  }

  return null;
}

function getErrorStatus(error: unknown): number {
  if (!error || typeof error !== "object") {
    return 500;
  }
  const err = error as { status?: number; statusCode?: number; code?: number };
  if (typeof err.status === "number" && err.status >= 400 && err.status < 600) {
    return err.status;
  }
  if (typeof err.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600) {
    return err.statusCode;
  }
  return 500;
}

function getPublicErrorMessage(error: unknown, status: number): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? "");
  const lower = rawMessage.toLowerCase();

  if (status === 401 || status === 403 || lower.includes("api_key_invalid") || lower.includes("permission_denied")) {
    return "Kunci API Gemini belum valid atau belum dikonfigurasi. Periksa panel Settings > Secrets.";
  }
  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("quota")) {
    return "Batas kuota pemrosesan suara sedang tercapai. Tunggu sejenak lalu coba kembali.";
  }
  if (status === 404 || lower.includes("not_found")) {
    return "Layanan suara sedang tidak tersedia. Silakan coba beberapa saat lagi.";
  }
  return "Gagal memproses suara. Periksa koneksi lalu coba kembali.";
}

async function generateSpeechWithRetry(params: {
  text: string;
  voice: string;
  language: string;
  style: string;
}) {
  let lastError: unknown;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: params.text,
            annotations: [
              {
                type: "speech_metadata",
                style: params.style,
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: params.language,
              voice: params.voice,
            },
          ],
        },
        store: false,
      });

      return interaction;
    } catch (error) {
      lastError = error;
      const status = getErrorStatus(error);
      const isRetryable = status >= 500 && status < 600;
      if (!isRetryable || attempt === maxAttempts) {
        throw error;
      }
      const delayMs = 350 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/tts", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "Layanan suara belum memiliki kunci API. Periksa panel Settings > Secrets.",
      });
      return;
    }

    const body = req.body as {
      text?: unknown;
      voice?: unknown;
      style?: unknown;
      language?: unknown;
    };

    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (!text) {
      res.status(400).json({ error: "Teks naskah tidak boleh kosong." });
      return;
    }
    if (text.length > MAX_TEXT_LENGTH) {
      res.status(400).json({
        error: `Panjang naskah maksimal ${MAX_TEXT_LENGTH.toLocaleString("id-ID")} karakter.`,
      });
      return;
    }

    const requestedVoice = typeof body?.voice === "string" ? body.voice : "Charon";
    const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : "Charon";

    const rawStyle = typeof body?.style === "string" ? body.style.trim() : "";
    const baseStyle =
      rawStyle ||
      "Calm, warm, contemplative Indonesian narration with natural gentle pauses at commas, em-dashes, and paragraph breaks.";
    const arabicGuidance = ARABIC_SCRIPT_RE.test(text)
      ? " Pronounce all Arabic Quranic verses and Hadith accurately with clear classical Arabic articulation (fusha), measured reverent cadence, and brief quiet pauses before and after each Arabic passage before returning smoothly to warm Indonesian."
      : "";
    const style = `${baseStyle}${arabicGuidance}`.slice(0, MAX_STYLE_LENGTH);

    const requestedLanguage = typeof body?.language === "string" ? body.language.trim() : "id-ID";
    const language = /^[a-z]{2}-[A-Z]{2}$/.test(requestedLanguage) ? requestedLanguage : "id-ID";

    try {
      const interaction = await generateSpeechWithRetry({ text, voice, language, style });
      const audioOutput = extractAudioOutput(interaction);

      if (!audioOutput?.data) {
        res.status(502).json({
          error: "Suara tidak dihasilkan dari respons layanan. Silakan coba kembali.",
        });
        return;
      }

      const wavBuffer = Buffer.from(audioOutput.data, "base64");
      res.json({
        audio: audioOutput.data,
        mimeType: audioOutput.mime_type || "audio/wav",
        voice,
        byteLength: wavBuffer.byteLength,
      });
    } catch (error) {
      const status = getErrorStatus(error);
      console.error("TTS generation failed:", status, error instanceof Error ? error.message : error);
      res.status(status).json({ error: getPublicErrorMessage(error, status) });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Not found");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Suara Refleksi server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

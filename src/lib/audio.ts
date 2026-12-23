export type VoiceId = "Charon" | "Kore" | "Zephyr" | "Fenrir" | "Puck";

export type ToneId = "reflektif" | "empatik" | "puitis" | "netral";

export interface VoiceOption {
  id: VoiceId;
  label: string;
  gender: "Pria" | "Wanita";
  character: string;
}

export interface TonePreset {
  id: ToneId;
  label: string;
  hint: string;
  stylePrompt: string;
}

export interface AudioTake {
  id: string;
  createdAt: number;
  text: string;
  voice: VoiceId;
  tone: ToneId;
  customDirection: string;
  objectUrl: string;
  mimeType: string;
  byteLength: number;
  duration: number;
  peaks: number[];
}

export interface ManuscriptPreset {
  id: string;
  shortLabel: string;
  title: string;
  text: string;
}

export const MANUSCRIPT_PRESETS: ManuscriptPreset[] = [
  {
    id: "kamu-tidak-tertinggal",
    shortLabel: "Kamu Tidak Tertinggal",
    title: "Kamu Tidak Tertinggal",
    text: `Kamu tidak tertinggal.

Kamu cuma terlalu sering melihat hidup orang lain, sampai lupa melihat nikmat yang Allah berikan kepadamu.

Ada yang sudah mapan. Ada yang sudah menikah. Ada yang usahanya terlihat berhasil. Lalu kamu bertanya, kenapa hidupku begini saja?

Padahal Allah berfirman:

وَلَا تَمُدَّنَّ عَيْنَيْكَ إِلَىٰ مَا مَتَّعْنَا بِهِ أَزْوَاجًا مِّنْهُمْ زَهْرَةَ الْحَيَاةِ الدُّنْيَا لِنَفْتِنَهُمْ فِيهِ ۚ وَرِزْقُ رَبِّكَ خَيْرٌ وَأَبْقَىٰ

Artinya: Janganlah sekali-kali engkau tujukan pandangan matamu pada kenikmatan yang telah Kami anugerahkan kepada beberapa golongan dari mereka sebagai bunga kehidupan dunia, agar Kami uji mereka dengan kesenangan itu. Karunia Tuhanmu lebih baik dan lebih kekal.

Surat Thaha ayat 131.

Rasulullah shallallahu alaihi wasallam juga bersabda:

انْظُرُوا إِلَى مَنْ هُوَ أَسْفَلَ مِنْكُمْ، وَلَا تَنْظُرُوا إِلَى مَنْ هُوَ فَوْقَكُمْ، فَهُوَ أَجْدَرُ أَنْ لَا تَزْدَرُوا نِعْمَةَ اللَّهِ عَلَيْكُمْ

Artinya: Lihatlah orang yang berada di bawah kalian, dan janganlah melihat orang yang berada di atas kalian. Hal itu lebih pantas agar kalian tidak meremehkan nikmat Allah yang diberikan kepada kalian.

Hadits riwayat Bukhari dan Muslim.

Jadi pelan pelan saja. Jalanmu tidak harus sama dengan jalan orang lain. Yang penting, hari ini kamu lebih dekat kepada Allah daripada kemarin.`,
  },
  {
    id: "mengerti-yang-berubah",
    shortLabel: "Mengerti yang Berubah",
    title: "Ruang untuk Mengerti yang Berubah",
    text: `Jangan buru-buru menghakimi seseorang hanya karena ia tidak lagi sama seperti dulu. Banyak orang berubah bukan karena lupa siapa dirinya, melainkan karena baru saja melewati badai yang tak pernah ia ceritakan.

Kekecewaan yang berulang, tanggung jawab yang makin berat, atau ilmu yang bertambah perlahan menggeser cara pandang manusia. Jika hari ini ia lebih tenang dan lebih selektif, mungkin bukan karena sombong—melainkan karena ia akhirnya belajar melindungi hatinya sendiri.

Berilah ruang untuk mengerti orang yang berubah. Dan jika kamu sendiri yang sedang berubah, pastikan kamu tumbuh menjadi lebih bijak—bukan sekadar dikendalikan oleh luka, tanpa pernah kehilangan hati nurani.`,
  },
];

export const DEFAULT_MANUSCRIPT = MANUSCRIPT_PRESETS[0].text;

export function containsArabic(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export const VOICES: VoiceOption[] = [
  {
    id: "Charon",
    label: "Charon",
    gender: "Pria",
    character: "Dalam & tenang",
  },
  {
    id: "Kore",
    label: "Kore",
    gender: "Wanita",
    character: "Hangat & jernih",
  },
  {
    id: "Zephyr",
    label: "Zephyr",
    gender: "Wanita",
    character: "Lembut & sejuk",
  },
  {
    id: "Fenrir",
    label: "Fenrir",
    gender: "Pria",
    character: "Tegas & berwibawa",
  },
  {
    id: "Puck",
    label: "Puck",
    gender: "Pria",
    character: "Ringan & bersahabat",
  },
];

export const TONE_PRESETS: TonePreset[] = [
  {
    id: "reflektif",
    label: "Reflektif",
    hint: "Tenang dengan jeda alami",
    stylePrompt:
      "Calm, warm, contemplative Indonesian narration with natural gentle pauses at commas, em-dashes, and paragraph breaks.",
  },
  {
    id: "empatik",
    label: "Empatik",
    hint: "Akrab dan menenangkan",
    stylePrompt:
      "Intimate, gentle, empathetic Indonesian voice speaking sincerely and reassuringly as if sharing wisdom with a close friend.",
  },
  {
    id: "puitis",
    label: "Puitis",
    hint: "Pelan, resonant, dan dalam",
    stylePrompt:
      "Measured, lyrical, slow-paced Indonesian poetic narration with quiet warmth, emotional restraint, and lingering pauses between thoughts.",
  },
  {
    id: "netral",
    label: "Jernih",
    hint: "Rapi dan terukur",
    stylePrompt:
      "Clear, articulate, well-paced Indonesian reading voice suitable for an audiobook or thoughtful essay.",
  },
];

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateDurationSeconds(text: string): number {
  const words = countWords(text);
  if (words === 0) return 0;
  // Reflective Indonesian speech averages roughly 125–135 words per minute.
  return Math.max(2, Math.round((words / 128) * 60));
}

export interface ParagraphRange {
  text: string;
  startRatio: number;
  endRatio: number;
}

export function splitParagraphsWithRanges(text: string): ParagraphRange[] {
  const parts = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return [];

  const totalChars = parts.reduce((sum, p) => sum + p.length, 0) || 1;
  let cursor = 0;

  return parts.map((part) => {
    const startRatio = cursor / totalChars;
    cursor += part.length;
    const endRatio = cursor / totalChars;
    return { text: part, startRatio, endRatio };
  });
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const rounded = Math.floor(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binaryString = window.atob(base64);
  const length = binaryString.length;
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function decodeAudioMetadata(
  blob: Blob,
  barCount = 96
): Promise<{ duration: number; peaks: number[] }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    return {
      duration: 0,
      peaks: Array.from({ length: barCount }, () => 0.18),
    };
  }

  const audioContext = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
    const rawPeaks: number[] = [];

    for (let i = 0; i < barCount; i += 1) {
      const start = i * blockSize;
      const end = Math.min(channelData.length, start + blockSize);
      let sumSquares = 0;
      let maxAbs = 0;
      for (let j = start; j < end; j += 1) {
        const sample = Math.abs(channelData[j]);
        if (sample > maxAbs) maxAbs = sample;
        sumSquares += sample * sample;
      }
      const rms = Math.sqrt(sumSquares / Math.max(1, end - start));
      rawPeaks.push(rms * 0.65 + maxAbs * 0.35);
    }

    const peakMax = Math.max(...rawPeaks, 0.01);
    const peaks = rawPeaks.map((value) => {
      const normalized = value / peakMax;
      return Math.max(0.08, Math.min(1, normalized));
    });

    return {
      duration: audioBuffer.duration,
      peaks,
    };
  } catch {
    return {
      duration: 0,
      peaks: Array.from({ length: barCount }, () => 0.2),
    };
  } finally {
    await audioContext.close().catch(() => undefined);
  }
}

export function buildDownloadFilename(voice: VoiceId, tone: ToneId): string {
  const stamp = new Date();
  const hh = String(stamp.getHours()).padStart(2, "0");
  const mm = String(stamp.getMinutes()).padStart(2, "0");
  return `suara-refleksi-${voice.toLowerCase()}-${tone}-${hh}${mm}.wav`;
}

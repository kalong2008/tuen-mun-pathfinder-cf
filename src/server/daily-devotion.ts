import { latestDevotionAudio, type DevotionAudioCard } from "./devotion-feed";
import { ensureVerseOfDay, latestVerses, type VerseOfDay } from "./verse";
import { latestYouTubeDevotions, type YouTubeDevotionKey } from "./youtube";

export type DevotionVideoCard = {
  videoId: string;
  title: string;
};

export type DailyDevotion = {
  verse: VerseOfDay | null;
  videos: Record<YouTubeDevotionKey, DevotionVideoCard | null>;
  audios: Record<"minute" | "gleaning" | "storm", DevotionAudioCard | null>;
};

const EMPTY_VIDEOS: DailyDevotion["videos"] = { minute: null, gleaning: null, storm: null };
const EMPTY_AUDIOS: DailyDevotion["audios"] = { minute: null, gleaning: null, storm: null };

export async function dailyDevotion(): Promise<DailyDevotion> {
  const [verse, videos, audios] = await Promise.all([loadVerse(), loadVideos(), loadAudios()]);
  return { verse, videos, audios };
}

async function loadVerse(): Promise<VerseOfDay | null> {
  try {
    await ensureVerseOfDay();
    const [verse] = await latestVerses(1);
    if (!verse?.passage && !verse?.image) return null;
    return verse;
  } catch (error) {
    console.error("Failed to load the daily verse:", error);
    return null;
  }
}

async function loadVideos(): Promise<DailyDevotion["videos"]> {
  try {
    const latest = await latestYouTubeDevotions();
    return {
      minute: clip(latest.minute),
      gleaning: clip(latest.gleaning),
      storm: clip(latest.storm),
    };
  } catch (error) {
    console.error("Failed to load devotion videos:", error);
    return EMPTY_VIDEOS;
  }
}

function clip(video: { videoId: string; title: string } | null | undefined): DevotionVideoCard | null {
  if (!video?.videoId || !video.title) return null;
  return { videoId: video.videoId, title: video.title };
}

async function loadAudios(): Promise<DailyDevotion["audios"]> {
  try {
    return await latestDevotionAudio();
  } catch (error) {
    console.error("Failed to load devotion audio:", error);
    return EMPTY_AUDIOS;
  }
}

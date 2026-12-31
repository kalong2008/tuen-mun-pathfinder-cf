import { verseOfDay } from "@schema";
import { db, desc, eq } from "void/db";
import { citationFromPassageId, fetchFhlUnv } from "./fhl-unv";
import { serverEnv } from "./worker-env";

export type VerseOfDay = {
  citation: string;
  passage: string;
  image: string | null;
  version: string;
  width: number | null;
  height: number | null;
  attribution: string | null;
};

const VERSION = "FHL和合本";

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function metaContent(html: string, key: string): string | null {
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${key}["']`,
    "i",
  );
  const match = html.match(pattern);
  const value = decodeHtml(match?.[1] ?? match?.[2] ?? "").trim();
  return value || null;
}

function verseUsfm(html: string): string | null {
  const match = html.match(/\/verse-images\/([0-9A-Z]+(?:\.[0-9]+)+)\//);
  return match?.[1] ?? null;
}

const YVP_API = "https://api.youversion.com/v1";
const IMAGE_LANGUAGES = ["zh-TW", "zh-HK"] as const;

type VerseImage = {
  image: string;
  width: number | null;
  height: number | null;
  attribution: string | null;
};

type VerseOfTheDayResponse = {
  passage_id?: string;
  image_id: string | null;
};

type YouVersionDay = {
  passageId: string | null;
  image: VerseImage | null;
};

type YouVersionImageRecord = {
  image_url?: string;
  width?: number;
  height?: number;
  attribution?: string;
};

function dayOfYearUtc(now = new Date()): number {
  const start = Date.UTC(now.getUTCFullYear(), 0, 1);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.floor((today - start) / 86_400_000) + 1;
}

function listingImage(html: string): VerseImage | null {
  const image = metaContent(html, "twitter:image") ?? metaContent(html, "og:image");
  if (!image) return null;
  const size = image.match(/(\d+)x(\d+)/);
  return {
    image,
    width: size ? Number(size[1]) : 640,
    height: size ? Number(size[2]) : 640,
    attribution: null,
  };
}

function cardImageUrl(imageUrl: string): string {
  const url = new URL(imageUrl);
  url.searchParams.set("size", "card");
  return url.toString();
}

function youVersionImage(record: YouVersionImageRecord): VerseImage | null {
  if (!record.image_url) return null;
  return {
    image: cardImageUrl(record.image_url),
    width: record.width ?? null,
    height: record.height ?? null,
    attribution: record.attribution?.trim() || null,
  };
}

let reportedMissingAppKey = false;
let imageUpgradeSkippedOn = "";

async function youVersionGet(path: string): Promise<Response | null> {
  const appKey = serverEnv("YVP_APP_KEY")?.trim();
  if (!appKey) {
    if (!reportedMissingAppKey) {
      reportedMissingAppKey = true;
      console.error("YVP_APP_KEY is not set; verse image stays on the Bible.com picture");
    }
    return null;
  }
  return fetch(`${YVP_API}${path}`, {
    headers: {
      accept: "application/json",
      "X-YVP-App-Key": appKey,
    },
  });
}

/** Official verse of the day: passage id, plus daily art when a language has it. */
async function fetchYouVersionDay(): Promise<YouVersionDay | null> {
  const day = dayOfYearUtc();
  let passageId: string | null = null;
  for (const language of IMAGE_LANGUAGES) {
    const query = new URLSearchParams();
    query.append("language_ranges[]", language);
    const listed = await youVersionGet(`/verse-of-the-days/${day}?${query}`);
    if (!listed) return passageId ? { passageId, image: null } : null;
    if (!listed.ok) {
      throw new Error(`YouVersion verse of the day responded ${listed.status}`);
    }
    const verse = (await listed.json()) as VerseOfTheDayResponse;
    passageId = verse.passage_id?.trim() || passageId;
    if (!verse.image_id) continue;
    const resolved = await youVersionGet(`/images/${encodeURIComponent(verse.image_id)}`);
    if (!resolved) return { passageId, image: null };
    if (resolved.status === 404) continue;
    if (!resolved.ok) {
      throw new Error(`YouVersion image responded ${resolved.status}`);
    }
    const image = youVersionImage((await resolved.json()) as YouVersionImageRecord);
    if (image) return { passageId, image };
  }
  if (!passageId) {
    const listed = await youVersionGet(`/verse-of-the-days/${day}`);
    if (!listed) return null;
    if (!listed.ok) {
      throw new Error(`YouVersion verse of the day responded ${listed.status}`);
    }
    const verse = (await listed.json()) as VerseOfTheDayResponse;
    passageId = verse.passage_id?.trim() || null;
  }
  return passageId ? { passageId, image: null } : null;
}

async function fetchYouVersionImage(): Promise<VerseImage | null> {
  return (await fetchYouVersionDay())?.image ?? null;
}

function isYouVersionImage(image: string | null): boolean {
  return image?.includes("cdn.youversion.com") ?? false;
}

async function readHtml(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: {
      accept: "text/html",
      "accept-language": "zh-TW",
      "user-agent": "Mozilla/5.0",
    },
  });
  if (!response.ok) {
    throw new Error(`Bible.com responded ${response.status}`);
  }
  return response.text();
}

async function fetchBibleComReference(): Promise<{
  passageId: string;
  image: VerseImage | null;
} | null> {
  try {
    const listing = await readHtml("https://www.bible.com/zh-TW/verse-of-the-day");
    const passageId = verseUsfm(listing);
    if (!passageId) {
      throw new Error("Bible.com verse reference was missing");
    }
    return { passageId, image: listingImage(listing) };
  } catch (error) {
    console.error("Failed to read the Bible.com verse:", error);
    return null;
  }
}

async function fetchFhlVerse(passageId: string | null): Promise<{ citation: string; passage: string } | null> {
  if (!passageId) return null;
  try {
    return await fetchFhlUnv(passageId);
  } catch (error) {
    console.error("Failed to read the FHL 和合本 verse:", error);
    const citation = citationFromPassageId(passageId);
    return citation ? { citation, passage: "" } : null;
  }
}

async function fetchTodayVerse() {
  let passageId: string | null = null;
  let image: VerseImage | null = null;
  try {
    const day = await fetchYouVersionDay();
    passageId = day?.passageId ?? null;
    image = day?.image ?? null;
  } catch (error) {
    console.error("Failed to load the YouVersion verse of the day:", error);
  }
  if (!passageId || !image) {
    const bibleCom = await fetchBibleComReference();
    passageId = passageId ?? bibleCom?.passageId ?? null;
    image = image ?? bibleCom?.image ?? null;
  }
  const text = await fetchFhlVerse(passageId);
  if (!text && !image) {
    throw new Error("Verse of the day was missing");
  }
  return {
    date: todayUtc(),
    citation: text?.citation ?? "",
    version: text?.passage ? VERSION : "",
    passage: text?.passage ?? "",
    image: image?.image ?? null,
    width: image?.width ?? null,
    height: image?.height ?? null,
    attribution: image?.attribution ?? null,
  };
}

function verseTextMissing(row: { citation: string; passage: string; version: string }): boolean {
  return !row.citation.trim() || !row.passage.trim() || row.version !== VERSION;
}

async function fillVerseText(id: number): Promise<void> {
  try {
    const verse = await fetchTodayVerse();
    if (!verse.passage) return;
    await db
      .update(verseOfDay)
      .set({
        citation: verse.citation,
        passage: verse.passage,
        version: verse.version,
      })
      .where(eq(verseOfDay.id, id));
  } catch (error) {
    console.error("Failed to refresh the verse text:", error);
  }
}

async function upgradeVerseImage(id: number, today: string): Promise<void> {
  try {
    const image = await fetchYouVersionImage();
    if (!serverEnv("YVP_APP_KEY")?.trim()) return;
    if (!image) {
      imageUpgradeSkippedOn = today;
      return;
    }
    await db
      .update(verseOfDay)
      .set({
        image: image.image,
        width: image.width,
        height: image.height,
        attribution: image.attribution,
      })
      .where(eq(verseOfDay.id, id));
  } catch (error) {
    imageUpgradeSkippedOn = today;
    console.error("Failed to refresh the verse image:", error);
  }
}

export async function ensureVerseOfDay(): Promise<void> {
  const today = todayUtc();
  const [existing] = await db
    .select({
      id: verseOfDay.id,
      image: verseOfDay.image,
      citation: verseOfDay.citation,
      passage: verseOfDay.passage,
      version: verseOfDay.version,
    })
    .from(verseOfDay)
    .where(eq(verseOfDay.date, today))
    .orderBy(desc(verseOfDay.id))
    .limit(1);
  if (existing) {
    if (verseTextMissing(existing)) {
      await fillVerseText(existing.id);
    }
    if (!isYouVersionImage(existing.image) && imageUpgradeSkippedOn !== today) {
      await upgradeVerseImage(existing.id, today);
    }
    return;
  }

  try {
    const verse = await fetchTodayVerse();
    if (verse.date !== today) return;
    const [raced] = await db
      .select({ id: verseOfDay.id })
      .from(verseOfDay)
      .where(eq(verseOfDay.date, today))
      .orderBy(desc(verseOfDay.id))
      .limit(1);
    if (raced) {
      if (verse.passage) await fillVerseText(raced.id);
      return;
    }
    await db.insert(verseOfDay).values(verse);
  } catch (error) {
    console.error("Failed to refresh the verse of the day:", error);
  }
}

const verseColumns = {
  citation: verseOfDay.citation,
  passage: verseOfDay.passage,
  image: verseOfDay.image,
  version: verseOfDay.version,
  width: verseOfDay.width,
  height: verseOfDay.height,
  attribution: verseOfDay.attribution,
};

export async function latestVerses(limit: number): Promise<VerseOfDay[]> {
  return db.select(verseColumns).from(verseOfDay).orderBy(desc(verseOfDay.id)).limit(limit);
}

export async function todayVerse(): Promise<VerseOfDay | null> {
  const [verse] = await db
    .select(verseColumns)
    .from(verseOfDay)
    .where(eq(verseOfDay.date, todayUtc()))
    .orderBy(desc(verseOfDay.id))
    .limit(1);
  return verse ?? null;
}

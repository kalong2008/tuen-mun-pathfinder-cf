export type DevotionAudioSeries = "minute" | "gleaning" | "storm";

export type DevotionEpisode = {
  trackId: string;
  title: string;
  permalink: string;
};

const FEEDS: Record<DevotionAudioSeries, string> = {
  minute: "https://feeds.soundcloud.com/playlists/soundcloud:playlists:2160267353/sounds.rss",
  gleaning: "https://feeds.soundcloud.com/playlists/soundcloud:playlists:2211012803/sounds.rss",
  storm: "https://feeds.soundcloud.com/playlists/soundcloud:playlists:2166037628/sounds.rss",
};

const CACHE_SECONDS = 60 * 60;

export type DevotionAudioCard = {
  title: string;
  playerUrl: string;
};

export function rssEpisodes(xml: string): DevotionEpisode[] {
  const items = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) ?? [];
  return items.flatMap((item) => {
    const title = displayTitle(textTag(item, "title"));
    const permalink = textTag(item, "link");
    const trackId = textTag(item, "guid").match(/tracks\/(\d{1,20})/)?.[1] ?? "";
    if (!title || !trackId || !permalink.startsWith("https://soundcloud.com/")) return [];
    return [{ trackId, title, permalink }];
  });
}

/** Newest item first, except 2026 靈修一分鐘, whose titles start with MMDD. */
export function pickDevotionEpisode(
  series: DevotionAudioSeries,
  episodes: DevotionEpisode[],
  now: Date,
): DevotionEpisode | null {
  switch (series) {
    case "minute":
      return datedEpisode(episodes, now);
    case "gleaning":
    case "storm":
      return episodes[0] ?? null;
    default: {
      const unreachable: never = series;
      return unreachable;
    }
  }
}

export function soundCloudPlayerUrl(permalink: string): string {
  const url = new URL("https://w.soundcloud.com/player/");
  url.searchParams.set("url", permalink);
  url.searchParams.set("auto_play", "false");
  url.searchParams.set("hide_related", "true");
  url.searchParams.set("show_comments", "false");
  url.searchParams.set("show_user", "false");
  url.searchParams.set("show_reposts", "false");
  url.searchParams.set("show_teaser", "false");
  url.searchParams.set("visual", "false");
  url.searchParams.set("color", "123458");
  return url.toString();
}

export async function latestDevotionAudio(): Promise<Record<DevotionAudioSeries, DevotionAudioCard | null>> {
  const [minute, gleaning, storm] = await Promise.all([
    latestSeries("minute"),
    latestSeries("gleaning"),
    latestSeries("storm"),
  ]);
  return { minute, gleaning, storm };
}

function displayTitle(title: string): string {
  const by = title.indexOf(" by ");
  const head = (by === -1 ? title : title.slice(0, by)).trim();
  return head || title.trim();
}

function textTag(item: string, tag: string): string {
  const match = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  if (!match) return "";
  return decodeXml(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim();
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function datedEpisode(episodes: DevotionEpisode[], now: Date): DevotionEpisode | null {
  const target = hongKongMonthDay(now);
  const dated = episodes.flatMap((episode) => {
    const code = monthDayCode(episode.title);
    return code === null ? [] : [{ episode, code }];
  });
  return (
    dated.find((item) => item.code === target)?.episode ??
    dated.filter((item) => item.code <= target).sort((left, right) => right.code - left.code)[0]?.episode ??
    null
  );
}

function hongKongMonthDay(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Hong_Kong",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return month * 100 + day;
}

function monthDayCode(title: string): number | null {
  const digits = /^\d+/.exec(title)?.[0] ?? "";
  if (digits.length !== 4) return null;
  const value = Number(digits);
  const month = Math.floor(value / 100);
  const day = value % 100;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return value;
}

function cacheStore(): Cache | null {
  const cachesGlobal = (globalThis as { caches?: { default?: Cache } }).caches;
  return cachesGlobal?.default ?? null;
}

function cacheURL(series: DevotionAudioSeries): string {
  return `https://tuenmunpathfinder.com/internal/devotion-audio/${series}`;
}

async function readCache(series: DevotionAudioSeries): Promise<DevotionAudioCard | null> {
  try {
    const response = await cacheStore()?.match(cacheURL(series));
    if (!response) return null;
    const body = (await response.json()) as Partial<DevotionAudioCard>;
    if (!body.title || !body.playerUrl?.startsWith("https://w.soundcloud.com/player/")) return null;
    return { title: body.title, playerUrl: body.playerUrl };
  } catch {
    return null;
  }
}

async function writeCache(series: DevotionAudioSeries, card: DevotionAudioCard) {
  try {
    await cacheStore()?.put(
      cacheURL(series),
      Response.json(card, {
        headers: { "cache-control": `public, max-age=${CACHE_SECONDS}` },
      }),
    );
  } catch {
    return;
  }
}

async function latestSeries(series: DevotionAudioSeries): Promise<DevotionAudioCard | null> {
  const cached = await readCache(series);
  if (cached) return cached;
  try {
    const response = await fetch(FEEDS[series], {
      headers: { accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const episode = pickDevotionEpisode(series, rssEpisodes(await response.text()), new Date());
    if (!episode) return null;
    const card = { title: episode.title, playerUrl: soundCloudPlayerUrl(episode.permalink) };
    await writeCache(series, card);
    return card;
  } catch (error) {
    console.error(`Failed to load ${series} devotion audio:`, error);
    return null;
  }
}

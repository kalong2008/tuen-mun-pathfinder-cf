import { appNotifications, calendarEvents, deviceTokens, hyperlinks, notices, siteSettings, verseOfDay, videos } from "@schema";
import { db, desc, eq } from "void/db";
import type { NotificationPageId } from "../notifications/pages";
import { scheduleTopics } from "../notifications/topics";
import { latestDevotionAudio } from "./devotion-feed";
import { apnsConfigured, broadcast, pushAccepted } from "./push";
import { ensureVerseOfDay } from "./verse";
import { latestYouTubeDevotions } from "./youtube";

const KNOWN_NOTICES = "push.knownNoticeIds";
const KNOWN_ALBUMS = "push.knownAlbumHrefs";
const KNOWN_VIDEOS = "push.knownVideoIds";
const BASELINE = "push.baseline";
const PENDING_NOTICES = "push.pendingNotices";
const PENDING_ALBUMS = "push.pendingAlbums";
const PENDING_VIDEOS = "push.pendingVideos";
const SENT_EVENTS = "push.sentEventKeys";
const SENT_DEVOTION = "push.sentDevotion";

type NamedItem = { id: string; title: string };

type ContentSnapshot = {
  notices: Array<{ id: string; title: string; date: string; pdfUrls: string[] }>;
  albums: Array<{ href: string; name: string }>;
  videos: Array<{ id: string; title: string }>;
};

type StartingEvent = {
  key: string;
  date: string;
  title: string;
  startTime: string;
  endTime: string;
  location: string;
  participants: string[];
};

export async function notificationStatus() {
  const devices = await db.select({ token: deviceTokens.token }).from(deviceTokens);
  return { configured: apnsConfigured(), devices: devices.length };
}

export async function sendStaffNotification(input: { page: NotificationPageId; title: string; body: string }) {
  const result = await broadcast(
    input.page === "schedule"
      ? { ...input, topic: "schedule", topics: ["schedulePathfinder", "scheduleAdventurer"] }
      : { ...input, topic: input.page },
  );
  if (!result.configured) {
    return { ok: false as const, error: "尚未設定 Apple 推送憑證。請先在 Worker 加入 APNS_KEY_ID 同 APNS_PRIVATE_KEY。" };
  }
  if (result.devices === 0) {
    return { ok: false as const, error: "未有電話登記通知。請先打開 App 並允許通知。" };
  }
  if (result.eligible === 0) {
    return { ok: false as const, error: "未有電話接收這一類通知。" };
  }
  if (result.sent === 0) {
    return { ok: false as const, error: "通知未能送出。請稍後再試。" };
  }
  return { ok: true as const, sent: result.sent, devices: result.devices };
}

export async function recentNotifications(limit = 40) {
  return db.select().from(appNotifications).orderBy(desc(appNotifications.createdAt)).limit(limit);
}

export async function currentVisibleContent() {
  const year = hongKongYear();
  const noticeRows = await db
    .select({ id: notices.id, title: notices.title, date: notices.date, pdfUrls: notices.pdfUrls })
    .from(notices);
  const albumRows = await db.select({ href: hyperlinks.href, name: hyperlinks.name }).from(hyperlinks);
  const videoRows = await db.select({ id: videos.id, title: videos.title }).from(videos);
  return {
    noticeIds: visibleNotices(
      noticeRows.map((row) => ({ ...row, pdfUrls: row.pdfUrls ?? [] })),
      year,
    ).map((notice) => notice.id),
    albumHrefs: visibleAlbums(albumRows).map((album) => album.id),
    videoIds: visibleVideos(videoRows).map((video) => video.id),
  };
}

export async function noteContentChanges(
  snapshot: ContentSnapshot,
  previous: { noticeIds: string[]; albumHrefs: string[]; videoIds: string[] } | null,
) {
  const year = hongKongYear();
  const nextNotices = visibleNotices(snapshot.notices, year);
  const nextAlbums = visibleAlbums(snapshot.albums);
  const nextVideos = visibleVideos(snapshot.videos);
  const ready = (await readSetting(BASELINE)) === "ready";
  const knownNotices = ready ? readStrings(await readSetting(KNOWN_NOTICES)) : previous?.noticeIds;
  const knownAlbums = ready ? readStrings(await readSetting(KNOWN_ALBUMS)) : previous?.albumHrefs;
  const storedVideos = ready ? await readSetting(KNOWN_VIDEOS) : "";
  const knownVideos = ready ? (storedVideos ? readStrings(storedVideos) : null) : previous?.videoIds;
  const firstEmptyDatabase =
    !ready &&
    (knownNotices?.length ?? 0) === 0 &&
    (knownAlbums?.length ?? 0) === 0 &&
    (knownVideos?.length ?? 0) === 0;
  if (!knownNotices || !knownAlbums || firstEmptyDatabase) {
    await writeSetting(KNOWN_NOTICES, JSON.stringify(nextNotices.map((notice) => notice.id)));
    await writeSetting(KNOWN_ALBUMS, JSON.stringify(nextAlbums.map((album) => album.id)));
    await writeSetting(KNOWN_VIDEOS, JSON.stringify(nextVideos.map((video) => video.id)));
    await writeSetting(BASELINE, "ready");
    return;
  }

  const seenNotices = new Set(knownNotices);
  const seenAlbums = new Set(knownAlbums);
  const freshNotices = nextNotices.filter((notice) => !seenNotices.has(notice.id));
  const freshAlbums = nextAlbums.filter((album) => !seenAlbums.has(album.id));
  if (freshNotices.length > 0) await mergePending(PENDING_NOTICES, freshNotices);
  if (freshAlbums.length > 0) await mergePending(PENDING_ALBUMS, freshAlbums);
  if (knownVideos) {
    const seenVideos = new Set(knownVideos);
    const freshVideos = nextVideos.filter((video) => !seenVideos.has(video.id));
    if (freshVideos.length > 0) await mergePending(PENDING_VIDEOS, freshVideos);
  }
  await writeSetting(KNOWN_NOTICES, JSON.stringify(nextNotices.map((notice) => notice.id)));
  await writeSetting(KNOWN_ALBUMS, JSON.stringify(nextAlbums.map((album) => album.id)));
  await writeSetting(KNOWN_VIDEOS, JSON.stringify(nextVideos.map((video) => video.id)));
  await writeSetting(BASELINE, "ready");
  if (!quietHours()) await deliverDueNotifications();
}

export async function deliverDueNotifications() {
  if (!apnsConfigured()) return;
  await sendPending(PENDING_NOTICES, "notices", "新通告更新", "auto-notice", (item) => item.id);
  await sendPending(PENDING_ALBUMS, "albums", "新相簿更新", "auto-album", (item) => albumSlug(item.id));
  await sendPending(PENDING_VIDEOS, "videos", "新影片更新", "auto-video", (item) => item.id);
  await sendTomorrowEvents();
  await sendTodayDevotion();
}

async function sendPending(
  key: string,
  page: NotificationPageId,
  kind: string,
  collapsePrefix: string,
  itemOf: (item: NamedItem) => string,
) {
  const pending = readNamed(await readSetting(key));
  if (pending.length === 0) return;
  const remaining: NamedItem[] = [];
  for (const item of pending) {
    const target = itemOf(item);
    const result = await broadcast({
      title: kind,
      body: trimText(item.title, 120),
      page,
      topic: page,
      item: target,
      collapseId: collapseId(collapsePrefix, target),
    });
    if (!pushAccepted(result)) remaining.push(item);
  }
  await writeSetting(key, JSON.stringify(remaining));
}

async function sendTomorrowEvents() {
  const tomorrow = addIsoDays(hongKongDate(), 1);
  const today = hongKongDate();
  const rows = await db
    .select({
      id: calendarEvents.id,
      date: calendarEvents.date,
      title: calendarEvents.title,
      startTime: calendarEvents.startTime,
      endTime: calendarEvents.endTime,
      time: calendarEvents.time,
      location: calendarEvents.location,
      campKey: calendarEvents.campKey,
      activityId: calendarEvents.activityId,
      participants: calendarEvents.participants,
    })
    .from(calendarEvents);

  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = row.campKey || row.activityId || String(row.id);
    const current = groups.get(key) ?? [];
    current.push(row);
    groups.set(key, current);
  }

  const starting: StartingEvent[] = [];
  for (const [key, group] of groups) {
    const start = [...group].sort((left, right) => left.date.localeCompare(right.date))[0];
    if (!start || start.date !== tomorrow) continue;
    starting.push({
      key,
      date: start.date,
      title: start.title,
      startTime: start.startTime || start.time,
      endTime: start.endTime,
      location: start.location,
      participants: start.participants ?? [],
    });
  }
  if (starting.length === 0) return;
  starting.sort((left, right) => left.title.localeCompare(right.title, "zh-HK"));

  const sent = new Set(readStrings(await readSetting(SENT_EVENTS)).filter((item) => item.slice(0, 10) >= today));
  const due = starting.filter((event) => !sent.has(`${event.date}:${event.key}`));
  if (due.length === 0) {
    await writeSetting(SENT_EVENTS, JSON.stringify([...sent]));
    return;
  }

  for (const event of due) {
    const alert = eventAlert(event);
    const topics = scheduleTopics(event.participants);
    const result = await broadcast({
      title: alert.title,
      body: alert.body,
      page: "schedule",
      topic: topics.length === 1 ? topics[0] : "schedule",
      topics,
      date: event.date,
      item: event.key,
      collapseId: collapseId("auto-event", `${event.date}:${event.key}`),
    });
    if (pushAccepted(result)) sent.add(`${event.date}:${event.key}`);
  }
  await writeSetting(SENT_EVENTS, JSON.stringify([...sent]));
}

async function sendTodayDevotion() {
  const today = hongKongDate();
  if ((await readSetting(SENT_DEVOTION)) === today) return;
  const result = await broadcast({
    title: "今日靈修",
    body: await devotionAlertBody(today),
    page: "devotion",
    topic: "devotion",
    date: today,
    collapseId: "auto-devotion",
  });
  if (!pushAccepted(result)) return;
  await writeSetting(SENT_DEVOTION, today);
}

async function devotionAlertBody(today: string): Promise<string> {
  const parts: string[] = [];
  try {
    await ensureVerseOfDay();
    const [verse] = await db
      .select({ date: verseOfDay.date, citation: verseOfDay.citation, passage: verseOfDay.passage })
      .from(verseOfDay)
      .orderBy(desc(verseOfDay.id))
      .limit(1);
    if (verse?.date === today) {
      const citation = verse.citation.trim();
      const passage = verse.passage.trim();
      if (citation) parts.push(citation);
      if (passage) parts.push(passage);
    }
  } catch (error) {
    console.error("Failed to load today's verse for the devotion alert:", error);
  }
  try {
    const audio = await latestDevotionAudio();
    const titles = [audio.minute?.title, audio.gleaning?.title, audio.storm?.title]
      .map((title) => title?.trim() ?? "")
      .filter(Boolean);
    if (titles.length > 0) parts.push(titles.join("、"));
  } catch (error) {
    console.error("Failed to load today's devotion audio for the alert:", error);
  }
  try {
    const videos = await latestYouTubeDevotions();
    const titles = [videos.minute?.title, videos.storm?.title, videos.gleaning?.title]
      .map((title) => title?.trim() ?? "")
      .filter(Boolean);
    if (titles.length > 0) parts.push(titles.join("、"));
  } catch (error) {
    console.error("Failed to load today's devotion videos for the alert:", error);
  }
  if (parts.length === 0) return "打開 App 睇今日經文同靈修。";
  return trimText(parts.join("\n"), 180);
}

function eventAlert(event: StartingEvent) {
  const name = trimText(shortActivityTitle(event.title), 60);
  const gather = spokenClock(event.startTime);
  const body = gather ? `${name}、集合時間：${gather}` : name;
  const topics = scheduleTopics(event.participants);
  const title =
    topics.length === 1 && topics[0] === "scheduleAdventurer" ? "明天幼鋒會活動提醒" : topics.length === 1 ? "明天前鋒會活動提醒" : "明天活動提醒";
  return { title, body };
}

function shortActivityTitle(title: string): string {
  const trimmed = title.trim().replace(/^\d{4}年/, "").trim();
  return trimmed || title.trim();
}

function spokenClock(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return "";
  const period = hour < 12 ? "上午" : "下午";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  if (minute === 0) return `${period}${displayHour}點`;
  return `${period}${displayHour}點${minute}分`;
}

function visibleNotices(notices: ContentSnapshot["notices"], year: number): NamedItem[] {
  return notices.flatMap((notice) => {
    const hasPdf = notice.pdfUrls.some((url) => url.includes("pathfinder") || url.includes("adventurer"));
    const noticeYear = Number(notice.date.slice(0, 4));
    if (!hasPdf || !notice.id || !notice.title.trim()) return [];
    if (noticeYear !== year && noticeYear !== year - 1) return [];
    return [{ id: notice.id, title: notice.title.trim() }];
  });
}

function visibleAlbums(albums: ContentSnapshot["albums"]): NamedItem[] {
  return albums.flatMap((album) => {
    const slug = album.href.trim().replace(/^\/+/, "");
    if (!/^\d{4}-/.test(slug) || !album.name.trim()) return [];
    return [{ id: album.href, title: album.name.trim() }];
  });
}

function visibleVideos(items: ContentSnapshot["videos"]): NamedItem[] {
  return items.flatMap((video) => {
    if (!video.id || !video.title.trim()) return [];
    return [{ id: video.id, title: video.title.trim() }];
  });
}

function albumSlug(href: string): string {
  return href.trim().replace(/^\/+/, "");
}

function collapseId(prefix: string, item: string): string {
  const raw = `${prefix}:${item}`;
  if (new TextEncoder().encode(raw).length <= 64) return raw;
  return `${prefix}:${hashText(raw)}`;
}

function hashText(value: string): string {
  let hash = 5381;
  for (const char of value) hash = Math.imul(hash, 33) + char.codePointAt(0)!;
  return (hash >>> 0).toString(16);
}

async function mergePending(key: string, items: NamedItem[]) {
  const current = readNamed(await readSetting(key));
  const seen = new Set(current.map((item) => item.id));
  const next = [...current];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    next.push(item);
  }
  await writeSetting(key, JSON.stringify(next));
}

function trimText(value: string, limit: number): string {
  const text = value.trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
}

function clockRange(start: string, end: string): string {
  const from = clock(start);
  const to = clock(end);
  if (from && to && from !== to) return `${from} - ${to}`;
  return from || to;
}

function clock(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

function quietHours(date = new Date()): boolean {
  const hour = hongKongHour(date);
  return hour < 8 || hour >= 22;
}

function hongKongHour(date: Date): number {
  const value = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Hong_Kong",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return Number(value);
}

function hongKongYear(): number {
  return Number(hongKongDate().slice(0, 4));
}

function hongKongDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addIsoDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function readStrings(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function readNamed(value: string): NamedItem[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const record = item as { id?: unknown; title?: unknown };
      if (typeof record.id !== "string" || typeof record.title !== "string") return [];
      if (!record.id || !record.title.trim()) return [];
      return [{ id: record.id, title: record.title.trim() }];
    });
  } catch {
    return [];
  }
}

async function readSetting(key: string): Promise<string> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, key)).limit(1);
  return row?.value ?? "";
}

async function writeSetting(key: string, value: string) {
  await db
    .insert(siteSettings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value },
    });
}

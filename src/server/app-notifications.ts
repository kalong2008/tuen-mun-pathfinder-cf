import { appNotifications, calendarEvents, deviceTokens, hyperlinks, notices, siteSettings, verseOfDay } from "@schema";
import { db, desc, eq } from "void/db";
import type { NotificationPageId } from "../notifications/pages";
import { apnsConfigured, broadcast, pushAccepted } from "./push";
import { ensureVerseOfDay } from "./verse";

const KNOWN_NOTICES = "push.knownNoticeIds";
const KNOWN_ALBUMS = "push.knownAlbumHrefs";
const BASELINE = "push.baseline";
const PENDING_NOTICES = "push.pendingNotices";
const PENDING_ALBUMS = "push.pendingAlbums";
const SENT_EVENTS = "push.sentEventKeys";
const SENT_DEVOTION = "push.sentDevotion";

type NamedItem = { id: string; title: string };

type ContentSnapshot = {
  notices: Array<{ id: string; title: string; date: string; pdfUrls: string[] }>;
  albums: Array<{ href: string; name: string }>;
};

type StartingEvent = {
  key: string;
  date: string;
  title: string;
  startTime: string;
  endTime: string;
  location: string;
};

export async function notificationStatus() {
  const devices = await db.select({ token: deviceTokens.token }).from(deviceTokens);
  return { configured: apnsConfigured(), devices: devices.length };
}

export async function sendStaffNotification(input: { page: NotificationPageId; title: string; body: string }) {
  const result = await broadcast({ ...input, topic: input.page });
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
  return {
    noticeIds: visibleNotices(
      noticeRows.map((row) => ({ ...row, pdfUrls: row.pdfUrls ?? [] })),
      year,
    ).map((notice) => notice.id),
    albumHrefs: visibleAlbums(albumRows).map((album) => album.id),
  };
}

export async function noteContentChanges(
  snapshot: ContentSnapshot,
  previous: { noticeIds: string[]; albumHrefs: string[] } | null,
) {
  const year = hongKongYear();
  const nextNotices = visibleNotices(snapshot.notices, year);
  const nextAlbums = visibleAlbums(snapshot.albums);
  const ready = (await readSetting(BASELINE)) === "ready";
  const knownNotices = ready ? readStrings(await readSetting(KNOWN_NOTICES)) : previous?.noticeIds;
  const knownAlbums = ready ? readStrings(await readSetting(KNOWN_ALBUMS)) : previous?.albumHrefs;
  const firstEmptyDatabase = !ready && (knownNotices?.length ?? 0) === 0 && (knownAlbums?.length ?? 0) === 0;
  if (!knownNotices || !knownAlbums || firstEmptyDatabase) {
    await writeSetting(KNOWN_NOTICES, JSON.stringify(nextNotices.map((notice) => notice.id)));
    await writeSetting(KNOWN_ALBUMS, JSON.stringify(nextAlbums.map((album) => album.id)));
    await writeSetting(BASELINE, "ready");
    return;
  }

  const seenNotices = new Set(knownNotices);
  const seenAlbums = new Set(knownAlbums);
  const freshNotices = nextNotices.filter((notice) => !seenNotices.has(notice.id));
  const freshAlbums = nextAlbums.filter((album) => !seenAlbums.has(album.id));
  if (freshNotices.length > 0) await mergePending(PENDING_NOTICES, freshNotices);
  if (freshAlbums.length > 0) await mergePending(PENDING_ALBUMS, freshAlbums);
  await writeSetting(KNOWN_NOTICES, JSON.stringify(nextNotices.map((notice) => notice.id)));
  await writeSetting(KNOWN_ALBUMS, JSON.stringify(nextAlbums.map((album) => album.id)));
  await writeSetting(BASELINE, "ready");
  if (!quietHours()) await deliverDueNotifications();
}

export async function deliverDueNotifications() {
  if (!apnsConfigured()) return;
  await sendPending(PENDING_NOTICES, "notices", "新通告", "有新通告", "auto-notices");
  await sendPending(PENDING_ALBUMS, "albums", "新相簿", "有新相簿", "auto-albums");
  await sendTomorrowEvents();
  await sendTodayDevotion();
}

async function sendPending(
  key: string,
  page: NotificationPageId,
  oneTitle: string,
  manyTitle: string,
  collapseId: string,
) {
  const pending = readNamed(await readSetting(key));
  if (pending.length === 0) return;
  const rawBody = pending.length === 1 ? pending[0].title : listNames(pending.map((item) => item.title));
  const result = await broadcast({
    title: pending.length === 1 ? oneTitle : manyTitle,
    body: trimText(rawBody, 120),
    page,
    topic: page,
    collapseId,
  });
  if (pushAccepted(result)) await writeSetting(key, "[]");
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

  const alert = eventAlert(due);
  const result = await broadcast({
    title: alert.title,
    body: alert.body,
    page: "schedule",
    topic: "schedule",
    date: alert.date,
    collapseId: "auto-events",
  });
  if (!pushAccepted(result)) return;
  for (const event of due) sent.add(`${event.date}:${event.key}`);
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
  try {
    await ensureVerseOfDay();
    const [verse] = await db
      .select({ date: verseOfDay.date, citation: verseOfDay.citation })
      .from(verseOfDay)
      .orderBy(desc(verseOfDay.id))
      .limit(1);
    const citation = verse?.date === today ? verse.citation.trim() : "";
    if (citation) return trimText(citation, 120);
  } catch (error) {
    console.error("Failed to load today's verse for the devotion alert:", error);
  }
  return "打開 App 睇今日經文同靈修。";
}

function eventAlert(events: StartingEvent[]) {
  const date = events[0]?.date ?? "";
  if (events.length === 1) {
    const event = events[0];
    const when = clockRange(event.startTime, event.endTime);
    const place = event.location.trim();
    const body = [when, place].filter(Boolean).join("　") || "打開 App 睇活動詳情。";
    return { title: `明天：${trimText(event.title, 60)}`, body, date };
  }
  return { title: "明天有活動", body: trimText(listNames(events.map((event) => event.title)), 120), date };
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

function listNames(names: string[]): string {
  const clean = names.map((name) => name.trim()).filter(Boolean);
  if (clean.length <= 3) return clean.join("、");
  return `${clean.slice(0, 3).join("、")}等 ${clean.length} 項`;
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

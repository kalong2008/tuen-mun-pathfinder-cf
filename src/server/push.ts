import { appNotifications, deviceTokens } from "@schema";
import { db, eq } from "void/db";
import type { NotificationPageId } from "../notifications/pages";
import type { NotificationTopicId } from "../notifications/topics";
import { storedTopics } from "../notifications/topics";
import { serverEnv } from "./worker-env";

const DEFAULT_BUNDLE_ID = "com.tuenmunpathfinder.TuenMunPathfinder";
const DEFAULT_TEAM_ID = "FB3N5YMB38";

export type AppPush = {
  title: string;
  body: string;
  page: NotificationPageId;
  topic: NotificationTopicId | "schedule";
  topics?: NotificationTopicId[];
  date?: string;
  item?: string;
  collapseId?: string;
};

export type PushResult = {
  configured: boolean;
  devices: number;
  eligible: number;
  sent: number;
  removed: number;
};

/// The alert was accepted: Apple accepted at least one phone, or nobody had this topic turned on.
export function pushAccepted(result: PushResult): boolean {
  return result.configured && (result.sent > 0 || result.eligible === 0);
}

type ApnsConfig = {
  keyId: string;
  teamId: string;
  privateKey: string;
  bundleId: string;
};

let cachedJwt: { value: string; expiresAt: number } | null = null;

export function apnsConfigured(): boolean {
  return apnsConfig() !== null;
}

export async function broadcast(message: AppPush): Promise<PushResult> {
  const config = apnsConfig();
  const rows = await db.select().from(deviceTokens);
  const wanted = message.topics ?? (message.topic === "schedule" ? (["schedulePathfinder", "scheduleAdventurer"] as const) : [message.topic]);
  const eligible = rows.filter((row) => wanted.some((topic) => storedTopics(row.topics).includes(topic)));
  if (!config) {
    return { configured: false, devices: rows.length, eligible: eligible.length, sent: 0, removed: 0 };
  }

  let sent = 0;
  let removed = 0;
  for (const group of chunks(eligible, 20)) {
    const results = await Promise.all(group.map((row) => deliver(config, row, message)));
    for (const result of results) {
      if (result === "sent") sent += 1;
      if (result === "removed") removed += 1;
    }
  }
  const result = { configured: true, devices: rows.length, eligible: eligible.length, sent, removed };
  if (pushAccepted(result)) await remember(message);
  return result;
}

export function cleanDeviceToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim().toLowerCase();
  if (!/^[0-9a-f]{64,200}$/.test(token)) return null;
  return token;
}

export function cleanDeviceEnvironment(value: unknown): "sandbox" | "production" | null {
  if (value === "sandbox" || value === "production") return value;
  return null;
}

function apnsConfig(): ApnsConfig | null {
  const keyId = serverEnv("APNS_KEY_ID")?.trim() ?? "";
  const privateKey = normalizeKey(serverEnv("APNS_PRIVATE_KEY") ?? "");
  if (!keyId || !privateKey.includes("BEGIN PRIVATE KEY")) return null;
  return {
    keyId,
    teamId: serverEnv("APNS_TEAM_ID")?.trim() || DEFAULT_TEAM_ID,
    privateKey,
    bundleId: serverEnv("APNS_BUNDLE_ID")?.trim() || DEFAULT_BUNDLE_ID,
  };
}

function normalizeKey(value: string): string {
  const trimmed = value.trim().replace(/\\n/g, "\n");
  if (!trimmed) return "";
  if (trimmed.includes("BEGIN PRIVATE KEY")) return trimmed;
  return `-----BEGIN PRIVATE KEY-----\n${trimmed}\n-----END PRIVATE KEY-----`;
}

async function deliver(
  config: ApnsConfig,
  row: { token: string; environment: string },
  message: AppPush,
): Promise<"sent" | "removed" | "failed"> {
  const host = row.environment === "sandbox" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
  const headers: Record<string, string> = {
    authorization: `bearer ${await jwt(config)}`,
    "apns-topic": config.bundleId,
    "apns-push-type": "alert",
    "apns-priority": "10",
  };
  if (message.collapseId) headers["apns-collapse-id"] = message.collapseId;

  const response = await fetch(`${host}/3/device/${row.token}`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      aps: {
        alert: { title: message.title, body: message.body },
        sound: "default",
        badge: 1,
      },
      page: message.page,
      date: message.date ?? "",
      item: message.item ?? "",
      topic: message.topic,
    }),
  });
  if (response.ok) return "sent";

  const reason = await apnsReason(response);
  if (response.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" || reason === "ExpiredToken") {
    await db.delete(deviceTokens).where(eq(deviceTokens.token, row.token));
    return "removed";
  }
  console.error(`APNs ${response.status} for ${row.environment}: ${reason || "unknown"}`);
  return "failed";
}

async function apnsReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { reason?: unknown };
    return typeof body.reason === "string" ? body.reason : "";
  } catch {
    return "";
  }
}

async function jwt(config: ApnsConfig): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedJwt && cachedJwt.expiresAt > now + 60) return cachedJwt.value;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(config.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const header = base64Url(JSON.stringify({ alg: "ES256", kid: config.keyId }));
  const payload = base64Url(JSON.stringify({ iss: config.teamId, iat: now }));
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  const value = `${header}.${payload}.${base64Url(signature)}`;
  cachedJwt = { value, expiresAt: now + 50 * 60 };
  return value;
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

function base64Url(value: string | ArrayBuffer): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function remember(message: AppPush) {
  await db
    .insert(appNotifications)
    .values({
      id: notificationID(message),
      topic: message.topic,
      title: message.title,
      body: message.body,
      page: message.page,
      date: message.date ?? "",
      item: message.item ?? "",
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing();
}

function notificationID(message: AppPush): string {
  if (!message.collapseId) return crypto.randomUUID();
  const raw = `${message.collapseId}:${message.date ?? ""}:${message.title}:${message.body}`;
  return raw.length <= 180 ? raw : `${message.collapseId}:${hashText(raw)}`;
}

function hashText(value: string): string {
  let hash = 5381;
  for (const char of value) hash = Math.imul(hash, 33) + char.codePointAt(0)!;
  return (hash >>> 0).toString(16);
}

function chunks<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}

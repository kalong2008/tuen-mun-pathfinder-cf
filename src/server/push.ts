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

export function fcmConfigured(): boolean {
  return fcmConfig() !== null;
}

export function pushConfigured(): boolean {
  return apnsConfigured() || fcmConfigured();
}

export async function broadcast(message: AppPush): Promise<PushResult> {
  const apns = apnsConfig();
  const fcm = fcmConfig();
  const rows = await db.select().from(deviceTokens);
  const wanted = message.topics ?? (message.topic === "schedule" ? (["schedulePathfinder", "scheduleAdventurer"] as const) : [message.topic]);
  const eligible = rows.filter((row) => wanted.some((topic) => storedTopics(row.topics).includes(topic)));
  if (!apns && !fcm) {
    return { configured: false, devices: rows.length, eligible: eligible.length, sent: 0, removed: 0 };
  }

  let sent = 0;
  let removed = 0;
  for (const group of chunks(eligible, 20)) {
    const results = await Promise.all(group.map((row) => deliverSafely(apns, fcm, row, message)));
    for (const result of results) {
      if (result === "sent") sent += 1;
      if (result === "removed") removed += 1;
    }
  }
  const result = { configured: true, devices: rows.length, eligible: eligible.length, sent, removed };
  if (pushAccepted(result)) await remember(message);
  return result;
}

export function cleanDeviceToken(value: unknown, environment?: string | null): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (environment === "android") {
    if (!/^[A-Za-z0-9_-]{16,200}$/.test(token)) return null;
    return token;
  }
  const apple = token.toLowerCase();
  if (!/^[0-9a-f]{64,200}$/.test(apple)) return null;
  return apple;
}

export function cleanDeviceEnvironment(value: unknown): "sandbox" | "production" | "android" | null {
  if (value === "sandbox" || value === "production" || value === "android") return value;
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
  const pem = pemFromSecret(trimmed);
  if (pem.includes("BEGIN PRIVATE KEY")) return pem;
  return `-----BEGIN PRIVATE KEY-----\n${pem}\n-----END PRIVATE KEY-----`;
}

function pemFromSecret(value: string): string {
  if (!value.startsWith("{")) return value;
  try {
    const parsed = JSON.parse(value) as { private_key?: unknown };
    if (typeof parsed.private_key === "string" && parsed.private_key.trim()) {
      return parsed.private_key.trim().replace(/\\n/g, "\n");
    }
  } catch {
    // Keep the original secret when it is not a service-account JSON file.
  }
  return value;
}

type FcmConfig = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

let cachedFcmAccess: { value: string; expiresAt: number } | null = null;
let pendingFcmAccess: Promise<string> | null = null;

function fcmConfig(): FcmConfig | null {
  const clientEmail = serverEnv("FCM_CLIENT_EMAIL")?.trim() ?? "";
  const privateKey = normalizeKey(serverEnv("FCM_PRIVATE_KEY") ?? "");
  const projectId = serverEnv("FCM_PROJECT_ID")?.trim() || "tuen-mun-pathfinder-android";
  if (!clientEmail || !privateKey.includes("BEGIN PRIVATE KEY")) return null;
  return { projectId, clientEmail, privateKey };
}

async function deliverSafely(
  apns: ApnsConfig | null,
  fcm: FcmConfig | null,
  row: { token: string; environment: string },
  message: AppPush,
): Promise<"sent" | "removed" | "failed"> {
  try {
    return await deliver(apns, fcm, row, message);
  } catch (error) {
    console.error(`Push delivery failed for ${row.environment}:`, error);
    return "failed";
  }
}

async function deliver(
  apns: ApnsConfig | null,
  fcm: FcmConfig | null,
  row: { token: string; environment: string },
  message: AppPush,
): Promise<"sent" | "removed" | "failed"> {
  if (row.environment === "android") return deliverFcm(fcm, row.token, message);
  if (!apns) return "failed";
  const config = apns;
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

async function deliverFcm(
  config: FcmConfig | null,
  fid: string,
  message: AppPush,
): Promise<"sent" | "removed" | "failed"> {
  if (!config) return "failed";
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${config.projectId}/messages:send`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${await fcmAccessToken(config)}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      message: {
        fid,
        notification: { title: message.title, body: message.body },
        data: {
          page: message.page,
          date: message.date ?? "",
          item: message.item ?? "",
          topic: message.topic,
          title: message.title,
          body: message.body,
        },
        android: {
          priority: "HIGH",
          notification: {
            channel_id: "club",
            sound: "default",
          },
        },
      },
    }),
  });
  if (response.ok) return "sent";

  const reason = await fcmReason(response);
  if (response.status === 404 || reason === "UNREGISTERED" || reason === "NOT_FOUND") {
    await db.delete(deviceTokens).where(eq(deviceTokens.token, fid));
    return "removed";
  }
  console.error(`FCM ${response.status}: ${reason || "unknown"}`);
  return "failed";
}

async function fcmReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { status?: unknown; message?: unknown } };
    if (typeof body.error?.status === "string") return body.error.status;
    return typeof body.error?.message === "string" ? body.error.message : "";
  } catch {
    return "";
  }
}

async function fcmAccessToken(config: FcmConfig): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedFcmAccess && cachedFcmAccess.expiresAt > now + 60) return cachedFcmAccess.value;
  if (!pendingFcmAccess) {
    pendingFcmAccess = requestFcmAccessToken(config).finally(() => {
      pendingFcmAccess = null;
    });
  }
  return pendingFcmAccess;
}

async function requestFcmAccessToken(config: FcmConfig): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const assertion = await googleJwt(config, now);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown; error?: unknown; error_description?: unknown };
  if (!response.ok || typeof body.access_token !== "string") {
    const detail = [body.error, body.error_description].filter((item) => typeof item === "string" && item).join(": ");
    throw new Error(detail ? `FCM access token failed (${detail})` : "FCM access token failed");
  }
  const expiresIn = typeof body.expires_in === "number" ? body.expires_in : 3600;
  cachedFcmAccess = { value: body.access_token, expiresAt: now + expiresIn };
  return body.access_token;
}

async function googleJwt(config: FcmConfig, now: number): Promise<string> {
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({
      iss: config.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(config.privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64Url(signature)}`;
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
  const match = pem.match(/-----BEGIN [^-]+-----([A-Za-z0-9+/=\s]+)-----END [^-]+-----/);
  const body = (match?.[1] ?? pem).replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s/g, "");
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

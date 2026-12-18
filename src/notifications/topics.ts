export const notificationTopics = [
  { id: "devotion", label: "靈修" },
  { id: "notices", label: "通告" },
  { id: "schedule", label: "日程" },
  { id: "albums", label: "相簿" },
  { id: "videos", label: "影片" },
  { id: "honors", label: "榮譽" },
  { id: "home", label: "其他" },
] as const;

export type NotificationTopicId = (typeof notificationTopics)[number]["id"];

export const defaultNotificationTopics: NotificationTopicId[] = notificationTopics.map((topic) => topic.id);

const allowed = new Set<string>(defaultNotificationTopics);

/// `null` means the request did not include a choice. An empty array means receive nothing.
export function cleanTopics(value: unknown): NotificationTopicId[] | null {
  if (!Array.isArray(value)) return null;
  const next: NotificationTopicId[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !allowed.has(item)) continue;
    const topic = item as NotificationTopicId;
    if (next.includes(topic)) continue;
    next.push(topic);
  }
  return next;
}

/// A missing or unreadable value keeps every topic, which is how phones registered before this choice existed.
export function storedTopics(value: string | null | undefined): NotificationTopicId[] {
  if (!value) return [...defaultNotificationTopics];
  try {
    return cleanTopics(JSON.parse(value) as unknown) ?? [...defaultNotificationTopics];
  } catch {
    return [...defaultNotificationTopics];
  }
}

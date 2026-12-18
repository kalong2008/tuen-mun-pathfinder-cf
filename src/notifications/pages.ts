export const notificationPages = [
  { id: "home", label: "首頁", title: "屯門前鋒會", body: "有新消息，打開 App 睇吓。" },
  { id: "schedule", label: "日程", title: "活動日程", body: "日程有更新，打開 App 睇吓。" },
  { id: "notices", label: "通告", title: "新通告", body: "有新通告，打開 App 睇吓。" },
  { id: "albums", label: "相簿", title: "新相簿", body: "有新相簿，打開 App 睇吓。" },
  { id: "videos", label: "影片", title: "新影片", body: "有新影片，打開 App 睇吓。" },
  { id: "honors", label: "榮譽", title: "榮譽", body: "榮譽有更新，打開 App 睇吓。" },
  { id: "devotion", label: "每日靈修", title: "今日靈修", body: "打開 App 睇今日經文同靈修。" },
] as const;

export type NotificationPageId = (typeof notificationPages)[number]["id"];

export function notificationPage(id: string) {
  return notificationPages.find((page) => page.id === id) ?? null;
}

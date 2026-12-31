import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { AdminDenied } from "../../admin/AdminDenied";
import { notificationPage, notificationPages, type NotificationPageId } from "../../notifications/pages";
import { notificationStatus, sendStaffNotification } from "../../server/app-notifications";
import { isCurrentUserAdmin } from "../../server/require-admin";
import { assertSignedIn, requireSignedIn } from "../../server/require-user";

const getNotificationPage = createServerFn({ method: "GET" }).handler(async () => {
  await assertSignedIn("/admin/notifications");
  if (!(await isCurrentUserAdmin())) return { denied: true as const };
  return { denied: false as const, ...(await notificationStatus()) };
});

const sendNotification = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    if (!input || typeof input !== "object") throw new Error("請選擇頁面，並填寫標題和內容。");
    const value = input as { page?: unknown; title?: unknown; body?: unknown };
    const page = notificationPage(typeof value.page === "string" ? value.page : "");
    const title = typeof value.title === "string" ? value.title.trim() : "";
    const body = typeof value.body === "string" ? value.body.trim() : "";
    if (!page || !title || !body || title.length > 80 || body.length > 180) {
      throw new Error("請選擇頁面，並填寫標題和內容。");
    }
    return { page: page.id, title, body };
  })
  .handler(async ({ data }) => {
    if (!(await isCurrentUserAdmin())) return { ok: false as const, error: "僅限管理員。" };
    return sendStaffNotification(data);
  });

export const Route = createFileRoute("/admin/notifications")({
  beforeLoad: () => requireSignedIn("/admin/notifications"),
  loader: () => getNotificationPage(),
  pendingComponent: NotificationsPending,
  head: () => ({
    meta: [{ title: "App 通知 | 屯門前鋒會 幼鋒會" }],
  }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const data = Route.useLoaderData();
  if (data.denied) return <AdminDenied />;
  return <NotificationForm configured={data.configured} devices={data.devices} />;
}

function NotificationForm({ configured, devices }: { configured: boolean; devices: number }) {
  const send = useServerFn(sendNotification);
  const initial = notificationPages[2];
  const [page, setPage] = useState<NotificationPageId>(initial.id);
  const [title, setTitle] = useState<string>(initial.title);
  const [body, setBody] = useState<string>(initial.body);
  const [status, setStatus] = useState<"idle" | "sending">("idle");
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(false);
  const selected = notificationPage(page) ?? initial;

  function choose(next: NotificationPageId) {
    const item = notificationPage(next);
    if (!item) return;
    setPage(item.id);
    setTitle(item.title);
    setBody(item.body);
    setMessage("");
    setOk(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    setMessage("");
    setOk(false);
    try {
      const result = await send({ data: { page, title, body } });
      setOk(result.ok);
      setMessage(result.ok ? `已送到 ${result.sent} 部電話。` : result.error);
    } catch {
      setMessage("通知未能送出。請稍後再試。");
    } finally {
      setStatus("idle");
    }
  }

  return (
    <section className="admin-page">
      <h1>發送 App 通知</h1>
      <p className="admin-lead">選擇打開 App 後去邊一頁。已有 {devices} 部電話允許通知。</p>
      {configured ? null : (
        <p className="admin-note">尚未設定推送憑證。電話可以登記，但通知未能送出。</p>
      )}
      <div className="admin-compose">
        <form onSubmit={submit} className="admin-panel">
          <fieldset className="admin-destinations">
            <legend>打開邊一頁</legend>
            {notificationPages.map((item) => (
              <label key={item.id} className="admin-destination">
                <input
                  type="radio"
                  name="notification-page"
                  value={item.id}
                  checked={page === item.id}
                  onChange={() => choose(item.id)}
                />
                <span>
                  <strong>{item.label}</strong>
                  <span>{item.body}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="admin-field">
            <label htmlFor="notification-title">標題</label>
            <input
              id="notification-title"
              value={title}
              maxLength={80}
              onChange={(event) => setTitle(event.target.value)}
            />
            <p className="admin-count">{title.length} / 80</p>
          </div>
          <div className="admin-field">
            <label htmlFor="notification-body">內容</label>
            <textarea
              id="notification-body"
              value={body}
              rows={4}
              maxLength={180}
              onChange={(event) => setBody(event.target.value)}
            />
            <p className="admin-count">{body.length} / 180</p>
          </div>
          <div className="admin-actions">
            <button
              type="submit"
              disabled={status === "sending" || !title.trim() || !body.trim()}
              className="admin-btn"
            >
              {status === "sending" ? "發送中…" : "發送通知"}
            </button>
          </div>
          {message ? (
            <p className={ok ? "admin-status" : "admin-alert"} role="status">
              {message}
            </p>
          ) : null}
        </form>
        <aside className="admin-preview" aria-label="通知預覽">
          <p>電話上會看到</p>
          <div className="admin-phone">
            <strong>{title.trim() || "標題"}</strong>
            <span>{body.trim() || "內容"}</span>
          </div>
          <p className="admin-meta">點一下會打開「{selected.label}」。</p>
        </aside>
      </div>
    </section>
  );
}

function NotificationsPending() {
  return (
    <div className="admin-skeleton" aria-hidden="true">
      <p className="sr">頁面載入中</p>
      <div className="skeleton-line skeleton-line-lg" />
      <div className="skeleton-block" />
      <div className="skeleton-block" />
    </div>
  );
}

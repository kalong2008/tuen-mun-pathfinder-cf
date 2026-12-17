import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { Shell } from "../../components/shell";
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
  head: () => ({
    meta: [{ title: "App 通知 | 屯門前鋒會 幼鋒會" }],
  }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const data = Route.useLoaderData();
  if (data.denied) {
    return (
      <Shell>
        <section className="page">
          <p className="empty">僅限管理員存取。</p>
          <p className="empty">
            <Link to="/">返回首頁</Link>
          </p>
        </section>
      </Shell>
    );
  }
  return (
    <Shell>
      <NotificationForm configured={data.configured} devices={data.devices} />
    </Shell>
  );
}

function NotificationForm({ configured, devices }: { configured: boolean; devices: number }) {
  const send = useServerFn(sendNotification);
  const initial = notificationPages[2];
  const [page, setPage] = useState<NotificationPageId>(initial.id);
  const [title, setTitle] = useState<string>(initial.title);
  const [body, setBody] = useState<string>(initial.body);
  const [status, setStatus] = useState<"idle" | "sending">("idle");
  const [message, setMessage] = useState("");

  function choose(next: NotificationPageId) {
    const item = notificationPage(next);
    if (!item) return;
    setPage(item.id);
    setTitle(item.title);
    setBody(item.body);
    setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    setMessage("");
    try {
      const result = await send({ data: { page, title, body } });
      setMessage(result.ok ? `已送到 ${result.sent} 部電話。` : result.error);
    } catch {
      setMessage("通知未能送出。請稍後再試。");
    } finally {
      setStatus("idle");
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-14 pt-28">
      <p className="text-sm font-medium text-slate-500">Admin</p>
      <h1 className="text-3xl font-bold text-slate-900">發送 App 通知</h1>
      <p className="mt-2 text-sm text-slate-600">
        選擇打開 App 後去邊一頁。已有 {devices} 部電話允許通知。
      </p>
      <p className="mt-2">
        <Link to="/admin/attendance" className="text-sm font-medium text-blue-700">
          出席紀錄
        </Link>
      </p>
      {configured ? null : (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          尚未設定 Apple 推送憑證。電話可以登記，但通知未能送出。
        </p>
      )}
      <form onSubmit={submit} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <label className="block text-sm font-medium text-slate-700" htmlFor="notification-page">
          頁面
        </label>
        <select
          id="notification-page"
          value={page}
          onChange={(event) => choose(event.target.value as NotificationPageId)}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
        >
          {notificationPages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="notification-title">
          標題
        </label>
        <input
          id="notification-title"
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
        />
        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="notification-body">
          內容
        </label>
        <textarea
          id="notification-body"
          value={body}
          rows={4}
          maxLength={180}
          onChange={(event) => setBody(event.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
        />
        <button
          type="submit"
          disabled={status === "sending" || !title.trim() || !body.trim()}
          className="mt-5 rounded-full bg-blue-700 px-5 py-2 text-sm font-medium text-white disabled:bg-slate-400"
        >
          {status === "sending" ? "發送中…" : "發送通知"}
        </button>
        {message ? (
          <p className="mt-4 text-sm text-slate-700" role="status">
            {message}
          </p>
        ) : null}
      </form>
    </div>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Bell, ClipboardList } from "lucide-react";
import { AdminDenied } from "../../admin/AdminDenied";
import { isCurrentUserAdmin } from "../../server/require-admin";
import { assertSignedIn, requireSignedIn } from "../../server/require-user";

const getAdminHome = createServerFn({ method: "GET" }).handler(async () => {
  await assertSignedIn("/admin");
  return { denied: !(await isCurrentUserAdmin()) };
});

export const Route = createFileRoute("/admin/")({
  beforeLoad: () => requireSignedIn("/admin"),
  loader: () => getAdminHome(),
  pendingComponent: AdminHomePending,
  head: () => ({
    meta: [{ title: "管理 | 屯門前鋒會 幼鋒會" }],
  }),
  component: AdminHomePage,
});

function AdminHomePage() {
  const data = Route.useLoaderData();
  if (data.denied) return <AdminDenied />;

  return (
    <section className="admin-page">
      <h1>選擇工作</h1>
      <p className="admin-lead">通告、相簿和影片仍在 Nocoly 更新，同步後會出現在網站和 App。</p>
      <ul className="admin-tasks">
        <li>
          <Link to="/admin/attendance" className="admin-task">
            <span className="admin-task-icon" aria-hidden="true">
              <ClipboardList size={22} />
            </span>
            <span>
              <strong>出席紀錄</strong>
              <span>查看每月、每日和每位隊員的出席、遲到和請假。</span>
            </span>
            <span className="admin-task-go">打開</span>
          </Link>
        </li>
        <li>
          <Link to="/admin/notifications" className="admin-task">
            <span className="admin-task-icon is-navy" aria-hidden="true">
              <Bell size={22} />
            </span>
            <span>
              <strong>App 通知</strong>
              <span>選擇打開 App 後去邊一頁，然後發送通知到已登記的電話。</span>
            </span>
            <span className="admin-task-go">打開</span>
          </Link>
        </li>
      </ul>
    </section>
  );
}

function AdminHomePending() {
  return (
    <div className="admin-skeleton" aria-hidden="true">
      <p className="sr">頁面載入中</p>
      <div className="skeleton-block" />
      <div className="skeleton-block" />
    </div>
  );
}

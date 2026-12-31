import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { AdminDenied } from "../../admin/AdminDenied";
import { AttendanceDashboard } from "../../attendance/AttendanceDashboard";
import { isCurrentUserAdmin } from "../../server/require-admin";
import { assertSignedIn, requireSignedIn } from "../../server/require-user";

const getAttendancePage = createServerFn({ method: "GET" }).handler(async () => {
  await assertSignedIn("/admin/attendance");
  return { denied: !(await isCurrentUserAdmin()) };
});

export const Route = createFileRoute("/admin/attendance")({
  beforeLoad: () => requireSignedIn("/admin/attendance"),
  loader: () => getAttendancePage(),
  pendingComponent: AttendancePending,
  head: () => ({
    meta: [{ title: "出席紀錄 | 屯門前鋒會 幼鋒會" }],
  }),
  component: AttendancePage,
});

function AttendancePage() {
  const data = Route.useLoaderData();
  if (data.denied) return <AdminDenied />;
  return <AttendanceDashboard />;
}

function AttendancePending() {
  return (
    <div className="admin-skeleton" aria-hidden="true">
      <p className="sr">頁面載入中</p>
      <div className="skeleton-line skeleton-line-lg" />
      <div className="skeleton-block" />
      <div className="skeleton-block" />
    </div>
  );
}

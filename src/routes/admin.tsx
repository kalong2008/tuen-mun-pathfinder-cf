import { Link, Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { Shell } from "../components/shell";
import { requireSignedIn } from "../server/require-user";
import "../admin/admin.css";

const ADMIN_LINKS = [
  { to: "/admin", label: "總覽" },
  { to: "/admin/attendance", label: "出席紀錄" },
  { to: "/admin/notifications", label: "App 通知" },
] as const;

export const Route = createFileRoute("/admin")({
  beforeLoad: ({ location }) => requireSignedIn(location.pathname),
  component: AdminLayout,
});

function AdminLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <Shell>
      <div className="admin">
        <div className="admin-inner">
          <header className="admin-head">
            <div>
              <p className="admin-kicker">管理</p>
              <p className="admin-club">屯門前鋒會 幼鋒會</p>
            </div>
            <nav className="admin-nav" aria-label="管理頁面">
              {ADMIN_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={{ exact: true }}
                  aria-current={
                    item.to === "/admin"
                      ? pathname === "/admin" || pathname === "/admin/"
                        ? "page"
                        : undefined
                      : pathname === item.to
                        ? "page"
                        : undefined
                  }
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </header>
          <div className="admin-body">
            <Outlet />
          </div>
        </div>
      </div>
    </Shell>
  );
}

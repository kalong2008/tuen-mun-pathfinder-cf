import { Link } from "@tanstack/react-router";

export function AdminDenied() {
  return (
    <section className="admin-denied">
      <h1>僅限管理員存取</h1>
      <p>這個頁面只開放給管理員。</p>
      <p>
        <Link to="/">返回首頁</Link>
      </p>
    </section>
  );
}

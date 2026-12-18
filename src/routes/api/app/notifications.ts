import { createFileRoute } from "@tanstack/react-router";
import { clubJson } from "../../../server/club-feed";
import { recentNotifications } from "../../../server/app-notifications";

export const Route = createFileRoute("/api/app/notifications")({
  server: {
    handlers: {
      GET: async () => clubJson(await recentNotifications()),
    },
  },
});

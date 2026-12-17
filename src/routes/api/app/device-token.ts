import { createFileRoute } from "@tanstack/react-router";
import { deviceTokens } from "@schema";
import { db } from "void/db";
import { clubJson } from "../../../server/club-feed";
import { cleanDeviceEnvironment, cleanDeviceToken } from "../../../server/push";

export const Route = createFileRoute("/api/app/device-token")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => null)) as { token?: unknown; environment?: unknown } | null;
        const token = cleanDeviceToken(body?.token);
        const environment = cleanDeviceEnvironment(body?.environment);
        if (!token || !environment) {
          return clubJson({ ok: false, error: "Invalid device token." }, 400);
        }
        const updatedAt = new Date().toISOString();
        await db
          .insert(deviceTokens)
          .values({ token, environment, updatedAt })
          .onConflictDoUpdate({
            target: deviceTokens.token,
            set: { environment, updatedAt },
          });
        return clubJson({ ok: true });
      },
    },
  },
});

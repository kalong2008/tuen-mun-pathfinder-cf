import { createFileRoute } from "@tanstack/react-router";
import { deviceTokens } from "@schema";
import { db } from "void/db";
import { cleanTopics } from "../../../notifications/topics";
import { clubJson } from "../../../server/club-feed";
import { cleanDeviceEnvironment, cleanDeviceToken } from "../../../server/push";

export const Route = createFileRoute("/api/app/device-token")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => null)) as
          | { token?: unknown; environment?: unknown; topics?: unknown }
          | null;
        const environment = cleanDeviceEnvironment(body?.environment);
        const token = cleanDeviceToken(body?.token, environment);
        if (!token || !environment) {
          return clubJson({ ok: false, error: "Invalid device token." }, 400);
        }
        const topics = cleanTopics(body?.topics);
        const choice = topics ? { topics: JSON.stringify(topics) } : {};
        const updatedAt = new Date().toISOString();
        await db
          .insert(deviceTokens)
          .values({ token, environment, updatedAt, ...choice })
          .onConflictDoUpdate({
            target: deviceTokens.token,
            set: { environment, updatedAt, ...choice },
          });
        return clubJson({ ok: true });
      },
    },
  },
});

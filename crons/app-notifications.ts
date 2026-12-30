import { defineScheduled } from "void";
import { deliverDueNotifications } from "../src/server/app-notifications";

// 09:00 Asia/Hong_Kong. Sends today's devotion, the day-before activity reminder, and any notice, album, or video alerts queued overnight.
export const cron = "0 1 * * *";

export default defineScheduled(async () => {
  await deliverDueNotifications();
});

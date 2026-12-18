import { env as workerEnv } from "cloudflare:workers";
import { env as voidEnv } from "void/env";

// Scheduled handlers are bundled with the browser build of void/env, so reading a
// server secret there throws. Worker bindings are available in both cron and fetch.
const bindings = workerEnv as unknown as Record<string, unknown>;

export function serverEnv(name: string): string | undefined {
  try {
    const bound = bindings[name];
    if (typeof bound === "string") return bound;
  } catch {
    // Node prerender has no worker bindings.
  }
  try {
    const value = (voidEnv as Record<string, unknown>)[name];
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

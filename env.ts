import { defineEnv, email, string } from "void/env";

export default defineEnv({
  CLERK_SECRET_KEY: string(),
  VITE_CLERK_PUBLISHABLE_KEY: string(),
  CANVA_CLIENT_ID: string(),
  NOCOLY_APP_KEY: string(),
  NOCOLY_SIGN: string(),
  RESEND_API_KEY: string(),
  CONTACT_EMAIL_FROM: email(),
  CONTACT_EMAIL_BCC: email(),
  CANVA_CLIENT_SECRET: string().optional(),
  TURNSTILE_SECRET: string(),
  TURNSTILE_HOSTNAMES: string(),
  YVP_APP_KEY: string().optional(),
  SOUNDCLOUD_CLIENT_ID: string().optional(),
  SOUNDCLOUD_CLIENT_SECRET: string().optional(),
  YOUTUBE_API_KEY: string().optional(),
  APNS_KEY_ID: string().optional(),
  APNS_TEAM_ID: string().optional(),
  APNS_PRIVATE_KEY: string().optional(),
  APNS_BUNDLE_ID: string().optional(),
});

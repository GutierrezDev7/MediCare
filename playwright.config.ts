import { defineConfig } from "@playwright/test";
import { config } from "dotenv";

config({ path: ".env.test", override: true });
if (!process.env.DATABASE_URL || !new URL(process.env.DATABASE_URL).pathname.endsWith("_test")) {
  throw new Error("E2E exige banco dedicado terminado em _test.");
}
Object.assign(process.env, {
  WHATSAPP_APP_SECRET: "e2e-signature-secret",
  WHATSAPP_ACCESS_TOKEN: "e2e-not-a-real-token",
  WHATSAPP_PHONE_NUMBER_ID: "12345",
  WHATSAPP_TEMPLATE_NAME: "e2e_template",
  WHATSAPP_GRAPH_VERSION: "v25.0",
  WHATSAPP_VERIFY_TOKEN: "e2e-verify",
  NOTIFICATIONS_CRON_SECRET: "e2e-cron",
});

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 60000,
  use: { baseURL: "http://127.0.0.1:3107", trace: "retain-on-failure" },
  webServer: {
    command: "npm run start -- --port 3107",
    url: "http://127.0.0.1:3107/login",
    reuseExistingServer: false,
    timeout: 120000,
  },
});

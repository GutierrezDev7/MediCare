import "dotenv/config";
import { prisma } from "./lib/prisma";
import { NotificationService } from "./services/notification.service";
import { whatsappConfigured } from "./lib/whatsapp";
import { setTimeout as wait } from "node:timers/promises";

async function main() {
  if (!whatsappConfigured()) throw new Error("Configure o WhatsApp antes de iniciar o worker.");
  let stopped = false;
  const controller = new AbortController();
  const stop = () => { stopped = true; controller.abort(); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const service = new NotificationService();
  try {
    while (!stopped) {
      const started = Date.now();
      try {
        const result = await service.process();
        console.info(JSON.stringify({ event: "notifications.cycle", at: new Date().toISOString(),
          durationMs: Date.now() - started, ...result }));
      } catch {
        console.error(JSON.stringify({ event: "notifications.cycle.failed", at: new Date().toISOString() }));
      }
      // Fixed polling cadence is only a wake-up signal; deadlines live in PostgreSQL.
      await wait(Math.max(1000, 10000 - (Date.now() - started)), undefined,
        { signal: controller.signal }).catch(() => undefined);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(() => {
  console.error("notifications.worker.start.failed: confira a configuracao.");
  process.exitCode = 1;
});

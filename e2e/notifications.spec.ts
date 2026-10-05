import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { SignJWT } from "jose";
import { createHmac, randomUUID } from "node:crypto";
import { NotificationService } from "../src/backend/services/notification.service";

const db = new PrismaClient();
test.afterAll(async () => { await db.$disconnect(); });

test("WhatsApp: preferencias, resposta por webhook, inatividade e historico responsivo", async ({ page, context, request }, testInfo) => {
  const suffix = randomUUID();
  const user = await db.usuario.create({ data: {
    nome: "Paciente E2E", email: `e2e-${suffix}@example.test`, senha: "not-a-login-hash",
  } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    expect((await request.get("/api/notifications")).status()).toBe(401);
    const token = await new SignJWT({ userId: user.id, email: user.email, tipoPerfil: "PACIENTE" })
      .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m")
      .sign(new TextEncoder().encode(process.env.JWT_SECRET!));
    await context.addCookies([{ name: "medicare_token", value: token, domain: "127.0.0.1",
      path: "/", httpOnly: true, sameSite: "Lax" }]);
    await page.goto("/config");
    await page.getByRole("tab", { name: "Notificações", exact: true }).click();
    await expect(page.getByLabel("Seu numero WhatsApp com DDI")).toBeEnabled();
    await page.getByLabel("Seu numero WhatsApp com DDI").fill("+5511777777777");
    await page.getByRole("checkbox", { name: /Confirmo que este numero/ }).check();
    await page.getByRole("button", { name: "Salvar WhatsApp", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Preferencias de WhatsApp salvas." })).toBeVisible();

    const now = new Date();
    const med = await db.medicamento.create({ data: {
      usuarioId: user.id, nome: "Medicamento E2E", dosagem: "1 capsula",
      frequencia: "24h", dataInicio: new Date(+now - 86400000),
      duracaoTratamentoDias: 3, tipoMedicamento: "ENCAPSULADO",
    } });
    const reminders = await Promise.all([0, 1, 2].map(() => db.lembrete.create({
      data: { medicamentoId: med.id, horario: now },
    })));
    // Only the external transport is substituted; persistence and scheduling are real.
    await new NotificationService(db, async (message) => `wamid.e2e.${message.id}`).process();
    const notifications = await db.notificacao.findMany({
      where: { lembreteId: { in: reminders.map((item) => item.id) } }, orderBy: { lembreteId: "asc" },
    });
    expect(notifications).toHaveLength(3);
    async function answer(index: number, taken: boolean) {
      const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{
        changes: [{ value: { metadata: { phone_number_id: "12345" }, messages: [{
          id: `wamid.answer.${suffix}.${index}`, from: "5511777777777",
          button: { payload: `${notifications[index].id}:${taken ? "taken" : "skipped"}` },
        }] } }],
      }] });
      return request.post("/api/notifications/webhook", {
        data: raw, headers: { "Content-Type": "application/json",
          "x-hub-signature-256": `sha256=${createHmac("sha256", process.env.WHATSAPP_APP_SECRET!).update(raw).digest("hex")}` },
      });
    }
    expect((await answer(0, true)).status()).toBe(200);
    expect((await answer(1, false)).status()).toBe(200);
    // Advance the persisted deadline instead of sleeping ten minutes in a test.
    await db.notificacao.update({ where: { id: notifications[2].id },
      data: { expiraEm: new Date(Date.now() - 1) } });
    const processed = await request.post("/api/notifications/process", {
      headers: { Authorization: "Bearer e2e-cron" },
    });
    expect(processed.status()).toBe(200);
    expect(await db.historico.count({ where: { usuarioId: user.id } })).toBe(3);

    await page.getByRole("button", { name: "Atualizar", exact: true }).click();
    await expect(page.getByText("Nao tomou: sem resposta em 10 minutos", { exact: true })).toBeVisible();
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByRole("button", { name: "Salvar WhatsApp", exact: true })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow).toBe(false);
      await page.screenshot({ path: testInfo.outputPath(`notifications-${width}.png`), fullPage: true });
    }
    await page.goto("/historico");
    await expect(page.getByText("Automatico: sem resposta ao WhatsApp em 10 minutos; tomada nao confirmada.", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
    await page.goto("/config");
    await page.getByRole("tab", { name: "Notificações", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: /Confirmo que este numero/ })).toBeChecked();
    await page.getByRole("checkbox", { name: /Confirmo que este numero/ }).uncheck();
    await page.getByRole("button", { name: "Salvar WhatsApp", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Preferencias de WhatsApp salvas." })).toBeVisible();
  } finally {
    await db.usuario.delete({ where: { id: user.id } });
  }
});

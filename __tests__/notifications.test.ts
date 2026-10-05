import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { cleanDatabase, createTestMedication, createTestUser, testPrisma } from "./helpers";
import { NotificationService } from "@/backend/services/notification.service";
import { WhatsAppSendError } from "@/backend/lib/whatsapp";
import { POST as processRoute } from "@/app/api/notifications/process/route";
import { POST as webhookRoute, GET as verifyRoute } from "@/app/api/notifications/webhook/route";
import { prisma } from "@/backend/lib/prisma";

describe("WhatsApp: fluxo integrado HTTP, banco e provedor simulado", () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };
  let now: Date;
  let userId: number;
  let reminderId: number;
  const from = "5511999999999";
  beforeEach(async () => {
    await cleanDatabase();
    now = new Date();
    Object.assign(process.env, {
      WHATSAPP_ACCESS_TOKEN: "test-token", WHATSAPP_APP_SECRET: "test-secret",
      WHATSAPP_PHONE_NUMBER_ID: "12345", WHATSAPP_TEMPLATE_NAME: "medication_reminder",
      WHATSAPP_TEMPLATE_LANGUAGE: "pt_BR", WHATSAPP_GRAPH_VERSION: "v25.0",
      WHATSAPP_VERIFY_TOKEN: "verify-test", NOTIFICATIONS_CRON_SECRET: "cron-test",
    });
    const user = await createTestUser();
    userId = user.id;
    await testPrisma.usuario.update({ where: { id: userId }, data: {
      whatsappNumero: `+${from}`, whatsappConsentimentoEm: now,
    } });
    const med = await createTestMedication(userId);
    const reminder = await testPrisma.lembrete.create({
      data: { medicamentoId: med.id, horario: now },
    });
    reminderId = reminder.id;
    global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({
      messages: [{ id: `wamid.${reminderId}` }],
    }), { status: 200 }));
  });
  afterEach(() => { global.fetch = originalFetch; });
  afterAll(async () => {
    process.env = originalEnv;
    await cleanDatabase();
    await testPrisma.$disconnect();
    await prisma.$disconnect();
  });
  async function notification() {
    return testPrisma.notificacao.findUniqueOrThrow({ where: { lembreteId: reminderId } });
  }
  async function processHttp(auth = "Bearer cron-test") {
    return processRoute(new NextRequest("http://localhost/api/notifications/process", {
      method: "POST", headers: { authorization: auth },
    }));
  }
  async function webhook(value: Record<string, unknown>, valid = true) {
    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{
      changes: [{ value: { metadata: { phone_number_id: "12345" }, ...value } }],
    }] });
    const signature = createHmac("sha256", "test-secret").update(raw).digest("hex");
    return webhookRoute(new NextRequest("http://localhost/api/notifications/webhook", {
      method: "POST", body: raw,
      headers: { "x-hub-signature-256": `sha256=${valid ? signature : "invalid"}` },
    }));
  }
  async function reply(taken: boolean, sender = from, messageId = "reply-1") {
    const n = await notification();
    return webhook({ messages: [{
      id: messageId, from: sender, button: { payload: `${n.id}:${taken ? "taken" : "skipped"}` },
    }] });
  }

  it("envia template com botoes e registra resposta Tomei uma unica vez", async () => {
    expect((await processHttp()).status).toBe(200);
    const n = await notification();
    expect(n.estado).toBe("AGUARDANDO");
    expect(+n.expiraEm! - +n.enviadoEm!).toBe(600000);
    const payload = JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body);
    expect(payload.template.components[1].parameters[0].payload).toBe(`${n.id}:taken`);
    expect(payload.template.components[2].parameters[0].payload).toBe(`${n.id}:skipped`);
    expect((await reply(true)).status).toBe(200);
    await reply(true);
    await processHttp();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(await testPrisma.historico.count({ where: { lembreteId: reminderId } })).toBe(1);
    expect((await notification()).estado).toBe("RESPONDIDA");
    expect((await testPrisma.lembrete.findUniqueOrThrow({ where: { id: reminderId } })).status).toBe("CONFIRMADO");
  });

  it("registra Nao tomei explicitamente", async () => {
    await processHttp();
    await reply(false);
    const history = await testPrisma.historico.findUniqueOrThrow({ where: { lembreteId: reminderId } });
    expect(history.statusAdministracao).toBe("NAO_ADMINISTRADO");
    expect(history.observacao).toContain("Paciente");
  });

  it("expira exatamente no prazo, persiste apos reinicio e preserva resposta tardia na auditoria", async () => {
    const service = new NotificationService(testPrisma, async () => "wamid.timeout", () => now);
    await service.process();
    const n = await notification();
    expect(await service.expire(n.id, new Date(+now + 599999))).toBe(false);
    const restarted = new NotificationService(testPrisma, async () => "unused", () => new Date(+now + 600000));
    await restarted.process();
    await restarted.process();
    expect((await notification()).estado).toBe("EXPIRADA");
    expect(await testPrisma.historico.count({ where: { lembreteId: reminderId } })).toBe(1);
    await restarted.answer(n.id, from, "late", true);
    const history = await testPrisma.historico.findUniqueOrThrow({ where: { lembreteId: reminderId } });
    expect(history.observacao).toContain("Automatico");
    expect(history.statusAdministracao).toBe("NAO_ADMINISTRADO");
    expect(await testPrisma.eventoNotificacao.count({ where: { tipo: "RESPOSTA_TARDIA_OU_ENCERRADA" } })).toBe(1);
  });

  it("rejeita assinatura e cron invalidos, e numero de outro paciente", async () => {
    expect((await processHttp("Bearer wrong")).status).toBe(401);
    expect((await webhook({}, false)).status).toBe(401);
    await processHttp();
    await reply(true, "5511888888888");
    expect(await testPrisma.historico.count()).toBe(0);
    const verify = await verifyRoute(new NextRequest(
      "http://localhost/api/notifications/webhook?hub.mode=subscribe&hub.verify_token=verify-test&hub.challenge=123"));
    expect(await verify.text()).toBe("123");
  });

  it("nao envia sem consentimento ou medicamento inativo", async () => {
    await testPrisma.usuario.update({ where: { id: userId }, data: { whatsappConsentimentoEm: null } });
    await processHttp();
    expect(global.fetch).not.toHaveBeenCalled();
    await testPrisma.usuario.update({ where: { id: userId }, data: { whatsappConsentimentoEm: now } });
    await testPrisma.medicamento.updateMany({ where: { usuarioId: userId }, data: { ativo: false } });
    await processHttp();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("falha de envio nao vira nao tomou e nao dispara reenvio cego", async () => {
    const send = jest.fn().mockRejectedValue(new WhatsAppSendError("HTTP_400", false));
    await new NotificationService(testPrisma, send, () => now).process();
    await new NotificationService(testPrisma, send, () => new Date(+now + 700000)).process();
    expect((await notification()).estado).toBe("FALHOU");
    expect(await testPrisma.historico.count()).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("recupera envio incerto por callback e cancela prazo quando entrega falha", async () => {
    const send = jest.fn().mockRejectedValue(new WhatsAppSendError("TIMEOUT", true));
    await new NotificationService(testPrisma, send).process();
    const n = await notification();
    expect(n.estado).toBe("INCERTA");
    await webhook({ statuses: [{
      id: "wamid.recovered", status: "sent", timestamp: String(Math.floor(+now / 1000)),
      biz_opaque_callback_data: n.id,
    }] });
    expect((await notification()).estado).toBe("AGUARDANDO");
    await webhook({ statuses: [{
      id: "wamid.recovered", status: "failed", timestamp: String(Math.floor(+now / 1000)),
      biz_opaque_callback_data: n.id,
    }] });
    await new NotificationService(testPrisma, send, () => new Date(+now + 700000)).process();
    expect((await notification()).estado).toBe("FALHOU");
    expect(await testPrisma.historico.count()).toBe(0);
  });

  it("dois workers e respostas concorrentes nao duplicam envio ou historico", async () => {
    const service = new NotificationService(testPrisma, async () => "wamid.concurrent", () => now);
    await Promise.all([service.process(), service.process()]);
    const n = await notification();
    const result = await Promise.all([
      service.answer(n.id, from, "answer-a", true),
      service.answer(n.id, from, "answer-b", false),
    ]);
    expect(result.filter(Boolean)).toHaveLength(1);
    expect(await testPrisma.historico.count()).toBe(1);
  });

  it("registro manual compete com expiracao sem duplicar historico", async () => {
    const service = new NotificationService(testPrisma, async () => "wamid.manual", () => now);
    await service.process();
    const n = await notification();
    await Promise.all([
      service.manual(userId, reminderId, true),
      service.expire(n.id, new Date(+now + 600000)),
    ]);
    expect(await testPrisma.historico.count()).toBe(1);
  });

  it("PARAR revoga consentimento e encerra timers abertos", async () => {
    await processHttp();
    await webhook({ messages: [{ id: "stop-1", from, text: { body: "PARAR" } }] });
    expect((await notification()).estado).toBe("CANCELADA");
    expect((await testPrisma.usuario.findUniqueOrThrow({ where: { id: userId } })).whatsappConsentimentoEm).toBeNull();
  });
});

import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { sendWhatsApp, WhatsAppMessage, WhatsAppSendError } from "../lib/whatsapp";

const TEN_MINUTES = 10 * 60 * 1000;
const openStates = ["ENVIANDO", "AGUARDANDO", "INCERTA"] as const;

export class NotificationService {
  constructor(
    private readonly db: PrismaClient = prisma,
    private readonly send: (message: WhatsAppMessage) => Promise<string> = sendWhatsApp,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  private event(tx: Prisma.TransactionClient, id: string, key: string, type: string, detail?: string) {
    return tx.eventoNotificacao.upsert({
      where: { chave: key }, update: {},
      create: { notificacaoId: id, chave: key, tipo: type, detalhe: detail },
    });
  }

  async process() {
    const now = this.clock();
    // Recover crashed workers conservatively: the provider may already have accepted the send.
    const stale = await this.db.notificacao.findMany({
      where: { estado: "ENVIANDO", atualizadoEm: { lt: new Date(+now - 120000) } },
      take: 50,
    });
    for (const item of stale) {
      await this.db.$transaction(async (tx) => {
        const changed = await tx.notificacao.updateMany({
          where: { id: item.id, estado: "ENVIANDO" }, data: { estado: "INCERTA" },
        });
        if (changed.count) await this.event(tx, item.id, `${item.id}:uncertain`, "ENVIO_INCERTO");
      });
    }
    const expired = await this.db.notificacao.findMany({
      where: { estado: "AGUARDANDO", expiraEm: { lte: now } },
      orderBy: { expiraEm: "asc" }, take: 100,
    });
    for (const item of expired) await this.expire(item.id, now);

    // Do not send old treatments en masse after a deployment or prolonged outage.
    const due = await this.db.lembrete.findMany({
      where: {
        status: "PENDENTE", horario: { lte: now, gte: new Date(+now - 15 * 60000) },
        notificacao: null,
        medicamento: { ativo: true, usuario: {
          whatsappConsentimentoEm: { not: null }, whatsappNumero: { not: null },
        } },
      },
      include: { medicamento: { include: { usuario: true } } },
      orderBy: [{ horario: "asc" }, { id: "asc" }], take: 20,
    });
    let sent = 0;
    for (const reminder of due) {
      const claimed = await this.db.$transaction(async (tx) => {
        // The reminder row is the claim lock. Concurrent runners cannot both send it.
        const lock = await tx.lembrete.updateMany({
          where: { id: reminder.id, status: "PENDENTE", notificacao: null,
            medicamento: { ativo: true, usuario: { whatsappConsentimentoEm: { not: null } } } },
          data: { atualizadoEm: now },
        });
        if (!lock.count) return null;
        const notification = await tx.notificacao.create({ data: {
          lembreteId: reminder.id, destinatario: reminder.medicamento.usuario.whatsappNumero!,
        } });
        await this.event(tx, notification.id, `${notification.id}:attempt`, "ENVIO_INICIADO");
        return notification;
      });
      if (!claimed) continue;
      try {
        const providerId = await this.send({
          id: claimed.id, to: claimed.destinatario,
          medication: reminder.medicamento.nome, dosage: reminder.medicamento.dosagem,
        });
        await this.accept(claimed.id, providerId, this.clock());
        sent++;
      } catch (error) {
        const known = error instanceof WhatsAppSendError;
        const uncertain = !known || error.uncertain;
        await this.db.$transaction(async (tx) => {
          await tx.notificacao.updateMany({
            where: { id: claimed.id, estado: "ENVIANDO" },
            data: { estado: uncertain ? "INCERTA" : "FALHOU" },
          });
          await this.event(tx, claimed.id, `${claimed.id}:send-error`,
            uncertain ? "ENVIO_INCERTO" : "ENVIO_FALHOU", known ? error.code : "ERRO_INTERNO");
        });
      }
    }
    return { enviados: sent, expiracoesVerificadas: expired.length, candidatos: due.length };
  }

  async accept(id: string, providerId: string, sentAt: Date) {
    await this.db.$transaction(async (tx) => {
      const changed = await tx.notificacao.updateMany({
        where: { id, estado: { in: ["ENVIANDO", "INCERTA"] } },
        data: { estado: "AGUARDANDO", providerId, enviadoEm: sentAt,
          expiraEm: new Date(+sentAt + TEN_MINUTES) },
      });
      if (!changed.count) return;
      const item = await tx.notificacao.findUniqueOrThrow({ where: { id } });
      const reminder = await tx.lembrete.updateMany({
        where: { id: item.lembreteId, status: "PENDENTE" }, data: { status: "ENVIADO" },
      });
      if (!reminder.count) {
        await tx.notificacao.update({ where: { id }, data: { estado: "CANCELADA" } });
      }
      await this.event(tx, id, `${id}:accepted`, "ENVIO_ACEITO");
    });
  }

  private async recordDose(tx: Prisma.TransactionClient, reminderId: number,
    taken: boolean, reason: string, now: Date) {
    const changed = await tx.lembrete.updateMany({
      where: { id: reminderId, status: { in: ["PENDENTE", "ENVIADO"] } },
      data: { status: taken ? "CONFIRMADO" : "IGNORADO", mensagem: reason },
    });
    if (!changed.count) return false;
    const reminder = await tx.lembrete.findUniqueOrThrow({
      where: { id: reminderId }, include: { medicamento: true },
    });
    await tx.historico.create({ data: {
      lembreteId: reminderId, medicamentoId: reminder.medicamentoId,
      usuarioId: reminder.medicamento.usuarioId, dataHora: now,
      statusAdministracao: taken ? "ADMINISTRADO" : "NAO_ADMINISTRADO", observacao: reason,
    } });
    return true;
  }

  async expire(id: string, now = this.clock()) {
    return this.db.$transaction(async (tx) => {
      const changed = await tx.notificacao.updateMany({
        where: { id, estado: "AGUARDANDO", expiraEm: { lte: now } },
        data: { estado: "EXPIRADA" },
      });
      if (!changed.count) return false;
      const item = await tx.notificacao.findUniqueOrThrow({ where: { id } });
      await this.recordDose(tx, item.lembreteId, false,
        "Automatico: sem resposta ao WhatsApp em 10 minutos; tomada nao confirmada.", now);
      await this.event(tx, id, `${id}:expired`, "SEM_RESPOSTA_10_MIN");
      return true;
    });
  }

  async answer(id: string, from: string, messageId: string, taken: boolean) {
    const now = this.clock();
    const item = await this.db.notificacao.findUnique({ where: { id } });
    if (!item || item.destinatario.replace("+", "") !== from) return false;
    if (item.estado === "ENVIANDO" || item.estado === "INCERTA") {
      // Ask the provider to retry once the acceptance callback commits.
      throw new Error("ENVIO_AINDA_NAO_RECONCILIADO");
    }
    await this.expire(id, now);
    return this.db.$transaction(async (tx) => {
      if (await tx.eventoNotificacao.findUnique({ where: { chave: `reply:${messageId}` } })) return false;
      const changed = await tx.notificacao.updateMany({
        where: { id, estado: "AGUARDANDO", expiraEm: { gt: now } },
        data: { estado: "RESPONDIDA" },
      });
      await this.event(tx, id, `reply:${messageId}`,
        changed.count ? "RESPOSTA_RECEBIDA" : "RESPOSTA_TARDIA_OU_ENCERRADA",
        taken ? "TOMEI" : "NAO_TOMEI");
      if (!changed.count) return false;
      return this.recordDose(tx, item.lembreteId, taken,
        taken ? "Paciente confirmou pelo WhatsApp." : "Paciente respondeu nao tomou pelo WhatsApp.", now);
    });
  }

  async delivery(id: string, providerId: string, status: string, timestamp: Date) {
    const item = await this.db.notificacao.findUnique({ where: { id } });
    if (!item || (item.providerId && item.providerId !== providerId)) return;
    if (["sent", "delivered", "read"].includes(status)) {
      // Opaque callback ID recovers a send accepted before a process crash.
      await this.accept(id, providerId, timestamp);
    }
    await this.db.$transaction(async (tx) => {
      if (status === "failed") {
        await tx.notificacao.updateMany({
          where: { id, estado: { in: [...openStates] } }, data: { estado: "FALHOU" },
        });
      }
      await this.event(tx, id, `${providerId}:${status}`, `ENTREGA_${status.toUpperCase()}`);
    });
  }

  async manual(userId: number, reminderId: number, taken: boolean, reason?: string) {
    return this.db.$transaction(async (tx) => {
      const reminder = await tx.lembrete.findUnique({
        where: { id: reminderId }, include: { medicamento: true },
      });
      if (!reminder || reminder.medicamento.usuarioId !== userId) {
        return { error: "Lembrete nao encontrado", status: 404 };
      }
      // Lock notification before reminder, matching the webhook/timeout lock order.
      const notification = await tx.notificacao.findUnique({ where: { lembreteId: reminderId } });
      if (notification) {
        await tx.notificacao.updateMany({
          where: { id: notification.id, estado: { in: [...openStates] } },
          data: { estado: "CANCELADA" },
        });
      }
      const changed = await this.recordDose(tx, reminderId, taken,
        reason?.slice(0, 255) || "Registro manual no aplicativo.", this.clock());
      if (changed && notification) {
        await this.event(tx, notification.id, `${notification.id}:manual`, "REGISTRO_MANUAL");
      }
      const log = await tx.lembrete.findUniqueOrThrow({ where: { id: reminderId } });
      if (!changed && log.status !== (taken ? "CONFIRMADO" : "IGNORADO")) {
        return { error: "Esta dose ja possui um registro. Consulte o historico.", status: 409 };
      }
      return { data: { log, message: "Registro salvo" }, status: 200 };
    });
  }
}

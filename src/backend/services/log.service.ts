import { prisma } from "../lib/prisma";
import { NotificationService } from "./notification.service";

export class LogService {
  static async list(
    userId: number,
    filters: {
      medicamentoId?: string | null;
      status?: string | null;
      dataInicio?: string | null;
      dataFim?: string | null;
      limit?: number;
      offset?: number;
    }
  ) {
    const where: Record<string, unknown> = {
      medicamento: { usuarioId: userId },
    };

    if (filters.medicamentoId) {
      where.medicamentoId = parseInt(filters.medicamentoId);
    }
    if (filters.status) {
      where.status = filters.status;
    }
    if (filters.dataInicio || filters.dataFim) {
      where.horario = {
        ...(filters.dataInicio && { gte: new Date(filters.dataInicio) }),
        ...(filters.dataFim && { lte: new Date(filters.dataFim) }),
      };
    }

    const limit = filters.limit || 100;
    const offset = filters.offset || 0;

    const [logs, total] = await Promise.all([
      prisma.lembrete.findMany({
        where,
        include: {
          historico: { select: { dataHora: true, observacao: true } },
          medicamento: {
            select: { id: true, nome: true, dosagem: true, cor: true },
          },
        },
        orderBy: [{ horario: "desc" }, { id: "desc" }],
        take: limit,
        skip: offset,
      }),
      prisma.lembrete.count({ where }),
    ]);

    return { data: { logs, total, limit, offset }, status: 200 };
  }

  static async markAsTaken(userId: number, lembreteId: number) {
    return new NotificationService().manual(userId, lembreteId, true);
  }

  static async markAsSkipped(userId: number, lembreteId: number, observacao?: string) {
    return new NotificationService().manual(userId, lembreteId, false, observacao);
  }
}

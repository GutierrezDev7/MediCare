import { prisma } from "../lib/prisma";
import { medicamentoSchema, medicamentoUpdateSchema } from "../lib/validations";
import { addHours, addDays, startOfDay } from "date-fns";

function calculateTreatmentEndDate(dataInicio: Date, duracaoTratamentoDias: number) {
  return startOfDay(addDays(dataInicio, Math.max(duracaoTratamentoDias - 1, 0)));
}

function generateReminders(
  medicamentoId: number,
  frequencia: string,
  dataInicio: Date,
  duracaoTratamentoDias: number
) {
  const match = frequencia.match(/(\d+)h/);
  const hours = match ? parseInt(match[1]) : 24;
  const reminders: { medicamentoId: number; horario: Date }[] = [];
  const horizon = addDays(dataInicio, duracaoTratamentoDias);
  let nextTime = new Date(dataInicio);

  while (nextTime < horizon) {
    if (nextTime >= new Date(Date.now() - 24 * 60 * 60 * 1000)) {
      reminders.push({ medicamentoId, horario: new Date(nextTime) });
    }
    nextTime = addHours(nextTime, hours);
  }

  return reminders;
}

export class MedicationService {
  static async list(userId: number) {
    const medications = await prisma.medicamento.findMany({
      where: { usuarioId: userId },
      include: {
        lembretes: {
          where: { horario: { gte: new Date() } },
          orderBy: { horario: "asc" },
          take: 5,
        },
      },
      orderBy: { criadoEm: "desc" },
    });

    return { data: { medications }, status: 200 };
  }

  static async create(userId: number, body: unknown) {
    const parsed = medicamentoSchema.safeParse(body);
    if (!parsed.success) {
      return { error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors, status: 400 };
    }

    const data = parsed.data;

    const medication = await prisma.medicamento.create({
      data: {
        usuarioId: userId,
        nome: data.nome,
        dosagem: data.dosagem,
        frequencia: data.frequencia,
        dataInicio: new Date(data.dataInicio),
        dataFim: calculateTreatmentEndDate(new Date(data.dataInicio), data.duracaoTratamentoDias),
        duracaoTratamentoDias: data.duracaoTratamentoDias,
        tipoMedicamento: data.tipoMedicamento,
        cor: data.cor ?? null,
        instrucoes: data.instrucoes ?? null,
        ativo: data.ativo,
      },
    });

    const reminders = generateReminders(
      medication.id,
      medication.frequencia,
      new Date(data.dataInicio),
      medication.duracaoTratamentoDias
    );

    if (reminders.length > 0) {
      await prisma.lembrete.createMany({ data: reminders });
    }

    const result = await prisma.medicamento.findUnique({
      where: { id: medication.id },
      include: { lembretes: { orderBy: { horario: "asc" }, take: 5 } },
    });

    return { data: { medication: result }, status: 201 };
  }

  static async update(userId: number, medicamentoId: number, body: unknown) {
    const existing = await prisma.medicamento.findUnique({
      where: { id: medicamentoId },
    });

    if (!existing) return { error: "Medicamento não encontrado", status: 404 };
    if (existing.usuarioId !== userId) return { error: "Acesso negado", status: 403 };

    const parsed = medicamentoUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return { error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors, status: 400 };
    }

    const data = parsed.data;
    const nextStartDate = data.dataInicio !== undefined ? new Date(data.dataInicio) : existing.dataInicio;
    const nextDuration =
      data.duracaoTratamentoDias !== undefined ? data.duracaoTratamentoDias : existing.duracaoTratamentoDias;

    const updated = await prisma.medicamento.update({
      where: { id: medicamentoId },
      data: {
        ...(data.nome !== undefined && { nome: data.nome }),
        ...(data.dosagem !== undefined && { dosagem: data.dosagem }),
        ...(data.frequencia !== undefined && { frequencia: data.frequencia }),
        ...(data.dataInicio !== undefined && { dataInicio: nextStartDate }),
        ...(data.duracaoTratamentoDias !== undefined && {
          duracaoTratamentoDias: data.duracaoTratamentoDias,
        }),
        dataFim: calculateTreatmentEndDate(nextStartDate, nextDuration),
        ...(data.tipoMedicamento !== undefined && { tipoMedicamento: data.tipoMedicamento }),
        ...(data.cor !== undefined && { cor: data.cor }),
        ...(data.instrucoes !== undefined && { instrucoes: data.instrucoes }),
        ...(data.ativo !== undefined && { ativo: data.ativo }),
      },
    });

    if (data.frequencia || data.dataInicio || data.duracaoTratamentoDias) {
      const now = new Date();
      await prisma.lembrete.deleteMany({
        where: { medicamentoId, status: "PENDENTE", notificacao: null, horario: { gte: now } },
      });

      // Only regenerate the window that was deleted; past reminders were kept,
      // so recreating them would duplicate doses in history and reports.
      const existingFuture = await prisma.lembrete.findMany({
        where: { medicamentoId, horario: { gte: now } },
        select: { horario: true },
      });
      const taken = new Set(existingFuture.map((l) => l.horario.getTime()));
      const reminders = generateReminders(
        medicamentoId,
        updated.frequencia,
        updated.dataInicio,
        updated.duracaoTratamentoDias
      ).filter((r) => r.horario >= now && !taken.has(r.horario.getTime()));
      if (reminders.length > 0) {
        await prisma.lembrete.createMany({ data: reminders });
      }
    }

    const result = await prisma.medicamento.findUnique({
      where: { id: medicamentoId },
      include: { lembretes: { orderBy: { horario: "asc" }, take: 5 } },
    });

    return { data: { medication: result }, status: 200 };
  }

  static async delete(userId: number, medicamentoId: number) {
    const existing = await prisma.medicamento.findUnique({
      where: { id: medicamentoId },
    });

    if (!existing) return { error: "Medicamento não encontrado", status: 404 };
    if (existing.usuarioId !== userId) return { error: "Acesso negado", status: 403 };

    await prisma.medicamento.delete({ where: { id: medicamentoId } });

    return { data: { message: "Medicamento excluído com sucesso" }, status: 200 };
  }

  static async toggle(userId: number, medicamentoId: number) {
    const existing = await prisma.medicamento.findUnique({
      where: { id: medicamentoId },
    });

    if (!existing) return { error: "Medicamento não encontrado", status: 404 };
    if (existing.usuarioId !== userId) return { error: "Acesso negado", status: 403 };

    const updated = await prisma.medicamento.update({
      where: { id: medicamentoId },
      data: { ativo: !existing.ativo },
    });

    return {
      data: {
        medication: updated,
        message: updated.ativo ? "Medicamento ativado" : "Medicamento pausado",
      },
      status: 200,
    };
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/backend/lib/prisma";
import { authenticateRequest, unauthorizedResponse } from "@/backend/lib/auth";
import { whatsappConfigured } from "@/backend/lib/whatsapp";

const settingsSchema = z.object({
  numero: z.string().regex(/^\+[1-9]\d{7,14}$/).nullable(),
  consentimento: z.boolean(),
}).refine((data) => !data.consentimento || Boolean(data.numero), {
  message: "Informe seu numero internacional para autorizar o WhatsApp.",
});

export async function GET(request: NextRequest) {
  const user = await authenticateRequest(request);
  if (!user) return unauthorizedResponse();
  const parsed = z.coerce.number().int().min(1).max(100000).safeParse(request.nextUrl.searchParams.get("page") || 1);
  if (!parsed.success) return NextResponse.json({ error: "Pagina invalida" }, { status: 400 });
  try {
    const where = { lembrete: { medicamento: { usuarioId: user.userId } } };
    const [settings, total, items] = await Promise.all([
      prisma.usuario.findUniqueOrThrow({ where: { id: user.userId },
        select: { whatsappNumero: true, whatsappConsentimentoEm: true } }),
      prisma.notificacao.count({ where }),
      prisma.notificacao.findMany({
        where, orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
        skip: (parsed.data - 1) * 10, take: 10,
        select: {
          id: true, estado: true, enviadoEm: true, expiraEm: true,
          lembrete: { select: { horario: true, medicamento: { select: { nome: true } } } },
          eventos: { orderBy: { criadoEm: "desc" }, take: 10,
            select: { id: true, tipo: true, detalhe: true, criadoEm: true } },
        },
      }),
    ]);
    return NextResponse.json({ settings, total, items, page: parsed.data,
      configured: whatsappConfigured() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Falha ao carregar notificacoes" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const user = await authenticateRequest(request);
  if (!user) return unauthorizedResponse();
  const origin = request.headers.get("origin");
  const expectedOrigin = process.env.APP_ORIGIN ||
    `${request.nextUrl.protocol}//${request.headers.get("host")}`;
  if (origin && origin !== expectedOrigin) {
    return NextResponse.json({ error: "Origem invalida" }, { status: 403 });
  }
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Numero ou consentimento invalido" }, { status: 400 });
  try {
    await prisma.$transaction(async (tx) => {
      const previous = await tx.usuario.findUniqueOrThrow({ where: { id: user.userId } });
      await tx.usuario.update({
        where: { id: user.userId },
        data: { whatsappNumero: parsed.data.numero,
          whatsappConsentimentoEm: parsed.data.consentimento ? new Date() : null },
      });
      if (!parsed.data.consentimento || previous.whatsappNumero !== parsed.data.numero) {
        const open = await tx.notificacao.findMany({
          where: { lembrete: { medicamento: { usuarioId: user.userId } },
            estado: { in: ["ENVIANDO", "AGUARDANDO", "INCERTA"] } },
        });
        for (const item of open) {
          const changed = await tx.notificacao.updateMany({
            where: { id: item.id, estado: { in: ["ENVIANDO", "AGUARDANDO", "INCERTA"] } },
            data: { estado: "CANCELADA" },
          });
          if (changed.count) await tx.eventoNotificacao.create({ data: {
            notificacaoId: item.id, chave: `${item.id}:preferences`,
            tipo: "CANCELADA_PREFERENCIAS",
          } });
        }
      }
    });
    return NextResponse.json({ saved: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "Este numero ja esta vinculado a uma conta." }, { status: 409 });
    }
    return NextResponse.json({ error: "Falha ao salvar preferencias" }, { status: 500 });
  }
}

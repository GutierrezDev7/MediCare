import { NextRequest, NextResponse } from "next/server";
import { LogService } from "@/backend/services/log.service";
import { authenticateRequest, unauthorizedResponse } from "@/backend/lib/auth";
import { logFilterSchema } from "@/backend/lib/validations";

export async function GET(request: NextRequest) {
  try {
    const payload = await authenticateRequest(request);
    if (!payload) return unauthorizedResponse();

    const { searchParams } = new URL(request.url);

    const parsed = logFilterSchema.safeParse(Object.fromEntries(searchParams));
    if (!parsed.success) {
      return NextResponse.json({ error: "Filtros invalidos" }, { status: 400 });
    }
    const result = await LogService.list(payload.userId, {
      ...parsed.data, medicamentoId: parsed.data.medicamentoId?.toString(),
    });

    return NextResponse.json(result.data, { status: result.status });
  } catch (error) {
    console.error("Erro ao listar logs:", error);
    return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
  }
}

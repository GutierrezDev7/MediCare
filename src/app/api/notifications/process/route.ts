import { NextRequest, NextResponse } from "next/server";
import { constantTimeEqual, whatsappConfigured } from "@/backend/lib/whatsapp";
import { NotificationService } from "@/backend/services/notification.service";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const secret = process.env.NOTIFICATIONS_CRON_SECRET;
  if (!secret || !constantTimeEqual(request.headers.get("authorization") || "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  }
  if (!whatsappConfigured()) {
    return NextResponse.json({ error: "WhatsApp nao configurado" }, { status: 503 });
  }
  try {
    return NextResponse.json(await new NotificationService().process());
  } catch {
    console.error("notifications.process.failed");
    return NextResponse.json({ error: "Falha no processamento" }, { status: 500 });
  }
}

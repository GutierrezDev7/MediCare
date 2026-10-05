import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { constantTimeEqual, validWhatsAppSignature } from "@/backend/lib/whatsapp";
import { NotificationService } from "@/backend/services/notification.service";
import { prisma } from "@/backend/lib/prisma";

export const runtime = "nodejs";
const messageSchema = z.object({
  id: z.string().max(255), from: z.string().regex(/^\d{8,15}$/),
  button: z.object({ payload: z.string().max(255) }).optional(),
  interactive: z.object({ button_reply: z.object({ id: z.string().max(255) }).optional() }).optional(),
  text: z.object({ body: z.string().max(4096) }).optional(),
});
const valueSchema = z.object({
  metadata: z.object({ phone_number_id: z.string() }),
  messages: z.array(messageSchema).max(100).optional(),
  statuses: z.array(z.object({
    id: z.string().max(255),
    status: z.enum(["sent", "delivered", "read", "failed"]),
    timestamp: z.string().regex(/^\d{1,12}$/),
    biz_opaque_callback_data: z.string().uuid().optional(),
  })).max(100).optional(),
});
const webhookSchema = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({
    changes: z.array(z.object({ value: valueSchema })).max(100),
  })).max(100),
});

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!token || query.get("hub.mode") !== "subscribe" ||
    !constantTimeEqual(query.get("hub.verify_token") || "", token)) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  return new NextResponse(query.get("hub.challenge") || "", {
    headers: { "Content-Type": "text/plain" },
  });
}

export async function POST(request: NextRequest) {
  // Also configure the reverse proxy limit; reject streamed oversized payloads here.
  const reader = request.body?.getReader();
  if (!reader) return new NextResponse(null, { status: 400 });
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 256000) {
      await reader.cancel();
      return new NextResponse(null, { status: 413 });
    }
    chunks.push(value);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!validWhatsAppSignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse(null, { status: 401 });
  }
  let body: z.infer<typeof webhookSchema>;
  try {
    body = webhookSchema.parse(JSON.parse(raw));
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const service = new NotificationService();
  try {
    for (const entry of body.entry) for (const change of entry.changes) {
      const value = change.value;
      if (value.metadata.phone_number_id !== process.env.WHATSAPP_PHONE_NUMBER_ID) continue;
      // Process status first when both are present in the same batch.
      for (const status of value.statuses || []) {
        const timestamp = new Date(Number(status.timestamp) * 1000);
        if (timestamp.getTime() > Date.now() + 60000) continue;
        const id = status.biz_opaque_callback_data ||
          (await prisma.notificacao.findUnique({ where: { providerId: status.id } }))?.id;
        if (id) await service.delivery(id, status.id, status.status, timestamp);
      }
      for (const message of value.messages || []) {
        const text = message.text?.body.trim().toUpperCase();
        if (text === "PARAR" || text === "STOP") {
          await prisma.$transaction(async (tx) => {
            await tx.usuario.updateMany({
              where: { whatsappNumero: `+${message.from}` },
              data: { whatsappConsentimentoEm: null },
            });
            await tx.notificacao.updateMany({
              where: { destinatario: `+${message.from}`, estado: { in: ["ENVIANDO", "AGUARDANDO", "INCERTA"] } },
              data: { estado: "CANCELADA" },
            });
          });
          continue;
        }
        const payload = message.button?.payload || message.interactive?.button_reply?.id;
        const parsed = /^([0-9a-f-]{36}):(taken|skipped)$/.exec(payload || "");
        if (parsed && z.string().uuid().safeParse(parsed[1]).success) {
          await service.answer(parsed[1], message.from, message.id, parsed[2] === "taken");
        }
        // Free text like "sim" cannot safely identify a dose when several are open.
      }
    }
    return NextResponse.json({ received: true });
  } catch {
    console.error("notifications.webhook.failed");
    return NextResponse.json({ error: "Falha temporaria" }, { status: 500 });
  }
}

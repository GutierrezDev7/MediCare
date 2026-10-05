import { createHmac, timingSafeEqual } from "node:crypto";

export function constantTimeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function validWhatsAppSignature(body: string, signature: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !signature) return false;
  return constantTimeEqual(signature, `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`);
}

export function whatsappConfigured() {
  return ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_TEMPLATE_NAME",
    "WHATSAPP_GRAPH_VERSION", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN",
    "NOTIFICATIONS_CRON_SECRET"].every((key) => Boolean(process.env[key]));
}

export class WhatsAppSendError extends Error {
  constructor(public readonly code: string, public readonly uncertain: boolean) {
    super(code);
  }
}

export interface WhatsAppMessage {
  id: string;
  to: string;
  medication: string;
  dosage: string;
}

// Only an approved template may initiate a conversation outside the 24-hour window.
export async function sendWhatsApp(message: WhatsAppMessage): Promise<string> {
  if (!whatsappConfigured()) throw new WhatsAppSendError("CONFIGURACAO_AUSENTE", false);
  const version = process.env.WHATSAPP_GRAPH_VERSION!;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
  if (!/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(phoneId)) {
    throw new WhatsAppSendError("CONFIGURACAO_INVALIDA", false);
  }
  let response: Response;
  try {
    response = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: message.to.replace("+", ""),
        type: "template",
        biz_opaque_callback_data: message.id,
        template: {
          name: process.env.WHATSAPP_TEMPLATE_NAME,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "pt_BR" },
          components: [
            { type: "body", parameters: [
              { type: "text", text: message.medication },
              { type: "text", text: message.dosage },
            ] },
            ...["taken", "skipped"].map((answer, index) => ({
              type: "button", sub_type: "quick_reply", index: String(index),
              parameters: [{ type: "payload", payload: `${message.id}:${answer}` }],
            })),
          ],
        },
      }),
    });
  } catch {
    // A timeout does not prove the provider rejected the message. Never blindly resend.
    throw new WhatsAppSendError("ENVIO_INDETERMINADO", true);
  }
  if (!response.ok) {
    throw new WhatsAppSendError(`HTTP_${response.status}`, response.status >= 500);
  }
  try {
    const result = await response.json();
    if (typeof result.messages?.[0]?.id !== "string") throw new Error();
    return result.messages[0].id;
  } catch {
    throw new WhatsAppSendError("RESPOSTA_INDETERMINADA", true);
  }
}

-- Additive migration. Existing date-only start times remain midnight and need review.
ALTER TABLE "usuarios" ADD COLUMN "whatsapp_numero" VARCHAR(16),
ADD COLUMN "whatsapp_consentimento_em" TIMESTAMP(3);
CREATE UNIQUE INDEX "usuarios_whatsapp_numero_key" ON "usuarios"("whatsapp_numero");
ALTER TABLE "medicamentos" ALTER COLUMN "data_inicio" TYPE TIMESTAMP(3);
ALTER TABLE "historicos" ADD COLUMN "lembrete_id" INTEGER;
CREATE UNIQUE INDEX "historicos_lembrete_id_key" ON "historicos"("lembrete_id");
ALTER TABLE "historicos" ADD CONSTRAINT "historicos_lembrete_id_fkey"
FOREIGN KEY ("lembrete_id") REFERENCES "lembretes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "lembretes_status_horario_idx" ON "lembretes"("status", "horario");
CREATE INDEX "lembretes_medicamento_id_horario_idx" ON "lembretes"("medicamento_id", "horario");
CREATE TYPE "EstadoNotificacao" AS ENUM
('ENVIANDO', 'AGUARDANDO', 'RESPONDIDA', 'EXPIRADA', 'FALHOU', 'INCERTA', 'CANCELADA');
CREATE TABLE "notificacoes" (
  "id" TEXT PRIMARY KEY,
  "lembrete_id" INTEGER NOT NULL UNIQUE REFERENCES "lembretes"("id") ON DELETE CASCADE,
  "destinatario" VARCHAR(16) NOT NULL,
  "estado" "EstadoNotificacao" NOT NULL DEFAULT 'ENVIANDO',
  "provider_id" TEXT UNIQUE,
  "enviado_em" TIMESTAMP(3),
  "expira_em" TIMESTAMP(3),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "notificacoes_estado_expira_em_idx" ON "notificacoes"("estado", "expira_em");
CREATE TABLE "eventos_notificacao" (
  "id" TEXT PRIMARY KEY,
  "notificacao_id" TEXT NOT NULL REFERENCES "notificacoes"("id") ON DELETE CASCADE,
  "chave" TEXT NOT NULL UNIQUE,
  "tipo" VARCHAR(50) NOT NULL,
  "detalhe" VARCHAR(255),
  "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "eventos_notificacao_notificacao_id_criado_em_idx"
ON "eventos_notificacao"("notificacao_id", "criado_em");

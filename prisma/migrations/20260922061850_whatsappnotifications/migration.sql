-- DropForeignKey
ALTER TABLE "eventos_notificacao" DROP CONSTRAINT "eventos_notificacao_notificacao_id_fkey";

-- DropForeignKey
ALTER TABLE "notificacoes" DROP CONSTRAINT "notificacoes_lembrete_id_fkey";

-- AddForeignKey
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_lembrete_id_fkey" FOREIGN KEY ("lembrete_id") REFERENCES "lembretes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eventos_notificacao" ADD CONSTRAINT "eventos_notificacao_notificacao_id_fkey" FOREIGN KEY ("notificacao_id") REFERENCES "notificacoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

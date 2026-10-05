-- CreateEnum
CREATE TYPE "TipoMedicamento" AS ENUM ('GOTA', 'ENCAPSULADO');

-- AlterTable
ALTER TABLE "medicamentos"
ADD COLUMN "duracao_tratamento_dias" INTEGER,
ADD COLUMN "tipo_medicamento" "TipoMedicamento";

-- Backfill existing rows using the former stock value as an initial duration reference.
UPDATE "medicamentos"
SET
  "duracao_tratamento_dias" = GREATEST(COALESCE("estoque", 30), 1),
  "tipo_medicamento" = 'ENCAPSULADO',
  "data_fim" = COALESCE(
    "data_fim",
    (
      "data_inicio" + ((GREATEST(COALESCE("estoque", 30), 1) - 1) * INTERVAL '1 day')
    )::date
  );

ALTER TABLE "medicamentos"
ALTER COLUMN "duracao_tratamento_dias" SET NOT NULL,
ALTER COLUMN "tipo_medicamento" SET NOT NULL;

ALTER TABLE "medicamentos"
DROP COLUMN "estoque";

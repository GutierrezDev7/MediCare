import { z } from "zod";

export const registerSchema = z.object({
  nome: z.string().min(2, "Nome deve ter pelo menos 2 caracteres").max(100),
  email: z.string().email("Email inválido").max(100),
  senha: z.string().min(6, "Senha deve ter pelo menos 6 caracteres").max(100),
  telefone: z.string().max(15).optional().nullable(),
  dataNascimento: z.string().refine((v) => v === "" || Number.isFinite(Date.parse(v)), "Data inválida").optional().nullable(),
  tipoPerfil: z.enum(["PACIENTE", "CUIDADOR"]).default("PACIENTE"),
});

export const loginSchema = z.object({
  email: z.string().email("Email inválido"),
  senha: z.string().min(1, "Senha é obrigatória"),
});

export const medicamentoSchema = z.object({
  nome: z.string().min(1, "Nome é obrigatório").max(100),
  dosagem: z.string().min(1, "Dosagem é obrigatória").max(50),
  frequencia: z.enum(["4h", "6h", "8h", "12h", "24h"]),
  dataInicio: z.string().datetime({ offset: true }),
  duracaoTratamentoDias: z.number().int().min(1, "A duração deve ser de pelo menos 1 dia").max(365),
  tipoMedicamento: z.enum(["GOTA", "ENCAPSULADO"]),
  cor: z.string().max(20).optional().nullable(),
  instrucoes: z.string().max(255).optional().nullable(),
  ativo: z.boolean().default(true),
});

export const medicamentoUpdateSchema = medicamentoSchema.partial();

export const logFilterSchema = z.object({
  medicamentoId: z.coerce.number().int().positive().optional(),
  status: z
    .enum(["PENDENTE", "ENVIADO", "CONFIRMADO", "IGNORADO"])
    .optional(),
  dataInicio: z.string().refine((value) => Number.isFinite(Date.parse(value))).optional(),
  dataFim: z.string().refine((value) => Number.isFinite(Date.parse(value))).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

export const cuidadorSchema = z.object({
  pacienteEmail: z.string().email("Email do paciente inválido"),
  relacionamento: z.string().max(50).optional(),
});

export const reportFilterSchema = z.object({
  periodoInicio: z.string().optional(),
  periodoFim: z.string().optional(),
});

export const profileUpdateSchema = z.object({
  nome: z.string().min(2, "Nome deve ter pelo menos 2 caracteres").max(100),
  telefone: z.string().max(15).optional().nullable(),
  dataNascimento: z.string().refine((v) => v === "" || Number.isFinite(Date.parse(v)), "Data inválida").optional().nullable(),
});

export const passwordChangeSchema = z.object({
  senhaAtual: z.string().min(1, "Senha atual é obrigatória"),
  novaSenha: z.string().min(6, "Nova senha deve ter pelo menos 6 caracteres").max(100),
  confirmarSenha: z.string().min(1, "Confirmação é obrigatória"),
}).refine((data) => data.novaSenha === data.confirmarSenha, {
  message: "As senhas não coincidem",
  path: ["confirmarSenha"],
});

export const inviteCaregiverSchema = z.object({
  cuidadorEmail: z.string().email("Email do cuidador inválido"),
  relacionamento: z.string().max(50).optional(),
});

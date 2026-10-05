# Notificacoes WhatsApp

## Decisao arquitetural

Contexto: Next.js, Prisma e PostgreSQL ja armazenam os lembretes. Confirmacoes
manuais nao eram atomicas e podiam duplicar o historico.

Decisao: Meta WhatsApp Cloud API oficial, template aprovado com quick replies,
estado persistido por lembrete e worker Node separado. Nao ha timer de negocio
no navegador. Um reinicio nao apaga os prazos.

Alternativas: Twilio simplifica algumas operacoes, mas adiciona um intermediario;
Redis/BullMQ adicionaria infraestrutura sem necessidade para a carga atual.
Cron autenticado e uma alternativa ao worker, nao uma dependencia obrigatoria.

Trade-offs: envio externo nao participa da transacao SQL. Timeout/crash pode ter
ocorrido depois da aceitacao pela Meta. Esses envios ficam INCERTA, sem reenvio
cego. O callback com biz_opaque_callback_data reconcilia o ID. Nunca prometemos
exactly-once na rede. Falhas definitivas ficam visiveis e exigem revisao operacional.

## Configuracao

Defina no servidor, nunca em NEXT_PUBLIC_*:

```dotenv
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_APP_SECRET=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_GRAPH_VERSION=
WHATSAPP_TEMPLATE_NAME=medication_reminder
WHATSAPP_TEMPLATE_LANGUAGE=pt_BR
WHATSAPP_VERIFY_TOKEN=
NOTIFICATIONS_CRON_SECRET=
APP_ORIGIN=https://seu-dominio.example
```

Escolha uma versao Graph suportada no painel da Meta, no formato vNN.0.
Use token de system user com permissao whatsapp_business_messaging, numero
empresarial registrado, secrets diferentes e aleatorios (minimo 32 bytes).
Configure JWT_SECRET forte: o sistema legado tem fallback de desenvolvimento.
Nao exponha producao sem substitui-lo.

Template sugerido, sujeito a aprovacao e politica de dados de saude da Meta:

> Lembrete do seu tratamento: {{1}}, dosagem {{2}}.
> Voce tomou esta dose? Responda pelo botao em ate 10 minutos.
> Sem resposta, registraremos "nao tomou - sem resposta".
> Para cancelar os lembretes, envie PARAR.

Body: duas variaveis posicionais, nome e dosagem.
Botoes QUICK_REPLY: indice 0 "Tomei", indice 1 "Nao tomei".
O payload dinamico inclui UUID da notificacao e resposta.
Nao usar mensagem interativa livre para iniciar conversas fora da janela de 24h.

Webhook HTTPS publico: `/api/notifications/webhook`.
Inscreva o campo messages; GET valida verify token, POST exige assinatura
X-Hub-Signature-256 do corpo bruto e confere phone_number_id.
Configure limite de corpo de 256 KB tambem no proxy.

Em Configuracoes > Notificacoes, o paciente informa numero E.164 e consente.
Um numero nao pode ser associado a duas contas. O consentimento e declaratorio;
a verificacao de posse via OTP ainda nao esta implementada. Antes de producao,
valide os numeros no onboarding e revise politica LGPD e retencao.
Revogar consentimento ou trocar numero encerra notificacoes abertas.

## Migracao e operacao

1. Backup e ensaio em staging. Nao executar db reset.
2. `npx prisma migrate deploy` e `npx prisma generate`.
3. Revisar horarios antigos: data_inicio era DATE; nao e possivel recuperar
   horas perdidas. A migracao preserva datas existentes como meia-noite.
4. `npm run build`, `npm start`.
5. Em processo supervisionado separado: `npm run notifications:worker`.
   Inclua tsx nas dependencias instaladas no ambiente do worker.
6. Como alternativa, chame POST /api/notifications/process periodicamente com
   Authorization: Bearer NOTIFICATIONS_CRON_SECRET. Nao use cron publico sem token.

Worker consulta a cada 10 segundos; vencimento logico e exatamente enviadoEm +
600 segundos. A gravacao ocorre no proximo ciclo disponivel, nao em tempo real
garantido. Cron de 1 minuto adiciona ate 1 minuto de latencia; indisponibilidade
do banco/worker adia a gravacao, mas nao estende o prazo de resposta.
Cada lote processa ate 20 envios e 100 expiracoes. Monitore backlog e duracao;
nao extrapolar capacidade sem teste de carga. Lembretes com mais de 15 minutos
de atraso nao sao enviados em massa apos outage. Precisam de revisao.

Logs estruturados do worker: inicio/fim de ciclo, duracao, totais e falhas.
Auditoria persistida: tentativa, aceitacao, status de entrega, resposta,
expiracao, erro e registro manual, com chaves unicas. Nao gravamos tokens,
corpos completos ou telefone nos logs de console. Eventos privados aparecem
paginados na configuracao do proprio paciente.
Monitorar: FALHOU, INCERTA, AGUARDANDO com prazo vencido, ausencia de ciclos
e erros 401/500 de webhook. Alertas operacionais externos devem ser configurados.

Rollback: pare worker/cron primeiro; reverta aplicacao somente com versao que
tolere campos novos. Preserve tabelas e auditoria; nao apague dados para rollback.

## Contratos e regras

- GET /api/notifications?page=1: sessao JWT, apenas dados do paciente,
  10 notificacoes/pagina e ultimos 10 eventos por notificacao, cache desabilitado.
- PUT /api/notifications: sessao JWT, JSON {numero: E.164|null, consentimento: boolean}.
  400 invalido, 401 sem sessao, 403 origem invalida, 409 numero em outra conta.
- POST /api/notifications/process: secret exclusivo, 401 invalido, 503 sem config,
  500 falha transitoria, 200 com contadores.
- GET/POST /api/notifications/webhook: autenticacao Meta; 400 payload invalido,
  401 assinatura invalida, 413 corpo grande, 500 permite retry da Meta.
- API existente take/skip usa a mesma gravacao transacional e historico unico por
  lembrete. Repetir mesma decisao e idempotente; decisao conflitante retorna 409.

AGUARDANDO com prazo vencido vira EXPIRADA + NAO_ADMINISTRADO, com observacao
"Automatico: sem resposta ... tomada nao confirmada". Isso NAO comprova que o
paciente nao tomou. A interface preserva essa observacao. Resposta tardia fica
auditada, sem sobrescrever o historico automaticamente. Revisao/correcao clinica
posterior requer fluxo autorizado, nao implementado aqui.

Falha de envio/entrega antes do vencimento nao cria NAO_ADMINISTRADO.
Resposta deve vir do destinatario e indicar a notificacao exata. Texto livre
"sim"/"nao" nao e aplicado a uma dose arbitraria. PARAR/STOP revoga consentimento.
Uma falha de entrega comunicada so depois da expiracao fica auditada e exige
revisao operacional do registro automatico.

## Validacao e gate de producao

`npm run test:notifications`: banco PostgreSQL de .env.test, handlers HTTP reais
invocados com NextRequest e apenas transporte Meta simulado. Testa envio,
botoes, resposta positiva/negativa, replay, expiracao no limite, resposta tardia,
reinicio, concorrencia, assinatura, destinatario, consentimento, falha e PARAR.
Nao e prova de entrega em um aparelho ou de aprovacao do template.

Antes de liberar producao, executar com numero de teste consentido:

- Enviar template real no horario, guardar wamid e callbacks sent/delivered/read.
- Clicar Tomei e Nao tomei em doses distintas e verificar historico e auditoria.
- Aguardar 10 minutos sem resposta; verificar motivo automatico e prazo.
- Repetir webhook, responder tarde, revogar consentimento e simular token invalido.
- Reiniciar worker entre envio e prazo; verificar recuperacao sem duplicacao.
- Validar UI por teclado, leitor de tela, celular e estados de falha.
- Verificar capacidade, monitoramento, backup, retencao e recuperacao.

Sem credenciais, template aprovado e webhook publico, esses testes externos
continuam pendentes. Nao considerar esta implementacao homologada em producao.

Teste de navegador: `npx playwright install chromium`, `npm run build`,
`npm run test:e2e`. Usa exclusivamente o banco `_test` de `.env.test`, servidor
local na porta 3107 e transporte Meta substituido no arranjo dos dados.
Exercita preferencias reais, webhook assinado via HTTP, expiracao via HTTP,
historico com motivo automatico e larguras 390/1280px. Nao rodar junto da suite
Jest, que limpa o banco de testes.

Auditoria de dependencias executada: `npm audit --omit=dev` reportou 13 alertas,
incluindo criticos em Next.js 16.1.6 e jsPDF 4.1.0. Nao houve prova de exploracao
do sistema. Atualizar e revalidar essas dependencias antes de exposicao publica;
nao foi aplicado `npm audit fix --force` nem downgrade de Prisma sugerido pelo npm.

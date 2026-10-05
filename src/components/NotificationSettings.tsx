'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { SmartPagination } from '@/components/SmartPagination';

interface NotificationData {
  configured: boolean;
  settings: { whatsappNumero: string | null; whatsappConsentimentoEm: string | null };
  total: number;
  items: {
    id: string; estado: string; enviadoEm: string | null; expiraEm: string | null;
    lembrete: { horario: string; medicamento: { nome: string } };
    eventos: { id: string; tipo: string; detalhe: string | null; criadoEm: string }[];
  }[];
}

const states: Record<string, string> = {
  ENVIANDO: 'Enviando', AGUARDANDO: 'Aguardando resposta', RESPONDIDA: 'Resposta registrada',
  EXPIRADA: 'Nao tomou: sem resposta em 10 minutos', FALHOU: 'Falha no envio ou entrega',
  INCERTA: 'Envio incerto: aguarda verificacao', CANCELADA: 'Encerrada pelo aplicativo',
};

export function NotificationSettings() {
  const [data, setData] = useState<NotificationData | null>(null);
  const [numero, setNumero] = useState('');
  const [consentimento, setConsentimento] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/notifications?page=${page}`, { signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setData(result);
      setNumero(result.settings.whatsappNumero || '');
      setConsentimento(Boolean(result.settings.whatsappConsentimentoEm));
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : 'Falha ao carregar.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/notifications', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ numero: numero || null, consentimento }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMessage('Preferencias de WhatsApp salvas.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao salvar.');
    } finally { setSaving(false); }
  }

  return (
    <Card>
      <CardHeader><CardTitle>WhatsApp: lembretes e respostas</CardTitle></CardHeader>
      <CardContent className="space-y-6" aria-busy={loading || saving}>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <p role="status" className="text-sm">{loading ? 'Carregando notificacoes...' : message}</p>
        {data && <>
          {!data.configured && <p className="rounded-lg border p-3 text-sm">
            O envio esta indisponivel ate o administrador configurar a API oficial e o agendador.
            Suas preferencias podem ser salvas agora.
          </p>}
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="whatsapp-number">Seu numero WhatsApp com DDI</Label>
              <Input id="whatsapp-number" type="tel" autoComplete="tel"
                placeholder="+5511999999999" pattern="\+[1-9][0-9]{7,14}" maxLength={16}
                value={numero} onChange={(event) => {
                  setNumero(event.target.value); setConsentimento(false);
                }} disabled={saving || loading} />
            </div>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={consentimento}
                disabled={saving || loading}
                onChange={(event) => setConsentimento(event.target.checked)} />
              <span>Confirmo que este numero e meu e autorizo receber dados dos meus medicamentos
                pelo WhatsApp. Sem resposta em 10 minutos apos o envio, a dose sera registrada
                como &quot;nao tomou - sem resposta&quot;. Posso cancelar aqui ou enviar PARAR.</span>
            </label>
            <p className="text-sm text-muted-foreground">
              Use os botoes Tomei ou Nao tomei na mensagem correspondente.
              Respostas livres como &quot;sim&quot; nao identificam uma dose com seguranca.
              O registro automatico nao comprova que voce deixou de tomar o medicamento.
            </p>
            <Button type="submit" disabled={saving || loading}>
              {saving ? 'Salvando...' : 'Salvar WhatsApp'}
            </Button>
          </form>
          <section aria-label="Historico de notificacoes" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Atividade de notificacoes ({data.total})</h3>
              <Button variant="outline" disabled={loading || saving} onClick={() => void load()}>Atualizar</Button>
            </div>
            {!data.items.length && <p className="text-sm text-muted-foreground">Nenhuma notificacao enviada.</p>}
            {data.items.map((item) => <article key={item.id} className="space-y-2 rounded-lg border p-3">
              <h4 className="font-medium break-words">{item.lembrete.medicamento.nome}</h4>
              <p className="text-sm">{states[item.estado] || item.estado}</p>
              <p className="text-xs text-muted-foreground">
                Agendado: {new Date(item.lembrete.horario).toLocaleString('pt-BR')}
                {item.expiraEm && ` | Prazo: ${new Date(item.expiraEm).toLocaleString('pt-BR')}`}
              </p>
              <details>
                <summary className="cursor-pointer text-sm">Detalhes do processamento</summary>
                <ul className="mt-2 space-y-1 text-xs">
                  {item.eventos.map((entry) => <li key={entry.id}>
                    {new Date(entry.criadoEm).toLocaleString('pt-BR')}: {entry.tipo.replaceAll('_', ' ')}
                    {entry.detalhe && ` (${entry.detalhe})`}
                  </li>)}
                </ul>
              </details>
            </article>)}
            <SmartPagination currentPage={page} totalPages={Math.max(1, Math.ceil(data.total / 10))}
              onPageChange={setPage} label="notificacoes" />
          </section>
        </>}
        {!data && !loading && <Button onClick={() => void load()}>Tentar novamente</Button>}
      </CardContent>
    </Card>
  );
}

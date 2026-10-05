'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Pill,
  SkipForward,
} from 'lucide-react';
import {
  addMinutes,
  format,
  formatDistanceToNowStrict,
  isBefore,
  isSameDay,
  isToday,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Medication, MedicationLog } from '@/types/medication';

interface DashboardProps {
  medications: Medication[];
  logs: MedicationLog[];
  onMarkAsTaken: (logId: string) => void;
  onMarkAsSkipped?: (logId: string) => void;
}

type QueueEntry = {
  log: MedicationLog;
  medication: Medication;
};

function getTreatmentRemainingLabel(medication: Medication) {
  if (!medication.endDate) return 'Sem data de término';

  return `Tratamento até ${format(new Date(medication.endDate), 'dd/MM/yyyy')}`;
}

function getRelativeDoseTime(date: Date) {
  return formatDistanceToNowStrict(date, {
    locale: ptBR,
    addSuffix: true,
  });
}

export function Dashboard({
  medications,
  logs,
  onMarkAsTaken,
  onMarkAsSkipped,
}: DashboardProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(interval);
  }, []);
  const dashboardData = useMemo(() => {
    const medicationById = new Map(medications.map((medication) => [medication.id, medication]));
    const nextTwoHours = addMinutes(now, 120);
    const activeMedications = medications.filter((medication) => medication.active);
    const todayLogs = logs.filter((log) => isToday(log.scheduledTime));
    const takenToday = todayLogs.filter((log) => log.status === 'taken').length;
    const pendingToday = todayLogs.filter(
      (log) => log.status === 'pending' && !isBefore(log.scheduledTime, now)
    ).length;
    const overdueToday = todayLogs.filter(
      (log) => log.status === 'pending' && isBefore(log.scheduledTime, now)
    ).length;
    const adherenceToday = todayLogs.length > 0 ? Math.round((takenToday / todayLogs.length) * 100) : 0;

    const endingSoonTreatments = activeMedications
      .filter((medication) => medication.endDate)
      .map((medication) => {
        const diffTime =
          new Date(medication.endDate!).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0);
        const remainingDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

        return { medication, remainingDays };
      })
      .filter(({ remainingDays }) => remainingDays >= 0 && remainingDays <= 7)
      .sort((a, b) => a.remainingDays - b.remainingDays);

    const pendingLogs = logs
      .filter((log) => log.status === 'pending')
      .map((log) => {
        const medication = medicationById.get(log.medicationId);
        return medication?.active ? ({ log, medication } satisfies QueueEntry) : null;
      })
      .filter((entry): entry is QueueEntry => Boolean(entry))
      .sort((a, b) => a.log.scheduledTime.getTime() - b.log.scheduledTime.getTime());

    const overdueQueue = pendingLogs.filter((entry) => isBefore(entry.log.scheduledTime, now));
    const dueSoonQueue = pendingLogs.filter(
      (entry) =>
        !isBefore(entry.log.scheduledTime, now) && entry.log.scheduledTime <= nextTwoHours
    );
    const laterTodayQueue = pendingLogs.filter(
      (entry) =>
        entry.log.scheduledTime > nextTwoHours && isSameDay(entry.log.scheduledTime, now)
    );

    const primaryAction = overdueQueue[0] ?? dueSoonQueue[0] ?? laterTodayQueue[0] ?? pendingLogs[0] ?? null;

    return {
      activeMedications,
      todayLogs,
      takenToday,
      pendingToday,
      overdueToday,
      adherenceToday,
      endingSoonTreatments,
      overdueQueue,
      dueSoonQueue,
      laterTodayQueue,
      primaryAction,
    };
  }, [logs, medications, now]);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-gradient-to-br from-primary/8 via-background to-background p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <h1 className="text-3xl font-bold">Sua rotina de tratamento</h1>
            <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
              Priorize o que precisa de ação agora, acompanhe o dia com menos ruído e tenha contexto suficiente para decidir rápido.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <p className="text-sm text-muted-foreground">Medicamentos ativos</p>
                <p className="mt-2 text-3xl font-bold">{dashboardData.activeMedications.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-sm text-muted-foreground">Aderência hoje</p>
                <p className="mt-2 text-3xl font-bold text-emerald-600">{dashboardData.adherenceToday}%</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-sm text-muted-foreground">Ações abertas</p>
                <p className="mt-2 text-3xl font-bold">
                  {dashboardData.overdueQueue.length + dashboardData.dueSoonQueue.length + dashboardData.laterTodayQueue.length}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Progresso diário</CardTitle>
            <CardDescription>
              {dashboardData.takenToday} de {dashboardData.todayLogs.length} doses concluídas
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={dashboardData.adherenceToday} className="h-3" />
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-2xl font-bold text-emerald-600">{dashboardData.takenToday}</p>
                <p className="text-xs text-muted-foreground">Tomadas</p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-2xl font-bold">{dashboardData.pendingToday}</p>
                <p className="text-xs text-muted-foreground">Hoje ainda</p>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="text-2xl font-bold text-red-600">{dashboardData.overdueToday}</p>
                <p className="text-xs text-muted-foreground">Atrasadas</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tratamentos próximos do fim</CardTitle>
            <CardDescription>Alertas dos próximos 7 dias</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {dashboardData.endingSoonTreatments.length > 0 ? (
              dashboardData.endingSoonTreatments.map(({ medication, remainingDays }) => (
                <div key={medication.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{medication.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Termina em {format(new Date(medication.endDate!), 'dd/MM/yyyy')}
                    </p>
                  </div>
                  <Badge variant={remainingDays <= 2 ? 'destructive' : 'secondary'}>
                    {remainingDays === 0 ? 'Hoje' : `${remainingDays} dia${remainingDays === 1 ? '' : 's'}`}
                  </Badge>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                Nenhum tratamento termina nos próximos dias.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Atalhos úteis</CardTitle>
            <CardDescription>Navegação rápida para ações frequentes</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Button asChild variant="outline" className="justify-between">
              <Link href="/medicamentos">
                Abrir medicamentos
                <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-between">
              <Link href="/calendario">
                Abrir calendário
                <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-between">
              <Link href="/historico">
                Ver histórico
                <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock3 className="h-5 w-5 text-primary" />
              Doses para acompanhar
            </CardTitle>
            <CardDescription>
              Registre apenas o que realmente aconteceu. Em caso de atraso, siga a prescrição e não duplique doses.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {dashboardData.primaryAction ? (
              <>
                <div className="rounded-2xl border bg-muted/30 p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-start gap-4">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                        style={{ backgroundColor: (dashboardData.primaryAction.medication.color || '#000') + '20' }}
                      >
                        <Pill className="h-6 w-6" style={{ color: dashboardData.primaryAction.medication.color }} />
                      </div>

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold">
                            {dashboardData.primaryAction.medication.name}
                          </h3>
                          <Badge
                            variant={
                              isBefore(dashboardData.primaryAction.log.scheduledTime, new Date())
                                ? 'destructive'
                                : 'secondary'
                            }
                          >
                            {isBefore(dashboardData.primaryAction.log.scheduledTime, new Date())
                              ? 'Atrasada'
                              : 'Próxima dose'}
                          </Badge>
                        </div>

                        <p className="text-sm text-muted-foreground">
                          {dashboardData.primaryAction.medication.dosage} • {dashboardData.primaryAction.medication.frequency}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {format(dashboardData.primaryAction.log.scheduledTime, "dd/MM 'às' HH:mm", {
                            locale: ptBR,
                          })}{' '}
                          • {getRelativeDoseTime(dashboardData.primaryAction.log.scheduledTime)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {getTreatmentRemainingLabel(dashboardData.primaryAction.medication)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onMarkAsSkipped && (
                        <Button
                          variant="outline"
                          onClick={() => onMarkAsSkipped(dashboardData.primaryAction.log.id)}
                        >
                          <SkipForward className="h-4 w-4" />
                          Pular
                        </Button>
                      )}
                      <Button onClick={() => onMarkAsTaken(dashboardData.primaryAction.log.id)}>
                        <CheckCircle2 className="h-4 w-4" />
                        Marcar como tomada
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="rounded-xl border p-4">
                    <p className="text-sm font-medium">Atrasadas</p>
                    <p className="mt-2 text-3xl font-bold text-red-600">
                      {dashboardData.overdueQueue.length}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Exigem revisão imediata.
                    </p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-sm font-medium">Próximas 2 horas</p>
                    <p className="mt-2 text-3xl font-bold">
                      {dashboardData.dueSoonQueue.length}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Boa janela para se organizar.
                    </p>
                  </div>
                  <div className="rounded-xl border p-4">
                    <p className="text-sm font-medium">Mais tarde hoje</p>
                    <p className="mt-2 text-3xl font-bold">
                      {dashboardData.laterTodayQueue.length}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Doses programadas para o restante do dia.
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {[
                    {
                      title: 'Atrasadas',
                      description: 'Resolva primeiro para não perder o contexto do tratamento.',
                      items: dashboardData.overdueQueue.slice(0, 3),
                      variant: 'destructive' as const,
                    },
                    {
                      title: 'Próximas 2 horas',
                      description: 'Fila curta com o que está chegando logo.',
                      items: dashboardData.dueSoonQueue.slice(0, 4),
                      variant: 'secondary' as const,
                    },
                    {
                      title: 'Depois disso',
                      description: 'Resto do dia, para você se planejar sem sobrecarga.',
                      items: dashboardData.laterTodayQueue.slice(0, 4),
                      variant: 'outline' as const,
                    },
                  ].map((section) => (
                    <div key={section.title} className="rounded-xl border p-4">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium">{section.title}</p>
                          <p className="text-xs text-muted-foreground">{section.description}</p>
                        </div>
                        <Badge variant={section.variant}>{section.items.length}</Badge>
                      </div>

                      {section.items.length > 0 ? (
                        <div className="space-y-2">
                          {section.items.map(({ log, medication }) => (
                            <div
                              key={log.id}
                              className="flex items-center justify-between gap-3 rounded-lg bg-muted/30 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium">{medication.name}</p>
                                <p className="text-xs text-muted-foreground">
                                  {format(log.scheduledTime, 'HH:mm')} • {getRelativeDoseTime(log.scheduledTime)}
                                </p>
                              </div>
                              <Badge variant="outline">{medication.dosage}</Badge>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Nenhuma dose nesta faixa.</p>
                      )}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
                Nenhuma dose pendente no momento.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-primary" />
              Atenção imediata
            </CardTitle>
            <CardDescription>Itens que merecem revisão hoje</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {dashboardData.overdueToday > 0 && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 text-red-600" />
                  <div>
                    <p className="font-medium text-red-700">Doses atrasadas</p>
                    <p className="text-sm text-red-600">
                      Você tem {dashboardData.overdueToday} dose{dashboardData.overdueToday === 1 ? '' : 's'} fora do horário.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-lg border p-4">
              <p className="font-medium">Resumo do dia</p>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>Medicamentos ativos: {dashboardData.activeMedications.length}</li>
                <li>Doses programadas hoje: {dashboardData.todayLogs.length}</li>
                <li>Última atualização: {format(new Date(), 'HH:mm')}</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

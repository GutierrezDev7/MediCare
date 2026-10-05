'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pill } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Medication, MedicationLog } from '@/types/medication';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isToday,
  isSameDay,
  addMonths,
  subMonths,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { PaginationArrows } from '@/components/PaginationArrows';

interface CalendarViewProps {
  medications: Medication[];
  logs: MedicationLog[];
}

const CALENDAR_LOGS_PER_PAGE = 5;

export function CalendarView({ medications, logs }: CalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [currentLogPage, setCurrentLogPage] = useState(1);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const startDay = monthStart.getDay();
  const endDay = monthEnd.getDay();

  const previousMonthDays = Array.from({ length: startDay }, (_, i) => {
    const date = new Date(monthStart);
    date.setDate(date.getDate() - (startDay - i));
    return date;
  });

  const nextMonthDays = Array.from({ length: 6 - endDay }, (_, i) => {
    const date = new Date(monthEnd);
    date.setDate(date.getDate() + (i + 1));
    return date;
  });

  const calendarDays = [...previousMonthDays, ...daysInMonth, ...nextMonthDays];

  const getLogsForDate = (date: Date) => logs.filter((log) => isSameDay(log.scheduledTime, date));

  const getAdherenceForDate = (date: Date) => {
    const dateLogs = getLogsForDate(date);
    if (dateLogs.length === 0) return null;

    const taken = dateLogs.filter((log) => log.status === 'taken').length;
    return Math.round((taken / dateLogs.length) * 100);
  };

  const selectedDateLogs = useMemo(() => {
    if (!selectedDate) return [];

    return getLogsForDate(selectedDate).sort(
      (a, b) => a.scheduledTime.getTime() - b.scheduledTime.getTime()
    );
  }, [logs, selectedDate]);

  const totalLogPages = Math.max(1, Math.ceil(selectedDateLogs.length / CALENDAR_LOGS_PER_PAGE));
  const paginatedSelectedDateLogs = selectedDateLogs.slice(
    (currentLogPage - 1) * CALENDAR_LOGS_PER_PAGE,
    currentLogPage * CALENDAR_LOGS_PER_PAGE
  );

  useEffect(() => {
    setCurrentLogPage(1);
  }, [selectedDate]);

  useEffect(() => {
    if (currentLogPage > totalLogPages) {
      setCurrentLogPage(totalLogPages);
    }
  }, [currentLogPage, totalLogPages]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold">Calendário de Medicações</h1>
        <p className="text-muted-foreground">
          Visualize seus tratamentos por data e navegue entre os registros com paginação fluida.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <Card>
          <CardHeader className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>{format(currentMonth, "MMMM 'de' yyyy", { locale: ptBR })}</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="sm" onClick={() => setCurrentMonth(new Date())}>
                  Hoje
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <CardDescription>
              Selecione um dia para ver os medicamentos vinculados ao calendário.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day) => (
                <div key={day} className="p-2 text-center text-xs font-semibold sm:text-sm">
                  {day}
                </div>
              ))}

              {calendarDays.map((day, index) => {
                const dayLogs = getLogsForDate(day);
                const adherence = getAdherenceForDate(day);
                const isCurrentMonth = isSameMonth(day, currentMonth);
                const isCurrentDay = isToday(day);
                const isSelected = selectedDate && isSameDay(day, selectedDate);

                return (
                  <button
                    key={index}
                    onClick={() => setSelectedDate(day)}
                    className={`
                      relative flex min-h-[72px] flex-col rounded-lg border p-2 text-left transition-all sm:min-h-[92px]
                      ${!isCurrentMonth ? 'opacity-40' : ''}
                      ${isCurrentDay ? 'border-primary border-2' : ''}
                      ${isSelected ? 'bg-primary/10 border-primary' : 'hover:bg-muted/50'}
                    `}
                    aria-label={`Selecionar dia ${format(day, "dd 'de' MMMM", { locale: ptBR })}`}
                  >
                    <span className={`text-sm ${isCurrentDay ? 'font-bold' : ''}`}>{format(day, 'd')}</span>

                    {dayLogs.length > 0 && (
                      <div className="mt-auto space-y-1">
                        <div className="flex flex-wrap justify-center gap-1">
                          {dayLogs.slice(0, 3).map((log) => {
                            const med = medications.find((item) => item.id === log.medicationId);

                            return (
                              <div
                                key={log.id}
                                className="h-2.5 w-2.5 rounded-full"
                                style={{
                                  backgroundColor: med?.color || '#94a3b8',
                                  opacity: log.status === 'taken' ? 1 : 0.35,
                                }}
                              />
                            );
                          })}
                        </div>
                        {adherence !== null && (
                          <div className="text-center text-[10px] font-semibold sm:text-xs">{adherence}%</div>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-4 border-t pt-4 text-sm">
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-primary" />
                <span>Dose tomada</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-3 w-3 rounded-full bg-primary opacity-30" />
                <span>Dose pendente ou ignorada</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-4 w-4 rounded border-2 border-primary" />
                <span>Hoje</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="space-y-3">
            <CardTitle>
              {selectedDate
                ? format(selectedDate, "dd 'de' MMMM", { locale: ptBR })
                : 'Selecione uma data'}
            </CardTitle>
            <CardDescription>
              {selectedDateLogs.length > 0
                ? `${selectedDateLogs.length} ${selectedDateLogs.length === 1 ? 'registro' : 'registros'} para o dia`
                : 'Nenhum medicamento vinculado a esta data'}
            </CardDescription>
            <PaginationArrows
              currentPage={currentLogPage}
              totalPages={totalLogPages}
              onPrevious={() => setCurrentLogPage((page) => Math.max(1, page - 1))}
              onNext={() => setCurrentLogPage((page) => Math.min(totalLogPages, page + 1))}
              label="medicamentos do calendário"
            />
          </CardHeader>

          <CardContent>
            {selectedDateLogs.length > 0 ? (
              <div className="space-y-3">
                {paginatedSelectedDateLogs.map((log) => {
                  const med = medications.find((item) => item.id === log.medicationId);
                  if (!med) return null;

                  return (
                    <div key={log.id} className="rounded-lg border p-3">
                      <div className="flex items-start gap-3">
                        <div
                          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full"
                          style={{ backgroundColor: (med.color || '#000') + '20' }}
                        >
                          <Pill className="h-5 w-5" style={{ color: med.color }} />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="truncate text-sm font-semibold">{med.name}</h4>
                            <Badge variant="outline">{med.medicationType === 'GOTA' ? 'Gota' : 'Encapsulado'}</Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">{med.dosage}</p>
                          <p className="text-xs text-muted-foreground">
                            {format(log.scheduledTime, 'HH:mm')} | {med.treatmentDurationDays} dias de tratamento
                          </p>
                        </div>

                        <Badge
                          variant={
                            log.status === 'taken'
                              ? 'default'
                              : log.status === 'missed'
                                ? 'destructive'
                                : 'secondary'
                          }
                          className="flex-shrink-0"
                        >
                          {log.status === 'taken'
                            ? 'Tomada'
                            : log.status === 'missed'
                              ? 'Perdida'
                              : log.status === 'skipped'
                                ? 'Ignorada'
                                : 'Pendente'}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-muted-foreground">
                <Pill className="mx-auto mb-2 h-12 w-12 opacity-50" />
                <p className="text-sm">
                  {selectedDate
                    ? 'Nenhum medicamento agendado para esta data'
                    : 'Selecione uma data para ver os detalhes'}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

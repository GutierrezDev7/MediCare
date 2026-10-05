'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Filter,
  MinusCircle,
  Pill,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { format, isToday, isYesterday, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Medication, MedicationLog } from '@/types/medication';
import { SmartPagination } from '@/components/SmartPagination';

interface HistoryViewProps {
  medications: Medication[];
  logs: MedicationLog[];
}

type FilterStatus = 'all' | MedicationLog['status'];

type HistoryEntry = {
  log: MedicationLog;
  medication: Medication;
};

const statusConfig = {
  taken: {
    label: 'Tomada',
    icon: CheckCircle2,
    color: 'text-green-600',
    bgColor: 'bg-green-50',
    variant: 'default' as const,
  },
  missed: {
    label: 'Perdida',
    icon: XCircle,
    color: 'text-red-600',
    bgColor: 'bg-red-50',
    variant: 'destructive' as const,
  },
  skipped: {
    label: 'Ignorada',
    icon: MinusCircle,
    color: 'text-yellow-600',
    bgColor: 'bg-yellow-50',
    variant: 'secondary' as const,
  },
  pending: {
    label: 'Pendente',
    icon: Clock,
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
    variant: 'outline' as const,
  },
};

function getDateLabel(dateStr: string) {
  const date = new Date(dateStr);
  if (isToday(date)) return 'Hoje';
  if (isYesterday(date)) return 'Ontem';
  return format(date, "EEEE, dd 'de' MMMM", { locale: ptBR });
}

function getMedicationTypeLabel(type: Medication['medicationType']) {
  return type === 'GOTA' ? 'Gota' : 'Encapsulado';
}

export function HistoryView({ medications, logs }: HistoryViewProps) {
  const [selectedMedication, setSelectedMedication] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<FilterStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [pageSize, setPageSize] = useState('12');
  const [currentPage, setCurrentPage] = useState(1);

  const filteredLogs = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const medicationById = new Map(medications.map((medication) => [medication.id, medication]));

    return logs
      .map((log) => {
        const medication = medicationById.get(log.medicationId);
        return medication ? ({ log, medication } satisfies HistoryEntry) : null;
      })
      .filter((entry): entry is HistoryEntry => Boolean(entry))
      .filter(({ log, medication }) => {
        if (log.scheduledTime.getTime() < medication.startDate.getTime() - 60000) {
          return false;
        }

        if (selectedDate) {
          const logDate = format(log.scheduledTime, 'yyyy-MM-dd');
          if (logDate !== selectedDate) return false;
        }

        if (selectedMedication !== 'all' && log.medicationId !== selectedMedication) {
          return false;
        }

        if (selectedStatus !== 'all' && log.status !== selectedStatus) {
          return false;
        }

        if (!normalizedSearch) return true;

        return (
          medication.name.toLowerCase().includes(normalizedSearch) ||
          medication.dosage.toLowerCase().includes(normalizedSearch) ||
          getMedicationTypeLabel(medication.medicationType).toLowerCase().includes(normalizedSearch)
        );
      })
      .sort((a, b) => b.log.scheduledTime.getTime() - a.log.scheduledTime.getTime());
  }, [logs, medications, searchTerm, selectedDate, selectedMedication, selectedStatus]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / Number(pageSize)));
  const paginatedLogs = filteredLogs.slice(
    (currentPage - 1) * Number(pageSize),
    currentPage * Number(pageSize)
  );

  const groupedPaginatedLogs = useMemo(() => {
    return paginatedLogs.reduce((acc, entry) => {
      const dateKey = startOfDay(entry.log.scheduledTime).toISOString();
      if (!acc[dateKey]) acc[dateKey] = [];
      acc[dateKey].push(entry);
      return acc;
    }, {} as Record<string, HistoryEntry[]>);
  }, [paginatedLogs]);

  const summary = useMemo(() => {
    const total = filteredLogs.length;
    const taken = filteredLogs.filter((entry) => entry.log.status === 'taken').length;
    const skipped = filteredLogs.filter((entry) => entry.log.status === 'skipped').length;
    const pending = filteredLogs.filter((entry) => entry.log.status === 'pending').length;
    const adherence = total > 0 ? Math.round((taken / total) * 100) : 0;

    return { total, taken, skipped, pending, adherence };
  }, [filteredLogs]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedDate, selectedMedication, selectedStatus, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const clearFilters = () => {
    setSelectedMedication('all');
    setSelectedDate('');
    setSelectedStatus('all');
    setSearchTerm('');
  };

  const hasActiveFilters =
    selectedMedication !== 'all' || selectedDate !== '' || selectedStatus !== 'all' || searchTerm !== '';

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold">Histórico de Medicações</h1>
        <p className="text-muted-foreground">
          Consulte rapidamente o que foi tomado, ignorado ou ainda está pendente, com navegação paginada e filtros úteis.
        </p>
      </div>

      <section className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Registros filtrados</p>
            <p className="mt-2 text-3xl font-bold">{summary.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Aderência no recorte</p>
            <p className="mt-2 text-3xl font-bold text-emerald-600">{summary.adherence}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Doses tomadas</p>
            <p className="mt-2 text-3xl font-bold">{summary.taken}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Pendentes ou ignoradas</p>
            <p className="mt-2 text-3xl font-bold">{summary.pending + summary.skipped}</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Filter className="h-5 w-5" />
                Filtros e navegação
              </CardTitle>
              <CardDescription>
                Ajuste o recorte do histórico e controle quantos registros aparecem por página.
              </CardDescription>
            </div>
            {hasActiveFilters && (
              <Button variant="ghost" onClick={clearFilters} className="w-full gap-2 lg:w-auto">
                <X className="h-4 w-4" />
                Limpar filtros
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-4">
            <div className="space-y-2 lg:col-span-2">
              <Label htmlFor="history-search">Buscar no histórico</Label>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="history-search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Nome, dosagem ou tipo do medicamento"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Medicamento</Label>
              <Select value={selectedMedication} onValueChange={setSelectedMedication}>
                <SelectTrigger>
                  <SelectValue placeholder="Todos os medicamentos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os medicamentos</SelectItem>
                  {medications.map((medication) => (
                    <SelectItem key={medication.id} value={medication.id}>
                      {medication.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={selectedStatus} onValueChange={(value) => setSelectedStatus(value as FilterStatus)}>
                <SelectTrigger>
                  <SelectValue placeholder="Todos os status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os status</SelectItem>
                  <SelectItem value="taken">Tomadas</SelectItem>
                  <SelectItem value="pending">Pendentes</SelectItem>
                  <SelectItem value="skipped">Ignoradas</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="history-date">Data</Label>
              <Input
                id="history-date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Registros por página</Label>
              <Select value={pageSize} onValueChange={setPageSize}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="8">8 registros</SelectItem>
                  <SelectItem value="12">12 registros</SelectItem>
                  <SelectItem value="20">20 registros</SelectItem>
                  <SelectItem value="30">30 registros</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-xl border bg-muted/30 px-4 py-3 sm:col-span-2">
              <p className="text-sm font-medium">Visão atual</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Mostrando {paginatedLogs.length} de {summary.total} registros nesta página.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <SmartPagination
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
        label="histórico"
      />

      <div className="space-y-4">
        {Object.entries(groupedPaginatedLogs)
          .sort(([a], [b]) => new Date(b).getTime() - new Date(a).getTime())
          .map(([dateStr, entries]) => {
            const takenCount = entries.filter((entry) => entry.log.status === 'taken').length;
            const adherenceRate = Math.round((takenCount / entries.length) * 100);

            return (
              <Card key={dateStr}>
                <CardHeader>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Calendar className="h-5 w-5" />
                        {getDateLabel(dateStr)}
                      </CardTitle>
                      <CardDescription>
                        {takenCount} de {entries.length} doses tomadas nesta página ({adherenceRate}% de aderência)
                      </CardDescription>
                    </div>
                    <Badge variant={adherenceRate >= 80 ? 'default' : 'secondary'}>
                      {adherenceRate}%
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent>
                  <div className="space-y-3">
                    {entries
                      .sort((a, b) => a.log.scheduledTime.getTime() - b.log.scheduledTime.getTime())
                      .map(({ log, medication }) => {
                        const config = statusConfig[log.status];
                        const StatusIcon = config.icon;

                        return (
                          <article
                            key={log.id}
                            className={`rounded-xl border p-4 ${config.bgColor}`}
                          >
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                              <div className="flex items-start gap-4">
                                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white">
                                  <Pill className="h-6 w-6" style={{ color: medication.color }} />
                                </div>

                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h4 className="font-semibold">{medication.name}</h4>
                                    <Badge variant="outline">
                                      {getMedicationTypeLabel(medication.medicationType)}
                                    </Badge>
                                  </div>

                                  <p className="text-sm text-muted-foreground">{medication.dosage}</p>
                                  {log.notes && <p className="text-sm text-muted-foreground">{log.notes}</p>}

                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                                    <span className="flex items-center gap-1.5">
                                      <Clock className="h-3.5 w-3.5" />
                                      Agendado: {format(log.scheduledTime, 'HH:mm')}
                                    </span>
                                    <span>
                                      Frequência: {medication.frequency}
                                    </span>
                                    <span>
                                      Tratamento: {medication.treatmentDurationDays} dias
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-start lg:self-center">
                                <StatusIcon className={`h-5 w-5 ${config.color}`} />
                                <Badge variant={config.variant}>{config.label}</Badge>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                  </div>
                </CardContent>
              </Card>
            );
          })}
      </div>

      {summary.total === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <Calendar className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
            <h3 className="mb-2 text-lg font-semibold">Nenhum registro encontrado</h3>
            <p className="text-muted-foreground">
              Ajuste os filtros ou continue registrando suas medicações para montar um histórico mais útil.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

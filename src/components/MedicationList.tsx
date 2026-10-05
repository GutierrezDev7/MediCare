'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, MoreVertical, Pill, Clock, CalendarDays, History, Mic, Plus } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Medication, MedicationLog } from '@/types/medication';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { format, isToday, isYesterday } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { PaginationArrows } from '@/components/PaginationArrows';

interface MedicationListProps {
  medications: Medication[];
  logs: MedicationLog[];
  onEdit: (medication: Medication) => void;
  onDelete: (id: string) => void;
  onToggleActive: (id: string) => void;
  action?: React.ReactNode;
}

const ITEMS_PER_PAGE = 6;

const statusConfig = {
  taken: { label: 'Tomada', color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
  skipped: { label: 'Pulada', color: 'text-yellow-600', bg: 'bg-yellow-50 border-yellow-200' },
  missed: { label: 'Perdida', color: 'text-red-600', bg: 'bg-red-50 border-red-200' },
  pending: { label: 'Pendente', color: 'text-blue-600', bg: 'bg-blue-50 border-blue-200' },
};

function getMedicationTypeLabel(type: Medication['medicationType']) {
  return type === 'GOTA' ? 'Gota' : 'Encapsulado';
}

export function MedicationList({
  medications,
  logs,
  onEdit,
  onDelete,
  onToggleActive,
  action,
}: MedicationListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [historyDialogMed, setHistoryDialogMed] = useState<Medication | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const filteredMedications = useMemo(() => {
    const normalizedTerm = searchTerm.trim().toLowerCase();

    return medications.filter((med) => {
      if (!normalizedTerm) return true;

      return (
        med.name.toLowerCase().includes(normalizedTerm) ||
        med.dosage.toLowerCase().includes(normalizedTerm) ||
        getMedicationTypeLabel(med.medicationType).toLowerCase().includes(normalizedTerm)
      );
    });
  }, [medications, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredMedications.length / ITEMS_PER_PAGE));
  const paginatedMedications = filteredMedications.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const getMedLogs = (medId: string) => {
    return logs
      .filter((log) => log.medicationId === medId)
      .sort((a, b) => new Date(b.scheduledTime).getTime() - new Date(a.scheduledTime).getTime())
      .slice(0, 50);
  };

  const getDateLabel = (date: Date) => {
    if (isToday(date)) return 'Hoje';
    if (isYesterday(date)) return 'Ontem';
    return format(date, 'dd/MM', { locale: ptBR });
  };

  const renderActions = (medication: Medication, mobile = false) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={mobile ? 'h-8 w-8' : ''}>
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Ações</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onEdit(medication)} className={mobile ? 'min-h-[44px]' : ''}>
          Editar
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setHistoryDialogMed(medication)}
          className={mobile ? 'min-h-[44px]' : ''}
        >
          <History className="mr-2 h-4 w-4" />
          Ver Histórico
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className={mobile ? 'min-h-[44px]' : ''}
          onClick={() => onToggleActive(medication.id)}
        >
          {medication.active ? 'Desativar' : 'Ativar'}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={`text-red-600 ${mobile ? 'min-h-[44px]' : ''}`}
          onClick={() => onDelete(medication.id)}
        >
          Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const handleVoiceCreate = () => {
    window.dispatchEvent(new CustomEvent('medication:create-requested'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Medicamentos</h1>
          <p className="mt-1 text-muted-foreground">
            Cadastre tratamentos com período definido e acompanhe cada etapa com clareza.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" className="gap-2" onClick={handleVoiceCreate}>
            <Mic className="h-4 w-4" />
            Novo por voz
          </Button>
          {action}
        </div>
      </div>

      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar medicamentos por nome, dosagem ou tipo..."
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
              {filteredMedications.length} registro{filteredMedications.length === 1 ? '' : 's'}
            </div>
          </div>

          <PaginationArrows
            currentPage={currentPage}
            totalPages={totalPages}
            onPrevious={() => setCurrentPage((page) => Math.max(1, page - 1))}
            onNext={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
            label="medicamentos"
          />
        </CardHeader>

        <CardContent>
          <div className="space-y-4">
            {filteredMedications.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                <Pill className="mx-auto mb-4 h-12 w-12 opacity-50" />
                <p>Nenhum medicamento encontrado</p>
              </div>
            ) : (
              paginatedMedications.map((medication) => (
                <article
                  key={medication.id}
                  className="rounded-xl border p-4 transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-4">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                        style={{ backgroundColor: (medication.color || '#000') + '20' }}
                      >
                        <Pill className="h-6 w-6" style={{ color: medication.color }} />
                      </div>

                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold leading-tight sm:text-lg">{medication.name}</h3>
                          <Badge variant="outline">{getMedicationTypeLabel(medication.medicationType)}</Badge>
                          {!medication.active && <Badge variant="secondary">Inativo</Badge>}
                        </div>

                        <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
                          <span className="flex items-center gap-1.5">
                            <Pill className="h-4 w-4 shrink-0" />
                            {medication.dosage}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Clock className="h-4 w-4 shrink-0" />
                            {medication.frequency}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <CalendarDays className="h-4 w-4 shrink-0" />
                            Início em {format(new Date(medication.startDate), 'dd/MM/yyyy')}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <CalendarDays className="h-4 w-4 shrink-0" />
                            {medication.treatmentDurationDays} dias de tratamento
                          </span>
                        </div>

                        {medication.instructions && (
                          <p className="rounded-lg bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                            {medication.instructions}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="hidden sm:block">{renderActions(medication)}</div>
                    <div className="-mr-2 -mt-1 sm:hidden">{renderActions(medication, true)}</div>
                  </div>
                </article>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!historyDialogMed} onOpenChange={(open) => !open && setHistoryDialogMed(null)}>
        <DialogContent className="max-h-[80vh] sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full"
                style={{ backgroundColor: (historyDialogMed?.color || '#000') + '20' }}
              >
                <Pill className="h-4 w-4" style={{ color: historyDialogMed?.color }} />
              </div>
              Histórico - {historyDialogMed?.name}
            </DialogTitle>
            <DialogDescription>
              {historyDialogMed?.dosage} | {historyDialogMed?.frequency}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[50vh] space-y-2 overflow-y-auto py-2 pr-1">
            {historyDialogMed && getMedLogs(historyDialogMed.id).length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                <History className="mx-auto mb-2 h-10 w-10 opacity-40" />
                <p className="text-sm">Nenhum registro encontrado</p>
              </div>
            ) : (
              historyDialogMed &&
              getMedLogs(historyDialogMed.id).map((log) => {
                const cfg = statusConfig[log.status];

                return (
                  <div
                    key={log.id}
                    className={`flex items-center justify-between rounded-lg border p-3 ${cfg.bg}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="min-w-[48px] text-center">
                        <p className="text-xs text-muted-foreground">
                          {getDateLabel(new Date(log.scheduledTime))}
                        </p>
                        <p className="text-sm font-bold">
                          {format(new Date(log.scheduledTime), 'HH:mm')}
                        </p>
                      </div>
                      <div className="h-8 w-px bg-border" />
                      <div>
                        <p className="text-sm font-medium">{historyDialogMed.dosage}</p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(log.scheduledTime), 'EEEE', { locale: ptBR })}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className={`${cfg.color} text-xs`}>
                      {cfg.label}
                    </Badge>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

'use client';

import { addDays, format } from 'date-fns';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Medication } from '@/types/medication';
import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';

interface AddMedicationDialogProps {
  onAdd: (medication: Omit<Medication, 'id'>) => void;
  onUpdate?: (medication: Medication) => void;
  editingMedication?: Medication;
  onClose?: () => void;
}

const COLOR_OPTIONS = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#a855f7', '#ec4899'];

function getInitialState(editingMedication?: Medication) {
  const referenceDate = editingMedication?.startDate ? new Date(editingMedication.startDate) : new Date();

  return {
    name: editingMedication?.name || '',
    dosage: editingMedication?.dosage || '',
    frequency: editingMedication?.frequency || '',
    startDate: format(referenceDate, 'yyyy-MM-dd'),
    startTime: format(referenceDate, 'HH:mm'),
    treatmentDurationDays: editingMedication?.treatmentDurationDays?.toString() || '30',
    medicationType: editingMedication?.medicationType || '',
    instructions: editingMedication?.instructions || '',
    color: editingMedication?.color || '#3b82f6',
  };
}

export function AddMedicationDialog({
  onAdd,
  onUpdate,
  editingMedication,
  onClose,
}: AddMedicationDialogProps) {
  const [open, setOpen] = useState(!!editingMedication);
  const [form, setForm] = useState(() => getInitialState(editingMedication));
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setOpen(!!editingMedication);
    setForm(getInitialState(editingMedication));
    setErrors({});
  }, [editingMedication]);

  useEffect(() => {
    if (editingMedication) return;

    const pendingCreateRequest = window.sessionStorage.getItem('medication:create-requested');
    if (pendingCreateRequest === 'true') {
      window.sessionStorage.removeItem('medication:create-requested');
      setOpen(true);
      setForm(getInitialState());
      setErrors({});
    }

    const handleCreateRequest = () => {
      setOpen(true);
      setForm(getInitialState());
      setErrors({});
    };

    window.addEventListener('medication:create-requested', handleCreateRequest);
    return () => window.removeEventListener('medication:create-requested', handleCreateRequest);
  }, [editingMedication]);

  const treatmentPreview = useMemo(() => {
    if (!form.startDate || !form.treatmentDurationDays) return null;

    const [hours, minutes] = (form.startTime || '08:00').split(':').map(Number);
    const start = new Date(`${form.startDate}T00:00:00`);
    start.setHours(hours || 0, minutes || 0, 0, 0);
    const duration = Math.max(parseInt(form.treatmentDurationDays) || 0, 1);
    const end = addDays(start, duration - 1);

    return {
      startLabel: format(start, 'dd/MM/yyyy HH:mm'),
      endLabel: format(end, 'dd/MM/yyyy'),
    };
  }, [form.startDate, form.startTime, form.treatmentDurationDays]);

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!form.name.trim()) newErrors.name = 'Nome é obrigatório';
    if (!form.dosage.trim()) newErrors.dosage = 'Dosagem é obrigatória';
    if (!form.frequency) newErrors.frequency = 'Frequência é obrigatória';
    if (!form.startDate) newErrors.startDate = 'Data de início é obrigatória';
    if (!form.startTime) newErrors.startTime = 'Horário inicial é obrigatório';

    const duration = parseInt(form.treatmentDurationDays);
    if (!form.treatmentDurationDays || Number.isNaN(duration) || duration < 1) {
      newErrors.treatmentDurationDays = 'Informe a duração do tratamento em dias';
    }

    if (!form.medicationType) newErrors.medicationType = 'Tipo de medicamento é obrigatório';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const resetCreateForm = () => {
    setForm(getInitialState());
    setErrors({});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) return;

    const [hours, minutes] = form.startTime.split(':').map(Number);
    const startDate = new Date(`${form.startDate}T00:00:00`);
    startDate.setHours(hours || 0, minutes || 0, 0, 0);

    const duration = parseInt(form.treatmentDurationDays);
    const endDate = addDays(startDate, duration - 1);

    const medicationData = {
      name: form.name.trim(),
      dosage: form.dosage.trim(),
      frequency: form.frequency,
      active: editingMedication?.active ?? true,
      startDate,
      endDate,
      treatmentDurationDays: duration,
      medicationType: form.medicationType as Medication['medicationType'],
      instructions: form.instructions.trim() || undefined,
      color: form.color,
    };

    if (editingMedication && onUpdate) {
      onUpdate({ ...medicationData, id: editingMedication.id });
    } else {
      onAdd(medicationData);
      resetCreateForm();
    }

    setOpen(false);
    onClose?.();
  };

  const handleOpenChange = (newOpen: boolean) => {
    setOpen(newOpen);

    if (!newOpen) {
      setErrors({});
      onClose?.();

      if (!editingMedication) {
        resetCreateForm();
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {!editingMedication && (
        <DialogTrigger asChild>
          <Button className="w-full md:w-auto gap-2">
            <Plus className="h-4 w-4" />
            Adicionar Novo Medicamento
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[560px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{editingMedication ? 'Editar Medicamento' : 'Novo Medicamento'}</DialogTitle>
            <DialogDescription>
              Cadastre o tratamento com período, data de início e tipo de medicamento.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="name">Nome</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                className={errors.name ? 'border-red-500' : ''}
              />
              {errors.name && <p className="text-xs text-red-500">{errors.name}</p>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="dosage">Dosagem</Label>
                <Input
                  id="dosage"
                  value={form.dosage}
                  onChange={(e) => setForm((prev) => ({ ...prev, dosage: e.target.value }))}
                  placeholder="Ex: 500mg"
                  className={errors.dosage ? 'border-red-500' : ''}
                />
                {errors.dosage && <p className="text-xs text-red-500">{errors.dosage}</p>}
              </div>

              <div className="grid gap-2">
                <Label>Tipo de medicamento</Label>
                <Select
                  value={form.medicationType}
                  onValueChange={(value) => setForm((prev) => ({ ...prev, medicationType: value }))}
                >
                  <SelectTrigger className={errors.medicationType ? 'border-red-500' : ''}>
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GOTA">Gota</SelectItem>
                    <SelectItem value="ENCAPSULADO">Encapsulado</SelectItem>
                  </SelectContent>
                </Select>
                {errors.medicationType && <p className="text-xs text-red-500">{errors.medicationType}</p>}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>Frequência</Label>
                <Select
                  value={form.frequency}
                  onValueChange={(value) => setForm((prev) => ({ ...prev, frequency: value }))}
                >
                  <SelectTrigger className={errors.frequency ? 'border-red-500' : ''}>
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="4h">A cada 4 horas</SelectItem>
                    <SelectItem value="6h">A cada 6 horas</SelectItem>
                    <SelectItem value="8h">A cada 8 horas</SelectItem>
                    <SelectItem value="12h">A cada 12 horas</SelectItem>
                    <SelectItem value="24h">Uma vez ao dia</SelectItem>
                  </SelectContent>
                </Select>
                {errors.frequency && <p className="text-xs text-red-500">{errors.frequency}</p>}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="treatmentDurationDays">Duração do tratamento</Label>
                <Input
                  id="treatmentDurationDays"
                  type="number"
                  min="1"
                  value={form.treatmentDurationDays}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, treatmentDurationDays: e.target.value }))
                  }
                  placeholder="Ex: 30"
                  className={errors.treatmentDurationDays ? 'border-red-500' : ''}
                />
                {errors.treatmentDurationDays ? (
                  <p className="text-xs text-red-500">{errors.treatmentDurationDays}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">Informe por quantos dias o medicamento será utilizado.</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="startDate">Data de início</Label>
                <Input
                  id="startDate"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm((prev) => ({ ...prev, startDate: e.target.value }))}
                  className={errors.startDate ? 'border-red-500' : ''}
                />
                {errors.startDate && <p className="text-xs text-red-500">{errors.startDate}</p>}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="startTime">Horário inicial</Label>
                <Input
                  id="startTime"
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm((prev) => ({ ...prev, startTime: e.target.value }))}
                  className={errors.startTime ? 'border-red-500' : ''}
                />
                {errors.startTime && <p className="text-xs text-red-500">{errors.startTime}</p>}
              </div>
            </div>

            {treatmentPreview && (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <p className="font-medium">Resumo do tratamento</p>
                <p className="text-muted-foreground">
                  Início em {treatmentPreview.startLabel} com previsão de término em {treatmentPreview.endLabel}.
                </p>
              </div>
            )}

            <div className="grid gap-2">
              <Label htmlFor="instructions">Instruções</Label>
              <Textarea
                id="instructions"
                value={form.instructions}
                onChange={(e) => setForm((prev) => ({ ...prev, instructions: e.target.value }))}
                placeholder="Ex: tomar após o café da manhã"
              />
            </div>

            <div className="grid gap-2">
              <Label>Cor de identificação</Label>
              <div className="flex flex-wrap gap-3">
                {COLOR_OPTIONS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`h-10 w-10 rounded-full border-2 transition-transform active:scale-95 ${
                      form.color === color ? 'border-black ring-2 ring-black/10 ring-offset-2' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                    onClick={() => setForm((prev) => ({ ...prev, color }))}
                    aria-label={`Selecionar cor ${color}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

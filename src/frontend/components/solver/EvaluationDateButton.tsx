import { useId, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/frontend/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/frontend/components/ui/dialog';
import { Input } from '@/frontend/components/ui/input';
import { Label } from '@/frontend/components/ui/label';
import { getEvaluationMetadata } from '@/shared/lib/academicOrganizer';
import { useAcademicStore } from '@/shared/store/useAcademicStore';

interface Props { sigla: string; blockId: string; evaluationId: string; evaluationName: string }
export function EvaluationDateButton({ sigla, blockId, evaluationId, evaluationName }: Props) {
  const fieldId = useId();
  const metadata = useAcademicStore(state => getEvaluationMetadata(state, sigla, blockId, evaluationId));
  const enrollment = useAcademicStore(state => state.organizer.activeEnrollments[sigla.trim().toUpperCase()]);
  const setMetadata = useAcademicStore(state => state.setEvaluationMetadata);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const label = metadata?.date ? `Fecha de ${evaluationName}: ${metadata.date}` : `Asignar fecha a ${evaluationName}`;
  const save = (value: string | null) => {
    if (setMetadata(sigla, blockId, evaluationId, value, description)) setOpen(false);
    else setError('Comprueba la fecha y que el ramo siga inscrito.');
  };
  return <Dialog open={open} onOpenChange={value => { if (value) { setDate(metadata?.date || ''); setDescription(metadata?.description || ''); setError(''); } setOpen(value); }}>
    <DialogTrigger asChild><Button type="button" variant="ghost" size="sm" className={`absolute -right-1 -top-1 h-4 w-4 p-0 ${metadata?.date ? 'text-secondary' : 'text-muted-foreground'}`} title={enrollment?.example ? 'Escenario de ejemplo: las evaluaciones simuladas no generan eventos' : label} aria-label={label} disabled={!enrollment || enrollment.example}>
      <CalendarDays className="h-3 w-3" aria-hidden="true" />
    </Button></DialogTrigger>
    <DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Fecha de {evaluationName}</DialogTitle><DialogDescription>Fecha y detalles de esta evaluación. Se mostrará automáticamente en Calendario académico.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); save(date || null); }}>
        <div className="space-y-2"><Label htmlFor={`${fieldId}-date`}>Fecha</Label><Input id={`${fieldId}-date`} type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor={`${fieldId}-description`}>Descripción (opcional)</Label><textarea id={`${fieldId}-description`} value={description} onChange={e => setDescription(e.target.value)} className="w-full rounded-md border bg-background p-2 text-sm" rows={3} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2"><Button type="button" variant="outline" disabled={!date} onClick={() => save(null)}>Quitar fecha</Button><Button type="submit">Guardar</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

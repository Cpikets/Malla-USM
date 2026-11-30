import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/frontend/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/frontend/components/ui/dialog';
import { USM_BAR_DAYS, USM_BLOCK_PAIRS } from '@/curricula/services/sigaService';
import { getCourseContext } from '@/shared/lib/academicOrganizer';
import { useAcademicStore } from '@/shared/store/useAcademicStore';

interface Props { sigla: string; period: string; contextId: string; allowedDays: number[]; allowedBlocks: number[] }
export function ManualTutorialDialog({ sigla, period, contextId, allowedDays, allowedBlocks }: Props) {
  const state = useAcademicStore();
  const course = getCourseContext(state, sigla);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [blocks, setBlocks] = useState<number[]>([]);
  const [error, setError] = useState('');
  const days = [...new Set(allowedDays)].filter(d => d >= 0 && d <= 6).sort();
  const available = [...new Set(allowedBlocks)].filter(b => b >= 1 && b <= 16).sort((a, b) => a - b);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!days.includes(Number(day)) || !blocks.length || !blocks.every(b => available.includes(b))) { setError('Selecciona un día y bloques válidos.'); return; }
    if (!state.addManualTutorial({ sigla, period, contextId, day: Number(day), blocks })) { setError('Revisa la inscripción o si esos bloques ya están registrados.'); return; }
    setOpen(false);
  };
  return <Dialog open={open} onOpenChange={value => { if (value) { setDay(String(days[0] ?? '')); setBlocks([]); setError(''); } setOpen(value); }}>
    <DialogTrigger asChild><Button type="button" variant="outline" size="sm" className="h-7 text-[11px]" disabled={!days.length || !available.length}>Agregar ayudantía</Button></DialogTrigger>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>Agregar ayudantía manual</DialogTitle><DialogDescription>{sigla} · {course.courseName} · Período {period}</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={submit}><div className="space-y-2"><label htmlFor={`${id}-day`} className="text-sm font-medium">Día</label><select id={`${id}-day`} value={day} onChange={e => setDay(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm" required>{days.map(d => <option key={d} value={d}>{USM_BAR_DAYS[d]}</option>)}</select></div>
        <fieldset className="space-y-3"><legend className="text-sm font-medium">Bloques</legend>{USM_BLOCK_PAIRS.filter(p => p.blocks.some(b => available.includes(b))).map(pair => <div key={pair.pair} className="space-y-2"><p className="text-xs text-muted-foreground">Bloques {pair.pair} · {pair.time}</p><div className="grid grid-cols-2 gap-2">{pair.blocks.filter(b => available.includes(b)).map(b => <label key={b} className="flex items-center gap-2 rounded-md border p-2 text-xs"><input type="checkbox" checked={blocks.includes(b)} onChange={() => setBlocks(previous => previous.includes(b) ? previous.filter(v => v !== b) : [...previous, b])} />Bloque {b}</label>)}</div></div>)}</fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}<DialogFooter className="gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" disabled={!blocks.length}>Guardar ayudantía</Button></DialogFooter>
      </form></DialogContent>
  </Dialog>;
}

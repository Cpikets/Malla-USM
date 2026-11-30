import { useId, useState, type FormEvent } from 'react';
import { CalendarPlus, Check, ExternalLink, Link2, Plus } from 'lucide-react';
import { Badge } from '@/frontend/components/ui/badge';
import { Button } from '@/frontend/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/frontend/components/ui/dialog';
import { Input } from '@/frontend/components/ui/input';
import { Label } from '@/frontend/components/ui/label';
import { useAcademicStore } from '@/shared/store/useAcademicStore';
import { getCourseContext, isCivilDate, localDateString } from '@/shared/lib/academicOrganizer';
import type { ManualEventType } from '@/shared/types/organizer';
import { recordCourseId } from '@/shared/lib/courseIdentity';

const TYPES: Array<[ManualEventType, string]> = [['certamen', 'Certamen'], ['control', 'Control'], ['tarea', 'Entrega de tarea'], ['proyecto', 'Entrega de proyecto'], ['presentacion', 'Presentación'], ['personalizado', 'Personalizado']];
export default function CourseOrganizerPanel({ sigla }: { sigla: string }) {
  const state = useAcademicStore();
  const context = getCourseContext(state, sigla);
  const id = useId();
  const [form, setForm] = useState<'event' | 'task' | 'resource' | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(localDateString());
  const [type, setType] = useState<ManualEventType>('certamen');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const tasks = state.organizer.tasks.filter(t => t.contextId === context.contextId && recordCourseId(t) === context.courseId && t.period === state.organizer.activePeriod).sort((a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
  const resources = state.organizer.resources.filter(r => r.contextId === context.contextId && recordCourseId(r) === context.courseId);
  const events = state.organizer.manualEvents.filter(e => e.contextId === context.contextId && recordCourseId(e) === context.courseId && e.period === state.organizer.activePeriod).sort((a, b) => a.date.localeCompare(b.date));
  const start = (kind: typeof form) => { setTitle(''); setDescription(''); setDate(localDateString()); setType('certamen'); setUrl(''); setError(''); setForm(kind); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || (form !== 'resource' && !isCivilDate(date))) { setError('Revisa el título y la fecha.'); return; }
    const common = { ...context, title: title.trim(), description: description.trim() };
    const saved = form === 'event' ? state.addManualEvent({ ...common, period: state.organizer.activePeriod, type, date }) : form === 'task' ? state.addAcademicTask({ ...common, period: state.organizer.activePeriod, dueDate: date }) : state.addCourseResource({ ...common, url: url.trim() });
    if (!saved) { setError(form === 'resource' ? 'Ingresa un enlace HTTP o HTTPS válido, sin credenciales.' : 'No se pudo guardar. Revisa los campos.'); return; }
    setForm(null);
  };
  return <section className="space-y-3 border-t pt-3" aria-labelledby={`${id}-title`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 id={`${id}-title`} className="text-xs font-semibold uppercase text-muted-foreground">Organizador del ramo</h3><Badge variant="secondary" className="text-[10px]">{state.organizer.activePeriod}</Badge></div>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => start('event')}><CalendarPlus className="h-3.5 w-3.5" />Agregar evento</Button><Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => start('task')}><Plus className="h-3.5 w-3.5" />Agregar tarea</Button><Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => start('resource')}><Link2 className="h-3.5 w-3.5" />Añadir recurso</Button></div>
    <details className="rounded-md border p-2.5"><summary className="cursor-pointer text-xs font-semibold">Eventos ({events.length})</summary>{!events.length ? <p className="pt-2 text-xs text-muted-foreground">Aún no hay eventos para este ramo.</p> : <ul className="mt-2 space-y-2">{events.map(e => <li key={e.id} className="space-y-1 text-xs"><strong>{e.title}</strong><p>{e.date} · {TYPES.find(t => t[0] === e.type)?.[1]}</p>{e.description && <p className="whitespace-pre-wrap break-words text-muted-foreground">{e.description}</p>}</li>)}</ul>}</details>
    <details className="rounded-md border p-2.5" open={tasks.length > 0}><summary className="cursor-pointer text-xs font-semibold">Tareas ({tasks.length})</summary>{!tasks.length ? <p className="pt-2 text-xs text-muted-foreground">Aún no hay tareas para este ramo.</p> : <ul className="mt-2 space-y-2">{tasks.map(t => <li key={t.id} className="space-y-1 rounded-md bg-muted/30 p-2 text-xs"><div className="flex flex-wrap items-center justify-between gap-2"><strong className={t.completed ? 'line-through text-muted-foreground' : ''}>{t.title}</strong>{t.completed ? <Badge variant="secondary" className="gap-1 text-[10px]"><Check className="h-3 w-3" />Completada</Badge> : <Button type="button" variant="outline" size="sm" className="h-6 text-[11px]" aria-label={`Completar tarea ${t.title}`} onClick={() => state.completeAcademicTask(t.id)}>Completar</Button>}</div><p>Entrega: {t.dueDate}</p>{t.description && <p className="whitespace-pre-wrap break-words text-muted-foreground">{t.description}</p>}</li>)}</ul>}</details>
    <details className="rounded-md border p-2.5" open={resources.length > 0}><summary className="cursor-pointer text-xs font-semibold">Recursos ({resources.length})</summary>{!resources.length ? <p className="pt-2 text-xs text-muted-foreground">Guarda enlaces útiles para este ramo.</p> : <ul className="mt-2 space-y-2">{resources.map(r => <li key={r.id} className="space-y-1 text-xs"><a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-words underline underline-offset-4">{r.title}<ExternalLink className="h-3 w-3 shrink-0" /><span className="sr-only"> (se abre en otra pestaña)</span></a>{r.description && <p className="whitespace-pre-wrap break-words text-muted-foreground">{r.description}</p>}</li>)}</ul>}</details>
    <Dialog open={!!form} onOpenChange={open => { if (!open) setForm(null); }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{form === 'event' ? 'Agregar evento' : form === 'task' ? 'Agregar tarea' : 'Añadir recurso'}</DialogTitle><DialogDescription>{context.sigla} · {context.courseName} · {state.organizer.activePeriod}</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="space-y-4"><div className="space-y-2"><Label htmlFor={`${id}-input-title`}>Título</Label><Input id={`${id}-input-title`} value={title} onChange={e => setTitle(e.target.value)} maxLength={160} required autoFocus /></div>
        {form === 'event' && <div className="space-y-2"><Label htmlFor={`${id}-type`}>Tipo de evento</Label><select id={`${id}-type`} value={type} onChange={e => setType(e.target.value as ManualEventType)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">{TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>}
        {form === 'resource' ? <div className="space-y-2"><Label htmlFor={`${id}-url`}>Enlace HTTP o HTTPS</Label><Input id={`${id}-url`} type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" required /></div> : <div className="space-y-2"><Label htmlFor={`${id}-date`}>{form === 'task' ? 'Fecha de entrega' : 'Fecha'}</Label><Input id={`${id}-date`} type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>}
        <div className="space-y-2"><Label htmlFor={`${id}-description`}>Descripción (opcional)</Label><textarea id={`${id}-description`} value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} className="min-h-20 w-full rounded-md border bg-background p-2 text-sm" /></div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button type="submit">Guardar</Button></div>
      </form></DialogContent></Dialog>
  </section>;
}

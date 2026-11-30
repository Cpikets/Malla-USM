import { useEffect, useState } from 'react';
import { CalendarDays, ClipboardList, Trash2 } from 'lucide-react';
import { Button } from '@/frontend/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/frontend/components/ui/card';
import { Badge } from '@/frontend/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/frontend/components/ui/dialog';
import { useAcademicStore } from '@/shared/store/useAcademicStore';
import { buildCalendarMonth, getCalendarEvents, getUpcomingTasks } from '@/shared/lib/academicOrganizer';
import { containsCivilDate, getRemainingCalendarInterval } from '@/shared/lib/calendarInterval';
import { useLocalToday } from '@/frontend/hooks/useLocalToday';
import { serializeAcademicIcs } from '@/shared/lib/academicIcs';
import { connectCalendarSubscription, getCalendarSubscription, syncCalendarSubscription } from '@/shared/lib/calendarSubscription';
import type { CalendarAcademicEvent } from '@/shared/types/organizer';

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const formatDate = (value: string) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00`));

export default function CalendarView() {
  const state = useAcademicStore();
  const today = useLocalToday();
  const year = Number(state.organizer.activePeriod.slice(0, 4));
  const interval = getRemainingCalendarInterval(state.organizer.activePeriod, today);
  const publishedEvents = getCalendarEvents(state);
  const events = publishedEvents.filter(e => containsCivilDate(interval, e.date));
  const tasks = getUpcomingTasks(state, today).filter(t => containsCivilDate(interval, t.dueDate));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CalendarAcademicEvent | null>(null);
  const [subscription, setSubscription] = useState(getCalendarSubscription);
  const [subscriptionMessage, setSubscriptionMessage] = useState('');
  const [syncing, setSyncing] = useState(false);
  useEffect(() => {
    if (!subscription.token) return;
    const timer = window.setTimeout(() => { setSyncing(true); syncCalendarSubscription(publishedEvents).then(() => setSubscriptionMessage('Calendario actualizado en el servidor.')).catch(() => setSubscriptionMessage('Cambio guardado localmente; se reintentará cuando el servidor esté disponible.')).finally(() => setSyncing(false)); }, 250);
    return () => window.clearTimeout(timer);
  }, [subscription.token, JSON.stringify(publishedEvents)]);
  const connect = async () => {
    try { const feedUrl = await connectCalendarSubscription(); const next = getCalendarSubscription(); setSubscription(next); await syncCalendarSubscription(publishedEvents); setSubscriptionMessage(`Suscripción creada. Añádela una sola vez al iPhone: ${feedUrl}`); }
    catch { setSubscriptionMessage('No se pudo conectar. Levanta el servidor de calendario y vuelve a intentar.'); }
  };
  const exportAcademicEvents = () => {
    const blob = new Blob([serializeAcademicIcs(getCalendarEvents(state))], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `eventos-academicos-${state.organizer.activePeriod}.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const byDate = new Map<string, CalendarAcademicEvent[]>();
  for (const event of events) byDate.set(event.date, [...(byDate.get(event.date) || []), event]);
  return <section className="space-y-6" aria-labelledby="academic-calendar-title">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 id="academic-calendar-title" className="flex items-center gap-2 text-xl font-bold"><CalendarDays className="h-5 w-5 text-secondary" />Calendario académico {year}</h1><p className="mt-1 text-xs text-muted-foreground">Agrega eventos desde la ficha de cada ramo y fechas de evaluaciones desde Ramos en Curso.</p></div><div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">Período {state.organizer.activePeriod}</Badge><Button type="button" variant="outline" size="sm" onClick={exportAcademicEvents}>Descargar eventos .ics</Button></div></div>
    <p className="text-xs text-muted-foreground">La descarga incluye evaluaciones con fecha y eventos del período actual. Para actualización automática, usa la suscripción de arriba.</p>
    <Card><CardContent className="space-y-2 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold">Actualización automática del iPhone</p><p className="text-xs text-muted-foreground">Conecta una vez una suscripción de solo lectura; los cambios posteriores se publican automáticamente.</p></div><Button type="button" size="sm" onClick={connect} disabled={syncing}>{subscription.feedUrl ? 'Actualizar conexión' : 'Conectar calendario'}</Button></div>{subscription.feedUrl && <p className="break-all text-xs text-muted-foreground">URL suscrita: {subscription.feedUrl}</p>}{subscriptionMessage && <p className="text-xs" role="status">{subscriptionMessage}</p>}</CardContent></Card>
    <p className="text-xs text-muted-foreground">Fechas de referencia operativas, no calendario oficial USM. {interval.months.length ? `${formatDate(interval.start)} al ${formatDate(interval.end)}.` : ''} Los registros anteriores siguen en sus fichas e historial.</p>
    {!interval.months.length && <div role="status" className="rounded-lg border p-6 text-sm">El semestre seleccionado terminó. No queda calendario de este período.</div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{interval.months.map(({ month }) => <Card key={month}><CardHeader className="pb-3"><CardTitle className="text-sm">{MONTHS[month]}</CardTitle></CardHeader><CardContent>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label={`${MONTHS[month]} de ${year}`}>
        {WEEKDAYS.map(day => <span key={day} className="py-1 text-center text-[11px] font-medium text-muted-foreground" aria-hidden="true">{day}</span>)}
        {buildCalendarMonth(year, month).map((date, index) => { if (!date || !containsCivilDate(interval, date)) return <span key={`empty-${index}`} aria-hidden="true" />; const count = byDate.get(date)?.length || 0; return <button key={date} type="button" onClick={() => setSelectedDate(date)} aria-label={`${formatDate(date)}${date === today ? ', hoy' : ''}, ${count} eventos`} aria-current={date === today ? 'date' : undefined}
          className={`flex min-h-11 flex-col items-center justify-center rounded-md border text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${date === today ? 'border-secondary font-bold' : 'border-transparent'} ${count ? 'bg-secondary/10' : ''}`}>
          <span>{Number(date.slice(-2))}</span><span className="h-3 text-[9px] font-semibold text-secondary" aria-hidden="true">{count ? `${count} ev.` : ''}</span>
        </button>; })}
      </div></CardContent></Card>)}</div>
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><CalendarDays className="h-4 w-4 text-secondary" />Próximos eventos</CardTitle></CardHeader><CardContent>
        {!events.some(e => e.date >= today) ? <p className="text-xs text-muted-foreground">No tienes eventos próximos.</p> : <ul className="space-y-2">{events.filter(e => e.date >= today).map(event => <li key={event.id}><button type="button" onClick={() => setSelectedDate(event.date)} className="w-full rounded-md border p-3 text-left text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><strong className="block">{event.title}</strong><span className="block text-muted-foreground">{event.sigla} · {event.courseName}</span><span className="mt-1 block">{formatDate(event.date)}</span></button></li>)}</ul>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><ClipboardList className="h-4 w-4 text-secondary" />Tareas pendientes y próximas entregas</CardTitle></CardHeader><CardContent>
        {!tasks.length ? <p className="text-xs text-muted-foreground">No tienes tareas pendientes con entrega desde hoy en este período.</p> : <ul className="space-y-2">{tasks.map(task => <li key={task.id} className="space-y-1 rounded-md border p-3 text-xs"><div className="flex flex-wrap justify-between gap-2"><strong>{task.title}</strong><Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => state.completeAcademicTask(task.id)} aria-label={`Completar tarea ${task.title}`}>Completar</Button></div><p className="text-muted-foreground">{task.sigla} · {task.courseName}</p><p>Entrega: {formatDate(task.dueDate)}</p>{task.description && <p className="whitespace-pre-wrap break-words text-muted-foreground">{task.description}</p>}</li>)}</ul>}
      </CardContent></Card>
    </div>
    <Dialog open={selectedDate !== null && containsCivilDate(interval, selectedDate) && pendingDelete === null} onOpenChange={open => { if (!open) setSelectedDate(null); }}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{selectedDate ? formatDate(selectedDate) : 'Eventos del día'}</DialogTitle><DialogDescription>Evaluaciones fechadas y eventos de los ramos de tu plan.</DialogDescription></DialogHeader>
      {!(byDate.get(selectedDate || '') || []).length ? <p className="py-4 text-xs text-muted-foreground">No hay eventos para este día.</p> : <ul className="space-y-3">{(byDate.get(selectedDate || '') || []).map(event => <li key={event.id} className="space-y-2 rounded-md border p-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-semibold">{event.title}</h3><Badge variant="secondary">{event.source === 'evaluation' ? 'Evaluación' : event.type}</Badge></div><p className="text-xs text-muted-foreground">{event.sigla} · {event.courseName}</p>{event.description && <p className="whitespace-pre-wrap break-words text-xs">{event.description}</p>}{event.source !== 'teaching' && <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setPendingDelete(event)}><Trash2 className="h-3 w-3" />{event.source === 'evaluation' ? 'Quitar fecha del calendario' : 'Eliminar evento'}</Button>}</li>)}</ul>}
    </DialogContent></Dialog>
    <Dialog open={!!pendingDelete} onOpenChange={open => { if (!open) setPendingDelete(null); }}><DialogContent><DialogHeader><DialogTitle>{pendingDelete?.source === 'evaluation' ? 'Quitar fecha de la evaluación' : 'Eliminar evento'}</DialogTitle><DialogDescription>{pendingDelete?.source === 'evaluation' ? `Se quitará la fecha de “${pendingDelete.title}”. Se conservarán su nota, ponderación, fórmula y descripción.` : `Se eliminará el evento “${pendingDelete?.title || ''}”. Las tareas y evaluaciones se conservan.`}</DialogDescription></DialogHeader><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>Cancelar</Button><Button type="button" variant="destructive" onClick={() => { if (pendingDelete) state.deleteCalendarEvent(pendingDelete.id); setPendingDelete(null); }}>{pendingDelete?.source === 'evaluation' ? 'Quitar fecha' : 'Eliminar evento'}</Button></div></DialogContent></Dialog>
  </section>;
}

import type { CalendarAcademicEvent } from '../types/organizer';

const tokenKey = 'meta55.calendar.subscription.token';
const feedKey = 'meta55.calendar.subscription.feed';
export const calendarApiBase = (import.meta.env.VITE_CALENDAR_API_BASE as string | undefined)?.replace(/\/$/, '') || 'http://127.0.0.1:8787';
export const getCalendarSubscription = () => ({ token: localStorage.getItem(tokenKey), feedUrl: localStorage.getItem(feedKey) });
export async function connectCalendarSubscription() {
  const response = await fetch(`${calendarApiBase}/api/calendar/connect`, { method: 'POST' });
  if (!response.ok) throw new Error('No se pudo conectar el calendario');
  const result = await response.json() as { feedUrl: string };
  const token = result.feedUrl.split('/calendar/')[1]?.replace(/\.ics$/, '');
  if (!token) throw new Error('La respuesta del servidor no contiene una URL válida');
  localStorage.setItem(tokenKey, token); localStorage.setItem(feedKey, result.feedUrl);
  return result.feedUrl;
}
export async function syncCalendarSubscription(events: CalendarAcademicEvent[]) {
  const token = localStorage.getItem(tokenKey); if (!token) return false;
  const response = await fetch(`${calendarApiBase}/api/calendar/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Calendar-Token': token }, body: JSON.stringify({ events }) });
  if (response.status === 401) { localStorage.removeItem(tokenKey); localStorage.removeItem(feedKey); return false; }
  if (!response.ok) throw new Error('No se pudo actualizar el calendario');
  return true;
}

import { getCanonicalEvaluations, isCivilDate, type OrganizerHost } from './academicOrganizer';
import { useAcademicStore } from '@/shared/store/useAcademicStore';
import type { EnrollmentRef } from '../types/organizer';

const storageKey = 'meta55.calendar.subscription.v2';
export const calendarApiBase = (import.meta.env?.VITE_CALENDAR_API_BASE as string | undefined)?.trim().replace(/\/+$/, '') || '';

interface FeedEvent {
  id: string;
  title: string;
  date: string;
}

interface Subscription {
  feedUrl: string;
  token: string;
  lastPublished?: string;
}

interface SubscriptionStatus {
  feedUrl: string | null;
  busy: boolean;
  message: string;
}

function validatedFeedUrl(feedUrl: unknown, token: unknown): string | null {
  if (typeof feedUrl !== 'string' || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  try {
    const url = new URL(feedUrl);
    return url.protocol === 'https:' && url.origin === new URL(calendarApiBase).origin &&
      !url.username && !url.password && !url.search && !url.hash &&
      /^\/calendar\/[a-f0-9]{64}\.ics$/.test(url.pathname) &&
      !url.pathname.includes(token) ? url.href : null;
  } catch {
    return null;
  }
}

function getStoredSubscription(): Subscription | null {
  if (!calendarApiBase || typeof localStorage === 'undefined') return null;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
    return stored?.base === calendarApiBase && validatedFeedUrl(stored.feedUrl, stored.token)
      ? stored : null;
  } catch {
    return null;
  }
}

let subscription = getStoredSubscription();
let snapshot: SubscriptionStatus = { feedUrl: subscription?.feedUrl ?? null, busy: false, message: '' };
const listeners = new Set<() => void>();
let syncTimer: number | undefined;
const encoder = new TextEncoder();

function announce(update: Partial<SubscriptionStatus>) {
  snapshot = { ...snapshot, ...update };
  for (const listener of listeners) listener();
}

function saveSubscription(value: Subscription | null) {
  if (value) localStorage.setItem(storageKey, JSON.stringify({ ...value, base: calendarApiBase }));
  else localStorage.removeItem(storageKey);
  subscription = value;
  announce({ feedUrl: value?.feedUrl ?? null });
}

export const getCalendarSubscriptionStatus = () => snapshot;
export function subscribeCalendarSubscription(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getSubscriptionEvents(state: OrganizerHost): FeedEvent[] {
  const { organizer, inProgressCourses } = state;
  const events = new Map<string, FeedEvent>();
  const add = (kind: 'manual' | 'evaluation', id: string, title: string, sigla: string, date: string | null) => {
    const key = `${kind}:${id}`;
    if (!date || !isCivilDate(date) || encoder.encode(key).length > 160) return;
    const summary = `${title} — ${sigla}`.replace(/[\u0000-\u001f\u007f]+/gu, ' ');
    let limitedSummary = '';
    let bytes = 0;
    for (const char of summary) {
      bytes += encoder.encode(char).length;
      if (bytes > 240) break;
      limitedSummary += char;
    }
    events.set(key, { id: key, title: limitedSummary, date });
  };

  for (const event of organizer.manualEvents) add('manual', event.id, event.title, event.sigla, event.date);

  const enrollments = new Map<string, { ref: EnrollmentRef; config: OrganizerHost['inProgressCourses'][string] }>(organizer.gradeHistory.map(history => [history.id, { ref: history, config: history.config }]));
  for (const [sigla, ref] of Object.entries(organizer.activeEnrollments)) {
    const config = inProgressCourses[sigla];
    if (config) enrollments.set(ref.id, { ref, config });
  }
  const metadata = new Map(organizer.gradeHistory.flatMap(history => history.evaluationMetadata.map(item => [item.id, item] as const)));
  for (const item of organizer.evaluationMetadata) metadata.set(item.id, item);
  for (const item of metadata.values()) {
    const enrollment = enrollments.get(item.enrollmentId);
    if (!enrollment || enrollment.ref.example || !item.date) continue;
    const evaluation = getCanonicalEvaluations(enrollment.config).find(
      entry => entry.blockId === item.blockId && entry.evaluationId === item.evaluationId,
    );
    if (evaluation) add('evaluation', item.id, evaluation.name, enrollment.ref.sigla, item.date);
  }

  return [...events.values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(-500);
}

function calendarRequest(path: string, options: RequestInit) {
  return fetch(`${calendarApiBase}/api/calendar/${path}`, { ...options, credentials: 'omit', referrerPolicy: 'no-referrer' });
}

const eventPayload = () => JSON.stringify({ events: getSubscriptionEvents(useAcademicStore.getState()) });

async function publish(current: Subscription, force = false) {
  const body = eventPayload();
  if (!force && current.lastPublished === body) return;

  const response = await calendarRequest('sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Calendar-Token': current.token },
    body,
  });
  if (response.status === 401 || response.status === 404 || response.status === 410) {
    throw new Error('El enlace dejó de estar disponible. Desactívalo y crea otro.');
  }
  if (!response.ok) throw new Error('No se pudieron publicar las fechas. Intenta sincronizar otra vez.');
  if (getStoredSubscription()?.token !== current.token) return;
  saveSubscription({ ...current, lastPublished: body });
  announce({ message: 'Fechas publicadas. Calendario del iPhone las actualizará en su siguiente consulta.' });
}

export async function syncCalendarSubscription(force = false) {
  if (snapshot.busy || !subscription || (!force && subscription.lastPublished === eventPayload())) return;
  announce({ busy: true, message: 'Publicando fechas…' });
  try {
    await publish(subscription, force);
  } catch (error) {
    announce({ message: error instanceof Error && error.message.startsWith('El enlace')
      ? error.message : 'No se pudieron publicar las fechas. Intenta sincronizar otra vez.' });
  } finally {
    announce({ busy: false });
  }
}

export async function connectCalendarSubscription() {
  if (snapshot.busy || !calendarApiBase || subscription) return;
  announce({ busy: true, message: 'Creando el enlace de calendario…' });
  try {
    const response = await calendarRequest('connect', { method: 'POST' });
    if (!response.ok) throw new Error('No se pudo crear la suscripción.');
    const result = await response.json();
    const feedUrl = validatedFeedUrl(result.feedUrl, result.token);
    if (!feedUrl) throw new Error('El servicio devolvió un enlace inválido.');
    const current = { feedUrl, token: result.token };
    saveSubscription(current);
    await publish(current, true);
    return current.feedUrl;
  } catch {
    announce({ message: subscription
      ? 'Se creó el enlace. Intenta sincronizar las fechas antes de suscribirte.'
      : 'No se pudo crear la suscripción. Intenta nuevamente.' });
    return undefined;
  } finally {
    announce({ busy: false });
  }
}

export function calendarWebcalUrl(feedUrl: string) {
  return feedUrl.replace(/^https:/, 'webcal:');
}

export async function disconnectCalendarSubscription() {
  if (snapshot.busy || !subscription) return;
  announce({ busy: true, message: 'Desactivando el enlace…' });
  try {
    const response = await calendarRequest('subscription', {
      method: 'DELETE',
      headers: { 'X-Calendar-Token': subscription.token },
    });
    if (!response.ok && ![401, 404, 410].includes(response.status)) throw new Error();
    saveSubscription(null);
    announce({ message: 'Enlace desactivado. Puedes quitar el calendario desde tu iPhone.' });
  } catch {
    announce({ message: 'No se pudo desactivar el enlace. Intenta nuevamente.' });
  } finally {
    announce({ busy: false });
  }
}

export function watchCalendarSubscription() {
  const scheduleSync = () => {
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => {
      if (snapshot.busy) scheduleSync();
      else void syncCalendarSubscription();
    }, 450);
  };
  const unsubscribe = useAcademicStore.subscribe((state, previous) => {
    if (subscription && state.organizer !== previous.organizer) scheduleSync();
  });
  const updateStoredSubscription = (event: StorageEvent) => {
    if (event.key !== storageKey) return;
    subscription = getStoredSubscription();
    announce({ feedUrl: subscription?.feedUrl ?? null });
  };
  if (subscription) scheduleSync();
  window.addEventListener('online', scheduleSync);
  window.addEventListener('storage', updateStoredSubscription);
  return () => {
    unsubscribe();
    window.clearTimeout(syncTimer);
    window.removeEventListener('online', scheduleSync);
    window.removeEventListener('storage', updateStoredSubscription);
  };
}

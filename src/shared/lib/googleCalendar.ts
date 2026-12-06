import { useAcademicStore } from "@/shared/store/useAcademicStore";
import { getCalendarEvents } from "./academicOrganizer";
import type { CalendarAcademicEvent } from "@/shared/types/organizer";

const scope = "https://www.googleapis.com/auth/calendar.app.created";
export const clientId = import.meta.env.VITE_GOOGLE_CALENDAR_CLIENT_ID;
const storageKey = "meta55.google-calendar.v1";
type State = {
  calendar: string;
  lastSync?: string;
  paused?: boolean;
  sent: Record<string, string>;
  pending: Record<string, CalendarAcademicEvent | null>;
};
function read(): State {
  return JSON.parse(
    localStorage.getItem(storageKey) ||
      '{"calendar":"","sent":{},"pending":{}}',
  );
}
const save = (s: State) => localStorage.setItem(storageKey, JSON.stringify(s));
const identity = (e: CalendarAcademicEvent) =>
  JSON.stringify([e.contextId, e.source, e.id]);
let token = "";
let expires = 0;
let busy = false;
let message = "";
const listeners = new Set<() => void>();
function notify(value: string) {
  message = value;
  listeners.forEach((fn) => fn());
}
export const status = () => message;
export const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const authorized = () => Boolean(token && Date.now() < expires);
type Grant = {
  access_token: string;
  expires_in: number;
  scope: string;
  error?: string;
};
type IdentityService = {
  accounts: {
    oauth2: {
      initTokenClient(options: {
        client_id: string;
        scope: string;
        callback: (g: Grant) => void;
        error_callback: () => void;
      }): { requestAccessToken(): void };
    };
  };
};
function identityService() {
  return (window as Window & { google?: IdentityService }).google;
}
export function loadIdentity() {
  if (!clientId || document.getElementById("meta55-google-identity")) return;
  const script = document.createElement("script");
  script.id = "meta55-google-identity";
  script.src = "https://accounts.google.com/gsi/client";
  script.onerror = () => {
    script.remove();
    notify("No se pudo cargar la autorización de Google.");
  };
  document.head.append(script);
}
async function api(
  path: string,
  method = "GET",
  data?: unknown,
  optional = false,
  etag?: string,
  attempt = 0,
): Promise<any> {
  const response = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars" + path,
    {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(etag ? { "If-Match": etag } : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    },
  );
  if (
    (response.status === 429 || response.status >= 500) &&
    attempt < 3 &&
    method !== "POST"
  ) {
    await new Promise((resolve) =>
      setTimeout(resolve, 500 * 2 ** attempt + Math.random() * 250),
    );
    return api(path, method, data, optional, etag, attempt + 1);
  }
  if (response.status === 401) token = "";
  if (
    response.status === 409 &&
    method === "POST" &&
    data &&
    typeof data === "object" &&
    "id" in data
  ) {
    const endpoint = path + "/" + data.id;
    const existing = await api(endpoint);
    const owner = existing?.extendedProperties?.private;
    if (owner?.meta55Source === "Meta55" && owner.meta55EventId === data.id) {
      const { id: _id, ...fields } = data;
      return api(endpoint, "PATCH", fields, false, existing.etag);
    }
  }
  if (optional && [404, 410].includes(response.status)) return null;
  if (!response.ok)
    throw new Error(
      "Google Calendar (" +
        response.status +
        "). Revisa la conexión y vuelve a sincronizar.",
    );
  return response.status === 204 ? null : response.json();
}
function collect() {
  const s = read();
  if (!s.calendar || s.paused) return;
  const current = useAcademicStore.getState();
  for (const e of getCalendarEvents(current)) {
    const key = identity(e);
    if (s.sent[key] !== JSON.stringify(e) || key in s.pending)
      s.pending[key] = e;
  }
  save(s);
}
export async function syncGoogle() {
  if (busy || !authorized()) return;
  busy = true;
  notify("Sincronizando con Google Calendar…");
  try {
    collect();
    const path = "/" + encodeURIComponent(read().calendar);
    try {
      await api(path);
    } catch (error) {
      token = "";
      throw error;
    }
    while (authorized()) {
      const next = Object.entries(read().pending)[0];
      if (!next) break;
      const [key, event] = next;
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(key),
      );
      const id = Array.from(new Uint8Array(bytes), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      const endpoint = path + "/events/" + id;
      const remote = await api(endpoint, "GET", undefined, true);
      const owner = remote?.extendedProperties?.private;
      if (
        remote &&
        (owner?.meta55Source !== "Meta55" || owner?.meta55EventId !== id)
      )
        throw new Error("El evento remoto tiene otra identidad.");
      if (event) {
        const end = new Date(event.date + "T12:00:00Z");
        end.setUTCDate(end.getUTCDate() + 1);
        const body = {
          summary: event.title + " — " + event.sigla,
          description: [event.courseName, event.description]
            .filter(Boolean)
            .join("\n"),
          start: { date: event.date },
          end: { date: end.toISOString().slice(0, 10) },
          extendedProperties: {
            private: { meta55Source: "Meta55", meta55EventId: id },
          },
        };
        if (remote) await api(endpoint, "PATCH", body, false, remote.etag);
        else await api(path + "/events", "POST", { id, ...body });
      } else if (remote)
        await api(endpoint, "DELETE", undefined, true, remote.etag);
      else await api(path);
      const latest = read();
      if (event) latest.sent[key] = JSON.stringify(event);
      else delete latest.sent[key];
      if (JSON.stringify(latest.pending[key]) === JSON.stringify(event))
        delete latest.pending[key];
      save(latest);
    }
    if (!authorized()) {
      notify("Reconecta con Google para continuar.");
      return;
    }
    const latest = read();
    latest.lastSync = new Date().toISOString();
    save(latest);
    notify(
      "Sincronizado el " +
        new Intl.DateTimeFormat("es-CL", {
          dateStyle: "short",
          timeStyle: "short",
          timeZone: "America/Santiago",
        }).format(new Date(latest.lastSync)) +
        " (Chile).",
    );
  } catch (error) {
    notify(
      String(error) +
        " Cambios pendientes: " +
        Object.keys(read().pending).length,
    );
  } finally {
    busy = false;
  }
}
export function connectGoogle() {
  const google = identityService();
  if (!google) {
    loadIdentity();
    notify("Espera a que cargue Google y vuelve a conectar.");
    return;
  }
  google.accounts.oauth2
    .initTokenClient({
      client_id: clientId,
      scope,
      error_callback: () => notify("Se cerró la autorización."),
      callback: async (grant) => {
        if (grant.error || !grant.scope?.split(" ").includes(scope)) {
          notify("Google no autorizó el calendario.");
          return;
        }
        token = grant.access_token;
        expires = Date.now() + grant.expires_in * 1000 - 30000;
        try {
          const s = read();
          if (!s.calendar) {
            if (
              !confirm(
                "¿Crear el calendario privado Meta55 — Universidad en esta cuenta?",
              )
            ) {
              token = "";
              return;
            }
            s.calendar = (
              await api("", "POST", {
                summary: "Meta55 — Universidad",
                timeZone: "America/Santiago",
              })
            ).id;
            save(s);
          }
          s.paused = false;
          save(s);
          await syncGoogle();
        } catch (error) {
          notify(String(error));
        }
      },
    })
    .requestAccessToken();
}
export function watchGoogle() {
  let timer = 0;
  const unsub = useAcademicStore.subscribe((state, previous) => {
    if (
      state.organizer === previous.organizer &&
      state.inProgressCourses === previous.inProgressCourses
    )
      return;
    collect();
    clearTimeout(timer);
    timer = window.setTimeout(syncGoogle, 500);
  });
  const onRemoval = (event: Event) => {
    const key = identity((event as CustomEvent<CalendarAcademicEvent>).detail);
    const s = read();
    if (key in s.sent || key in s.pending) {
      s.pending[key] = null;
      save(s);
    }
  };
  window.addEventListener("meta55-remove-calendar-event", onRemoval);
  window.addEventListener("online", syncGoogle);
  return () => {
    clearTimeout(timer);
    unsub();
    window.removeEventListener("meta55-remove-calendar-event", onRemoval);
    window.removeEventListener("online", syncGoogle);
  };
}

export function disconnectGoogle() {
  token = "";
  expires = 0;
  const state = read();
  state.paused = true;
  save(state);
  notify("Sincronización desconectada.");
}

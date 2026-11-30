import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const port = Number(process.env.CALENDAR_PORT || 8787);
const host = process.env.CALENDAR_HOST || '127.0.0.1';
const file = resolve(process.env.CALENDAR_STORE || '.local-calendar/calendar.json');
const origin = process.env.CALENDAR_PUBLIC_ORIGIN || `http://${host}:${port}`;

async function load() {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return { calendars: {} }; }
}
const db = await load();
const persist = async () => { await mkdir(dirname(file), { recursive: true }); await writeFile(file, JSON.stringify(db, null, 2), 'utf8'); };
const json = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(value)); };
const body = async req => { let text = ''; for await (const chunk of req) text += chunk; return text ? JSON.parse(text) : {}; };
const icsEscape = value => String(value || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
const nextDate = date => { const [y, m, d] = date.split('-').map(Number); const next = new Date(Date.UTC(y, m - 1, d + 1)); return `${next.getUTCFullYear()}${String(next.getUTCMonth() + 1).padStart(2, '0')}${String(next.getUTCDate()).padStart(2, '0')}`; };
const calendarIcs = events => {
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meta55//Calendario academico//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Meta55'];
  for (const event of events || []) {
    if (!event?.id || !/^\d{4}-\d{2}-\d{2}$/.test(event.date)) continue;
    lines.push('BEGIN:VEVENT', `UID:${encodeURIComponent(event.id)}@meta55`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${event.date.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${nextDate(event.date)}`, `SUMMARY:${icsEscape(event.title)}`, `DESCRIPTION:${icsEscape([event.sigla, event.courseName, event.description].filter(Boolean).join(' · '))}`, 'END:VEVENT');
  }
  return `${lines.join('\r\n')}\r\nEND:VCALENDAR\r\n`;
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', origin);
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-calendar-token', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  if (req.method === 'POST' && url.pathname === '/api/calendar/connect') {
    const token = randomBytes(32).toString('base64url');
    db.calendars[token] = { events: [], updatedAt: new Date().toISOString() };
    await persist();
    return json(res, 201, { feedUrl: `${origin}/calendar/${token}.ics` });
  }
  if (req.method === 'POST' && url.pathname === '/api/calendar/sync') {
    const token = req.headers['x-calendar-token'];
    const calendar = db.calendars[token];
    if (!calendar) return json(res, 401, { error: 'token_invalid' });
    const payload = await body(req);
    if (!Array.isArray(payload.events) || payload.events.length > 5000) return json(res, 400, { error: 'events_invalid' });
    calendar.events = payload.events.map(event => ({ id: event.id, sigla: event.sigla, courseName: event.courseName, title: event.title, description: event.description, date: event.date }));
    calendar.updatedAt = new Date().toISOString(); await persist();
    return json(res, 200, { updatedAt: calendar.updatedAt, count: calendar.events.length });
  }
  if (req.method === 'GET' && url.pathname.startsWith('/calendar/') && url.pathname.endsWith('.ics')) {
    const token = url.pathname.slice('/calendar/'.length, -4); const calendar = db.calendars[token];
    if (!calendar) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate', 'Access-Control-Allow-Origin': '*' }); return res.end(calendarIcs(calendar.events));
  }
  res.writeHead(404); res.end('Not found');
});
server.listen(port, host, () => console.log(`Calendario automático: ${origin}`));

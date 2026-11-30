import type { CalendarAcademicEvent } from '../types/organizer';
import { isCivilDate } from './academicOrganizer';

const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');

/** Fold at 75 UTF-8 octets without splitting a code point (RFC 5545). */
export function foldIcsLine(value: string): string {
  const encoder = new TextEncoder();
  const result: string[] = [];
  let line = '';
  let bytes = 0;
  for (const char of value) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) { result.push(line); line = ' '; bytes = 1; }
    line += char;
    bytes += size;
  }
  result.push(line);
  return result.join('\r\n');
}

function nextCivilDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return `${next.getUTCFullYear()}${String(next.getUTCMonth() + 1).padStart(2, '0')}${String(next.getUTCDate()).padStart(2, '0')}`;
}

/** One-time export only: the downloaded file is not a subscription. */
export function serializeAcademicIcs(events: CalendarAcademicEvent[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meta55//Calendario academico//ES', 'CALSCALE:GREGORIAN'];
  for (const event of events) {
    if (event.source === 'teaching' || !isCivilDate(event.date)) continue;
    lines.push('BEGIN:VEVENT', `UID:${encodeURIComponent(event.id)}@meta55`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${event.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${nextCivilDate(event.date)}`, `SUMMARY:${escapeText(event.title)}`, `DESCRIPTION:${escapeText([`${event.sigla} · ${event.courseName}`, event.description].filter(Boolean).join('\n'))}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

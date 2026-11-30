import assert from 'node:assert/strict';
import { foldIcsLine, serializeAcademicIcs } from '../lib/academicIcs';
import type { CalendarAcademicEvent } from '../types/organizer';

const event: CalendarAcademicEvent = { id: 'event-1', source: 'evaluation', title: 'Certamen, Matemática; prueba', type: 'Certamen', date: '2028-02-29', description: 'Primera línea\nSegunda línea', sigla: 'MAT-021', courseName: 'Matemáticas I', contextId: 'test' };
const ics = serializeAcademicIcs([event], new Date('2028-02-01T12:00:00Z'));
assert.match(ics, /DTSTART;VALUE=DATE:20280229\r\n/);
assert.match(ics, /DTEND;VALUE=DATE:20280301\r\n/);
assert.match(ics, /SUMMARY:Certamen\\, Matemática\\; prueba\r\n/);
assert.match(ics, /Primera línea\\nSegunda línea/);
assert.match(ics, /UID:event-1@meta55/);
const newYear = serializeAcademicIcs([{ ...event, date: '2026-12-31' }]);
assert.match(newYear, /DTEND;VALUE=DATE:20270101/);
const line = `DESCRIPTION:${'á'.repeat(100)}`;
const folded = foldIcsLine(line);
assert.equal(folded.replace(/\r\n /g, ''), line);
for (const part of folded.split('\r\n')) assert.ok(new TextEncoder().encode(part).length <= 75);
assert.ok(!serializeAcademicIcs([{ ...event, source: 'teaching' }]).includes('BEGIN:VEVENT'));
console.log('✓ Exportación académica iCalendar: fechas civiles, escape, identidad y plegado UTF-8.');

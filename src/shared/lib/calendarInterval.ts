import { isAcademicPeriod, isCivilDate } from './academicOrganizer';

export interface CalendarInterval { start: string; end: string; months: Array<{ year: number; month: number }> }
/** Operational reference dates, centralized for future official dates. */
export function getSemesterReferenceWindow(period: string) {
  if (!isAcademicPeriod(period)) throw new Error('Período académico inválido');
  const year = period.slice(0, 4);
  return { start: `${year}-${period.endsWith('-1') ? '03-01' : '07-01'}`, end: `${year}-${period.endsWith('-1') ? '07-31' : '12-31'}` };
}
export function getRemainingCalendarInterval(period: string, today: string): CalendarInterval {
  if (!isCivilDate(today)) throw new Error('Fecha civil inválida');
  const reference = getSemesterReferenceWindow(period);
  const start = today > reference.start ? today : reference.start;
  const months: CalendarInterval['months'] = [];
  if (start <= reference.end) for (let month = Number(start.slice(5, 7)) - 1; month <= Number(reference.end.slice(5, 7)) - 1; month++) months.push({ year: Number(period.slice(0, 4)), month });
  return { start, end: reference.end, months };
}
export const containsCivilDate = (interval: CalendarInterval, date: string) => isCivilDate(date) && date >= interval.start && date <= interval.end;

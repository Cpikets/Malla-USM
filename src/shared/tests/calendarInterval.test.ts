import assert from 'node:assert/strict';
import { getRemainingCalendarInterval, containsCivilDate } from '../lib/calendarInterval';
import { buildCalendarMonth } from '../lib/academicOrganizer';

const cases = [
  ['2026-1', '2026-05-20', '2026-05-20', '2026-07-31', [4, 5, 6]],
  ['2026-2', '2026-11-10', '2026-11-10', '2026-12-31', [10, 11]],
  ['2026-1', '2026-07-15', '2026-07-15', '2026-07-31', [6]],
  ['2026-2', '2026-07-15', '2026-07-15', '2026-12-31', [6, 7, 8, 9, 10, 11]],
  ['2026-1', '2026-11-01', '2026-11-01', '2026-07-31', []],
  ['2025-2', '2026-05-20', '2026-05-20', '2025-12-31', []],
  ['2027-1', '2026-12-31', '2027-03-01', '2027-07-31', [2, 3, 4, 5, 6]],
  ['2026-2', '2026-12-31', '2026-12-31', '2026-12-31', [11]],
  ['2026-2', '2027-01-01', '2027-01-01', '2026-12-31', []],
  ['2028-1', '2028-02-29', '2028-03-01', '2028-07-31', [2, 3, 4, 5, 6]],
] as const;
for (const [period, today, start, end, months] of cases) {
  assert.deepEqual(getRemainingCalendarInterval(period, today), { start, end, months: months.map(month => ({ year: Number(period.slice(0, 4)), month })) });
}
const interval = getRemainingCalendarInterval('2026-1', '2026-05-20');
assert(containsCivilDate(interval, '2026-05-20'));
assert(containsCivilDate(interval, '2026-07-31'));
for (const date of ['2026-05-19', '2026-08-01', '2026-02-30']) assert(!containsCivilDate(interval, date));
assert.equal(buildCalendarMonth(2028, 1).filter(Boolean).length, 29);
assert.equal(buildCalendarMonth(2026, 10)[6], '2026-11-01');
assert.throws(() => getRemainingCalendarInterval('2027-3', '2027-01-01'));
assert.throws(() => getRemainingCalendarInterval('2027-1', '2027-02-29'));
console.log('✓ Intervalo restante: ambos semestres, julio, límites, año bisiesto y alineación.');

import type { EnrolledCourseConfig, ExternalCourse } from '../types/academic';

export const normalizeCourseKey = (value: string) => value.startsWith('external:') ? value : value.trim().toUpperCase();
export const legacyCourseId = (contextId: string, sigla: string) => JSON.stringify(['curriculum', contextId, sigla.trim().toUpperCase()]);
export const recordCourseId = (record: { courseId?: string; contextId: string; sigla: string }) => record.courseId || legacyCourseId(record.contextId, record.sigla);
export function externalFingerprint(course: Pick<ExternalCourse, 'sigla' | 'source' | 'program' | 'institution' | 'contextId'>): string {
  return JSON.stringify([course.contextId, course.source, course.sigla.trim().toUpperCase(), (course.program || '').trim().toLocaleLowerCase(), (course.institution || '').trim().toLocaleLowerCase()]);
}
export const validCredits = (value: unknown) => value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
export function courseQuerySigla(key: string, courses: Record<string, EnrolledCourseConfig>, external: Record<string, ExternalCourse>): string | null {
  const entry = external[key];
  if (entry) return entry.source === 'siga' ? entry.sigaSigla || entry.sigla : null;
  return courses[key]?.sigla || key;
}

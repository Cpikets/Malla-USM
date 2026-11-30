import type { CurriculumPlan, EnrolledCourseConfig, ExternalCourse } from '../types/academic';
import { normalizeCourseKey, legacyCourseId, recordCourseId } from './courseIdentity';
import type { AcademicOrganizerData, CalendarAcademicEvent, CourseContext, EnrollmentRef, EvaluationMetadata } from '../types/organizer';

export interface OrganizerHost {
  activePlanId: string;
  curriculum: CurriculumPlan;
  inProgressCourses: Record<string, EnrolledCourseConfig>;
  organizer: AcademicOrganizerData;
  externalCourses?: Record<string, ExternalCourse>;
}

export const newOrganizerId = () => globalThis.crypto?.randomUUID?.() ?? `organizer-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const normalizeOrganizerSigla = (value: string) => value.trim().toUpperCase();
export const isAcademicPeriod = (value: string) => /^\d{4}-[12]$/.test(value);

export function localDateString(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function isCivilDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1000 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(year, month, 0).getDate();
}

/** Month is zero based. Civil dates never pass through UTC. */
export function buildCalendarMonth(year: number, month: number): Array<string | null> {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const result: Array<string | null> = Array(offset).fill(null);
  for (let day = 1; day <= days; day++) result.push(localDateString(new Date(year, month, day)));
  while (result.length % 7) result.push(null);
  return result;
}

export function getAcademicContextId(state: Pick<OrganizerHost, 'activePlanId' | 'curriculum'>, sede = state.curriculum.sede || '', jornada = state.curriculum.jornada || ''): string {
  return JSON.stringify([state.activePlanId, sede, jornada]);
}

export function getCourseContext(state: OrganizerHost, sigla: string): CourseContext {
  const normalized = normalizeCourseKey(sigla);
  const external = state.externalCourses?.[normalized];
  if (external) return { contextId: external.contextId, courseId: external.id, sigla: external.sigla, courseName: external.nombre };
  const course = state.curriculum.ramos.find(r => normalizeOrganizerSigla(r.sigla) === normalized);
  const contextId = getAcademicContextId(state);
  return { contextId, courseId: legacyCourseId(contextId, normalized), sigla: normalized, courseName: course?.nombre || state.inProgressCourses[normalized]?.customName || normalized };
}

export function createEmptyOrganizer(period: string): AcademicOrganizerData {
  return { schemaVersion: 2, activePeriod: period, activeEnrollments: {}, evaluationMetadata: [], manualEvents: [], tasks: [], resources: [], manualTutorials: [], teachingAssistantships: [], gradeHistory: [] };
}

export interface CanonicalEvaluation { blockId: string; evaluationId: string; name: string; blockName: string }
export function getCanonicalEvaluations(config: EnrolledCourseConfig): CanonicalEvaluation[] {
  if (config.formulaConfig?.subFormulas.length) return config.formulaConfig.subFormulas.flatMap(block => block.evaluations.map(ev => ({ blockId: block.id, evaluationId: ev.id, name: ev.name, blockName: block.name })));
  return config.groups.flatMap(group => group.evaluations.map(ev => ({ blockId: group.id, evaluationId: ev.id, name: ev.name, blockName: group.name })));
}

export function canonicalEvaluation(config: EnrolledCourseConfig, blockId: string, evaluationId: string): CanonicalEvaluation | undefined {
  const block = config.formulaConfig?.subFormulas.find(b => b.id === blockId || b.code.toLowerCase() === blockId.toLowerCase());
  return getCanonicalEvaluations(config).find(ev => ev.blockId === (block?.id || blockId) && ev.evaluationId === evaluationId);
}

export function getEvaluationMetadata(state: OrganizerHost, sigla: string, blockId: string, evaluationId: string): EvaluationMetadata | undefined {
  const norm = normalizeCourseKey(sigla);
  const config = state.inProgressCourses[norm];
  const ref = state.organizer.activeEnrollments[norm];
  if (!config || !ref || ref.contextId !== getCourseContext(state, norm).contextId) return undefined;
  const ev = canonicalEvaluation(config, blockId, evaluationId);
  return ev && state.organizer.evaluationMetadata.find(m => m.enrollmentId === ref.id && m.blockId === ev.blockId && m.evaluationId === ev.evaluationId);
}

export function getCalendarEvents(state: OrganizerHost): CalendarAcademicEvent[] {
  const contextId = getAcademicContextId(state);
  const result: CalendarAcademicEvent[] = state.organizer.manualEvents.filter(e => e.contextId === contextId && e.period === state.organizer.activePeriod).map(e => ({ ...e, source: 'manual' }));
  for (const [sigla, ref] of Object.entries(state.organizer.activeEnrollments)) {
    if (ref.example || ref.contextId !== contextId || !state.inProgressCourses[sigla]) continue;
    const evaluations = getCanonicalEvaluations(state.inProgressCourses[sigla]);
    for (const m of state.organizer.evaluationMetadata) {
      if (m.enrollmentId !== ref.id || !m.date) continue;
      const ev = evaluations.find(e => e.blockId === m.blockId && e.evaluationId === m.evaluationId);
      if (ev) result.push({ ...ref, id: m.id, source: 'evaluation', title: ev.name, type: ev.blockName, date: m.date, description: m.description });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export function getUpcomingTasks(state: OrganizerHost, today = localDateString()) {
  return state.organizer.tasks.filter(t => t.contextId === getAcademicContextId(state) && t.period === state.organizer.activePeriod && !t.completed && t.dueDate >= today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
}

export function getManualTutorials(state: OrganizerHost, sigla: string, period: string, contextId = getAcademicContextId(state)) {
  const norm = normalizeCourseKey(sigla);
  const ref = state.organizer.activeEnrollments[norm];
  if (!state.inProgressCourses[norm] || !ref || period !== ref.period) return [];
  return state.organizer.manualTutorials.filter(t => recordCourseId(t) === recordCourseId(ref) && t.period === period && t.contextId === contextId && t.enrollmentId === ref.id);
}

export function validTutorialSlots(day: number, blocks: number[]): boolean {
  return Number.isInteger(day) && day >= 0 && day <= 6 && Array.isArray(blocks) && blocks.length > 0 && blocks.every(b => Number.isInteger(b) && b >= 1 && b <= 16);
}

export function safeWebUrl(value: string): boolean {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password; } catch { return false; }
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A small adapter around original store writes; no mathematical input is changed. */
export function reconcileOrganizer(before: OrganizerHost, after: OrganizerHost): AcademicOrganizerData {
  const next = { ...after.organizer, activeEnrollments: { ...after.organizer.activeEnrollments }, gradeHistory: [...after.organizer.gradeHistory] };
  for (const [sigla, ref] of Object.entries(before.organizer.activeEnrollments)) {
    const nextRef = next.activeEnrollments[sigla];
    const replaced = !after.inProgressCourses[sigla] || ref.contextId !== getCourseContext(after, sigla).contextId || ref.period !== next.activePeriod || (nextRef && nextRef.id !== ref.id);
    if (!replaced || !before.inProgressCourses[sigla]) continue;
    const snapshot = { ...ref, archivedAt: new Date().toISOString(), config: clone(before.inProgressCourses[sigla]), evaluationMetadata: clone(before.organizer.evaluationMetadata.filter(m => m.enrollmentId === ref.id)) };
    const index = next.gradeHistory.findIndex(h => h.id === ref.id);
    if (index < 0) next.gradeHistory.push(snapshot); else next.gradeHistory[index] = snapshot;
    if (!nextRef || nextRef.id === ref.id) delete next.activeEnrollments[sigla];
  }
  for (const sigla of Object.keys(next.activeEnrollments)) if (!after.inProgressCourses[sigla]) delete next.activeEnrollments[sigla];
  for (const [sigla, config] of Object.entries(after.inProgressCourses)) {
    let ref: EnrollmentRef | undefined = next.activeEnrollments[sigla];
    if (!ref || ref.contextId !== getCourseContext(after, sigla).contextId || ref.period !== next.activePeriod) {
      ref = { ...getCourseContext(after, sigla), id: newOrganizerId(), period: next.activePeriod, ...(before.organizer.activeEnrollments[sigla]?.example ? { example: true } : {}) };
      next.activeEnrollments[sigla] = ref;
    }
    const liveIds = new Set(getCanonicalEvaluations(config).map(e => JSON.stringify([e.blockId, e.evaluationId])));
    next.evaluationMetadata = next.evaluationMetadata.filter(m => m.enrollmentId !== ref!.id || liveIds.has(JSON.stringify([m.blockId, m.evaluationId])));
  }
  return next;
}

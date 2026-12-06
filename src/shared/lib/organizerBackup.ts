import type { AcademicOrganizerData } from '../types/organizer';
import { createEmptyOrganizer, isAcademicPeriod, isCivilDate, safeWebUrl, validTutorialSlots } from './academicOrganizer';
import { recordCourseId, validCredits } from './courseIdentity';

const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const context = (value: any) => object(value) && text(value.contextId) && !!value.contextId && text(value.sigla) && !!value.sigla.trim() && text(value.courseName) && (value.courseId === undefined || (text(value.courseId) && !!value.courseId));
const identified = (value: any) => context(value) && text(value.id) && !!value.id;
const enrollment = (value: any) => identified(value) && text(value.period) && isAcademicPeriod(value.period) && (value.example === undefined || typeof value.example === 'boolean');
const metadata = (value: any) => object(value) && text(value.id) && !!value.id && text(value.enrollmentId) && text(value.blockId) && text(value.evaluationId) && (value.date === null || (text(value.date) && isCivilDate(value.date))) && text(value.description);
const evaluations = (value: any) => Array.isArray(value) && value.every(e => object(e) && text(e.id) && text(e.name) && finite(e.weight) && (e.score === null || finite(e.score)));

function validConfig(config: any): boolean {
  if (!object(config) || !text(config.sigla) || !Array.isArray(config.groups) || !config.groups.every((g: any) => object(g) && text(g.id) && text(g.name) && finite(g.weight) && evaluations(g.evaluations))) return false;
  if (config.formulaConfig !== undefined) {
    const f = config.formulaConfig;
    if (!object(f) || !text(f.expression) || !finite(f.passingGrade) || typeof f.applyPenaltyRule !== 'boolean' || !Array.isArray(f.subFormulas)) return false;
    if (!f.subFormulas.every((b: any) => object(b) && text(b.id) && text(b.code) && text(b.name) && text(b.prefix) && ['simple_average', 'drop_worst', 'weighted'].includes(b.type) && finite(b.count) && finite(b.dropWorstCount) && (b.minGradeRequired === null || finite(b.minGradeRequired)) && finite(b.weightInFinal) && evaluations(b.evaluations))) return false;
  }
  return true;
}

export function validateOrganizer(value: unknown): value is AcademicOrganizerData {
  if (!object(value) || ![1, 2].includes(value.schemaVersion) || !isAcademicPeriod(value.activePeriod) || !object(value.activeEnrollments)) return false;
  for (const key of ['evaluationMetadata', 'manualEvents', 'tasks', 'resources', 'manualTutorials', 'teachingAssistantships', 'gradeHistory']) if (!Array.isArray(value[key])) return false;
  if (!Object.entries(value.activeEnrollments).every(([key, ref]) => enrollment(ref) && (ref.sigla === key || ref.courseId === key))) return false;
  if (value.electives !== undefined && (!object(value.electives) || !Object.values(value.electives).every((b: any) => object(b) && text(b.sigla) && text(b.name)))) return false;
  if (value.masterLines !== undefined && (!object(value.masterLines) || !Object.values(value.masterLines).every(text))) return false;
  if (!value.evaluationMetadata.every(metadata)) return false;
  if (!value.manualEvents.every((e: any) => enrollment(e) && text(e.title) && !!e.title.trim() && ['certamen', 'control', 'tarea', 'proyecto', 'presentacion', 'personalizado'].includes(e.type) && isCivilDate(e.date) && text(e.description))) return false;
  if (!value.tasks.every((t: any) => enrollment(t) && text(t.title) && !!t.title.trim() && text(t.description) && isCivilDate(t.dueDate) && typeof t.completed === 'boolean')) return false;
  if (!value.resources.every((r: any) => identified(r) && text(r.title) && !!r.title.trim() && text(r.description) && text(r.url) && safeWebUrl(r.url))) return false;
  if (!value.manualTutorials.every((t: any) => enrollment(t) && text(t.enrollmentId) && validTutorialSlots(t.day, t.blocks))) return false;
  if (!value.teachingAssistantships.every((t: any) => enrollment(t) && Array.isArray(t.slots) && t.slots.length > 0 && t.slots.every((s: any) => object(s) && validTutorialSlots(s.day, s.blocks)))) return false;
  if (!value.gradeHistory.every((h: any) => enrollment(h) && text(h.archivedAt) && Number.isFinite(Date.parse(h.archivedAt)) && validConfig(h.config) && Array.isArray(h.evaluationMetadata) && h.evaluationMetadata.every((m: any) => metadata(m) && m.enrollmentId === h.id))) return false;
  const refs = new Set([...Object.values(value.activeEnrollments).map((r: any) => r.id), ...value.gradeHistory.map((h: any) => h.id)]);
  if (!value.evaluationMetadata.every((m: any) => refs.has(m.enrollmentId)) || !value.manualTutorials.every((t: any) => refs.has(t.enrollmentId))) return false;
  for (const collection of [Object.values(value.activeEnrollments), value.evaluationMetadata, value.manualEvents, value.tasks, value.resources, value.manualTutorials, value.teachingAssistantships, value.gradeHistory]) {
    if (new Set(collection.map((item: any) => item.id)).size !== collection.length) return false;
  }
  const keys = value.evaluationMetadata.map((m: any) => JSON.stringify([m.enrollmentId, m.blockId, m.evaluationId]));
  return new Set(keys).size === keys.length;
}

/** Versioned, idempotent and non-destructive for legacy stores. */
export function migrateOrganizer(value: unknown, period: string): AcademicOrganizerData {
  if (!validateOrganizer(value)) return createEmptyOrganizer(period);
  const data = JSON.parse(JSON.stringify(value)) as AcademicOrganizerData;
  data.schemaVersion = 2;
  const attach = <T extends { contextId: string; sigla: string; courseId?: string }>(r: T): T => ({ ...r, courseId: recordCourseId(r) });
  data.activeEnrollments = Object.fromEntries(Object.entries(data.activeEnrollments).map(([key, ref]) => [key, attach(ref)]));
  data.manualEvents = data.manualEvents.map(attach);
  data.tasks = data.tasks.map(attach);
  data.resources = data.resources.map(attach);
  data.manualTutorials = data.manualTutorials.map(attach);
  data.teachingAssistantships = data.teachingAssistantships.map(attach);
  data.gradeHistory = data.gradeHistory.map(h => ({ ...attach(h), config: { ...h.config, courseId: recordCourseId(h) } }));
  return data;
}

export function validateAcademicBackup(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw);
    const data = parsed.data || parsed;
    if (!object(data) || (!data.approvedCourses && !data.inProgressCourses)) return false;
    if (data.approvedCourses !== undefined && (!object(data.approvedCourses) || !Object.values(data.approvedCourses).every((r: any) => object(r) && text(r.sigla) && (r.approvedAt === undefined || text(r.approvedAt)) && (r.grade === undefined || finite(r.grade))))) return false;
    if (data.inProgressCourses !== undefined && (!object(data.inProgressCourses) || !Object.entries(data.inProgressCourses).every(([key, c]) => validConfig(c) && (c.sigla === key || (c.courseId === key && key.startsWith('external:')))))) return false;
    if (data.externalCourses !== undefined && (!object(data.externalCourses) || !Object.entries(data.externalCourses).every(([key, c]) => object(c) && c.id === key && key.startsWith('external:') && text(c.sigla) && !!c.sigla.trim() && text(c.nombre) && !!c.nombre.trim() && text(c.contextId) && !!c.contextId && ['manual', 'siga'].includes(c.source) && (c.source !== 'siga' || (text(c.sigaSigla) && !!c.sigaSigla.trim())) && (c.program === undefined || text(c.program)) && (c.institution === undefined || text(c.institution)) && validCredits(c.creditsSct)))) return false;
    if (data.inProgressCourses && !Object.entries(data.inProgressCourses).every(([key, c]: [string, any]) => !key.startsWith('external:') || (data.externalCourses?.[key]?.sigla === c.sigla && c.courseId === key))) return false;
    if (data.milestones !== undefined && (!Array.isArray(data.milestones) || !data.milestones.every((m: any) => object(m) && text(m.id) && text(m.title) && typeof m.completed === 'boolean'))) return false;
    if (data.organizer !== undefined && !validateOrganizer(data.organizer)) return false;
    if (data.organizer && !Object.entries(data.organizer.activeEnrollments).every(([sigla, ref]: [string, any]) => data.inProgressCourses?.[sigla] && ref.period === data.organizer.activePeriod)) return false;
    if (data.curriculum !== undefined) {
      const c = data.curriculum;
      if (!object(c) || !text(c.codigo_plan) || !text(c.carrera) || !text(c.plan) || !object(c.areas) || !object(c.escala_notas) || !finite(c.escala_notas.aprobacion) || !Array.isArray(c.ramos) || !c.ramos.every((r: any) => object(r) && text(r.sigla) && text(r.nombre) && text(r.area) && finite(r.semestre) && Array.isArray(r.prerrequisitos) && r.prerrequisitos.every(text))) return false;
    }
    return true;
  } catch { return false; }
}

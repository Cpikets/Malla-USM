import type { CurriculumPlan, EnrolledCourseConfig, ExternalCourse } from '../types/academic';
import type { AcademicOrganizerData, CourseContext } from '../types/organizer';
import { getAcademicContextId } from './academicOrganizer';
import { legacyCourseId } from './courseIdentity';

/** Preserves enrollment, metadata, block and evaluation IDs. No random migration IDs. */
export function migrateAcademicIdentity<T extends { activePlanId: string; curriculum: CurriculumPlan; organizer: AcademicOrganizerData; inProgressCourses: Record<string, EnrolledCourseConfig>; externalCourses?: Record<string, ExternalCourse> }>(state: T): T & { externalCourses: Record<string, ExternalCourse> } {
  const externalCourses = { ...state.externalCourses };
  const contextId = getAcademicContextId(state);
  const renames = new Map<string, string>();
  const inProgressCourses: Record<string, EnrolledCourseConfig> = {};
  for (const [key, config] of Object.entries(state.inProgressCourses)) {
    const ref = state.organizer.activeEnrollments[key];
    const origin = ref?.contextId || contextId;
    if (!externalCourses[key] && !state.curriculum.ramos.some(r => r.sigla.toUpperCase() === key.toUpperCase())) {
      const id = key.startsWith('external:') ? key : `external:legacy:${encodeURIComponent(origin)}:${encodeURIComponent(key)}`;
      externalCourses[id] = { id, sigla: config.sigla, sigaSigla: config.sigla, nombre: config.customName || ref?.courseName || config.sigla, source: 'siga', contextId: origin, ...(config.customCreditsSct !== undefined ? { creditsSct: config.customCreditsSct } : {}) };
      renames.set(key, id);
    }
    const nextKey = renames.get(key) || key;
    inProgressCourses[nextKey] = { ...config, courseId: externalCourses[nextKey]?.id || config.courseId || legacyCourseId(origin, config.sigla) };
  }
  const match = (r: CourseContext): CourseContext => {
    const migrated = [...renames].find(([old]) => old === r.sigla && externalCourses[renames.get(old)!]?.contextId === r.contextId);
    return { ...r, courseId: migrated ? renames.get(migrated[0])! : r.courseId || legacyCourseId(r.contextId, r.sigla) };
  };
  const organizer = { ...state.organizer,
    activeEnrollments: Object.fromEntries(Object.entries(state.organizer.activeEnrollments).map(([key, ref]) => [renames.get(key) || key, { ...ref, ...match(ref) }])),
    manualEvents: state.organizer.manualEvents.map(r => ({ ...r, ...match(r) })),
    tasks: state.organizer.tasks.map(r => ({ ...r, ...match(r) })),
    resources: state.organizer.resources.map(r => ({ ...r, ...match(r) })),
    manualTutorials: state.organizer.manualTutorials.map(r => ({ ...r, ...match(r) })),
    teachingAssistantships: state.organizer.teachingAssistantships.map(r => ({ ...r, ...match(r) })),
    gradeHistory: state.organizer.gradeHistory.map(r => ({ ...r, ...match(r), config: { ...r.config, courseId: match(r).courseId } })),
  };
  return { ...state, inProgressCourses, externalCourses, organizer };
}

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  CurriculumPlan,
  ApprovedCourseRecord,
  EnrolledCourseConfig,
  GraduationMilestone,
  CourseStatusDetail,
  AcademicStatistics,
  CourseSolveResult,
  SubFormulaCourseSolveResult,
  PlannerViewMode,
  MoveCourseResult,
  Course,
  ExternalCourse,
} from '@/shared/types/academic';
import {
  planFastestGraduation,
  GraduationPlanResult,
  normalizeCourseSigla,
  resolveAllPlanConflicts,
} from '@/curricula/planner/criticalPathPlanner';
import ici2014Data from '@/curricula/careers/ici-2014.json';
import {
  createSmartCourseConfig,
  DEFAULT_GRADUATION_MILESTONES,
  createInf292ExampleScenario,
  ensureFormulaConfig,
} from '@/wolfram-solver/templates/defaultTemplates';
import { calculateCurriculumGraph } from '@/curricula/prerequisites/graphUnlock';
import { solveCourseStatus } from '@/wolfram-solver/engine/gradeSolver';
import { solveSubFormulaCourse } from '@/wolfram-solver/engine/subFormulaSolver';
import { sigaService, getCurrentAcademicSemester } from '@/curricula/services/sigaService';
import { curriculumService } from '@/curricula/services/curriculumService';
import type { AcademicOrganizerData, AcademicTask, CourseResource, ManualAcademicEvent, TeachingAssistantship } from '@/shared/types/organizer';
import { canonicalEvaluation, createEmptyOrganizer, getCalendarEvents, getAcademicContextId, getCanonicalEvaluations, getCourseContext, isAcademicPeriod, isCivilDate, newOrganizerId, reconcileOrganizer, safeWebUrl, validTutorialSlots } from '@/shared/lib/academicOrganizer';
import { validateAcademicBackup, migrateOrganizer } from '@/shared/lib/organizerBackup';
import { externalFingerprint, normalizeCourseKey, validCredits, recordCourseId } from '@/shared/lib/courseIdentity';
import { migrateAcademicIdentity } from '@/shared/lib/academicIdentityMigration';
import { createDefaultFormulaConfig, syncGroupsFromFormula } from '@/wolfram-solver/templates/defaultTemplates';

export interface EnrollCourseOptions {
  customName?: string;
  customCreditsSct?: number;
  selectedParallel?: string;
}

export interface AcademicStoreState {
  externalCourses: Record<string, ExternalCourse>;
  registerExternalCourse: (input: Omit<ExternalCourse, 'id' | 'contextId'>) => string | null;
  organizer: AcademicOrganizerData;
  setAcademicPeriod: (period: string) => void;
  addManualEvent: (input: Omit<ManualAcademicEvent, 'id'>) => boolean;
  deleteCalendarEvent: (id: string) => void;
  addAcademicTask: (input: Omit<AcademicTask, 'id' | 'completed'>) => boolean;
  completeAcademicTask: (id: string) => void;
  addCourseResource: (input: Omit<CourseResource, 'id'>) => boolean;
  setEvaluationMetadata: (sigla: string, blockId: string, evaluationId: string, date: string | null, description: string) => boolean;
  addManualTutorial: (input: { sigla: string; period: string; contextId?: string; day: number; blocks: number[] }) => boolean;
  changeTeachingSlots: (id: string, context: string, period: string, slots: TeachingAssistantship['slots'] | null) => boolean;
  addTeachingAssistantship: (input: Omit<TeachingAssistantship, 'id'>) => boolean;
  // Curriculum configuration
  curriculum: CurriculumPlan;
  activePlanId: string;
  selectedCourseSigla: string | null;

  // Persisted academic states
  approvedCourses: Record<string, ApprovedCourseRecord>;
  inProgressCourses: Record<string, EnrolledCourseConfig>;
  milestones: GraduationMilestone[];

  // Planner state
  plannerMode: PlannerViewMode;
  plannedSemesterOverrides: Record<string, number>;
  maxCreditsPerSemester: number;
  customMaxSemester: number;

  // Actions
  setSelectedCourse: (sigla: string | null) => void;
  selectCurriculumPlan: (planId: string) => Promise<void>;
  setSelectedParallel: (sigla: string, paralelo: string | undefined) => void;
  setPlannerMode: (mode: PlannerViewMode) => void;
  setMaxCreditsPerSemester: (credits: number) => void;
  setCustomMaxSemester: (sem: number) => void;
  movePlannedCourse: (
    sigla: string,
    targetSemester: number,
    cascadePush?: boolean
  ) => MoveCourseResult;
  resolvePlanConflicts: () => void;
  resetPlannedSemesters: () => void;
  applyAutoCriticalPathPlan: (maxCreditsSct?: number) => GraduationPlanResult;
  toggleCourseApproval: (sigla: string, grade?: number) => void;
  toggleSemesterApproval: (semesterNumber: number) => void;
  setCourseGrade: (sigla: string, grade: number) => void;
  enrollCourse: (sigla: string, options?: EnrollCourseOptions) => void;
  unenrollCourse: (sigla: string) => void;
  loadInf292Example: () => void;
  setEvaluationScore: (
    sigla: string,
    groupId: string,
    evalId: string,
    score: number | null
  ) => void;
  setSubFormulaEvaluationScore: (
    sigla: string,
    blockId: string,
    evalId: string,
    score: number | null
  ) => void;
  setRecoveryScore: (sigla: string, groupId: string, score: number | null) => void;
  updateCourseFormula: (
    sigla: string,
    updater: (config: EnrolledCourseConfig) => EnrolledCourseConfig
  ) => void;
  toggleMilestone: (id: string) => void;
  resetToTemplate: (sigla: string) => void;
  importJSON: (data: string) => boolean;
  exportJSON: () => string;
  resetAll: () => void;

  // Reactive Selectors / Getters
  getCoursesStatus: () => Record<string, CourseStatusDetail>;
  getStatistics: () => AcademicStatistics;
  getCourseSolveResult: (sigla: string) => CourseSolveResult | null;
  getSubFormulaSolveResult: (sigla: string) => SubFormulaCourseSolveResult | null;
}

const getSafeStorage = () => {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  const memoryStore = new Map<string, string>();
  return {
    getItem: (key: string) => memoryStore.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memoryStore.set(key, value);
    },
    removeItem: (key: string) => {
      memoryStore.delete(key);
    },
  };
};

export const useAcademicStore = create<AcademicStoreState>()(
  persist(
    (rawSet, get) => {
      const set = (patch: Partial<AcademicStoreState>) => rawSet(before => ({
        ...patch,
        organizer: reconcileOrganizer(before, { ...before, ...patch }),
      }));
      function notifyRemoval(id: string) {
        const event = getCalendarEvents(get()).find(e => e.id === id);
        if (event && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new CustomEvent('meta55-remove-calendar-event',{detail:event}));
      }
      const archiveReplacedConfiguration = (sigla: string, preserveMetadata = false) => {
        const { organizer, inProgressCourses } = get();
        const ref = organizer.activeEnrollments[sigla];
        if (!ref || !inProgressCourses[sigla]) return organizer;
        const id = newOrganizerId();
        const snapshot = { ...ref, id, archivedAt: new Date().toISOString(), config: JSON.parse(JSON.stringify(inProgressCourses[sigla])), evaluationMetadata: organizer.evaluationMetadata.filter(m => m.enrollmentId === ref.id).map(m => ({ ...m, enrollmentId: id })) };
        return { ...organizer, gradeHistory: [...organizer.gradeHistory, snapshot], evaluationMetadata: preserveMetadata ? organizer.evaluationMetadata : organizer.evaluationMetadata.filter(m => m.enrollmentId !== ref.id) };
      };
      return ({
      externalCourses: {},
      registerExternalCourse: (input) => {
        if (!input.sigla.trim() || !input.nombre.trim() || !validCredits(input.creditsSct) || !['siga', 'manual'].includes(input.source)) return null;
        if (input.source === 'siga' && !input.sigaSigla?.trim()) return null;
        const state = get();
        const data = { ...input, sigla: input.sigla.trim().toUpperCase(), nombre: input.nombre.trim(), contextId: getAcademicContextId(state), program: input.program?.trim() || undefined, institution: input.institution?.trim() || undefined };
        const duplicate = Object.values(state.externalCourses).find(c => externalFingerprint(c) === externalFingerprint(data));
        const id = duplicate?.id || `external:${newOrganizerId()}`;
        set({ externalCourses: { ...state.externalCourses, [id]: duplicate || { ...data, id } } });
        get().enrollCourse(id);
        return id;
      },
      organizer: createEmptyOrganizer(getCurrentAcademicSemester()),
      setAcademicPeriod: (period) => {
        if (!isAcademicPeriod(period) || period === get().organizer.activePeriod) return;
        const state = get();
        const courses = { ...state.inProgressCourses };
        const refs = { ...state.organizer.activeEnrollments };
        for (const sigla of Object.keys(courses)) {
          const identity = getCourseContext(state, sigla);
          const previous = [...state.organizer.gradeHistory].reverse().find(h => recordCourseId(h) === identity.courseId && h.period === period && h.contextId === identity.contextId);
          if (previous) {
            courses[sigla] = JSON.parse(JSON.stringify(previous.config));
            refs[sigla] = { id: previous.id, courseId: previous.courseId, contextId: previous.contextId, period, sigla: previous.sigla, courseName: previous.courseName, ...(previous.example ? { example: true } : {}) };
          }
        }
        set({ inProgressCourses: courses, organizer: { ...state.organizer, activePeriod: period, activeEnrollments: refs } });
      },
      addManualEvent: (input) => {
        const context = getCourseContext(get(), input.courseId?.startsWith('external:') ? input.courseId : input.sigla);
        if (input.courseId && input.courseId !== context.courseId) return false;
        if (input.contextId !== context.contextId || !input.title.trim() || !isCivilDate(input.date) || !isAcademicPeriod(input.period) || !['certamen', 'control', 'tarea', 'proyecto', 'presentacion', 'personalizado'].includes(input.type)) return false;
        set({ organizer: { ...get().organizer, manualEvents: [...get().organizer.manualEvents, { ...input, ...context, title: input.title.trim(), id: newOrganizerId() }] } });
        return true;
      },
      deleteCalendarEvent: (id) => {
        notifyRemoval(id);
        const organizer = get().organizer;
        set({ organizer: { ...organizer, manualEvents: organizer.manualEvents.filter(e => e.id !== id), evaluationMetadata: organizer.evaluationMetadata.map(m => m.id === id ? { ...m, date: null } : m) } });
      },
      addAcademicTask: (input) => {
        const context = getCourseContext(get(), input.courseId?.startsWith('external:') ? input.courseId : input.sigla);
        if (input.courseId && input.courseId !== context.courseId) return false;
        if (input.contextId !== context.contextId || !input.title.trim() || !isCivilDate(input.dueDate) || !isAcademicPeriod(input.period)) return false;
        set({ organizer: { ...get().organizer, tasks: [...get().organizer.tasks, { ...input, ...context, title: input.title.trim(), id: newOrganizerId(), completed: false }] } });
        return true;
      },
      completeAcademicTask: (id) => set({ organizer: { ...get().organizer, tasks: get().organizer.tasks.map(t => t.id === id ? { ...t, completed: true } : t) } }),
      addCourseResource: (input) => {
        const context = getCourseContext(get(), input.courseId?.startsWith('external:') ? input.courseId : input.sigla);
        if (input.courseId && input.courseId !== context.courseId) return false;
        if (input.contextId !== context.contextId || !input.title.trim() || !safeWebUrl(input.url)) return false;
        set({ organizer: { ...get().organizer, resources: [...get().organizer.resources, { ...input, ...context, title: input.title.trim(), url: new URL(input.url).href, id: newOrganizerId() }] } });
        return true;
      },
      setEvaluationMetadata: (sigla, blockId, evaluationId, date, description) => {
        const norm = normalizeCourseKey(sigla);
        const state = get();
        const ref = state.organizer.activeEnrollments[norm];
        const config = state.inProgressCourses[norm];
        if (!ref || ref.example || !config || (date !== null && !isCivilDate(date))) return false;
        const ev = canonicalEvaluation(config, blockId, evaluationId);
        if (!ev) return false;
        const previous = state.organizer.evaluationMetadata.find(m => m.enrollmentId === ref.id && m.blockId === ev.blockId && m.evaluationId === ev.evaluationId);
        if (date === null && previous) notifyRemoval(previous.id);
        const metadata = { id: previous?.id || newOrganizerId(), enrollmentId: ref.id, blockId: ev.blockId, evaluationId: ev.evaluationId, date, description };
        set({ organizer: { ...state.organizer, evaluationMetadata: [...state.organizer.evaluationMetadata.filter(m => m.id !== metadata.id), metadata] } });
        return true;
      },
      addManualTutorial: (input) => {
        const state = get();
        const sigla = normalizeCourseKey(input.sigla);
        const ref = state.organizer.activeEnrollments[sigla];
        const contextId = input.contextId || getAcademicContextId(state);
        if (!ref || !state.inProgressCourses[sigla] || !isAcademicPeriod(input.period) || input.period !== state.organizer.activePeriod || !validTutorialSlots(input.day, input.blocks)) return false;
        const blocks = [...new Set(input.blocks)].sort((a, b) => a - b);
        const duplicates = state.organizer.manualTutorials.filter(t => t.enrollmentId === ref.id && t.contextId === contextId && t.period === input.period && t.day === input.day);
        const newBlocks = blocks.filter(b => !duplicates.some(t => t.blocks.includes(b)));
        if (!newBlocks.length) return false;
        set({ organizer: { ...state.organizer, manualTutorials: [...state.organizer.manualTutorials, { ...ref, id: newOrganizerId(), enrollmentId: ref.id, contextId, day: input.day, blocks: newBlocks }] } });
        return true;
      },
      changeTeachingSlots: (id, context, period, slots) => {
        const { organizer } = get();
        const activity = organizer.teachingAssistantships.find(a => a.id === id && a.contextId === context && a.period === period);
        if (!activity || (slots && (!slots.length || slots.some(s => !validTutorialSlots(s.day, s.blocks))))) return false;
        const normalize = (input: TeachingAssistantship['slots']) => [...new Set(input.map(s => s.day))].sort((a,b) => a-b).map(day => ({
          day, blocks: [...new Set(input.filter(s => s.day === day).flatMap(s => s.blocks))].sort((a,b) => a-b)
        }));
        if (slots) {
          slots = normalize(slots);
          if (organizer.teachingAssistantships.some(a => a !== activity && a.period === period && a.contextId === context && recordCourseId(a) === recordCourseId(activity) && JSON.stringify(normalize(a.slots)) === JSON.stringify(slots))) return false;
        }
        const teachingAssistantships = organizer.teachingAssistantships.flatMap(a =>
          a !== activity ? [a] : slots ? [{ ...a, slots }] : []);
        set({ organizer: { ...organizer, teachingAssistantships } });
        return true;
      },
      addTeachingAssistantship: (input) => {
        const state = get();
        if (!input.sigla.trim() || !input.courseName.trim() || !input.contextId || !isAcademicPeriod(input.period)) return false;
        if (!Array.isArray(input.slots) || input.slots.length === 0 || input.slots.some(slot => !validTutorialSlots(slot.day, slot.blocks))) return false;
        const normalized = normalizeCourseKey(input.sigla);
        const external = input.courseId ? state.externalCourses[input.courseId] : undefined;
        const curriculumCourse = state.curriculum.ramos.find(course => normalizeCourseKey(course.sigla) === normalized);
        if (!external && !curriculumCourse) return false;
        if (external && input.courseId !== external.id) return false;
        const approved = Object.keys(state.approvedCourses).some(sigla => normalizeCourseKey(sigla) === normalized);
        const historical = state.organizer.gradeHistory.some(entry => !entry.example && normalizeCourseKey(entry.sigla) === normalized && entry.period !== input.period);
        if (input.evidence === 'approved' && !approved) return false;
        if (input.evidence === 'history' && !historical) return false;
        const candidateCourseId = input.courseId || recordCourseId({ contextId: input.contextId, sigla: normalized });
        const duplicate = state.organizer.teachingAssistantships.some(entry => entry.period === input.period && entry.contextId === input.contextId && (entry.courseId || recordCourseId(entry)) === candidateCourseId && normalizeCourseKey(entry.sigla) === normalized && JSON.stringify(entry.slots) === JSON.stringify(input.slots));
        if (duplicate) return false;
        const slots = input.slots.map(slot => ({ day: slot.day, blocks: [...new Set(slot.blocks)].sort((a, b) => a - b) }));
        const courseId = candidateCourseId;
        set({ organizer: { ...state.organizer, teachingAssistantships: [...state.organizer.teachingAssistantships, { ...input, id: newOrganizerId(), courseId, sigla: input.sigla.trim().toUpperCase(), courseName: input.courseName.trim(), slots }] } });
        return true;
      },
      curriculum: {
        ...(ici2014Data as CurriculumPlan),
        sede: 'Casa Central Valparaíso',
        jornada: 'Diurna',
        semestres_totales: 11,
      },
      activePlanId: '7313-2014',
      selectedCourseSigla: null,
      approvedCourses: {},
      inProgressCourses: {},
      milestones: DEFAULT_GRADUATION_MILESTONES,
      plannerMode: 'official' as PlannerViewMode,
      plannedSemesterOverrides: {},
      maxCreditsPerSemester: 30,
      customMaxSemester: 11,

      setSelectedCourse: (sigla: string | null) => {
        set({ selectedCourseSigla: sigla });
      },

      selectCurriculumPlan: async (planId: string) => {
        const plan = await curriculumService.getCurriculum(planId);
        set({
          activePlanId: planId,
          curriculum: plan,
          selectedCourseSigla: null,
          customMaxSemester: Math.max(plan.semestres_totales || 11, Number(get().customMaxSemester) || 11),
        });
      },

      setPlannerMode: (mode: PlannerViewMode) => {
        set({ plannerMode: mode });
      },

      setMaxCreditsPerSemester: (credits: number) => {
        const clamped = Math.max(10, Math.min(60, Number(credits) || 30));
        set({ maxCreditsPerSemester: clamped });
      },

      setCustomMaxSemester: (sem: number) => {
        const clamped = Math.max(1, Math.floor(sem));
        set({ customMaxSemester: clamped });
      },

      movePlannedCourse: (
        sigla: string,
        targetSemester: number,
        cascadePush: boolean = false
      ): MoveCourseResult => {
        const targetSem = Math.max(1, Math.floor(targetSemester));
        const norm = normalizeCourseSigla(sigla);
        const { curriculum, approvedCourses, plannedSemesterOverrides, customMaxSemester } = get();
        const ramos = curriculum.ramos || [];

        const targetCourse = ramos.find(
          (r) => normalizeCourseSigla(r.sigla) === norm || r.sigla.toUpperCase() === norm
        );

        if (!targetCourse) {
          return {
            success: false,
            reason: `No se encontró la asignatura con sigla ${sigla} en la malla activa.`,
          };
        }

        const isApproved = (s: string) => {
          const sNorm = normalizeCourseSigla(s);
          return Object.keys(approvedCourses).some((k) => normalizeCourseSigla(k) === sNorm);
        };

        const getEffectiveSemester = (c: Course, overrides: Record<string, number>) => {
          return (
            overrides[c.sigla] ??
            overrides[normalizeCourseSigla(c.sigla)] ??
            c.semestre
          );
        };

        // En modo libre de planificación: siempre permitimos colocar el ramo en targetSemester sin bloqueo rígido.
        const newOverrides: Record<string, number> = { ...plannedSemesterOverrides };
        newOverrides[targetCourse.sigla] = targetSem;

        const pushedList: string[] = [];
        if (cascadePush) {
          const queue: Array<{ sigla: string; minSem: number }> = [
            { sigla: targetCourse.sigla, minSem: targetSem + 1 },
          ];
          const visited = new Set<string>();

          while (queue.length > 0) {
            const { sigla: currSigla, minSem } = queue.shift()!;
            const currNorm = normalizeCourseSigla(currSigla);
            if (visited.has(currNorm)) continue;
            visited.add(currNorm);

            for (const depCourse of ramos) {
              if (isApproved(depCourse.sigla)) continue;

              const dependsOnCurr =
                depCourse.prerrequisitos.some(
                  (p) => normalizeCourseSigla(p) === currNorm
                ) ||
                (Array.isArray(depCourse.requisitos_dnf) &&
                  depCourse.requisitos_dnf.some((clause) =>
                    clause.some((r) => normalizeCourseSigla(r.sigla) === currNorm)
                  ));

              if (dependsOnCurr) {
                const currentDepSem = getEffectiveSemester(depCourse, newOverrides);
                if (currentDepSem < minSem) {
                  newOverrides[depCourse.sigla] = minSem;
                  pushedList.push(`${depCourse.sigla} -> Semestre ${minSem}`);
                  queue.push({ sigla: depCourse.sigla, minSem: minSem + 1 });
                }
              }
            }
          }
        }

        let maxSem = Math.max(Number(customMaxSemester) || 11, targetSem);
        for (const s of Object.values(newOverrides)) {
          if (s > maxSem) maxSem = s;
        }

        set({
          plannedSemesterOverrides: newOverrides,
          customMaxSemester: maxSem,
        });

        return {
          success: true,
          pushedCourses: pushedList.length > 0 ? pushedList : undefined,
        };
      },

      resolvePlanConflicts: () => {
        const { curriculum, approvedCourses, plannedSemesterOverrides, customMaxSemester } = get();
        const approvedSiglas = new Set(Object.keys(approvedCourses));
        const sanitized = resolveAllPlanConflicts(
          curriculum.ramos || [],
          approvedSiglas,
          plannedSemesterOverrides
        );

        let maxSem = Number(customMaxSemester) || 11;
        for (const s of Object.values(sanitized)) {
          if (s > maxSem) maxSem = s;
        }

        set({
          plannedSemesterOverrides: sanitized,
          customMaxSemester: maxSem,
        });
      },

      resetPlannedSemesters: () => {
        const defaultTotal = get().curriculum.semestres_totales || 11;
        set({
          plannedSemesterOverrides: {},
          customMaxSemester: defaultTotal,
        });
      },

      applyAutoCriticalPathPlan: (maxCreditsSct?: number): GraduationPlanResult => {
        const {
          curriculum,
          approvedCourses,
          inProgressCourses,
          maxCreditsPerSemester,
        } = get();
        const credits = maxCreditsSct ?? maxCreditsPerSemester ?? 30;
        const approvedSiglas = new Set(Object.keys(approvedCourses));
        const inProgressSiglas = new Set(Object.keys(inProgressCourses));

        const result = planFastestGraduation(
          curriculum.ramos,
          approvedSiglas,
          inProgressSiglas,
          credits
        );

        set({
          plannedSemesterOverrides: result.plannedSemesterOverrides,
          customMaxSemester: Math.max(
            curriculum.semestres_totales || 11,
            result.totalSemesters
          ),
          plannerMode: 'planned',
        });

        return result;
      },

      setSelectedParallel: (sigla: string, paralelo: string | undefined) => {
        const norm = normalizeCourseKey(sigla);
        const current = get().inProgressCourses[norm];
        if (!current) return;
        set({
          inProgressCourses: {
            ...get().inProgressCourses,
            [norm]: {
              ...current,
              selectedParallel: paralelo,
            },
          },
        });
      },

      toggleCourseApproval: (sigla: string, grade?: number) => {
        const norm = normalizeCourseKey(sigla);
        if (get().externalCourses[norm] || norm.startsWith('external:')) return;
        const currentApproved = { ...get().approvedCourses };
        const currentInProgress = { ...get().inProgressCourses };

        if (currentApproved[norm]) {
          // If already approved, unapprove
          delete currentApproved[norm];
          set({ approvedCourses: currentApproved });
        } else {
          // Approve course
          currentApproved[norm] = {
            sigla: norm,
            grade: grade !== undefined ? Number(grade) : undefined,
            approvedAt: new Date().toISOString(),
            semester: getCurrentAcademicSemester(),
          };
          // Remove from in-progress if it was currently enrolled
          if (currentInProgress[norm]) {
            delete currentInProgress[norm];
          }
          set({
            approvedCourses: currentApproved,
            inProgressCourses: currentInProgress,
          });
        }
      },

      toggleSemesterApproval: (semesterNumber: number) => {
        const semCourses = (get().curriculum.ramos || []).filter(
          (r) => r.semestre === semesterNumber
        );
        if (semCourses.length === 0) return;

        const currentApproved = { ...get().approvedCourses };
        const currentInProgress = { ...get().inProgressCourses };
        const allApproved = semCourses.every(
          (r) => !!currentApproved[r.sigla.trim().toUpperCase()]
        );

        const now = new Date().toISOString();
        const currentSem = getCurrentAcademicSemester();
        for (const r of semCourses) {
          const norm = r.sigla.trim().toUpperCase();
          if (allApproved) {
            delete currentApproved[norm];
          } else {
            if (!currentApproved[norm]) {
              currentApproved[norm] = {
                sigla: norm,
                approvedAt: now,
                semester: currentSem,
              };
            }
            if (currentInProgress[norm]) {
              delete currentInProgress[norm];
            }
          }
        }

        set({
          approvedCourses: currentApproved,
          inProgressCourses: currentInProgress,
        });
      },

      setCourseGrade: (sigla: string, grade: number) => {
        const norm = normalizeCourseKey(sigla);
        const currentApproved = { ...get().approvedCourses };
        if (currentApproved[norm]) {
          currentApproved[norm] = {
            ...currentApproved[norm],
            grade: Number(grade),
            semester: currentApproved[norm].semester || getCurrentAcademicSemester(),
          };
          set({ approvedCourses: currentApproved });
        }
      },

      enrollCourse: (sigla: string, options?: EnrollCourseOptions) => {
        const norm = normalizeCourseKey(sigla);
        const external = get().externalCourses[norm];
        if (norm.startsWith('external:') && !external) return;
        if (!external && !get().curriculum.ramos.some(r => r.sigla.toUpperCase() === norm)) {
          const key = get().registerExternalCourse({ sigla: norm, sigaSigla: norm, nombre: options?.customName || norm, source: 'siga', creditsSct: options?.customCreditsSct });
          if (key && options) get().enrollCourse(key, options);
          return;
        }
        const currentInProgress = { ...get().inProgressCourses };
        const currentApproved = { ...get().approvedCourses };
        const courseFromMalla =
          get().curriculum.ramos.find((r) => r.sigla.toUpperCase() === norm) || null;

        // If course is not enrolled, initialize with SIGA official formula or smart departmental template
        if (!currentInProgress[norm]) {
          currentInProgress[norm] = {
            ...(external ? (() => {
              const template = createDefaultFormulaConfig();
              const formulaConfig = { ...template, source: 'custom' as const, sourceLabel: 'Plantilla editable de inicio; configura las ponderaciones de tu ramo' };
              return { sigla: external.sigla, courseId: external.id, customName: external.nombre, customCreditsSct: external.creditsSct, groups: syncGroupsFromFormula(formulaConfig), formulaConfig };
            })() : { ...createSmartCourseConfig(norm, courseFromMalla), courseId: getCourseContext(get(), norm).courseId }),
            ...(options?.customName ? { customName: options.customName } : {}),
            ...(options?.customCreditsSct !== undefined
              ? { customCreditsSct: options.customCreditsSct }
              : {}),
            ...(options?.selectedParallel
              ? { selectedParallel: options.selectedParallel }
              : {}),
          };
        } else if (options) {
          currentInProgress[norm] = {
            ...currentInProgress[norm],
            ...(options.customName ? { customName: options.customName } : {}),
            ...(options.customCreditsSct !== undefined
              ? { customCreditsSct: options.customCreditsSct }
              : {}),
            ...(options.selectedParallel !== undefined
              ? { selectedParallel: options.selectedParallel }
              : {}),
          };
        }

        // If it was marked as approved, un-approve it because it is being taken now
        if (!external && currentApproved[norm]) {
          delete currentApproved[norm];
        }

        set({
          inProgressCourses: currentInProgress,
          approvedCourses: currentApproved,
          selectedCourseSigla: norm,
        });
      },

      unenrollCourse: (sigla: string) => {
        const norm = normalizeCourseKey(sigla);
        const currentInProgress = { ...get().inProgressCourses };
        if (currentInProgress[norm]) {
          delete currentInProgress[norm];
          const newSelected =
            get().selectedCourseSigla === norm ? null : get().selectedCourseSigla;
          set({
            inProgressCourses: currentInProgress,
            selectedCourseSigla: newSelected,
          });
        }
      },

      loadInf292Example: () => {
        const norm = 'INF-292';
        const currentInProgress = { ...get().inProgressCourses };
        const currentApproved = { ...get().approvedCourses };

        delete currentApproved[norm];
        currentInProgress[norm] = createInf292ExampleScenario();

        const exampleOrganizer = archiveReplacedConfiguration(norm);
        const exampleRef = exampleOrganizer.activeEnrollments[norm] || { ...getCourseContext(get(), norm), id: newOrganizerId(), period: exampleOrganizer.activePeriod };
        set({
          organizer: { ...exampleOrganizer, activeEnrollments: { ...exampleOrganizer.activeEnrollments, [norm]: { ...exampleRef, example: true } } },
          inProgressCourses: currentInProgress,
          approvedCourses: currentApproved,
          selectedCourseSigla: norm,
        });
      },

      setEvaluationScore: (
        sigla: string,
        groupId: string,
        evalId: string,
        score: number | null
      ) => {
        const norm = normalizeCourseKey(sigla);
        const course = get().inProgressCourses[norm];
        if (!course) return;

        const parsedScore = score !== null && !isNaN(score) ? Number(score) : null;

        const updatedGroups = course.groups.map((group) => {
          if (group.id !== groupId) return group;
          return {
            ...group,
            evaluations: group.evaluations.map((ev) => {
              if (ev.id !== evalId) return ev;
              return {
                ...ev,
                score: parsedScore,
              };
            }),
          };
        });

        let updatedFormula = course.formulaConfig;
        if (course.formulaConfig) {
          updatedFormula = {
            ...course.formulaConfig,
            subFormulas: course.formulaConfig.subFormulas.map((b) => {
              if (b.id !== groupId && b.code.toLowerCase() !== groupId.toLowerCase()) {
                return b;
              }
              return {
                ...b,
                evaluations: b.evaluations.map((ev) => {
                  if (ev.id !== evalId) return ev;
                  return { ...ev, score: parsedScore };
                }),
              };
            }),
          };
        }

        set({
          inProgressCourses: {
            ...get().inProgressCourses,
            [norm]: {
              ...course,
              groups: updatedGroups,
              formulaConfig: updatedFormula,
            },
          },
        });
      },

      setSubFormulaEvaluationScore: (
        sigla: string,
        blockId: string,
        evalId: string,
        score: number | null
      ) => {
        const norm = normalizeCourseKey(sigla);
        const baseCourse = get().inProgressCourses[norm];
        if (!baseCourse) return;

        const course = baseCourse.formulaConfig
          ? baseCourse
          : { ...baseCourse, formulaConfig: ensureFormulaConfig(baseCourse) };

        const parsedScore = score !== null && !isNaN(score) ? Number(score) : null;

        let updatedFormula = course.formulaConfig;
        if (updatedFormula) {
          updatedFormula = {
            ...updatedFormula,
            subFormulas: updatedFormula.subFormulas.map((b) => {
              if (b.id !== blockId && b.code.toLowerCase() !== blockId.toLowerCase()) {
                return b;
              }
              return {
                ...b,
                evaluations: b.evaluations.map((ev) => {
                  if (ev.id !== evalId) return ev;
                  return { ...ev, score: parsedScore };
                }),
              };
            }),
          };
        }

        const updatedGroups = (course.groups || []).map((group) => {
          if (group.id !== blockId && group.id.toLowerCase() !== blockId.toLowerCase()) {
            return group;
          }
          return {
            ...group,
            evaluations: group.evaluations.map((ev) => {
              if (ev.id !== evalId) return ev;
              return { ...ev, score: parsedScore };
            }),
          };
        });

        set({
          inProgressCourses: {
            ...get().inProgressCourses,
            [norm]: {
              ...course,
              groups: updatedGroups,
              formulaConfig: updatedFormula,
            },
          },
        });
      },

      setRecoveryScore: (sigla: string, groupId: string, score: number | null) => {
        const norm = normalizeCourseKey(sigla);
        const course = get().inProgressCourses[norm];
        if (!course) return;

        const updatedGroups = course.groups.map((group) => {
          if (group.id !== groupId) return group;
          return {
            ...group,
            recoveryGrade: score !== null && !isNaN(score) ? Number(score) : null,
          };
        });

        set({
          inProgressCourses: {
            ...get().inProgressCourses,
            [norm]: {
              ...course,
              groups: updatedGroups,
            },
          },
        });
      },

      updateCourseFormula: (
        sigla: string,
        updater: (config: EnrolledCourseConfig) => EnrolledCourseConfig
      ) => {
        const norm = normalizeCourseKey(sigla);
        const current = get().inProgressCourses[norm];
        if (!current) return;

        const updated = updater(JSON.parse(JSON.stringify(current)));
        const identityChanged = JSON.stringify(getCanonicalEvaluations(current)) !== JSON.stringify(getCanonicalEvaluations(updated));
        set({
          ...(identityChanged ? { organizer: archiveReplacedConfiguration(norm, true) } : {}),
          inProgressCourses: {
            ...get().inProgressCourses,
            [norm]: updated,
          },
        });
      },

      toggleMilestone: (id: string) => {
        const currentMilestones = get().milestones.map((m) => {
          if (m.id !== id) return m;
          const nextCompleted = !m.completed;
          return {
            ...m,
            completed: nextCompleted,
            completedAt: nextCompleted ? new Date().toISOString() : undefined,
          };
        });
        set({ milestones: currentMilestones });
      },

      resetToTemplate: (sigla: string) => {
        const norm = normalizeCourseKey(sigla);
        const current = get().inProgressCourses[norm];
        if (current) {
          const courseFromMalla =
            get().curriculum.ramos.find((r) => r.sigla.toUpperCase() === norm) || null;
          const resetOrganizer = archiveReplacedConfiguration(norm);
          const resetRef = resetOrganizer.activeEnrollments[norm];
          set({
            organizer: resetRef ? { ...resetOrganizer, activeEnrollments: { ...resetOrganizer.activeEnrollments, [norm]: { ...resetRef, example: false } } } : resetOrganizer,
            inProgressCourses: {
              ...get().inProgressCourses,
              [norm]: {
                ...(get().externalCourses[norm] ? { ...current, formulaConfig: { ...createDefaultFormulaConfig(), source: 'custom' as const, sourceLabel: 'Plantilla editable de inicio; configura las ponderaciones de tu ramo' }, groups: syncGroupsFromFormula(createDefaultFormulaConfig()) } : createSmartCourseConfig(norm, courseFromMalla)),
                selectedParallel: current.selectedParallel,
                customName: current.customName,
                customCreditsSct: current.customCreditsSct,
              },
            },
          });
        }
      },

      importJSON: (data: string): boolean => {
        if (!validateAcademicBackup(data)) return false;
        const res = sigaService.importBackup(data);
        if (!res.success || !res.data) {
          return false;
        }

        const nextPlanId = res.data.activePlanId || get().activePlanId;
        const defaultTotal = get().curriculum.semestres_totales || 11;
        const source = JSON.parse(data);
        const payload = source.data || source;
        const restoredOrganizer = migrateOrganizer(payload.organizer, getCurrentAcademicSemester());
        const restoredCurriculum = payload.curriculum || get().curriculum;
        const restoredCourses = res.data.inProgressCourses || {};
        const restored = migrateAcademicIdentity({ ...get(), externalCourses: payload.externalCourses || {}, activePlanId: nextPlanId, curriculum: restoredCurriculum, organizer: restoredOrganizer, inProgressCourses: restoredCourses });
        rawSet({
          organizer: reconcileOrganizer(restored, restored),
          externalCourses: restored.externalCourses,
          curriculum: restoredCurriculum,
          selectedCourseSigla: null,
          activePlanId: nextPlanId,
          approvedCourses: res.data.approvedCourses || {},
          inProgressCourses: restored.inProgressCourses,
          milestones:
            Array.isArray(res.data.milestones) && res.data.milestones.length > 0
              ? res.data.milestones
              : DEFAULT_GRADUATION_MILESTONES,
          plannerMode: res.data.plannerMode || 'official',
          plannedSemesterOverrides: res.data.plannedSemesterOverrides || {},
          maxCreditsPerSemester: res.data.maxCreditsPerSemester || 30,
          customMaxSemester: res.data.customMaxSemester || defaultTotal,
        });

        if (!payload.curriculum && res.data.activePlanId && res.data.activePlanId !== get().curriculum.codigo_plan) {
          curriculumService
            .getCurriculum(res.data.activePlanId)
            .then((plan) => {
              const current = useAcademicStore.getState();
              if (current.activePlanId !== res.data!.activePlanId) return;
              useAcademicStore.setState({ curriculum: plan, organizer: reconcileOrganizer(current, { ...current, curriculum: plan }) });
            })
            .catch(() => {
              // Keeps current curriculum if offline
            });
        }

        return true;
      },

      exportJSON: (): string => {
        const original = JSON.parse(sigaService.exportBackup({
          activePlanId: get().activePlanId,
          approvedCourses: get().approvedCourses,
          inProgressCourses: get().inProgressCourses,
          milestones: get().milestones,
          plannerMode: get().plannerMode,
          plannedSemesterOverrides: get().plannedSemesterOverrides,
          maxCreditsPerSemester: get().maxCreditsPerSemester,
          customMaxSemester: get().customMaxSemester,
        }));
        return JSON.stringify({ ...original, version: '1.6.0', data: { ...original.data, externalCourses: get().externalCourses, curriculum: get().curriculum, organizer: get().organizer } }, null, 2);
      },

      resetAll: () => {
        const defaultTotal = get().curriculum.semestres_totales || 11;
        rawSet({
          externalCourses: {},
          organizer: createEmptyOrganizer(getCurrentAcademicSemester()),
          approvedCourses: {},
          inProgressCourses: {},
          selectedCourseSigla: null,
          milestones: DEFAULT_GRADUATION_MILESTONES.map((m) => ({
            ...m,
            completed: false,
            completedAt: undefined,
          })),
          plannerMode: 'official',
          plannedSemesterOverrides: {},
          maxCreditsPerSemester: 30,
          customMaxSemester: defaultTotal,
        });
      },

      // Reactive Computations
      getCoursesStatus: () => {
        const { curriculum, approvedCourses, inProgressCourses } = get();
        const inProgressSiglas = new Set(Object.keys(inProgressCourses));
        return calculateCurriculumGraph(curriculum.ramos, approvedCourses, inProgressSiglas);
      },

      getStatistics: (): AcademicStatistics => {
        const { curriculum, approvedCourses, inProgressCourses } = get();
        const ramos = curriculum.ramos || [];

        let sctTotal = 0;
        let usmTotal = 0;
        let sctApproved = 0;
        let usmApproved = 0;
        let gradeSum = 0;
        let creditsWithGrade = 0;
        let approvedInPlanCount = 0;

        for (const r of ramos) {
          const sct = r.creditos_sct || (r.creditos_usm ? Math.round(r.creditos_usm * 1.67) : 0);
          const usm = r.creditos_usm || 0;
          sctTotal += sct;
          usmTotal += usm;

          const record = approvedCourses[r.sigla.toUpperCase()];
          if (record) {
            approvedInPlanCount++;
            sctApproved += sct;
            usmApproved += usm;
            if (record.grade !== undefined && !isNaN(record.grade)) {
              const weight = sct > 0 ? sct : (usm > 0 ? usm : 1);
              gradeSum += record.grade * weight;
              creditsWithGrade += weight;
            }
          }
        }

        const percentProgress =
          sctTotal > 0
            ? (sctApproved / sctTotal) * 100
            : usmTotal > 0
            ? (usmApproved / usmTotal) * 100
            : 0;
        const gpa = creditsWithGrade > 0 ? gradeSum / creditsWithGrade : 0;

        return {
          sctCreditsApproved: sctApproved,
          sctCreditsTotal: sctTotal,
          usmCreditsApproved: usmApproved,
          usmCreditsTotal: usmTotal,
          percentProgress: Math.min(100, Math.round(percentProgress * 10) / 10),
          gpa: Math.round(gpa * 10) / 10,
          approvedCoursesCount: approvedInPlanCount,
          inProgressCoursesCount: Object.keys(inProgressCourses).filter(key => !get().externalCourses[key] && ramos.some(r => r.sigla.toUpperCase() === key)).length,
          totalCoursesCount: ramos.length,
        };
      },

      getCourseSolveResult: (sigla: string): CourseSolveResult | null => {
        const norm = normalizeCourseKey(sigla);
        const config = get().inProgressCourses[norm];
        if (!config) return null;
        return solveCourseStatus(config, get().curriculum.escala_notas.aprobacion);
      },

      getSubFormulaSolveResult: (sigla: string): SubFormulaCourseSolveResult | null => {
        const norm = normalizeCourseKey(sigla);
        const config = get().inProgressCourses[norm];
        if (!config) return null;
        const formulaConfig = ensureFormulaConfig(config);
        return solveSubFormulaCourse(
          formulaConfig,
          get().curriculum.escala_notas.aprobacion
        );
      },
    });
    },
    {
      name: 'sansano-academic-tracker-v1',
      version: 3,
      storage: createJSONStorage(getSafeStorage),
      migrate: (persistedState: any) => {
        if (!persistedState) return persistedState;
        if (
          persistedState.customMaxSemester === undefined ||
          persistedState.customMaxSemester === null ||
          isNaN(Number(persistedState.customMaxSemester))
        ) {
          persistedState.customMaxSemester = 11;
        } else {
          persistedState.customMaxSemester = Number(persistedState.customMaxSemester);
        }
        if (!persistedState.plannedSemesterOverrides || typeof persistedState.plannedSemesterOverrides !== 'object') {
          persistedState.plannedSemesterOverrides = {};
        }
        if (!persistedState.approvedCourses || typeof persistedState.approvedCourses !== 'object') {
          persistedState.approvedCourses = {};
        }
        if (!persistedState.inProgressCourses || typeof persistedState.inProgressCourses !== 'object') {
          persistedState.inProgressCourses = {};
        }
        persistedState.organizer = migrateOrganizer(persistedState.organizer, getCurrentAcademicSemester());
        return persistedState;
      },
      merge: (persistedState, currentState) => {
        const restored = { ...currentState, ...(persistedState as Partial<AcademicStoreState>) };
        restored.organizer = migrateOrganizer(restored.organizer, getCurrentAcademicSemester());
        const identified = migrateAcademicIdentity(restored);
        return { ...identified, organizer: reconcileOrganizer(identified, identified) };
      },
      partialize: (state) => ({
        externalCourses: state.externalCourses,
        organizer: state.organizer,
        activePlanId: state.activePlanId,
        curriculum: state.curriculum,
        approvedCourses: state.approvedCourses,
        inProgressCourses: state.inProgressCourses,
        milestones: state.milestones,
        selectedCourseSigla: state.selectedCourseSigla,
        plannerMode: state.plannerMode,
        plannedSemesterOverrides: state.plannedSemesterOverrides,
        maxCreditsPerSemester: state.maxCreditsPerSemester,
        customMaxSemester: state.customMaxSemester,
      }),
      onRehydrateStorage: () => (state) => {
        if (state && state.activePlanId && state.activePlanId !== '7313-2014') {
          curriculumService
            .getCurriculum(state.activePlanId)
            .then((plan) => {
              if (
                plan &&
                plan.codigo_plan === state.activePlanId &&
                Array.isArray(plan.ramos) &&
                plan.ramos.length > 0
              ) {
                const current = useAcademicStore.getState();
                if (current.activePlanId !== state.activePlanId) return;
                useAcademicStore.setState({ curriculum: plan, organizer: reconcileOrganizer(current, { ...current, curriculum: plan }) });
              }
            })
            .catch(() => {
              // Keeps persisted curriculum if offline
            });
        }
      },
    }
  )
);

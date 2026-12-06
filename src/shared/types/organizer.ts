import type { EnrolledCourseConfig } from './academic';

export interface CourseContext {
  courseId?: string;
  contextId: string;
  sigla: string;
  courseName: string;
}

export interface EnrollmentRef extends CourseContext {
  id: string;
  period: string;
  example?: boolean;
}

export interface EvaluationMetadata {
  id: string;
  enrollmentId: string;
  blockId: string;
  evaluationId: string;
  date: string | null;
  description: string;
}

export type ManualEventType = 'certamen' | 'control' | 'tarea' | 'proyecto' | 'presentacion' | 'personalizado';
export interface ManualAcademicEvent extends CourseContext {
  id: string;
  period: string;
  title: string;
  type: ManualEventType;
  date: string;
  description: string;
}

export interface AcademicTask extends CourseContext {
  id: string;
  period: string;
  title: string;
  description: string;
  dueDate: string;
  completed: boolean;
}

export interface CourseResource extends CourseContext {
  id: string;
  title: string;
  url: string;
  description: string;
}

export interface ManualTutorial extends EnrollmentRef {
  enrollmentId: string;
  day: number;
  blocks: number[];
}

export interface TeachingAssistantship extends CourseContext {
  id: string;
  period: string;
  slots: Array<{ day: number; blocks: number[] }>;
  evidence?: 'approved' | 'history' | 'manual';
}

export interface GradeHistoryEntry extends EnrollmentRef {
  archivedAt: string;
  config: EnrolledCourseConfig;
  evaluationMetadata: EvaluationMetadata[];
}

export interface AcademicOrganizerData {
  electives?: Record<string, {sigla: string; name: string}>;
  masterLines?: Record<string, string>;
  schemaVersion: 2;
  activePeriod: string;
  activeEnrollments: Record<string, EnrollmentRef>;
  evaluationMetadata: EvaluationMetadata[];
  manualEvents: ManualAcademicEvent[];
  tasks: AcademicTask[];
  resources: CourseResource[];
  manualTutorials: ManualTutorial[];
  teachingAssistantships: TeachingAssistantship[];
  gradeHistory: GradeHistoryEntry[];
}

export interface CalendarAcademicEvent extends CourseContext {
  id: string;
  source: 'manual' | 'evaluation' | 'teaching';
  title: string;
  type: string;
  date: string;
  description: string;
}

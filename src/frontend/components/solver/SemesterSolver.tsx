import * as React from "react";
import { useAcademicStore } from "@/shared/store/useAcademicStore";
import {
  ensureFormulaConfig,
  syncGroupsFromFormula,
} from "@/wolfram-solver/templates/defaultTemplates";
import { CourseSolverCard } from "./CourseSolverCard";
import { EnrollCourseModal } from "./EnrollCourseModal";
import { GradeHistoryDialog } from './GradeHistoryDialog';
import { Button } from "@/frontend/components/ui/button";
import {
  Plus,
  Sparkles,
  Calculator,
  BookOpen,
  Layers,
} from "lucide-react";

export function SemesterSolver() {
  const {
    curriculum,
    inProgressCourses,
    externalCourses,
    unenrollCourse,
    loadInf292Example,
    setSubFormulaEvaluationScore,
    updateCourseFormula,
    toggleCourseApproval,
    getSubFormulaSolveResult,
  } = useAcademicStore();

  const [enrollModalOpen, setEnrollModalOpen] = React.useState(false);

  const enrolledSiglas = Object.keys(inProgressCourses);

  // Aggregate semester metrics
  const semesterMetrics = React.useMemo(() => {
    let sct = 0;
    let usm = 0;
    let externalSct = 0;
    let unknownSct = 0;
    for (const sigla of enrolledSiglas) {
      const course = curriculum.ramos.find(
        (r) => r.sigla.toUpperCase() === sigla.toUpperCase()
      );
      const enrolledCfg = inProgressCourses[sigla];
      const external = externalCourses[sigla];
      if (external) {
        if (external.creditsSct === undefined) unknownSct++;
        else externalSct += external.creditsSct;
      } else if (course) {
        sct += course.creditos_sct || 0;
        usm += course.creditos_usm || 0;
      } else if (enrolledCfg?.customCreditsSct) {
        sct += enrolledCfg.customCreditsSct;
      }
    }
    return { sct: sct + externalSct, usm, externalSct, unknownSct };
  }, [curriculum.ramos, enrolledSiglas, inProgressCourses, externalCourses]);

  return (
    <div className="space-y-6">
      {/* Top Bar: Selector + Cargar Ejemplo INF-292 + Metrics */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border border-zinc-800 bg-zinc-900/90 shadow-md">
        {/* Left: Enrollment Modal Button + Example Button */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEnrollModalOpen(true)}
            className="h-9 px-3 text-xs font-semibold gap-1.5 border-zinc-700 bg-zinc-950/80 text-zinc-100 hover:bg-zinc-800 hover:border-zinc-600 transition-colors"
            aria-label="Inscribir asignatura al semestre"
          >
            <Plus className="h-4 w-4 text-amber-400" />
            <span>Inscribir Asignatura</span>
          </Button>

          {/* Quick Action Button: Cargar Ejemplo INF-292 */}
          <Button
            type="button"
            size="sm"
            onClick={loadInf292Example}
            className="h-9 px-3.5 text-xs font-bold gap-1.5 bg-gradient-to-r from-[#002B49] to-[#003d69] hover:from-[#003459] hover:to-[#004d85] text-amber-400 border border-amber-500/30 shadow-sm transition-all hover:border-amber-400/50"
            title="Cargar escenario algebraico con sub-fórmulas para INF-292 (Optimización)"
          >
            <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
            <span>Cargar Ejemplo INF-292</span>
          </Button>
          <GradeHistoryDialog />
        </div>

        {/* Right: Inline Semester Metrics */}
        <div className="flex items-center gap-3 text-xs text-zinc-300 font-medium">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-950/70 border border-zinc-800">
            <BookOpen className="h-3.5 w-3.5 text-amber-400" />
            <span>
              <strong className="text-zinc-100 font-mono">
                {enrolledSiglas.length}
              </strong>{" "}
              {enrolledSiglas.length === 1 ? "ramo inscrito" : "ramos inscritos"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-950/70 border border-zinc-800">
            <Layers className="h-3.5 w-3.5 text-blue-400" />
            <span>
              Créditos:{" "}
              <strong className="text-zinc-100 font-mono">
                {semesterMetrics.sct}
              </strong>{" "}
              SCT{" "}
              <span className="text-zinc-500 font-normal">
                ({semesterMetrics.usm} USM de malla; {semesterMetrics.externalSct} SCT externos conocidos{semesterMetrics.unknownSct ? `; ${semesterMetrics.unknownSct} sin SCT informado` : ''})
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Content: Course Cards Stack or Empty State */}
      {enrolledSiglas.length === 0 ? (
        /* Empty State */
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 sm:p-14 text-center max-w-2xl mx-auto space-y-6 shadow-xl backdrop-blur">
          <div className="h-16 w-16 rounded-2xl bg-zinc-800/80 border border-zinc-700/60 flex items-center justify-center mx-auto shadow-inner">
            <Calculator className="h-8 w-8 text-amber-400" />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <h3 className="text-lg sm:text-xl font-black text-zinc-100 tracking-tight">
              Sin asignaturas inscritas este semestre
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Inscribe ramos de tu malla ({curriculum.carrera}) filtrando por{" "}
              <strong>Disponibles</strong>, <strong>Bloqueados</strong> o{" "}
              <strong>Aprobados</strong>, o carga el modelo de ejemplo{" "}
              <strong>INF-292 (Optimización)</strong>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Button
              type="button"
              size="default"
              onClick={() => setEnrollModalOpen(true)}
              className="w-full sm:w-auto h-10 px-5 text-xs font-bold gap-2 bg-gradient-to-r from-[#002B49] to-[#003d69] hover:from-[#003459] hover:to-[#004d85] text-white border border-amber-500/40 shadow-md"
            >
              <Plus className="h-4 w-4 text-amber-400" />
              Inscribir Ramo de la Malla
            </Button>

            <Button
              type="button"
              size="default"
              variant="outline"
              onClick={loadInf292Example}
              className="w-full sm:w-auto h-10 px-5 text-xs font-semibold gap-2 border-zinc-700 bg-zinc-800 text-amber-400 hover:bg-zinc-700 hover:text-amber-300"
            >
              <Sparkles className="h-4 w-4 text-amber-400" />
              Cargar Ejemplo INF-292 (Optimización)
            </Button>
          </div>

          <div className="pt-4 border-t border-zinc-800/80 text-[11px] text-zinc-500 max-w-sm mx-auto flex items-center justify-center gap-1.5">
            <span>El modelo algebraico incluye:</span>
            <span className="text-zinc-400 font-mono">drop_worst</span>
            <span>•</span>
            <span className="text-zinc-400 font-mono">mínimos ≥ 50</span>
            <span>•</span>
            <span className="text-zinc-400 font-mono">NF ≥ 55</span>
          </div>
        </div>
      ) : (
        /* Enrolled Course Cards Stack */
        <div className="space-y-5">
          {enrolledSiglas.map((sigla) => {
            const courseConfig = inProgressCourses[sigla];
            const external = externalCourses[sigla];
            if (!courseConfig) return null;

            const formula = ensureFormulaConfig(courseConfig);
            const solveResult = getSubFormulaSolveResult(sigla);
            if (!solveResult) return null;

            const courseInfo =
              curriculum.ramos.find(
                (r) => r.sigla.toUpperCase() === sigla.toUpperCase()
              ) ||
              (courseConfig.customName
                ? {
                    id: 0,
                    sigla: courseConfig.sigla,
                    nombre: courseConfig.customName,
                    semestre: 0,
                    creditos_usm: 0,
                    creditos_sct: courseConfig.customCreditsSct || 0,
                    area: "ELEC",
                    prerrequisitos: [],
                  }
                : null);

            const areaInfo = courseInfo?.area
              ? curriculum.areas[courseInfo.area] || null
              : null;

            return (
              <CourseSolverCard
                key={sigla}
                courseKey={sigla}
                externalCourse={external}
                sigla={courseConfig.sigla}
                formula={formula}
                courseInfo={courseInfo}
                areaInfo={areaInfo}
                solveResult={solveResult}
                sede={curriculum.sede}
                onUnenroll={unenrollCourse}
                onScoreChange={(s, bId, eId, score) =>
                  setSubFormulaEvaluationScore(s, bId, eId, score)
                }
                onUpdateFormula={(s, newFormula) =>
                  updateCourseFormula(s, (cfg) => ({
                    ...cfg,
                    formulaConfig: newFormula,
                    groups: syncGroupsFromFormula(newFormula),
                  }))
                }
                onQuickApprove={external ? undefined : (s, grade) => toggleCourseApproval(s, grade)}
              />
            );
          })}
        </div>
      )}

      {/* Modal de Inscripción Filtrado por Malla y Estado */}
      <EnrollCourseModal
        open={enrollModalOpen}
        onOpenChange={setEnrollModalOpen}
      />
    </div>
  );
}

import { useState } from "react";
import { useAcademicStore } from "@/shared/store/useAcademicStore";
import {
  normalizeSiglaKey,
  type SigaCatalogCourse,
} from "@/curricula/services/sigaService";
import { evaluateScheduleCombination } from "./scheduleOptimizer";
import { getMissingPrerequisites } from "@/curricula/prerequisites/graphUnlock";
import type { Course, CourseParallel } from "@/shared/types/academic";
import { Card, CardContent, CardHeader, CardTitle } from "@/frontend/components/ui/card";
import { Input } from "@/frontend/components/ui/input";
import { GraduationCap } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";

export const masterLines: Record<string, string[]> = {
  "Gestión de Operaciones": [
    "PII404",
    "PII412",
    "PII416",
    "PII417",
    "PII418",
    "PII419",
    "PII430",
  ],
  "Conversión de Energía": ["PII405", "PII421", "PII422", "PII426", "PII440"],
  "Finanzas Cuantitativas": ["PII415", "PII431", "PII434", "PII435", "PII439"],
  "Ingeniería de Mercados y Emprendimiento": [
    "PII420",
    "PII428",
    "PII436",
    "PII437",
    "PII438",
  ],
};
const selectClass = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const parallelStatus = ["Sin topes conocidos", "Con tope", "Horario no informado"];

export const electiveKey = (context: string, period: string, slot: string) =>
  JSON.stringify([context, period, slot]);
export function electiveLabel(sigla: string, plan: string, name = "") {
  const title = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (/^HRW-\d+$/i.test(sigla)) return "Elegir humanístico";
  if (/^MII-ELEC-\d+$/i.test(sigla)) return "Elegir electivo de magíster";
  if ( (normalizeSiglaKey(sigla) === "ICN011" && plan.includes("6006")) ||
    /^asignatura de especializacion(?:\s+[ivxlcdm]+|\s+\d+)?$/i.test(title))
    return "Elegir asignatura de especialización";
  return "";
}
type Props = {
  initialSlot: string;
  catalog: SigaCatalogCourse[];
  context: string;
  period: string;
  occupied: (key: string, day: number, block: number) => boolean;
};
export function ElectiveSelector({
  initialSlot,
  catalog,
  context,
  period,
  occupied,
}: Props) {
  const state = useAcademicStore();
  const slots = state.curriculum.ramos.filter(
    (c) =>
      !state.approvedCourses[c.sigla] &&
      electiveLabel(c.sigla, state.curriculum.codigo_plan, c.nombre),
  );
  const [slot, setSlot] = useState(initialSlot);
  const [search, setSearch] = useState("");
  const [courseChoice, setCourseChoice] = useState("");
  const [parallelChoice, setParallelChoice] = useState("");
  const selectCourse = (sigla: string) => {
    setCourseChoice(sigla);
    setParallelChoice("");
  };
  if (!slots.length) return null;
  const selected = slots.find((c) => c.sigla === slot);
  const key = electiveKey(context, period, slot);
  const bindings = state.organizer.electives || {};
  const bound = bindings[key];
  const line =
    state.organizer.masterLines?.[context] || "Gestión de Operaciones";
  const candidates = selected
    ? catalog.filter((c) =>
        slot.startsWith("HRW")
          ? /^HMN/.test(c.rawSigla) ||
            (/human.stic/i.test(c.departamento) && !/^HCW/.test(c.rawSigla))
          : slot.startsWith("MII")
            ? masterLines[line]?.includes(normalizeSiglaKey(c.sigla))
            : c.departamento.trim().toUpperCase() === (selected.departamento || "INDUSTRIAS").trim().toUpperCase() &&
              !/^PII/.test(normalizeSiglaKey(c.sigla)) &&
              !state.curriculum.ramos.some(r => normalizeSiglaKey(r.sigla) === normalizeSiglaKey(c.sigla)),
      )
    : [];
  const used = new Set(
    Object.entries(bindings)
      .filter(
        ([other]) =>
          other !== key &&
          other.startsWith(
            JSON.stringify([context, period]).slice(0, -1) + ",",
          ),
      )
      .map(([, b]) => normalizeSiglaKey(b.sigla)),
  );
  for (const [id, config] of Object.entries(state.inProgressCourses))
    if (id !== slot)
      used.add(
        normalizeSiglaKey(state.externalCourses[id]?.sigaSigla || config.sigla),
      );
  for (const code of Object.keys(state.approvedCourses))
    used.add(normalizeSiglaKey(code));
  const findCourse = (code: string) =>
    state.curriculum.ramos.find(
      (c: Course) => normalizeSiglaKey(c.sigla) === normalizeSiglaKey(code),
    );
  const enrolledCredits = Object.entries(state.inProgressCourses).reduce(
    (sum, [id, c]) =>
      sum +
      (id === slot
        ? 0
        : (c.customCreditsSct ?? findCourse(id)?.creditos_sct ?? 0)),
    0,
  );
  const slotCredits = selected?.creditos_sct || 0;
  const total = enrolledCredits + slotCredits;
  const fixed: CourseParallel = {
    sigla: "",
    nombre: "",
    paralelo: "",
    profesor: [],
    departamento: "",
    cupo: 0,
    horario: [],
  };
  for (let day = 0; day < 7; day++)
    for (let block = 1; block <= 20; block++)
      if (occupied(slot, day, block))
        fixed.horario.push({
          dia: day,
          bloque: block,
          tipo: "",
          sala: "",
          profesor: "",
          campus: "",
        });
  const availableCourses = candidates
    .filter((course) => !used.has(normalizeSiglaKey(course.sigla)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.sigla.localeCompare(b.sigla));
  const pickedCourse = availableCourses.find((course) => course.sigla === courseChoice);
  const query = search.trim().toLowerCase();
  const visibleCourses = availableCourses.filter(
    (course) => course === pickedCourse ||
      `${course.sigla} ${course.nombre}`.toLowerCase().includes(query),
  );
  const parallelOptions = (pickedCourse?.parallels || [])
    .map((parallel) => {
      const score = !parallel.horario?.length
        ? 2
        : parallel.horario.some((b) => occupied(slot, b.dia, b.bloque))
          ? 1
          : 0;
      const metrics = evaluateScheduleCombination({ fixed, candidate: parallel }, true, true);
      return { parallel, score, metrics };
    })
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.metrics.windowBlocks - b.metrics.windowBlocks ||
        b.metrics.freeDays - a.metrics.freeDays ||
        a.parallel.paralelo.localeCompare(b.parallel.paralelo, "es", { numeric: true }),
    );
  const picked = parallelOptions.length === 1
    ? parallelOptions[0]
    : parallelOptions.find(({ parallel }) => parallel.paralelo === parallelChoice);
  const model = pickedCourse && findCourse(pickedCourse.sigla);
  const missing = model && getMissingPrerequisites(model, Object.keys(state.approvedCourses));
  const bind = (remove: boolean) => {
    if (!selected || (!remove && (!pickedCourse || (parallelOptions.length > 0 && !picked)))) return;
    if (
      !confirm(
        remove
          ? "¿Desvincular y archivar la configuración actual?"
          : "¿Confirmas que tienes autorización académica para esta elección y deseas registrarla localmente? Si cambias de ramo se archivará su configuración.",
      )
    )
      return;
    const next = { ...bindings };
    const changing = remove || bound?.sigla !== pickedCourse?.sigla;
    if (changing && state.inProgressCourses[slot]) state.unenrollCourse(slot);
    if (remove) delete next[key];
    else if (pickedCourse) {
      next[key] = { sigla: pickedCourse.sigla, name: pickedCourse.nombre };
      state.enrollCourse(slot, {
        customName: pickedCourse.nombre,
        selectedParallel: picked?.parallel.paralelo,
      });
    }
    useAcademicStore.setState((s) => ({
      organizer: { ...s.organizer, electives: next },
    }));
    selectCourse("");
  };
  return (
    <Card id="elective-selector">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <GraduationCap className="h-4 w-4 text-[#D99B00]" />
          Vincular asignatura
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-medium">
          Espacio de la malla{" "}
          <select
            className={selectClass}
            value={slot}
            onChange={(e) => {
              setSlot(e.target.value);
              selectCourse("");
            }}
          >
            <option value="">Seleccionar</option>
            {slots.map((c) => (
              <option key={c.sigla} value={c.sigla}>
                {c.sigla} · {c.nombre}
              </option>
            ))}
          </select>
        </label>
        {selected && (
          <>
            {slot.startsWith("MII") && (
              <label className="grid gap-1.5 text-sm font-medium">
                Línea del magíster{" "}
                <select
                  className={selectClass}
                  value={line}
                  onChange={(e) => {
                    const value = e.target.value;
                    useAcademicStore.setState((s) => ({
                      organizer: {
                        ...s.organizer,
                        masterLines: {
                          ...s.organizer.masterLines,
                          [context]: value,
                        },
                      },
                    }));
                    selectCourse("");
                  }}
                >
                  {Object.keys(masterLines).map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
            )}
            {bound && (
              <p className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-3 text-sm sm:col-span-2">
                {bound.sigla} · {bound.name}{" "}
                <Button variant="outline" onClick={() => bind(true)}>
                  Desvincular
                </Button>
              </p>
            )}
            <label className="grid gap-1.5 text-sm font-medium">
              Buscar por sigla o nombre{" "}
              <Input value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <p className="text-xs text-muted-foreground">
              Carga proyectada según la malla: {total} de{" "}
              {state.maxCreditsPerSemester} SCT.
            </p>
            <label className="grid gap-1.5 text-sm font-medium">
              Asignatura · {period}
              <select
                className={selectClass}
                value={pickedCourse?.sigla ?? ""}
                onChange={(e) => selectCourse(e.target.value)}
              >
                <option value="">
                  {visibleCourses.length ? "Elegir asignatura" : "Sin asignaturas disponibles"}
                </option>
                {visibleCourses.map((course) => (
                  <option key={course.sigla} value={course.sigla}>
                    {course.sigla} · {course.nombre}
                  </option>
                ))}
              </select>
            </label>
            {parallelOptions.length > 1 && (
              <label className="grid gap-1.5 text-sm font-medium">
                Paralelo
                <select
                  className={selectClass}
                  value={picked?.parallel.paralelo ?? ""}
                  onChange={(e) => setParallelChoice(e.target.value)}
                >
                  <option value="">Elegir paralelo</option>
                  {parallelOptions.map(({ parallel, score }) => (
                    <option key={parallel.paralelo} value={parallel.paralelo}>
                      {parallel.paralelo} · {parallelStatus[score]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {pickedCourse && parallelOptions.length === 0 && (
              <p className="self-center text-sm text-muted-foreground">Sin paralelos informados</p>
            )}
            {picked && (
              <div className="grid gap-1 rounded-md border bg-muted/30 p-3 text-sm sm:col-span-2">
                {parallelOptions.length === 1 && (
                  <p className="font-medium">
                    Paralelo {picked.parallel.paralelo} · {parallelStatus[picked.score]}
                  </p>
                )}
                {Boolean(picked.parallel.profesor?.length) && <p>{picked.parallel.profesor.join(", ")}</p>}
                {Boolean(picked.parallel.horario?.length) && (
                  <p>
                    {picked.parallel.horario.map(
                      (b) => `${["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"][b.dia]} B${b.bloque} ${b.sala || "Sala no informada"}`,
                    ).join(" / ")}
                  </p>
                )}
                {picked.score === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Ventanas en el horario resultante: {picked.metrics.windowBlocks}
                  </p>
                )}
              </div>
            )}
            {pickedCourse && (
              <p className="text-xs text-muted-foreground">
                {missing
                  ? missing.length
                    ? "Prerrequisitos pendientes: " + missing.join(", ")
                    : "Prerrequisitos de la malla cumplidos."
                  : "Prerrequisitos del curso por verificar."}{" "}
                {slot.startsWith("MII") && "Curso de 10 SCT según el Anexo 3 del MIISc."}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Equivalencia y autorización académica pendientes de verificación.
            </p>
            <Button
              disabled={
                !pickedCourse ||
                (parallelOptions.length > 0 && !picked) ||
                Boolean(missing?.length) ||
                total > state.maxCreditsPerSemester
              }
              onClick={() => bind(false)}
            >
              Confirmar elección local
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
